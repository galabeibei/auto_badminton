import {
  BEAM_BRANCH,
  BEAM_WIDTH,
  CANDIDATE_POOL_SIZE,
  MAX_WAIT_MATCHES,
  MODE_LABELS,
  REST_WEIGHTS,
  STABILITY_BONUS,
  WEIGHT_MODE_EXPERIENCE,
  WEIGHT_OPPONENT_HISTORY,
  WEIGHT_OWED_GAME,
  WEIGHT_PARTNER_HISTORY,
  WEIGHT_QUEUE_POSITION,
  WEIGHT_SPREAD_BALANCED,
  WEIGHT_SPREAD_SIMILAR,
  WEIGHT_WIN_PROBABILITY,
} from './constants';
import { gamesOwed, getBackToBackIds } from './ledger';
import { getMatchPlayerIds } from './matchPlayers';
import { buildPairHistory, countModeExperience, groupKey, pairHistoryHalfLife, pairKey } from './pairHistory';
import type { ModeExperience, PairHistory } from './pairHistory';
import { rotationKey } from './tiebreak';
import { MatchMode, MatchStatus, RestPreference } from './types';
import type { Match, Player } from './types';

/**
 * Picks who plays next, at the moment a court frees up.
 *
 * Nothing is booked ahead of time: the group is formed from the players who
 * are courtside right now, so it can always take the court immediately. The
 * most-owed player (see `ledger.ts`) is always in it; the other three come
 * from the next few in line, chosen by one cost that adds up, in the same
 * currency:
 *
 *   fairness   - picking someone who is owed fewer games than the anchor
 *   rest       - sending someone straight back on (weight set by RestPreference)
 *   variety    - pairs who already shared a court tonight, as partners or
 *                opponents (decayed, see `pairHistory.ts`)
 *   balance    - the two teams' predicted win probability away from 50/50
 *   mode       - rating spread inside the group, as Similar/Balanced/Mixed want
 *
 * 固定搭檔 (fixed partners) are always picked together and on the same team;
 * a player whose partner is still on court waits for them.
 */

export interface PickInput {
  players: Player[];
  activeMatches: Match[];
  /** The admin's locked groups (the queue): their players are spoken for. */
  lockedGroups: Match[];
  history: Match[];
  mode: MatchMode;
  restPreference: RestPreference;
  now: number;
  /** When the lobby opened: the wait of anyone who hasn't played yet starts here. */
  sessionStartTime: number;
  averageMatchMinutes: number;
  /** Players already promised elsewhere in the plan being built. */
  exclude?: Set<string>;
  /** Group keys the admin turned down with 換一組. */
  vetoed?: Set<string>;
  /** Groups the lobby was showing a moment ago; kept unless something clearly better appears. */
  stableKeys?: Set<string>;
}

export interface GroupPick {
  /** `groupKey` of the four players. */
  key: string;
  match: Match;
  cost: number;
}

interface PickContext {
  input: PickInput;
  byId: Map<string, Player>;
  owed: Map<string, number>;
  backToBack: Set<string>;
  experience: Map<string, ModeExperience>;
  restWeight: number;
}

/** A fixed pair or a single player: always picked whole. */
interface Unit {
  players: Player[];
  /** Place of its best-placed member in the priority order. */
  rank: number;
}

/** The partner a player is mutually paired with, if they're on the roster. */
export const getFixedPartner = (player: Player, byId: Map<string, Player>): Player | undefined => {
  if (!player.partnerId) return undefined;
  const partner = byId.get(player.partnerId);
  return partner && partner.partnerId === player.id ? partner : undefined;
};

const buildContext = (input: PickInput): PickContext => {
  const onCourt = getMatchPlayerIds(input.activeMatches);
  const started = [...input.history, ...input.activeMatches];
  return {
    input,
    byId: new Map(input.players.map((p) => [p.id, p])),
    owed: new Map(input.players.map((p) => [p.id, gamesOwed(p, onCourt)])),
    backToBack: getBackToBackIds(input.players, started),
    experience: countModeExperience(started),
    restWeight: REST_WEIGHTS[input.restPreference],
  };
};

