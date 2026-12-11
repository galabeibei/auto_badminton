import {
  applyMatchResult,
  createManualMatch,
  findFreeCourt,
  Gender,
  getBackToBackIds,
  getMatchPlayerIds,
  getMatchPlayers,
  groupKey,
  lockSuggestion,
  MatchMode,
  MatchStatus,
  planLobby,
  plannedSequence,
  RestPreference,
  setFixedPartner,
  startMatch,
} from '../domain';
import type { Match, Player } from '../domain';
import { appReducer } from '../state/appReducer';
import { initialAppState, Stage } from '../state/appState';
import type { AppState } from '../state/appState';
import type { AppAction } from '../state/actions';

/**
 * A club night in fast-forward: drives the real reducer and lobby plan the way
 * the Run screen does, with an admin who always sends the first "下一組" group
 * on as soon as a court frees. Match lengths vary (12-22 minutes by default)
 * so courts free up out of step, results follow the rating odds, and it's all
 * seeded, so a run is repeatable.
 *
 * Like the lobby, each plan favours the groups that were on screen a moment
 * ago, and the run records how often a previewed group is the one that ends
 * up playing.
 *
 * Used by the tests to hold the engine to its fairness and quality numbers
 * (see docs/REDESIGN.md), and handy for trying out weight changes.
 */

export interface SimulationConfig {
  players: number;
  courts: number;
  matches: number;
  seed: number;
  mode?: MatchMode;
  restPreference?: RestPreference;
  /** After every N finished matches, the admin locks a random group of four courtside players. */
  manualEvery?: number;
  /** How many fixed-partner pairs to set up among the players. */
  fixedPairs?: number;
  /** The admin fixes (鎖定) this many of the previewed groups as soon as they appear. */
  lockPreviews?: number;
  /** Shortest and longest match, in minutes (default 12-22). */
  matchMinutes?: [number, number];
}

export interface SimulationResult {
  /** Most games played minus fewest (counting the match someone is in right now). */
  gamesSpread: number;
  longestWaitMinutes: number;
  /** Court time left empty while at least four players were free. */
  idleCourtMinutes: number;
  /** Average gap between the two teams' average ratings, over the engine's own groups. */
  averageTeamGap: number;
  /** Sum over pairs of players of (times they partnered - 1). */
  repeatPartnerships: number;
  /**
   * Variety, as people feel it: for each player, the number of matches they
   * shared a court (as partners or opponents) with the one person they met
   * most, averaged over the roster. Fixed partners don't count.
   */
  mostSharedMatches: number;
  /** Matches whose four players had all been on court together before tonight. */
  sameFourAgain: number;
  /** Times someone went straight back on court without sitting out a match. */
  backToBackStarts: number;
  /** Average games of players who were in a manual group, minus everyone else's. */
  manualExtraGames: number;
  /** Engine-picked matches that split up a fixed pair (should be 0). */
  fixedPairsSplit: number;
  /** Groups shown as the very next one to go on while every court was busy... */
  firstPreviews: number;
  /** ...and how many of them were the four who then went on. */
  firstPreviewsKept: number;
  /** The same for the group shown as second in line. */
  secondPreviews: number;
  secondPreviewsKept: number;
}

const mulberry32 = (seed: number) => () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const MINUTE = 60_000;

const makePlayer = (index: number, mmr: number): Player => ({
  id: `p${index + 1}`,
  name: `P${index + 1}`,
  gender: Gender.MALE,
  mmr,
  initialMmr: mmr,
  matchesPlayed: 0,
  wins: 0,
  losses: 0,
  totalPoints: 0,
  totalMinutes: 0,
  totalWaitTime: 0,
  maxWaitTime: 0,
  lastMatchEndTime: 0,
  partners: {},
  opponents: {},
  isActive: true,
  fairShare: 0,
});

