import { describe, expect, it } from 'vitest';
import { buildPairHistory, countModeExperience, groupKey, pairHistoryHalfLife, pairKey } from './pairHistory';
import { makeTestMatch, makeTestPlayer } from './testHelpers';
import { MatchMode } from './types';

const [a, b, c, d, e, f, g, h] = 'abcdefgh'.split('').map((id) => makeTestPlayer({ id }));

describe('pair history', () => {
  it('records team-mates and opponents separately', () => {
    const match = makeTestMatch({ id: 'm', players: [a, b, c, d] });
    const history = buildPairHistory([match], [], 4);

    expect(history.partners.get(pairKey('a', 'b'))).toBe(1);
    expect(history.partners.get(pairKey('c', 'd'))).toBe(1);
    expect(history.opponents.get(pairKey('a', 'c'))).toBe(1);
    expect(history.partners.get(pairKey('a', 'c'))).toBeUndefined();
  });

  it('lets older meetings count for less, halving every half-life', () => {
    const old = makeTestMatch({ id: 'old', players: [a, b, c, d] });
    const later = Array.from({ length: 4 }, (_, i) => makeTestMatch({ id: `l${i}`, players: [e, f, g, h] }));
    const history = buildPairHistory([old, ...later], [], 4);
    expect(history.partners.get(pairKey('a', 'b'))).toBeCloseTo(0.5);
  });

  it('counts matches on court or waiting in full', () => {
    const pending = makeTestMatch({ id: 'p', players: [a, b, c, d] });
    expect(buildPairHistory([], [pending], 4).partners.get(pairKey('a', 'b'))).toBe(1);
  });

  it('identifies a group the same way whatever the order', () => {
    expect(groupKey(['c', 'a', 'd', 'b'])).toBe(groupKey(['a', 'b', 'c', 'd']));
  });

  it('uses a half-life of about two rounds, at least four matches', () => {
    expect(pairHistoryHalfLife(8)).toBe(4);
    expect(pairHistoryHalfLife(20)).toBe(10);
  });

  it('counts each player\'s Similar and Balanced matches, ignoring manual ones', () => {
    const experience = countModeExperience([
      makeTestMatch({ id: '1', players: [a, b, c, d], mode: MatchMode.SIMILAR }),
      makeTestMatch({ id: '2', players: [a, b, e, f], mode: MatchMode.BALANCED }),
      makeTestMatch({ id: '3', players: [a, b, c, d], mode: MatchMode.MIXED }),
    ]);
    expect(experience.get('a')).toEqual({ similar: 1, balanced: 1 });
    expect(experience.get('c')).toEqual({ similar: 1, balanced: 0 });
  });
});
