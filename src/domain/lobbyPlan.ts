import { DEFAULT_MATCH_MINUTES, MAX_PLANNED_SLOTS, MAX_PREVIEW_GROUPS } from './constants';
import { getPlayersWaitingForPartner, pickGroups } from './groupPicker';
import { accrueFairShare, gamesOwed, getBackToBackIds } from './ledger';
import type { PickInput } from './groupPicker';
import { getMatchPlayerIds, getMatchPlayers, refreshMatchPlayers } from './matchPlayers';
import { MatchStatus } from './types';
import type { Match, Player } from './types';

/**
 * What the lobby shows: the next groups to go on, in order.
 *
 * A group is only ever *decided* when a court is free (`now`). Everything
 * after that (`upcoming`) is a look-ahead: the lobby is played forward in
 * estimated time - courts are assumed to finish in the order they started,
 * each finish frees its four players, and the same picker chooses who goes on
 * next. So a preview can include people who are still on court, and it
 * changes if the other court finishes first, a result shifts the ratings, or
 * the roster changes.
 *
 * The admin can fix a group (it joins `queue`). A fixed group keeps its four
 * players, its teams and its place in the order (`Match.turn`): the engine
 * plans everyone else around it, and it only goes on ahead of its turn when
 * nobody else could use the free court.
 */

export interface PlannedGroup {
  match: Match;
  /** 'locked': the admin fixed it (it is in the queue). 'suggested': the engine's pick. */
  source: 'locked' | 'suggested';
  /** Its place in tonight's order: planned as the `turn`-th match to take a court. */
  turn: number;
  /** Estimated time (ms) it gets a court. */
  eta: number;
  /** The court it is expected to take; null for a fixed group the look-ahead didn't reach. */
  courtId: number | null;
  /** Its players who are on court right now, whom it has to wait for. */
  waitingOn: Player[];
}

export interface LobbyPlan {
  /** Groups that can take a free court right now, in order. */
  now: PlannedGroup[];
  /** What follows, in order: previews, and fixed groups waiting for their turn, a court or a player. */
  upcoming: PlannedGroup[];
  /** Courtside players sitting out only because their fixed partner is busy. */
  waitingForPartner: Player[];
  averageMatchMinutes: number;
}

export interface LobbyPlanInput extends Omit<PickInput, 'lockedGroups' | 'averageMatchMinutes' | 'exclude'> {
  courtCount: number;
  /** The groups the admin has fixed. */
  queue: Match[];
  /** How many matches have taken a court tonight; the next one is number `matchCounter + 1`. */
  matchCounter: number;
  /**
   * How many groups to show in all (default `previewGroupCount`). Every free
   * court gets its group regardless, and so does every fixed group; 0 plans
   * nothing beyond what can start right now.
   */
  previewGroups?: number;
}

/** How many of the next groups the lobby shows: one per court, up to `MAX_PREVIEW_GROUPS`. */
export const previewGroupCount = (courtCount: number): number =>
  Math.min(Math.max(courtCount, 1), MAX_PREVIEW_GROUPS);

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

/** The id a suggestion carries while it is only planned: its place and exact line-up. */
const suggestionId = (match: Match, turn: number): string =>
  `suggested:${turn}:${getMatchPlayers(match).map((p) => p.id).join('|')}`;