/**
 * Courtside players who can be picked now, in priority order, grouped into
 * units. Also reports who is sitting out only because their fixed partner
 * is busy.
 */
const getCandidates = (
  context: PickContext,
  exclude: Set<string>,
): { ordered: Player[]; units: Unit[]; waitingForPartner: Player[] } => {
  const { input, byId, owed, backToBack } = context;
  const unavailable = new Set<string>([
    ...getMatchPlayerIds(input.activeMatches),
    ...getMatchPlayerIds(input.lockedGroups),
    ...exclude,
  ]);
  const isFree = (p: Player) => p.isActive && !unavailable.has(p.id);

  const waitingForPartner: Player[] = [];
  const free = input.players.filter((p) => {
    if (!isFree(p)) return false;
    const partner = getFixedPartner(p, byId);
    if (partner && partner.isActive && !isFree(partner)) {
      waitingForPartner.push(p);
      return false;
    }
    return true;
  });

  const maxWaitMs = MAX_WAIT_MATCHES * input.averageMatchMinutes * 60_000;
  const waitStart = (p: Player) => (p.lastMatchEndTime > 0 ? p.lastMatchEndTime : input.sessionStartTime);
  const waitedTooLong = (p: Player) => input.now - waitStart(p) >= maxWaitMs;
  // Rested players lead the line when there are enough of them to fill a court -
  // unless the club would rather mix people up than protect their rest.
  const restFirst =
    input.restPreference !== RestPreference.MIX && free.filter((p) => !backToBack.has(p.id)).length >= 4;
  const seed = input.history.length + input.activeMatches.length;

  const ordered = [...free].sort(
    (a, b) =>
      Number(waitedTooLong(b)) - Number(waitedTooLong(a)) ||
      (restFirst ? Number(backToBack.has(a.id)) - Number(backToBack.has(b.id)) : 0) ||
      (owed.get(b.id) ?? 0) - (owed.get(a.id) ?? 0) ||
      waitStart(a) - waitStart(b) ||
      rotationKey(a.id, seed) - rotationKey(b.id, seed),
  );

  const placed = new Set<string>();
  const units: Unit[] = [];
  ordered.forEach((p, index) => {
    if (placed.has(p.id)) return;
    const partner = getFixedPartner(p, byId);
    const members = partner && partner.isActive ? [p, partner] : [p];
    members.forEach((m) => placed.add(m.id));
    units.push({ players: members, rank: index });
  });

  return { ordered, units, waitingForPartner };
};

const winProbability = (team: Player[], opponents: Player[]): number => {
  const average = (ps: Player[]) => ps.reduce((sum, p) => sum + p.mmr, 0) / ps.length;
  return 1 / (1 + 10 ** ((average(opponents) - average(team)) / 400));
};

const isFixedPair = (a: Player, b: Player) => a.partnerId === b.id && b.partnerId === a.id;

/** The three ways to split four players into two teams, keeping fixed pairs together. */
const validSplits = (group: Player[]): Array<[Player[], Player[]]> => {
  const [a, b, c, d] = group;
  const splits: Array<[Player[], Player[]]> = [
    [[a, b], [c, d]],
    [[a, c], [b, d]],
    [[a, d], [b, c]],
  ];
  return splits.filter(([team1, team2]) =>
    group.every((p) => {
      const partner = group.find((q) => q !== p && isFixedPair(p, q));
      if (!partner) return true;
      const team = team1.includes(p) ? team1 : team2;
      return team.includes(partner);
    }),
  );
};

