import { useCallback } from 'react';
import {
  accrueFairShare,
  applyMatchResult,
  applyWaitTimeOnStart,
  checkPlayerConflict,
  createManualMatch,
  lockSuggestion,
  processNoScoreMatch,
  refreshMatchPlayers,
  replacePlayerInMatch,
  revertFairShare,
  revertWaitTimeOnRequeue,
  swapPlayersInQueue,
} from '../domain';
import type { Match, MatchOutcome, MatchResultChange, Player, QueueSlot, ReplaceOutcome, SwapOutcome } from '../domain';
import { MatchStatus } from '../domain';
import { useAppState } from './useAppState';
import { useMatchAnnouncer } from './useMatchAnnouncer';

export type GoToCourtResult =
  | { ok: true }
  | { ok: false; reason: 'NO_COURT' }
  | { ok: false; reason: 'CONFLICT'; conflictingPlayerIds: string[] };

export interface MatchResultSummary {
  match: Match;
  score1: number;
  score2: number;
  changes: MatchResultChange[];
}

/**
 * Every lobby action. System suggestions are not stored anywhere (the lobby
 * plan recomputes them), so actions that touch one take the suggestion
 * itself: starting it sends it straight to a court, and editing it first
 * turns it into a locked group the admin owns.
 */
export const useRunLobbyActions = () => {
  const { state, dispatch } = useAppState();
  const { announceMatch, isSoundEnabled, toggleSound } = useMatchAnnouncer();

  const goToCourt = useCallback(
    (match: Match): GoToCourtResult => {
      const usedCourts = new Set(state.activeMatches.map((m) => m.courtId));
      let availableCourt = -1;
      for (let i = 1; i <= state.courtCount; i++) {
        if (!usedCourts.has(i)) {
          availableCourt = i;
          break;
        }
      }
      if (availableCourt === -1) return { ok: false, reason: 'NO_COURT' };

      const conflicts = checkPlayerConflict(match, state.activeMatches);
      if (conflicts.length > 0) {
        return { ok: false, reason: 'CONFLICT', conflictingPlayerIds: conflicts };
      }

      const now = Date.now();
      const waited = applyWaitTimeOnStart(state.players, match, now, state.sessionStartTime);
      const { players: updatedPlayers, accrual } = accrueFairShare(waited);

      const freshMatch: Match = {
        ...refreshMatchPlayers(match, updatedPlayers),
        status: MatchStatus.PLAYING,
        courtId: availableCourt,
        startTime: now,
        shareAccrual: accrual,
      };

      announceMatch(freshMatch);
      dispatch({ type: 'MATCH_STARTED', match: freshMatch, updatedPlayers });
      return { ok: true };
    },
    [state.activeMatches, state.courtCount, state.players, state.sessionStartTime, dispatch, announceMatch],
  );

  const matchOver = useCallback(
    (match: Match, outcome: MatchOutcome): MatchResultSummary => {
      const score1 = outcome === 'team1' ? 1 : 0;
      const score2 = outcome === 'team2' ? 1 : 0;
      const durationMinutes = match.startTime ? (Date.now() - match.startTime) / 60000 : 0;

      const { updatedPlayers, changes } = applyMatchResult(state.players, match, score1, score2, durationMinutes);

      const finishedMatch: Match = {
        ...match,
        status: MatchStatus.FINISHED,
        team1: { ...match.team1, score: score1 },
        team2: { ...match.team2, score: score2 },
        endTime: Date.now(),
      };

      dispatch({ type: 'MATCH_FINISHED', finishedMatch, updatedPlayers });
      return { match, score1, score2, changes };
    },
    [state.players, dispatch],
  );

  const confirmNoScore = useCallback(
    (match: Match) => {
      const durationMinutes = match.startTime ? (Date.now() - match.startTime) / 60000 : 0;
      const updatedPlayers = processNoScoreMatch(state.players, match, durationMinutes);
      const finishedMatch: Match = { ...match, status: MatchStatus.FINISHED, endTime: Date.now() };
      dispatch({ type: 'MATCH_FINISHED', finishedMatch, updatedPlayers });
    },
    [state.players, dispatch],
  );

  /** 重排: the match comes off court unplayed and waits at the front of the locked groups. */
  const returnToQueue = useCallback(
    (match: Match) => {
      const queuedMatch: Match = {
        ...match,
        status: MatchStatus.QUEUED,
        courtId: undefined,
        startTime: undefined,
        endTime: undefined,
        seq: 0,
        isManual: true,
        shareAccrual: undefined,
      };
      // They never played, so the wait credited when they went on and the
      // fair share handed out to everyone are both given back.
      const refunded = revertWaitTimeOnRequeue(state.players, match, state.sessionStartTime);
      const updatedPlayers = revertFairShare(refunded, match.shareAccrual);
      dispatch({ type: 'MATCH_RETURNED_TO_QUEUE', match: queuedMatch, updatedPlayers });
    },
    [state.players, state.sessionStartTime, dispatch],
  );

  const addManualMatch = useCallback(
    (selectedIds: string[]) => {
      const selectedPlayers = selectedIds
        .map((id) => state.players.find((p) => p.id === id))
        .filter((p): p is Player => !!p);
      if (selectedPlayers.length !== 4) return;

      const newMatch = createManualMatch(selectedPlayers as [Player, Player, Player, Player]);
      dispatch({ type: 'QUEUE_UPDATED', queue: [...state.queue, newMatch] });
    },
    [state.players, state.queue, dispatch],
  );

  const deleteManualMatch = useCallback(
    (matchId: string) => {
      dispatch({ type: 'QUEUE_UPDATED', queue: state.queue.filter((m) => m.id !== matchId) });
    },
    [state.queue, dispatch],
  );

  /** Moves a locked group up or down the order they take courts in. */
  const moveLocked = useCallback(
    (matchId: string, direction: 'up' | 'down') => {
      const index = state.queue.findIndex((m) => m.id === matchId);
      const target = direction === 'up' ? index - 1 : index + 1;
      if (index === -1 || target < 0 || target >= state.queue.length) return;
      const queue = [...state.queue];
      [queue[index], queue[target]] = [queue[target], queue[index]];
      dispatch({ type: 'QUEUE_UPDATED', queue });
    },
    [state.queue, dispatch],
  );

  /** Pins a suggestion: it becomes a locked group and keeps its place in line. */
  const lockSuggested = useCallback(
    (match: Match) => {
      dispatch({ type: 'QUEUE_UPDATED', queue: [...state.queue, lockSuggestion(match)] });
    },
    [state.queue, dispatch],
  );

  /**
   * Locks whichever of the given matches are suggestions, so an edit can be
   * applied to the queue. Returns the queue to edit and where each match now
   * lives in it.
   */
  const withLocked = useCallback(
    (matches: Match[]) => {
      let queue = state.queue;
      const idFor = new Map<string, string>();
      matches.forEach((m) => {
        if (idFor.has(m.id)) return;
        if (queue.some((q) => q.id === m.id)) {
          idFor.set(m.id, m.id);
          return;
        }
        const locked = lockSuggestion(m);
        queue = [...queue, locked];
        idFor.set(m.id, locked.id);
      });
      return { queue, idFor };
    },
    [state.queue],
  );

  /**
   * Swaps the players at two slots (in locked groups or suggestions). Touching
   * a suggestion locks it first: once the admin has rearranged a group, it's
   * theirs.
   */
  const trySwapPlayers = useCallback(
    (source: QueueSlot & { match: Match }, target: QueueSlot & { match: Match }): SwapOutcome => {
      const { queue, idFor } = withLocked([source.match, target.match]);
      const result = swapPlayersInQueue(
        queue,
        { ...source, matchId: idFor.get(source.match.id) ?? source.matchId },
        { ...target, matchId: idFor.get(target.match.id) ?? target.matchId },
      );
      if (result.ok) dispatch({ type: 'QUEUE_UPDATED', queue: result.queue });
      return result;
    },
    [withLocked, dispatch],
  );

  /** Puts any roster player in a slot (修改). Editing a suggestion locks it first. */
  const replacePlayer = useCallback(
    (target: QueueSlot & { match: Match }, replacementPlayerId: string): ReplaceOutcome => {
      const replacement = state.players.find((p) => p.id === replacementPlayerId);
      if (!replacement) return { ok: false, reason: 'NOT_FOUND' };

      const { queue, idFor } = withLocked([target.match]);
      const result = replacePlayerInMatch(queue, { ...target, matchId: idFor.get(target.match.id) ?? target.matchId }, replacement);
      if (result.ok) dispatch({ type: 'QUEUE_UPDATED', queue: result.queue });
      return result;
    },
    [state.players, withLocked, dispatch],
  );

  const undo = useCallback(() => dispatch({ type: 'UNDO' }), [dispatch]);

  return {
    isSoundEnabled,
    toggleSound,
    goToCourt,
    matchOver,
    confirmNoScore,
    returnToQueue,
    addManualMatch,
    deleteManualMatch,
    moveLocked,
    lockSuggested,
    trySwapPlayers,
    replacePlayer,
    undo,
  };
};
