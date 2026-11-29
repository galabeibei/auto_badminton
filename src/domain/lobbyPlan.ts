import { DEFAULT_MATCH_MINUTES, FORECAST_GROUPS } from './constants';
import { getPlayersWaitingForPartner, pickGroups } from './groupPicker';
import { gamesOwed, getBackToBackIds } from './ledger';
import type { PickInput } from './groupPicker';
import { getMatchPlayerIds, getMatchPlayers } from './matchPlayers';
import type { Match, Player } from './types';

/**
 * What the lobby shows: who can take each free court right now, and a
 * preview of what follows with rough start times. Only the "now" groups are
 * ever real decisions - everything in `upcoming` that the system picked is
 * a forecast, recomputed whenever anything changes.
 */

export interface PlannedGroup {
  match: Match;
  /** 'locked': the admin fixed it (it is in the queue). 'suggested': the engine's pick. */
  source: 'locked' | 'suggested';
  /** Estimated time (ms) it gets a court. */
  eta: number;
  /** Locked groups only: their players still on court, whom the group is waiting for. */
  waitingOn: Player[];
}

export interface LobbyPlan {
  /** One group per free court, locked groups first. */
  now: PlannedGroup[];
  /** What follows, in order: the rest of the locked groups, then the engine's forecast. */
  upcoming: PlannedGroup[];
  /** Courtside players sitting out only because their fixed partner is busy. */
  waitingForPartner: Player[];
  averageMatchMinutes: number;
}

export interface LobbyPlanInput extends Omit<PickInput, 'lockedGroups' | 'averageMatchMinutes' | 'exclude'> {
  courtCount: number;
  /** The admin's locked groups, in the order they should go on. */
  queue: Match[];
  /** How many groups to preview beyond the ones that can start now (default `FORECAST_GROUPS`). */
  forecastGroups?: number;
}

/** Average length of tonight's recent matches, or a default until there are a few to go on. */
export const averageMatchMinutes = (history: Match[]): number => {
  const durations = history
    .filter((m) => m.startTime !== undefined && m.endTime !== undefined)
    .slice(-12)
    .map((m) => ((m.endTime as number) - (m.startTime as number)) / 60_000)
    .filter((minutes) => minutes >= 3 && minutes <= 60);
  if (durations.length < 3) return DEFAULT_MATCH_MINUTES;
  return durations.reduce((sum, d) => sum + d, 0) / durations.length;
};

/** When each court is expected to be free: now for empty courts, otherwise an average match after it started. */
export const estimateCourtFreeTimes = (
  activeMatches: Match[],
  courtCount: number,
  now: number,
  matchMinutes: number,
): number[] => {
  const busy = activeMatches.map((m) => Math.max(now, (m.startTime ?? now) + matchMinutes * 60_000));
  const free = Array.from({ length: Math.max(0, courtCount - activeMatches.length) }, () => now);
  return [...free, ...busy].sort((a, b) => a - b);
};

export const planLobby = (input: LobbyPlanInput): LobbyPlan => {
  const { queue, courtCount, activeMatches, now } = input;
  const matchMinutes = averageMatchMinutes(input.history);
  const onCourt = getMatchPlayerIds(activeMatches);
  const byId = new Map(input.players.map((p) => [p.id, p]));

  const pickInput: PickInput = { ...input, lockedGroups: queue, averageMatchMinutes: matchMinutes };
  const freeCourts = Math.max(0, courtCount - activeMatches.length);

  const isPlayable = (m: Match) =>
    getMatchPlayers(m).every((p) => byId.get(p.id)?.isActive && !onCourt.has(p.id));
  const lockedNow = queue.filter(isPlayable).slice(0, freeCourts);
  const suggestedNow = pickGroups(pickInput, freeCourts - lockedNow.length).map((pick) => pick.match);

  const lockedLater = queue.filter((m) => !lockedNow.includes(m));
  const taken = getMatchPlayerIds(suggestedNow);
  const forecast = pickGroups({ ...pickInput, exclude: taken }, input.forecastGroups ?? FORECAST_GROUPS).map(
    (pick) => pick.match,
  );

  // Hand out court slots in order: each group takes the earliest free court,
  // which then frees again an average match later.
  const slots = estimateCourtFreeTimes(activeMatches, courtCount, now, matchMinutes);
  const takeSlot = (notBefore: number): number => {
    if (slots.length === 0) return notBefore;
    slots.sort((a, b) => a - b);
    const start = Math.max(slots[0], notBefore);
    slots[0] = start + matchMinutes * 60_000;
    return start;
  };
  const blockingEnd = (m: Match): number => {
    const blockers = activeMatches.filter((am) => getMatchPlayers(am).some((p) => getMatchPlayers(m).some((q) => q.id === p.id)));
    return Math.max(now, ...blockers.map((am) => (am.startTime ?? now) + matchMinutes * 60_000));
  };

  const plan = (match: Match, source: PlannedGroup['source']): PlannedGroup => ({
    match,
    source,
    eta: takeSlot(source === 'locked' ? blockingEnd(match) : now),
    waitingOn: getMatchPlayers(match).filter((p) => onCourt.has(p.id)),
  });

  return {
    now: [...lockedNow.map((m) => plan(m, 'locked')), ...suggestedNow.map((m) => plan(m, 'suggested'))],
    upcoming: [...lockedLater.map((m) => plan(m, 'locked')), ...forecast.map((m) => plan(m, 'suggested'))],
    waitingForPartner: getPlayersWaitingForPartner(pickInput),
    averageMatchMinutes: matchMinutes,
  };
};

export interface CourtsideStatus {
  player: Player;
  /** Games owed (positive) or had extra (negative); see `ledger.ts`. */
  owed: number;
  /** They'd be going straight back on if picked now. */
  justPlayed: boolean;
  /** Sitting out only because their fixed partner is busy. */
  waitingForPartner: boolean;
  /** In a group the admin locked. */
  inLockedGroup: boolean;
  /** When the planned group they're in is expected to start, or null if they aren't in one yet. */
  eta: number | null;
}

/**
 * Everyone active who isn't on court, with what the plan says about them,
 * ordered by who's going on soonest (then by who's owed the most).
 */
export const getCourtsideStatuses = (
  plan: LobbyPlan,
  players: Player[],
  activeMatches: Match[],
  history: Match[],
  queue: Match[],
): CourtsideStatus[] => {
  const onCourt = getMatchPlayerIds(activeMatches);
  const locked = getMatchPlayerIds(queue);
  const backToBack = getBackToBackIds(players, [...history, ...activeMatches]);
  const waitingForPartner = new Set(plan.waitingForPartner.map((p) => p.id));
  const etaOf = new Map<string, number>();
  [...plan.now, ...plan.upcoming].forEach((group) =>
    getMatchPlayers(group.match).forEach((p) => {
      if (!etaOf.has(p.id)) etaOf.set(p.id, group.eta);
    }),
  );

  return players
    .filter((p) => p.isActive && !onCourt.has(p.id))
    .map((player) => ({
      player,
      owed: gamesOwed(player, onCourt),
      justPlayed: backToBack.has(player.id),
      waitingForPartner: waitingForPartner.has(player.id),
      inLockedGroup: locked.has(player.id),
      eta: etaOf.get(player.id) ?? null,
    }))
    .sort(
      (a, b) =>
        (a.eta ?? Number.POSITIVE_INFINITY) - (b.eta ?? Number.POSITIVE_INFINITY) ||
        b.owed - a.owed ||
        a.player.name.localeCompare(b.player.name),
    );
};
