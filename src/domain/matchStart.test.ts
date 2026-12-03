import { describe, expect, it } from 'vitest';
import { findFreeCourt, startMatch } from './matchStart';
import { makeTestMatch, makeTestPlayer } from './testHelpers';
import { MatchStatus } from './types';

const players = Array.from({ length: 8 }, (_, i) => makeTestPlayer({ id: `p${i}` }));

describe('findFreeCourt', () => {
  it('picks the lowest-numbered court with nobody on it', () => {
    const onCourt2 = makeTestMatch({ id: 'm', players: players.slice(0, 4), courtId: 2 });
    expect(findFreeCourt([], 2)).toBe(1);
    expect(findFreeCourt([onCourt2], 3)).toBe(1);
    expect(findFreeCourt([{ ...onCourt2, courtId: 1 }], 3)).toBe(2);
  });

  it('finds none when every court is in use', () => {
    const matches = [1, 2].map((courtId) => makeTestMatch({ id: `m${courtId}`, players: players.slice(0, 4), courtId }));
    expect(findFreeCourt(matches, 2)).toBeNull();
  });
});

describe('startMatch', () => {
  const suggestion = makeTestMatch({ id: 'suggested:3:p0|p1|p2|p3', players: players.slice(0, 4), turn: 3 });

  it('puts the group on court and credits the wait that just ended and everyone\'s share of the match', () => {
    const started = startMatch(players, suggestion, 2, 600_000, 0);

    expect(started.match).toMatchObject({ status: MatchStatus.PLAYING, courtId: 2, startTime: 600_000 });
    expect(started.match.shareAccrual).toEqual({ playerIds: players.map((p) => p.id), amount: 0.5 });
    expect(started.players.every((p) => p.fairShare === 0.5)).toBe(true);
    expect(started.players.map((p) => p.totalWaitTime)).toEqual([600_000, 600_000, 600_000, 600_000, 0, 0, 0, 0]);
    // The match carries the updated copies of its players.
    expect(started.match.team1.players[0]).toBe(started.players[0]);
  });

  it('gives a suggestion an id of its own each time it starts', () => {
    const first = startMatch(players, suggestion, 1, 1000, 0).match;
    const again = startMatch(players, suggestion, 1, 2000, 0).match;

    expect(first.id).not.toBe(suggestion.id);
    expect(first.id).not.toBe(again.id);
    expect(first.turn).toBeUndefined();
  });

  it("keeps a fixed group's id, since the queue knows it by that", () => {
    const fixed = makeTestMatch({ id: 'fixed', players: players.slice(0, 4), isManual: true, turn: 5 });
    const started = startMatch(players, fixed, 1, 1000, 0).match;

    expect(started.id).toBe('fixed');
    expect(started.turn).toBeUndefined();
  });
});
