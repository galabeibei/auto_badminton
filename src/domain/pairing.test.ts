import { describe, expect, it } from 'vitest';
import { createManualMatch, isHandMadeGroup, lockSuggestion } from './pairing';
import { makeTestMatch, makeTestPlayer } from './testHelpers';

describe('createManualMatch', () => {
  it('respects the exact order the caller picked, without auto-balancing', () => {
    const strong = makeTestPlayer({ id: 'strong', mmr: 2000 });
    const alsoStrong = makeTestPlayer({ id: 'alsoStrong', mmr: 1900 });
    const weak = makeTestPlayer({ id: 'weak', mmr: 800 });
    const alsoWeak = makeTestPlayer({ id: 'alsoWeak', mmr: 700 });

    const match = createManualMatch([strong, alsoStrong, weak, alsoWeak]);

    expect(match.team1.players.map((p) => p.id)).toEqual(['strong', 'alsoStrong']);
    expect(match.team2.players.map((p) => p.id)).toEqual(['weak', 'alsoWeak']);
    expect(match.isManual).toBe(true);
    expect(match.seq).toBe(0);
  });
});

describe('lockSuggestion', () => {
  it('gives a suggestion its own id and makes it a locked group, teams unchanged', () => {
    const players = Array.from({ length: 4 }, (_, i) => makeTestPlayer({ id: `p${i}` }));
    const suggestion = makeTestMatch({ id: 'suggested:p0|p1|p2|p3', players, isManual: false });

    const locked = lockSuggestion(suggestion);

    expect(locked.id).not.toBe(suggestion.id);
    expect(locked.isManual).toBe(true);
    expect(locked.team1).toEqual(suggestion.team1);
    expect(locked.mode).toBe(suggestion.mode);
  });

  it('keeps the place in the order the suggestion was planned at', () => {
    const players = Array.from({ length: 4 }, (_, i) => makeTestPlayer({ id: `p${i}` }));
    const suggestion = makeTestMatch({ id: 'suggested:7:p0|p1|p2|p3', players, isManual: false, turn: 7 });
    expect(lockSuggestion(suggestion).turn).toBe(7);
  });

  it('can still be told apart from a hand-made group', () => {
    const players = Array.from({ length: 4 }, (_, i) => makeTestPlayer({ id: `p${i}` }));
    const [a, b, c, d] = players;
    expect(isHandMadeGroup(createManualMatch([a, b, c, d]))).toBe(true);
    expect(isHandMadeGroup(lockSuggestion(makeTestMatch({ id: 's', players })))).toBe(false);
  });
});
