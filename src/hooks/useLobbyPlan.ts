import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getMatchPlayers, groupKey, planLobby } from '../domain';
import type { LobbyPlan, LobbyPlanInput, Match } from '../domain';
import { useAppState } from './useAppState';

/** How often the lobby re-reads the clock (waiting times, start estimates, the long-wait rule). */
const CLOCK_TICK_MS = 30_000;

const keyOf = (match: Match) => groupKey(getMatchPlayers(match).map((p) => p.id));

/**
 * The lobby's live plan (see `domain/lobbyPlan.ts`): which group takes each
 * free court now, and a look-ahead preview of the groups after that.
 * Recomputed whenever the state changes and every 30 seconds.
 *
 * Also keeps what the admin sees steady: the groups shown a moment ago are
 * favoured next time unless something clearly better comes up, and 換一組
 * rules a suggested group out until the next match takes a court.
 */
export const useLobbyPlan = () => {
  const { state } = useAppState();
  const [now, setNow] = useState(() => Date.now());
  const [vetoed, setVetoed] = useState<Set<string>>(() => new Set());
  const shownRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), CLOCK_TICK_MS);
    return () => clearInterval(id);
  }, []);

  // Read the clock afresh whenever courts change hands, so a just-freed court
  // is planned with the right waiting times; and forget earlier vetoes.
  const startedCount = state.activeMatches.length + state.history.length;
  useEffect(() => {
    setNow(Date.now());
    setVetoed(new Set());
  }, [startedCount, state.activeMatches.length]);

  const planInput: LobbyPlanInput = useMemo(
    () => ({
      players: state.players,
      activeMatches: state.activeMatches,
      queue: state.queue,
      history: state.history,
      courtCount: state.courtCount,
      matchCounter: state.matchCounter,
      mode: state.mode,
      restPreference: state.restPreference,
      now,
      sessionStartTime: state.sessionStartTime,
      vetoed,
      stableKeys: shownRef.current,
    }),
    [
      state.players,
      state.activeMatches,
      state.queue,
      state.history,
      state.courtCount,
      state.matchCounter,
      state.mode,
      state.restPreference,
      state.sessionStartTime,
      now,
      vetoed,
    ],
  );

  const plan: LobbyPlan = useMemo(() => planLobby(planInput), [planInput]);

  useEffect(() => {
    shownRef.current = new Set(
      [...plan.now, ...plan.upcoming].filter((g) => g.source === 'suggested').map((g) => keyOf(g.match)),
    );
  }, [plan]);

  /** 換一組: rule this suggested group out and show the next best one. */
  const vetoSuggestion = useCallback((match: Match) => {
    setVetoed((prev) => new Set(prev).add(keyOf(match)));
  }, []);

  return { plan, planInput, now, vetoSuggestion };
};