export const planLobby = (input: LobbyPlanInput): LobbyPlan => {
  const { queue, courtCount, now } = input;
  const matchMinutes = averageMatchMinutes(input.history);
  const matchMs = matchMinutes * 60_000;
  const wanted = input.previewGroups ?? previewGroupCount(courtCount);

  const onCourtNow = getMatchPlayerIds(input.activeMatches);
  const realMatches = new Set(input.activeMatches);
  /** A match already past the average length is expected to end any moment. */
  const predictedEnd = (m: Match): number => {
    const end = (m.startTime ?? now) + matchMs;
    return realMatches.has(m) ? Math.max(now, end) : end;
  };

  // The lobby as it is predicted to be at `time`: advanced one start or one finish at a step.
  let players = input.players;
  let active = [...input.activeMatches];
  let history = input.history;
  let fixed = [...queue];
  let counter = input.matchCounter;
  let time = now;
  let lastStart = active.reduce((latest, m) => Math.max(latest, m.startTime ?? 0), 0);
  let lookingAhead = false;

  const slots: Array<{ group: PlannedGroup; ready: boolean }> = [];
  const enough = () =>
    (slots.length >= wanted && fixed.length === 0) || slots.length >= Math.max(wanted, MAX_PLANNED_SLOTS);

  /** Who takes the court that is free at `time`, if anyone can. */
  const chooseNext = (): Pick<PlannedGroup, 'match' | 'source'> | null => {
    const onCourt = getMatchPlayerIds(active);
    const available = new Set(players.filter((p) => p.isActive && !onCourt.has(p.id)).map((p) => p.id));
    const canStart = (m: Match) => getMatchPlayers(m).every((p) => available.has(p.id));
    const inOrder = [...fixed].sort((a, b) => (a.turn ?? 0) - (b.turn ?? 0));

    const due = inOrder.find((m) => (m.turn ?? 0) <= counter + 1 && canStart(m));
    if (due) return { match: due, source: 'locked' };

    const [pick] = pickGroups(
      { ...input, players, activeMatches: active, lockedGroups: fixed, history, now: time, averageMatchMinutes: matchMinutes },
      courtCount - active.length,
    );
    if (pick) return { match: pick.match, source: 'suggested' };

    // Nobody else can use the court, so a fixed group may go on before its turn.
    const early = inOrder.find(canStart);
    return early ? { match: early, source: 'locked' } : null;
  };

  const place = ({ match, source }: Pick<PlannedGroup, 'match' | 'source'>) => {
    const taken = new Set(active.map((m) => m.courtId));
    let courtId = 1;
    while (taken.has(courtId)) courtId++;

    counter += 1;
    players = accrueFairShare(players).players;
    fixed = fixed.filter((m) => m !== match);
    active = [...active, { ...match, status: MatchStatus.PLAYING, courtId, startTime: time, seq: counter }];
    lastStart = Math.max(lastStart, time);

    // Shown with the roster as it is now, not as it is predicted to be by then.
    const current = refreshMatchPlayers(match, input.players);
    slots.push({
      group: {
        match: source === 'suggested' ? { ...current, id: suggestionId(current, counter), turn: counter } : match,
        source,
        turn: counter,
        eta: time,
        courtId,
        waitingOn: getMatchPlayers(current).filter((p) => onCourtNow.has(p.id)),
      },
      ready: !lookingAhead,
    });
  };

  /** Moves on to the next court predicted to finish: the earliest estimate, then the earliest start. */
  const advance = () => {
    const next = active.reduce((first, m) => {
      const byEnd = predictedEnd(first) - predictedEnd(m);
      const byStart = (first.startTime ?? 0) - (m.startTime ?? 0);
      const order = byEnd || byStart || (first.courtId ?? 0) - (m.courtId ?? 0);
      return order <= 0 ? first : m;
    });
    // Strictly after every start so far: someone coming off a court that is
    // overdue "now" has not sat out the match that started a moment ago.
    time = Math.max(time, predictedEnd(next), lastStart + 1);
    lookingAhead = true;

    const leaving = getMatchPlayerIds([next]);
    players = players.map((p) =>
      leaving.has(p.id) ? { ...p, matchesPlayed: p.matchesPlayed + 1, lastMatchEndTime: time } : p,
    );
    history = [...history, { ...next, status: MatchStatus.FINISHED, endTime: time }];
    active = active.filter((m) => m !== next);
  };

  for (let step = 0; step < 64; step++) {
    // Every court that is free right now gets its group; beyond that, only as far as is worth showing.
    if (active.length < courtCount && !(lookingAhead && enough())) {
      const chosen = chooseNext();
      if (chosen) {
        place(chosen);
        continue;
      }
    }
    if (wanted === 0 || enough() || active.length === 0) break;
    advance();
  }

  // A fixed group the look-ahead never reached is still shown, last.
  const unreached = [...fixed]
    .sort((a, b) => (a.turn ?? 0) - (b.turn ?? 0))
    .map((match, index): PlannedGroup => ({
      match,
      source: 'locked',
      turn: counter + index + 1,
      eta: time,
      courtId: null,
      waitingOn: getMatchPlayers(match).filter((p) => onCourtNow.has(p.id)),
    }));

  return {
    now: slots.filter((slot) => slot.ready).map((slot) => slot.group),
    upcoming: [...slots.filter((slot) => !slot.ready).map((slot) => slot.group), ...unreached],
    waitingForPartner: getPlayersWaitingForPartner({ ...input, lockedGroups: queue, averageMatchMinutes: matchMinutes }),
    averageMatchMinutes: matchMinutes,
  };
};

/** The plan as one list, in the order the groups are expected to go on. */
export const plannedSequence = (plan: LobbyPlan): PlannedGroup[] => [...plan.now, ...plan.upcoming];

/**
 * Moves a fixed group one place earlier or later in the planned order.
 * Trading places with another fixed group swaps their turns; passing a
 * preview takes its turn, and the engine re-plans the preview around it.
 *
 * Returns `input.queue` itself when the move would not change the order -
 * the group is already first, or it sits where it does only because its
 * players (or the other group's) are still on court.
 */
export const moveFixedGroup = (input: LobbyPlanInput, matchId: string, direction: 'up' | 'down'): Match[] => {
  const before = plannedSequence(planLobby(input));
  const index = before.findIndex((group) => group.match.id === matchId);
  const group = before[index];
  if (!group || group.source !== 'locked') return input.queue;

  const neighbour = before[direction === 'up' ? index - 1 : index + 1];
  if (direction === 'up' && !neighbour) return input.queue;

  const turn = neighbour ? neighbour.turn : group.turn + 1;
  const queue = input.queue.map((m) => {
    if (m.id === matchId) return { ...m, turn };
    if (neighbour?.source === 'locked' && m.id === neighbour.match.id) return { ...m, turn: group.turn };
    return m;
  });

  const moved = plannedSequence(planLobby({ ...input, queue })).findIndex((g) => g.match.id === matchId);
  return (direction === 'up' ? moved < index : moved > index) ? queue : input.queue;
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
