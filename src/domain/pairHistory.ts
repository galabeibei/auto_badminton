import { getMatchPlayers } from './matchPlayers';
import { MatchMode } from './types';
import type { Match } from './types';

/** Stable key for an unordered pair of player ids. */
export const pairKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** Stable key for a group of players regardless of order or teams. */
export const groupKey = (ids: string[]): string => [...ids].sort().join('|');

export interface PairHistory {
  /** Decayed number of times each pair has been team-mates. */
  partners: Map<string, number>;
  /** Decayed number of times each pair has been opponents. */
  opponents: Map<string, number>;
}

/**
 * How often each pair of players has met tonight, with older meetings
 * counting for less: a meeting `k` matches ago weighs 0.5^(k / halfLife).
 * Late in a long night everyone has met everyone, and without the decay the
 * repeat penalties would saturate and stop steering anything.
 *
 * `played` is in the order the matches finished (oldest first). `pending`
 * matches - on court, or locked and waiting - count in full: those people are
 * about to have met anyway.
 */
export const buildPairHistory = (played: Match[], pending: Match[], halfLife: number): PairHistory => {
  const partners = new Map<string, number>();
  const opponents = new Map<string, number>();
  const add = (map: Map<string, number>, a: string, b: string, weight: number) => {
    const key = pairKey(a, b);
    map.set(key, (map.get(key) ?? 0) + weight);
  };

  const record = (match: Match, weight: number) => {
    const team1 = match.team1.players.map((p) => p.id);
    const team2 = match.team2.players.map((p) => p.id);
    [team1, team2].forEach((team) => {
      for (let i = 0; i < team.length; i++) {
        for (let j = i + 1; j < team.length; j++) add(partners, team[i], team[j], weight);
      }
    });
    team1.forEach((a) => team2.forEach((b) => add(opponents, a, b, weight)));
  };

  played.forEach((match, index) => record(match, 0.5 ** ((played.length - 1 - index) / halfLife)));
  pending.forEach((match) => record(match, 1));

  return { partners, opponents };
};

/** Half-life for `buildPairHistory`: about two rounds of everyone playing once. */
export const pairHistoryHalfLife = (activePlayerCount: number): number => Math.max(4, activePlayerCount / 2);

export interface ModeExperience {
  similar: number;
  balanced: number;
}

/** How many Similar and Balanced matches each player has had, for Mixed mode's per-player alternation. */
export const countModeExperience = (matches: Match[]): Map<string, ModeExperience> => {
  const experience = new Map<string, ModeExperience>();
  matches.forEach((match) => {
    if (match.mode !== MatchMode.SIMILAR && match.mode !== MatchMode.BALANCED) return;
    getMatchPlayers(match).forEach((p) => {
      const current = experience.get(p.id) ?? { similar: 0, balanced: 0 };
      experience.set(
        p.id,
        match.mode === MatchMode.SIMILAR
          ? { ...current, similar: current.similar + 1 }
          : { ...current, balanced: current.balanced + 1 },
      );
    });
  });
  return experience;
};
