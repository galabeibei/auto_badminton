import { describe, expect, it } from 'vitest';
import { getPlayersWaitingForPartner, pickGroups } from './groupPicker';
import type { PickInput } from './groupPicker';
import { getMatchPlayers } from './matchPlayers';
import { groupKey } from './pairHistory';
import { makeTestMatch, makeTestPlayer } from './testHelpers';
import { MatchMode, MatchStatus, RestPreference } from './types';
import type { Match, Player } from './types';

const NOW = 10_000_000;

const input = (overrides: Partial<PickInput> & { players: Player[] }): PickInput => ({
  activeMatches: [],
  lockedGroups: [],
  history: [],
  mode: MatchMode.SIMILAR,
  restPreference: RestPreference.BALANCED,
  now: NOW,
  sessionStartTime: NOW,
  averageMatchMinutes: 15,
  ...overrides,
});

const roster = (count: number, extra: Partial<Player> = {}) =>
  Array.from({ length: count }, (_, i) => makeTestPlayer({ id: `p${i}`, mmr: 1200, ...extra }));

const idsOf = (match: Match) => getMatchPlayers(match).map((p) => p.id).sort();
const pickOne = (pickInput: PickInput) => pickGroups(pickInput, 1)[0]?.match;

describe('pickGroups', () => {
  it('forms the group only from players who are courtside right now', () => {
    const players = roster(8);
    const onCourt = makeTestMatch({ id: 'c1', players: players.slice(0, 4), status: MatchStatus.PLAYING, startTime: NOW - 1 });

    expect(idsOf(pickOne(input({ players, activeMatches: [onCourt] })))).toEqual(['p4', 'p5', 'p6', 'p7']);
  });

  it("leaves players in the admin's locked groups alone", () => {
    const players = roster(8);
    const locked = makeTestMatch({ id: 'l1', players: players.slice(4, 8), isManual: true });

    expect(idsOf(pickOne(input({ players, lockedGroups: [locked] })))).toEqual(['p0', 'p1', 'p2', 'p3']);
  });

  it('returns nothing when fewer than four players are free', () => {
    expect(pickGroups(input({ players: roster(3) }), 1)).toEqual([]);
  });

  it('always includes the player owed the most games', () => {
    const players = roster(12).map((p) => (p.id === 'p11' ? { ...p, fairShare: 2 } : p));
    expect(idsOf(pickOne(input({ players })))).toContain('p11');
  });

  it('lets the four who just finished rest when four others are free, even if they are owed more', () => {
    const players = [
      ...roster(4).map((p) => ({ ...p, matchesPlayed: 1, fairShare: 1.5, lastMatchEndTime: NOW - 1000 })),
      // Finished before the match above started, so they have sat one out.
      ...Array.from({ length: 4 }, (_, i) => makeTestPlayer({ id: `w${i}`, mmr: 1200, matchesPlayed: 1, fairShare: 1, lastMatchEndTime: NOW - 1_000_000 })),
    ];
    const justPlayed = makeTestMatch({ id: 'h1', players: players.slice(0, 4), startTime: NOW - 900_000, endTime: NOW - 1000 });

    expect(idsOf(pickOne(input({ players, history: [justPlayed] })))).toEqual(['w0', 'w1', 'w2', 'w3']);
  });

  describe('when resting and mixing conflict (the same four keep meeting)', () => {
    // Four rested players who have played together twice already, and four
    // who just came off court: resting means meeting again, mixing means
    // someone plays twice in a row.
    const waiting = Array.from({ length: 4 }, (_, i) =>
      makeTestPlayer({ id: `w${i}`, mmr: 1200, matchesPlayed: 2, fairShare: 2, lastMatchEndTime: NOW - 1_000_000 }),
    );
    const finished = roster(4).map((p) => ({ ...p, matchesPlayed: 2, fairShare: 2, lastMatchEndTime: NOW - 1000 }));
    const [w0, w1, w2, w3] = waiting;
    const history = [
      makeTestMatch({ id: 'h1', players: [w0, w1, w2, w3], startTime: NOW - 2_800_000, endTime: NOW - 1_900_000 }),
      makeTestMatch({ id: 'h2', players: [w0, w2, w1, w3], startTime: NOW - 1_900_000, endTime: NOW - 1_000_000 }),
      makeTestMatch({ id: 'h3', players: finished, startTime: NOW - 900_000, endTime: NOW - 1000 }),
    ];
    const players = [...waiting, ...finished];

    it('REST keeps the rested four together', () => {
      const match = pickOne(input({ players, history, restPreference: RestPreference.REST }));
      expect(idsOf(match)).toEqual(['w0', 'w1', 'w2', 'w3']);
    });

    it('BALANCED (the default) breaks the group up', () => {
      const match = pickOne(input({ players, history, restPreference: RestPreference.BALANCED }));
      expect(idsOf(match).some((id) => id.startsWith('p'))).toBe(true);
    });
  });

  it('picks fixed partners together and keeps them on the same team', () => {
    const players = roster(8).map((p) => {
      if (p.id === 'p0') return { ...p, partnerId: 'p7', fairShare: 2 };
      if (p.id === 'p7') return { ...p, partnerId: 'p0' };
      return p;
    });

    const match = pickOne(input({ players }));
    const team = match.team1.players.some((p) => p.id === 'p0') ? match.team1 : match.team2;
    expect(team.players.map((p) => p.id).sort()).toEqual(['p0', 'p7']);
  });

  it('holds a player back while their fixed partner is still on court', () => {
    const players = roster(9).map((p) => {
      if (p.id === 'p0') return { ...p, partnerId: 'p8', fairShare: 3 };
      if (p.id === 'p8') return { ...p, partnerId: 'p0' };
      return p;
    });
    const onCourt = makeTestMatch({ id: 'c1', players: [players[8], players[5], players[6], players[7]], startTime: NOW - 1 });
    const pickInput = input({ players, activeMatches: [onCourt] });

    expect(idsOf(pickOne(pickInput))).not.toContain('p0');
    expect(getPlayersWaitingForPartner(pickInput).map((p) => p.id)).toEqual(['p0']);
  });

  it("doesn't hold anyone back for a partner who is resting", () => {
    const players = roster(5).map((p) => {
      if (p.id === 'p0') return { ...p, partnerId: 'p4', fairShare: 3 };
      if (p.id === 'p4') return { ...p, partnerId: 'p0', isActive: false };
      return p;
    });
    expect(idsOf(pickOne(input({ players })))).toEqual(['p0', 'p1', 'p2', 'p3']);
  });

  it('splits the teams so they are evenly matched', () => {
    const players = [2000, 1800, 1200, 1000].map((mmr, i) => makeTestPlayer({ id: `p${i}`, mmr }));
    const match = pickOne(input({ players, mode: MatchMode.BALANCED }));
    const team = match.team1.players.some((p) => p.id === 'p0') ? match.team1 : match.team2;
    expect(team.players.map((p) => p.id).sort()).toEqual(['p0', 'p3']);
  });

  it("doesn't pair last match's partners up again when another split works", () => {
    const players = roster(4);
    const [a, b, c, d] = players;
    const last = makeTestMatch({ id: 'h', players: [a, b, c, d], startTime: NOW - 900_000, endTime: NOW - 1000 });
    const match = pickOne(input({ players, history: [last] }));
    const aTeam = match.team1.players.some((p) => p.id === 'p0') ? match.team1 : match.team2;
    expect(aTeam.players.map((p) => p.id)).not.toContain('p1');
  });

  it("doesn't bring last match's opponents back on court with the teams just swapped round", () => {
    // a0 owes the most, so they anchor the group. Last match they partnered a1
    // against a2 and a3, who owe a little more than four newcomers and stand
    // ahead of them in line - so taking a2 or a3 again would be the cheaper
    // group, if facing someone counted for little.
    const last = Array.from({ length: 4 }, (_, i) =>
      makeTestPlayer({ id: `a${i}`, mmr: 1200, matchesPlayed: 1, fairShare: i === 0 ? 2 : 1.5, lastMatchEndTime: NOW - 600_000 }),
    );
    const newcomers = Array.from({ length: 4 }, (_, i) => makeTestPlayer({ id: `n${i}`, mmr: 1200, fairShare: 0.4 }));
    const onCourt = Array.from({ length: 4 }, (_, i) => makeTestPlayer({ id: `q${i}`, mmr: 1200, matchesPlayed: 1, fairShare: 1 }));
    const history = [makeTestMatch({ id: 'h1', players: last, startTime: NOW - 1_500_000, endTime: NOW - 600_000 })];
    // Started after last match ended, so a0-a3 have sat one out and aren't going straight back on.
    const court = makeTestMatch({ id: 'c1', players: onCourt, status: MatchStatus.PLAYING, startTime: NOW - 500_000 });

    const match = pickOne(input({ players: [...last, ...newcomers, ...onCourt], history, activeMatches: [court] }));
    // a0 and three newcomers: nobody from last match's court.
    expect(idsOf(match).filter((id) => id.startsWith('a'))).toEqual(['a0']);
  });

  it('skips a group the admin turned down with 換一組', () => {
    const players = roster(6);
    const first = pickOne(input({ players }));
    const second = pickOne(input({ players, vetoed: new Set([groupKey(idsOf(first))]) }));
    expect(idsOf(second)).not.toEqual(idsOf(first));
  });

  it('fills two free courts with two different groups at once', () => {
    const picks = pickGroups(input({ players: roster(10) }), 2);
    expect(picks).toHaveLength(2);
    const [g1, g2] = picks.map((pick) => idsOf(pick.match));
    expect(g1.some((id) => g2.includes(id))).toBe(false);
  });

  it('puts anyone kept waiting too long at the front, even if they have played more', () => {
    const players = roster(12).map((p) =>
      p.id === 'p11'
        ? { ...p, matchesPlayed: 3, fairShare: 1, lastMatchEndTime: NOW - 40 * 60_000 }
        : { ...p, matchesPlayed: 1, fairShare: 1, lastMatchEndTime: NOW - 5 * 60_000 },
    );
    expect(idsOf(pickOne(input({ players })))).toContain('p11');
  });

  it("gives each player in Mixed mode the kind of match they've had less of", () => {
    const players = [1700, 1600, 1100, 1000].map((mmr, i) => makeTestPlayer({ id: `p${i}`, mmr }));
    const similarBefore = Array.from({ length: 2 }, (_, i) =>
      makeTestMatch({ id: `h${i}`, players, mode: MatchMode.SIMILAR, startTime: NOW - 2_000_000 + i, endTime: NOW - 1_900_000 + i }),
    );
    expect(pickOne(input({ players, history: similarBefore, mode: MatchMode.MIXED })).mode).toBe(MatchMode.BALANCED);
  });

  it('keeps the group the lobby was already showing unless something is clearly better', () => {
    const players = roster(5);
    const shown = groupKey(['p0', 'p1', 'p2', 'p4']);
    const fresh = pickOne(input({ players }));
    const stable = pickOne(input({ players, stableKeys: new Set([shown]) }));

    expect(groupKey(idsOf(fresh))).not.toBe(shown);
    expect(groupKey(idsOf(stable))).toBe(shown);
  });
});
