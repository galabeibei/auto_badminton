import { describe, expect, it } from 'vitest';
import {
  averageMatchMinutes,
  getCourtsideStatuses,
  moveFixedGroup,
  planLobby,
  plannedSequence,
  previewGroupCount,
} from './lobbyPlan';
import type { LobbyPlanInput } from './lobbyPlan';
import { getMatchPlayers } from './matchPlayers';
import { lockSuggestion } from './pairing';
import { makeTestMatch, makeTestPlayer } from './testHelpers';
import { MatchMode, MatchStatus, RestPreference } from './types';
import type { Match, Player } from './types';

const NOW = 10_000_000;
const MINUTE = 60_000;

const roster = (count: number) => Array.from({ length: count }, (_, i) => makeTestPlayer({ id: `p${i}`, mmr: 1200 }));
const idsOf = (match: Match) => getMatchPlayers(match).map((p) => p.id).sort();
const numbersOf = (match: Match) => getMatchPlayers(match).map((p) => Number(p.id.slice(1)));

/** A match on court `courtId` that started `minutesAgo` minutes ago. */
const playing = (courtId: number, players: Player[], minutesAgo: number) =>
  makeTestMatch({
    id: `court${courtId}`,
    players,
    status: MatchStatus.PLAYING,
    courtId,
    startTime: NOW - minutesAgo * MINUTE,
  });

const input = (overrides: Partial<LobbyPlanInput> & { players: Player[] }): LobbyPlanInput => ({
  activeMatches: [],
  queue: [],
  history: [],
  mode: MatchMode.SIMILAR,
  restPreference: RestPreference.BALANCED,
  now: NOW,
  sessionStartTime: NOW,
  courtCount: 2,
  matchCounter: 0,
  ...overrides,
});