/** Repeat cost of a pair, ignoring fixed pairs (they partner up by choice). */
const pairCost = (a: Player, b: Player, history: PairHistory, asPartners: boolean): number => {
  if (isFixedPair(a, b)) return 0;
  const key = pairKey(a.id, b.id);
  return asPartners
    ? (history.partners.get(key) ?? 0) * WEIGHT_PARTNER_HISTORY
    : (history.partners.get(key) ?? 0) * WEIGHT_PARTNER_HISTORY + (history.opponents.get(key) ?? 0) * WEIGHT_OPPONENT_HISTORY;
};

/** Rating spread cost for a concrete mode, plus (Mixed only) how much each player already had of it. */
const modeCost = (group: Player[], mode: MatchMode.SIMILAR | MatchMode.BALANCED, context: PickContext, mixed: boolean) => {
  const mmrs = group.map((p) => p.mmr);
  const spread = Math.max(...mmrs) - Math.min(...mmrs);
  let cost = spread * (mode === MatchMode.SIMILAR ? WEIGHT_SPREAD_SIMILAR : WEIGHT_SPREAD_BALANCED);
  if (mixed) {
    group.forEach((p) => {
      const had = context.experience.get(p.id) ?? { similar: 0, balanced: 0 };
      const surplus = mode === MatchMode.SIMILAR ? had.similar - had.balanced : had.balanced - had.similar;
      cost += Math.max(0, surplus) * WEIGHT_MODE_EXPERIENCE;
    });
  }
  return cost;
};

/** Prices one group of four (choosing its best team split and mode), or null if it can't be split legally. */
const priceGroup = (
  group: Player[],
  anchor: Player,
  rankOf: Map<string, number>,
  context: PickContext,
  history: PairHistory,
): GroupPick | null => {
  const { input, owed, backToBack, restWeight } = context;
  const anchorOwed = owed.get(anchor.id) ?? 0;
  const anchorPartner = getFixedPartner(anchor, context.byId);

  let base = 0;
  group.forEach((p) => {
    if (p !== anchor && p !== anchorPartner) {
      base += Math.max(0, anchorOwed - (owed.get(p.id) ?? 0)) * WEIGHT_OWED_GAME;
      base += (rankOf.get(p.id) ?? 0) * WEIGHT_QUEUE_POSITION;
    }
    if (backToBack.has(p.id)) base += restWeight;
  });
  for (let i = 0; i < group.length; i++) {
    for (let j = i + 1; j < group.length; j++) base += pairCost(group[i], group[j], history, false);
  }

  const key = groupKey(group.map((p) => p.id));
  if (input.stableKeys?.has(key)) base -= STABILITY_BONUS;

  let best: { team1: Player[]; team2: Player[]; cost: number } | null = null;
  for (const [team1, team2] of validSplits(group)) {
    const cost =
      pairCost(team1[0], team1[1], history, true) +
      pairCost(team2[0], team2[1], history, true) +
      Math.abs(winProbability(team1, team2) - 0.5) * WEIGHT_WIN_PROBABILITY;
    if (!best || cost < best.cost) best = { team1, team2, cost };
  }
  if (!best) return null;

  const mixed = input.mode === MatchMode.MIXED;
  const similarCost = input.mode === MatchMode.BALANCED ? Infinity : modeCost(group, MatchMode.SIMILAR, context, mixed);
  const balancedCost = input.mode === MatchMode.SIMILAR ? Infinity : modeCost(group, MatchMode.BALANCED, context, mixed);
  const mode = similarCost <= balancedCost ? MatchMode.SIMILAR : MatchMode.BALANCED;

  return {
    key,
    cost: base + best.cost + Math.min(similarCost, balancedCost),
    match: {
      id: `suggested:${key}`,
      team1: { players: best.team1 },
      team2: { players: best.team2 },
      status: MatchStatus.QUEUED,
      modeLabel: mode === MatchMode.SIMILAR ? MODE_LABELS.SIMILAR : MODE_LABELS.BALANCED,
      mode,
      seq: 0,
      isManual: false,
    },
  };
};