export const simulateLobby = (config: SimulationConfig): SimulationResult => {
  const random = mulberry32(config.seed);
  const start = 1_700_000_000_000;
  let now = start;

  let players = Array.from({ length: config.players }, (_, i) => makePlayer(i, 1000 + Math.floor(random() * 800)));
  for (let pair = 0; pair < (config.fixedPairs ?? 0); pair++) {
    players = setFixedPartner(players, players[pair * 2].id, players[pair * 2 + 1].id);
  }

  let state: AppState = {
    ...initialAppState,
    stage: Stage.RUN,
    hasGameStarted: true,
    courtCount: config.courts,
    mode: config.mode ?? MatchMode.MIXED,
    restPreference: config.restPreference ?? RestPreference.BALANCED,
    sessionStartTime: start,
    players,
  };
  const dispatch = (action: AppAction) => {
    state = appReducer(state, action);
  };

  const [shortest, longest] = config.matchMinutes ?? [12, 22];
  const keyOf = (match: Match) => groupKey(getMatchPlayers(match).map((p) => p.id));
  /** Composed by the engine (as opposed to a hand-made 手動分組), whether or not it was then fixed. */
  const byEngine = (match: Match) => match.mode !== MatchMode.MIXED;

  const endsAt = new Map<string, number>();
  const manualJoiners = new Set<string>();
  // previews.get(n)[k]: the four who were shown, k starts ahead, as the n-th match of the night.
  const previews = new Map<number, string[]>();
  const previewsShown = [0, 0, 0];
  const previewsKept = [0, 0, 0];
  let shown = new Set<string>();
  const gaps: number[] = [];
  let idleMs = 0;
  let backToBack = 0;
  let fixedPairsSplit = 0;
  let finished = 0;

  const sendOn = (match: Match) => {
    const courtId = findFreeCourt(state.activeMatches, state.courtCount);
    if (courtId === null) return;

    previews.get(state.matchCounter + 1)?.forEach((expected, ahead) => {
      previewsShown[ahead]++;
      if (expected === keyOf(match)) previewsKept[ahead]++;
    });

    backToBack += getMatchPlayers(match).filter((p) =>
      getBackToBackIds(state.players, [...state.history, ...state.activeMatches]).has(p.id),
    ).length;
    if (byEngine(match)) {
      const average = (ps: Player[]) => ps.reduce((sum, p) => sum + p.mmr, 0) / ps.length;
      gaps.push(Math.abs(average(match.team1.players) - average(match.team2.players)));
      [match.team1, match.team2].forEach((team) =>
        team.players.forEach((p) => {
          if (p.partnerId && !team.players.some((q) => q.id === p.partnerId)) fixedPairsSplit++;
        }),
      );
    }

    const started = startMatch(state.players, match, courtId, now, state.sessionStartTime);
    dispatch({ type: 'MATCH_STARTED', match: started.match, updatedPlayers: started.players });
    endsAt.set(started.match.id, now + (shortest + random() * (longest - shortest)) * MINUTE);
  };

  /** The plan the lobby would be showing right now. */
  const currentPlan = () => {
    const plan = planLobby({ ...state, now, stableKeys: shown });
    shown = new Set(
      plannedSequence(plan)
        .filter((group) => group.source === 'suggested')
        .map((group) => keyOf(group.match)),
    );
    return plan;
  };

  const fillCourts = () => {
    let plan = currentPlan();
    while (plan.now.length > 0) {
      sendOn(plan.now[0].match);
      plan = currentPlan();
    }

    // Nothing more can start, so what is on screen now is what people plan around.
    plan.upcoming.forEach((group) => {
      const ahead = group.turn - state.matchCounter;
      if (ahead > 2) return;
      const row = previews.get(group.turn) ?? [];
      row[ahead] = keyOf(group.match);
      previews.set(group.turn, row);
    });

    const toFix = plan.upcoming.slice(0, config.lockPreviews ?? 0).filter((group) => group.source === 'suggested');
    if (toFix.length > 0) {
      dispatch({ type: 'QUEUE_UPDATED', queue: [...state.queue, ...toFix.map((group) => lockSuggestion(group.match))] });
    }
  };

  const lockRandomGroup = () => {
    const taken = getMatchPlayerIds([...state.activeMatches, ...state.queue]);
    const free = state.players.filter((p) => p.isActive && !taken.has(p.id));
    if (free.length < 4) return;
    const picked: Player[] = [];
    while (picked.length < 4) picked.push(free.splice(Math.floor(random() * free.length), 1)[0]);
    picked.forEach((p) => manualJoiners.add(p.id));
    dispatch({ type: 'QUEUE_UPDATED', queue: [...state.queue, createManualMatch(picked as [Player, Player, Player, Player])] });
  };

  fillCourts();
  while (finished < config.matches && state.activeMatches.length > 0) {
    const next = state.activeMatches.reduce((a, b) => ((endsAt.get(a.id) ?? 0) <= (endsAt.get(b.id) ?? 0) ? a : b));
    const end = endsAt.get(next.id) ?? now;

    const free = state.players.filter((p) => p.isActive).length - getMatchPlayerIds(state.activeMatches).size;
    if (free >= 4) idleMs += (state.courtCount - state.activeMatches.length) * (end - now);
    now = end;

    const average = (ps: Player[]) =>
      ps.reduce((sum, p) => sum + (state.players.find((x) => x.id === p.id)?.mmr ?? p.mmr), 0) / ps.length;
    const team1Odds = 1 / (1 + 10 ** ((average(next.team2.players) - average(next.team1.players)) / 400));
    const [score1, score2] = random() < team1Odds ? [1, 0] : [0, 1];
    const { updatedPlayers } = applyMatchResult(state.players, next, score1, score2, (now - (next.startTime ?? now)) / MINUTE, now);
    dispatch({
      type: 'MATCH_FINISHED',
      finishedMatch: {
        ...next,
        status: MatchStatus.FINISHED,
        team1: { ...next.team1, score: score1 },
        team2: { ...next.team2, score: score2 },
        endTime: now,
      },
      updatedPlayers,
    });
    finished++;

    if (config.manualEvery && finished % config.manualEvery === 0) lockRandomGroup();
    fillCourts();
  }

  const onCourt = getMatchPlayerIds(state.activeMatches);
  const games = new Map(state.players.map((p) => [p.id, p.matchesPlayed + (onCourt.has(p.id) ? 1 : 0)]));
  const allGames = [...games.values()];
  const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0);
  const joined = state.players.filter((p) => manualJoiners.has(p.id)).map((p) => games.get(p.id) ?? 0);
  const others = state.players.filter((p) => !manualJoiners.has(p.id)).map((p) => games.get(p.id) ?? 0);

  let repeatPartnerships = 0;
  state.players.forEach((p) =>
    Object.entries(p.partners).forEach(([id, times]) => {
      if (p.id < id && p.partnerId !== id) repeatPartnerships += Math.max(0, times - 1);
    }),
  );

  const mostShared = state.players.map((p) =>
    Math.max(
      0,
      ...state.players
        .filter((q) => q.id !== p.id && q.id !== p.partnerId)
        .map((q) => (p.partners[q.id] ?? 0) + (p.opponents[q.id] ?? 0)),
    ),
  );
  const foursSeen = new Set<string>();
  let sameFourAgain = 0;
  [...state.history]
    .sort((a, b) => a.seq - b.seq)
    .forEach((match) => {
      if (foursSeen.has(keyOf(match))) sameFourAgain++;
      foursSeen.add(keyOf(match));
    });

  return {
    gamesSpread: Math.max(...allGames) - Math.min(...allGames),
    longestWaitMinutes: Math.max(...state.players.map((p) => p.maxWaitTime)) / MINUTE,
    idleCourtMinutes: idleMs / MINUTE,
    averageTeamGap: mean(gaps),
    repeatPartnerships,
    mostSharedMatches: mean(mostShared),
    sameFourAgain,
    backToBackStarts: backToBack,
    manualExtraGames: joined.length && others.length ? mean(joined) - mean(others) : 0,
    fixedPairsSplit,
    firstPreviews: previewsShown[1],
    firstPreviewsKept: previewsKept[1],
    secondPreviews: previewsShown[2],
    secondPreviewsKept: previewsKept[2],
  };
};

/** `simulateLobby` averaged over seeds 1..`runs`. */
export const averageSimulation = (config: Omit<SimulationConfig, 'seed'>, runs: number): SimulationResult => {
  const totals: Record<string, number> = {};
  for (let seed = 1; seed <= runs; seed++) {
    Object.entries(simulateLobby({ ...config, seed })).forEach(([key, value]) => {
      totals[key] = (totals[key] ?? 0) + value;
    });
  }
  return Object.fromEntries(Object.entries(totals).map(([key, value]) => [key, value / runs])) as unknown as SimulationResult;
};