describe('planLobby', () => {
  it('sends a fixed group on first, then fills the other free court with a suggestion', () => {
    const players = roster(12);
    const fixed = makeTestMatch({ id: 'fixed', players: players.slice(8, 12), isManual: true });

    const plan = planLobby(input({ players, queue: [fixed] }));

    expect(plan.now.map((g) => g.source)).toEqual(['locked', 'suggested']);
    expect(plan.now[0].match.id).toBe('fixed');
    expect(idsOf(plan.now[1].match).some((id) => idsOf(fixed).includes(id))).toBe(false);
  });

  it('gives every free court a group, even when that is more than it would preview', () => {
    const plan = planLobby(input({ players: roster(16), courtCount: 4 }));
    expect(plan.now).toHaveLength(4);
    expect(plan.upcoming).toEqual([]);
  });

  describe('looking ahead', () => {
    it('previews who goes on as each court is expected to finish, including players still on court', () => {
      const players = roster(10);
      const courts = [playing(1, players.slice(0, 4), 10), playing(2, players.slice(4, 8), 2)];

      const plan = planLobby(input({ players, activeMatches: courts, matchCounter: 2 }));

      expect(plan.now).toEqual([]);
      const [first, second] = plan.upcoming;
      expect(plan.upcoming).toHaveLength(2);

      // Court 1 started first, so it is expected to free up first: the two
      // people courtside go on with two of the four coming off it.
      expect(first).toMatchObject({ source: 'suggested', turn: 3, courtId: 1, eta: NOW + 5 * MINUTE });
      expect(idsOf(first.match)).toEqual(expect.arrayContaining(['p8', 'p9']));
      expect(numbersOf(first.match).filter((n) => n <= 3)).toHaveLength(2);
      expect(first.waitingOn.map((p) => p.id).sort()).toEqual(idsOf(first.match).filter((id) => id < 'p8'));

      // Then court 2: the other two from court 1, rested by then, with two from court 2.
      expect(second).toMatchObject({ source: 'suggested', turn: 4, courtId: 2, eta: NOW + 13 * MINUTE });
      expect(numbersOf(second.match).filter((n) => n <= 3)).toHaveLength(2);
      expect(numbersOf(second.match).filter((n) => n >= 4 && n <= 7)).toHaveLength(2);
      expect(idsOf(second.match).some((id) => idsOf(first.match).includes(id))).toBe(false);
      expect(second.waitingOn).toHaveLength(4);
    });

    it('prefers people who are courtside over anyone who would be going straight back on', () => {
      const players = roster(16);
      const courts = [playing(1, players.slice(0, 4), 10), playing(2, players.slice(4, 8), 2)];

      const plan = planLobby(input({ players, activeMatches: courts }));

      expect(plan.upcoming).toHaveLength(2);
      expect(plan.upcoming.map((g) => g.eta)).toEqual([NOW + 5 * MINUTE, NOW + 13 * MINUTE]);
      plan.upcoming.forEach((g) => {
        expect(numbersOf(g.match).every((n) => n >= 8)).toBe(true);
        expect(g.waitingOn).toEqual([]);
      });
    });

    it('shows one group per court, three at most', () => {
      const busy = (courtCount: number) => {
        const players = roster(courtCount * 4 + 12);
        const activeMatches = Array.from({ length: courtCount }, (_, i) =>
          playing(i + 1, players.slice(i * 4, i * 4 + 4), 10 - i),
        );
        return plannedSequence(planLobby(input({ players, activeMatches, courtCount }))).length;
      };

      expect([busy(1), busy(2), busy(3), busy(4)]).toEqual([1, 2, 3, 3]);
      expect([1, 2, 3, 4, 9].map(previewGroupCount)).toEqual([1, 2, 3, 3, 3]);
    });

    it('counts a group that can start now towards what it shows', () => {
      const players = roster(14);
      const plan = planLobby(input({ players, activeMatches: [playing(1, players.slice(0, 4), 3)] }));

      expect(plan.now).toHaveLength(1);
      expect(plan.upcoming).toHaveLength(1);
      expect(plan.upcoming[0]).toMatchObject({ turn: 2, courtId: 1, eta: NOW + 12 * MINUTE });
    });

    it('expects courts to finish in the order they started, even once both are overdue', () => {
      const players = roster(10);
      const courts = [playing(1, players.slice(0, 4), 22), playing(2, players.slice(4, 8), 30)];

      const [first] = planLobby(input({ players, activeMatches: courts })).upcoming;

      expect(first.courtId).toBe(2);
      expect(numbersOf(first.match).filter((n) => n >= 4 && n <= 7)).toHaveLength(2);
    });

    it("doesn't count someone as rested because another match started the moment theirs is expected to end", () => {
      // Court 1 is overdue, so it is expected to finish "now" - the very
      // instant court 2's match started. Its four are owed the most games, but
      // they would be going straight back on, and four rested people are waiting.
      const overdue = roster(4).map((p) => ({ ...p, fairShare: 3 }));
      const justStarted = Array.from({ length: 4 }, (_, i) => makeTestPlayer({ id: `b${i}`, mmr: 1200, fairShare: 1 }));
      const rested = Array.from({ length: 4 }, (_, i) =>
        makeTestPlayer({ id: `r${i}`, mmr: 1200, fairShare: 1, matchesPlayed: 1, lastMatchEndTime: NOW - 30 * MINUTE }),
      );
      const courts = [playing(1, overdue, 20), playing(2, justStarted, 0)];

      const [first] = planLobby(
        input({ players: [...overdue, ...justStarted, ...rested], activeMatches: courts, restPreference: RestPreference.REST }),
      ).upcoming;

      expect(idsOf(first.match)).toEqual(['r0', 'r1', 'r2', 'r3']);
      expect(first.eta).toBeGreaterThan(NOW);
    });

    it('shows a preview with the roster as it is now, under an id that names its place and line-up', () => {
      const players = roster(10);
      const courts = [playing(1, players.slice(0, 4), 10), playing(2, players.slice(4, 8), 2)];

      const [first] = planLobby(input({ players, activeMatches: courts, matchCounter: 6 })).upcoming;

      expect(first.match.turn).toBe(7);
      expect(first.match.id).toBe(`suggested:7:${getMatchPlayers(first.match).map((p) => p.id).join('|')}`);
      // Not the predicted future copies, in which the two coming off court 1 have already played.
      getMatchPlayers(first.match).forEach((p) => expect(p).toBe(players.find((x) => x.id === p.id)));
    });

    it('tells apart two previews of the same four', () => {
      const players = roster(4);
      const plan = planLobby(
        input({ players, activeMatches: [playing(1, players, 5)], courtCount: 1, previewGroups: 2 }),
      );

      expect(plan.upcoming.map((g) => idsOf(g.match))).toEqual([idsOf(plan.upcoming[0].match), idsOf(plan.upcoming[0].match)]);
      expect(plan.upcoming[0].match.id).not.toBe(plan.upcoming[1].match.id);
    });

    it('plans only what can start now when asked for no previews', () => {
      const players = roster(14);
      const allBusy = [playing(1, players.slice(0, 4), 10), playing(2, players.slice(4, 8), 2)];

      expect(plannedSequence(planLobby(input({ players, activeMatches: allBusy, previewGroups: 0 })))).toEqual([]);

      const oneFree = planLobby(input({ players, activeMatches: allBusy.slice(0, 1), previewGroups: 0 }));
      expect(oneFree.now).toHaveLength(1);
      expect(oneFree.upcoming).toEqual([]);
    });
  });

  describe('fixed groups', () => {
    // 14 players, 2 matches started so far. Court 1 has just freed up: p0-p3
    // came off it, p4-p7 are still on court 2, p8-p13 have been waiting.
    const players = roster(14).map((p, i) =>
      i <= 3 ? { ...p, matchesPlayed: 1, fairShare: 0.5, lastMatchEndTime: NOW } : { ...p, fairShare: 0.5 },
    );
    const court2 = playing(2, players.slice(4, 8), 8);
    const lobby = (queue: Match[]) =>
      planLobby(
        input({
          players,
          activeMatches: [court2],
          history: [makeTestMatch({ id: 'h1', players: players.slice(0, 4), startTime: NOW - 16 * MINUTE, endTime: NOW })],
          matchCounter: 2,
          queue,
        }),
      );
    const fixed = (turn?: number) =>
      makeTestMatch({ id: 'fixed', players: [players[8], players[9], players[0], players[1]], isManual: true, turn });

    it("keeps a fixed group in its place: it doesn't go on ahead of its turn", () => {
      const plan = lobby([fixed(4)]);

      expect(plan.now).toHaveLength(1);
      expect(plan.now[0]).toMatchObject({ source: 'suggested', turn: 3 });
      expect(idsOf(plan.now[0].match).some((id) => idsOf(fixed()).includes(id))).toBe(false);
      expect(plan.upcoming[0]).toMatchObject({ source: 'locked', turn: 4, courtId: 2, eta: NOW + 7 * MINUTE });
      expect(plan.upcoming[0].match.id).toBe('fixed');
    });

    it('sends a fixed group on once its turn has come', () => {
      const plan = lobby([fixed(3)]);
      expect(plan.now[0]).toMatchObject({ source: 'locked', turn: 3 });
      expect(plan.upcoming[0].source).toBe('suggested');
    });

    it('sends a group with no turn (手動分組) on as soon as its players and a court are free', () => {
      expect(lobby([fixed()]).now[0].match.id).toBe('fixed');
    });

    it('lets a fixed group go on early rather than leave the court empty', () => {
      const eight = players.slice(0, 8);
      const everyoneElse = makeTestMatch({ id: 'fixed', players: eight.slice(0, 4), isManual: true, turn: 9 });

      const plan = planLobby(input({ players: eight, activeMatches: [court2], matchCounter: 2, queue: [everyoneElse] }));

      expect(plan.now.map((g) => g.match.id)).toEqual(['fixed']);
    });

    it('plays others while a fixed group waits for someone who is still on court', () => {
      const waiting = makeTestMatch({ id: 'fixed', players: [players[4], players[8], players[9], players[10]], isManual: true });

      const plan = lobby([waiting]);

      expect(plan.now.map((g) => g.source)).toEqual(['suggested']);
      expect(idsOf(plan.now[0].match).some((id) => idsOf(waiting).includes(id))).toBe(false);
      expect(plan.upcoming[0].match.id).toBe('fixed');
      expect(plan.upcoming[0].waitingOn.map((p) => p.id)).toEqual(['p4']);
      expect(plan.upcoming[0].eta).toBe(NOW + 7 * MINUTE);
    });

    it('plans everyone else around a fixed group', () => {
      const plan = lobby([fixed(4)]);
      const others = plannedSequence(plan).filter((g) => g.source === 'suggested');
      others.forEach((g) => expect(idsOf(g.match).some((id) => idsOf(fixed()).includes(id))).toBe(false));
    });

    it('still lists a fixed group it did not get to', () => {
      const plan = planLobby(
        input({ players, activeMatches: [court2, playing(1, players.slice(0, 4), 1)], queue: [fixed(9)], previewGroups: 0 }),
      );
      expect(plan.now).toEqual([]);
      expect(plan.upcoming).toHaveLength(1);
      expect(plan.upcoming[0]).toMatchObject({ source: 'locked', courtId: null });
    });
  });
});