/** Every way to pick units from `units` whose sizes add up to exactly `need` players. */
const unitCombinations = (units: Unit[], need: number, start = 0): Unit[][] => {
  if (need === 0) return [[]];
  const combos: Unit[][] = [];
  for (let i = start; i < units.length; i++) {
    const size = units[i].players.length;
    if (size > need) continue;
    unitCombinations(units, need - size, i + 1).forEach((rest) => combos.push([units[i], ...rest]));
  }
  return combos;
};

/** The cheapest few groups for one court, given who is already taken. */
const rankGroups = (context: PickContext, exclude: Set<string>, pending: Match[], limit: number): GroupPick[] => {
  const { input } = context;
  const { ordered, units } = getCandidates(context, exclude);
  if (ordered.length < 4) return [];

  const activeCount = input.players.filter((p) => p.isActive).length;
  const history = buildPairHistory(
    input.history,
    [...input.activeMatches, ...input.lockedGroups, ...pending],
    pairHistoryHalfLife(activeCount),
  );
  const rankOf = new Map(ordered.map((p, index) => [p.id, index]));

  // The most-owed unit anchors the group. If it can't be completed (e.g. a lone
  // player when only pairs are left) the next one in line tries.
  for (let anchorIndex = 0; anchorIndex < units.length; anchorIndex++) {
    const anchorUnit = units[anchorIndex];
    const pool: Unit[] = [];
    let covered = 0;
    for (const unit of units.slice(anchorIndex + 1)) {
      if (covered >= CANDIDATE_POOL_SIZE) break;
      pool.push(unit);
      covered += unit.players.length;
    }

    const picks: GroupPick[] = [];
    for (const combo of unitCombinations(pool, 4 - anchorUnit.players.length)) {
      const group = [...anchorUnit.players, ...combo.flatMap((u) => u.players)];
      const pick = priceGroup(group, anchorUnit.players[0], rankOf, context, history);
      if (pick && !input.vetoed?.has(pick.key)) picks.push(pick);
    }
    if (picks.length > 0) return picks.sort((a, b) => a.cost - b.cost).slice(0, limit);
  }
  return [];
};

interface PartialPlan {
  picks: GroupPick[];
  used: Set<string>;
  cost: number;
}

/**
 * Picks groups for `count` courts at once. With several courts free together
 * (most of all at the start of the night) the groups are chosen jointly with
 * a small beam search, so the first court doesn't grab a group that leaves
 * the second one an awkward remainder.
 */
export const pickGroups = (input: PickInput, count: number): GroupPick[] => {
  if (count <= 0) return [];
  const context = buildContext(input);
  let beam: PartialPlan[] = [{ picks: [], used: new Set(input.exclude ?? []), cost: 0 }];

  for (let step = 0; step < count; step++) {
    const next: PartialPlan[] = [];
    beam.forEach((partial) => {
      const options = rankGroups(
        context,
        partial.used,
        partial.picks.map((p) => p.match),
        count === 1 ? 1 : BEAM_BRANCH,
      );
      if (options.length === 0) {
        next.push(partial);
        return;
      }
      options.forEach((option) => {
        const used = new Set(partial.used);
        option.key.split('|').forEach((id) => used.add(id));
        next.push({ picks: [...partial.picks, option], used, cost: partial.cost + option.cost });
      });
    });

    const seen = new Set<string>();
    beam = next
      .sort((a, b) => b.picks.length - a.picks.length || a.cost - b.cost)
      .filter((plan) => {
        const signature = plan.picks.map((p) => p.key).sort().join('/');
        if (seen.has(signature)) return false;
        seen.add(signature);
        return true;
      })
      .slice(0, BEAM_WIDTH);
  }

  return beam[0]?.picks ?? [];
};

/** Courtside players held back only because their fixed partner is on court or in a locked group. */
export const getPlayersWaitingForPartner = (input: PickInput): Player[] =>
  getCandidates(buildContext(input), new Set(input.exclude ?? [])).waitingForPartner;
