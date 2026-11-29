import { describe, expect, it } from 'vitest';
import { pruneInactiveOrRemovedPlayers } from './queueValidation';
import { makeTestMatch, makeTestPlayer } from './testHelpers';

describe('pruneInactiveOrRemovedPlayers', () => {
  const players = Array.from({ length: 8 }, (_, i) => makeTestPlayer({ id: `p${i}` }));

  it('drops any match (manual or system) containing a resting player', () => {
    const manual = makeTestMatch({
      id: 'manual',
      players: [players[0], players[1], players[2], players[3]],
      isManual: true,
    });
    const system = makeTestMatch({ id: 'system', players: [players[4], players[5], players[6], players[7]] });
    const resting = players.map((p) => (p.id === 'p0' ? { ...p, isActive: false } : p));

    expect(pruneInactiveOrRemovedPlayers([manual, system], resting)).toEqual([system]);
  });

  it('does NOT drop a match just because its players are on an active court', () => {
    // A locked group may wait for someone still playing.
    const system = makeTestMatch({ id: 'system', players: [players[0], players[1], players[2], players[3]] });
    expect(pruneInactiveOrRemovedPlayers([system], players)).toEqual([system]);
  });

  it('drops a match containing a player who no longer exists in the roster', () => {
    const system = makeTestMatch({ id: 'system', players: [players[0], players[1], players[2], players[3]] });
    const rosterWithoutP0 = players.filter((p) => p.id !== 'p0');

    expect(pruneInactiveOrRemovedPlayers([system], rosterWithoutP0)).toEqual([]);
  });
});