describe('moveFixedGroup', () => {
  // Both courts busy with 16 players, so the next two groups are previews.
  const players = roster(16);
  const base = input({
    players,
    activeMatches: [playing(1, players.slice(0, 4), 10), playing(2, players.slice(4, 8), 2)],
    matchCounter: 2,
  });
  const order = (queue: Match[]) =>
    plannedSequence(planLobby({ ...base, queue })).map((g) => (g.source === 'locked' ? g.match.id : 'preview'));
  const fixPreview = (index: number, id: string, queue: Match[] = []): Match => ({
    ...lockSuggestion(planLobby({ ...base, queue }).upcoming[index].match),
    id,
  });

  it('keeps a previewed group where it was shown when it is fixed', () => {
    const second = fixPreview(1, 'B');
    expect(second.turn).toBe(4);
    expect(order([second])).toEqual(['preview', 'B']);
  });

  it('moves a fixed group ahead of the preview before it', () => {
    const queue = moveFixedGroup({ ...base, queue: [fixPreview(1, 'B')] }, 'B', 'up');
    expect(queue[0].turn).toBe(3);
    expect(order(queue)).toEqual(['B', 'preview']);
  });

  it('moves a fixed group back behind the next one, showing what now goes before it', () => {
    const queue = moveFixedGroup({ ...base, queue: [fixPreview(1, 'B')] }, 'B', 'down');
    expect(order(queue)).toEqual(['preview', 'preview', 'B']);
  });

  it('swaps two fixed groups', () => {
    const first = fixPreview(0, 'A');
    const second = fixPreview(1, 'B', [first]);
    expect(order([first, second])).toEqual(['A', 'B']);

    expect(order(moveFixedGroup({ ...base, queue: [first, second] }, 'B', 'up'))).toEqual(['B', 'A']);
    expect(order(moveFixedGroup({ ...base, queue: [first, second] }, 'A', 'down'))).toEqual(['B', 'A']);
  });

  it('changes nothing for the first group, a preview, or an unknown id', () => {
    const queue = [fixPreview(0, 'A')];
    const lobby = { ...base, queue };
    expect(moveFixedGroup(lobby, 'A', 'up')).toBe(queue);
    expect(moveFixedGroup(lobby, planLobby(lobby).upcoming[1].match.id, 'up')).toBe(queue);
    expect(moveFixedGroup(lobby, 'nobody', 'down')).toBe(queue);
  });

  it('changes nothing when the group is only behind because its players are still on court', () => {
    // Needs p4, who is on court 2 - expected to finish last.
    const waiting = makeTestMatch({ id: 'W', players: [players[4], players[8], players[9], players[10]], isManual: true });
    const lobby = { ...base, queue: [waiting] };

    expect(order([waiting])).toEqual(['preview', 'W']);
    expect(moveFixedGroup(lobby, 'W', 'up')).toBe(lobby.queue);
  });
});

