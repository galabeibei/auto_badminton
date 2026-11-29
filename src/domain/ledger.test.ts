import { describe, expect, it } from 'vitest';
import {
  accrueFairShare,
  committedGames,
  gamesOwed,
  getBackToBackIds,
  levelFairShare,
  matchesSinceLastPlayed,
  revertFairShare,
} from './ledger';
import { makeTestMatch, makeTestPlayer } from './testHelpers';

describe('fairness ledger', () => {
  it('credits every active player 4/(active players) of a game when a match starts', () => {
    const players = [
      ...Array.from({ length: 8 }, (_, i) => makeTestPlayer({ id: `p${i}` })),
      makeTestPlayer({ id: 'resting', isActive: false }),
    ];

    const { players: credited, accrual } = accrueFairShare(players);

    expect(accrual.amount).toBe(0.5);
    expect(accrual.playerIds).toHaveLength(8);
    expect(credited.find((p) => p.id === 'p0')?.fairShare).toBe(0.5);
    expect(credited.find((p) => p.id === 'resting')?.fairShare).toBe(0);
  });

  it('takes back exactly what an accrual handed out', () => {
    const players = Array.from({ length: 6 }, (_, i) => makeTestPlayer({ id: `p${i}`, fairShare: 1 }));
    const { players: credited, accrual } = accrueFairShare(players);
    revertFairShare(credited, accrual).forEach((p) => expect(p.fairShare).toBeCloseTo(1, 10));
  });

  it('counts the match a player is in right now as committed', () => {
    const player = makeTestPlayer({ id: 'a', matchesPlayed: 2, fairShare: 3.5 });
    expect(committedGames(player, new Set())).toBe(2);
    expect(committedGames(player, new Set(['a']))).toBe(3);
    expect(gamesOwed(player, new Set())).toBe(1.5);
    expect(gamesOwed(player, new Set(['a']))).toBe(0.5);
  });

  it('knows who would be going straight back on court', () => {
    const justDone = makeTestPlayer({ id: 'justDone', lastMatchEndTime: 1000 });
    const satOut = makeTestPlayer({ id: 'satOut', lastMatchEndTime: 500 });
    const fresh = makeTestPlayer({ id: 'fresh', lastMatchEndTime: 0 });
    const others = Array.from({ length: 4 }, (_, i) => makeTestPlayer({ id: `o${i}` }));
    const startedSince = makeTestMatch({ id: 'm', players: others, startTime: 800 });

    expect(matchesSinceLastPlayed(justDone, [startedSince])).toBe(0);
    expect(matchesSinceLastPlayed(satOut, [startedSince])).toBe(1);
    expect(matchesSinceLastPlayed(fresh, [startedSince])).toBe(Number.POSITIVE_INFINITY);
    expect(getBackToBackIds([justDone, satOut, fresh], [startedSince])).toEqual(new Set(['justDone']));
  });

  it('levels entitlement to the average so whoever played less is owed the difference', () => {
    const players = [
      makeTestPlayer({ id: 'a', matchesPlayed: 4 }),
      makeTestPlayer({ id: 'b', matchesPlayed: 2 }),
      makeTestPlayer({ id: 'c', matchesPlayed: 3 }),
    ];
    const levelled = levelFairShare(players, []);
    expect(levelled.map((p) => gamesOwed(p, new Set()))).toEqual([-1, 1, 0]);
  });
});