describe('match timing', () => {
  it('assumes 15 minutes until a few matches have been played', () => {
    expect(averageMatchMinutes([])).toBe(15);
  });

  it("averages tonight's recent matches", () => {
    const players = roster(4);
    const history = [10, 20, 30].map((minutes, i) =>
      makeTestMatch({ id: `h${i}`, players, startTime: i * 100 * MINUTE, endTime: i * 100 * MINUTE + minutes * MINUTE }),
    );
    expect(averageMatchMinutes(history)).toBe(20);
  });
});

describe('getCourtsideStatuses', () => {
  it('lists everyone courtside, soonest on first, with what the plan says about them', () => {
    const players = roster(10).map((p, i) => ({ ...p, fairShare: i === 9 ? 1 : 0 }));
    const onCourt = playing(1, players.slice(0, 4), 1);
    const state = { players, activeMatches: [onCourt], queue: [] as Match[], history: [] as Match[] };
    const plan = planLobby(input({ ...state, courtCount: 2 }));

    const statuses = getCourtsideStatuses(plan, state.players, state.activeMatches, state.history, state.queue);

    expect(statuses.map((s) => s.player.id)).not.toContain('p0');
    expect(statuses).toHaveLength(6);
    // Four go on the free court now (the one owed a game among them)...
    expect(statuses.slice(0, 4).every((s) => s.eta === NOW)).toBe(true);
    expect(statuses.slice(0, 4).map((s) => s.player.id)).toContain('p9');
    expect(statuses.find((s) => s.player.id === 'p9')?.owed).toBe(1);
    // ...and the other two when court 1 is expected to finish.
    expect(statuses.slice(4).every((s) => s.eta === NOW + 14 * MINUTE)).toBe(true);
  });
});
