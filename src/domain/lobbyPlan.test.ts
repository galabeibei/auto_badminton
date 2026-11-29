import { describe, expect, it } from 'vitest';
import { averageMatchMinutes, estimateCourtFreeTimes, getCourtsideStatuses, planLobby } from './lobbyPlan';
import type { LobbyPlanInput } from './lobbyPlan';
import { getMatchPlayers } from './matchPlayers';
import { makeTestMatch, makeTestPlayer } from './testHelpers';
import { MatchMode, MatchStatus, RestPreference } from './types';
import type { Match, Player } from './types';

const NOW = 10_000_000;
const MINUTE = 60_000;

const roster = (count: number) => Array.from({ length: count }, (_, i) => makeTestPlayer({ id: `p${i}`, mmr: 1200 }));
const idsOf = (match: Match) => getMatchPlayers(match).map((p) => p.id).sort();

const input = (overrides: Partial<LobbyPlanInput> & { players: Player[] }): LobbyPlanInput => ({
  activeMatches: [],
  queue: [],
  history: [],
  mode: MatchMode.SIMILAR,
  restPreference: RestPreference.BALANCED,
  now: NOW,
  sessionStartTime: NOW,
  courtCount: 2,
  ...overrides,
});

describe('planLobby', () => {
  it('sends a locked group on first, then fills the other free court with a suggestion', () => {
    const players = roster(12);
    const locked = makeTestMatch({ id: 'locked', players: players.slice(8, 12), isManual: true });

    const plan = planLobby(input({ players, queue: [locked] }));

    expect(plan.now.map((g) => g.source)).toEqual(['locked', 'suggested']);
    expect(plan.now[0].match.id).toBe('locked');
    expect(idsOf(plan.now[1].match).some((id) => idsOf(locked).includes(id))).toBe(false);
  });

  it('lets a suggestion go first while a locked group waits for someone still on court', () => {
    const players = roster(12);
    const onCourt = makeTestMatch({ id: 'c1', players: players.slice(0, 4), status: MatchStatus.PLAYING, startTime: NOW - 5 * MINUTE });
    const locked = makeTestMatch({ id: 'locked', players: [players[0], players[4], players[5], players[6]], isManual: true });

    const plan = planLobby(input({ players, activeMatches: [onCourt], queue: [locked] }));

    expect(plan.now.map((g) => g.source)).toEqual(['suggested']);
    expect(plan.upcoming[0].match.id).toBe('locked');
    expect(plan.upcoming[0].waitingOn.map((p) => p.id)).toEqual(['p0']);
    expect(plan.upcoming[0].eta).toBeGreaterThanOrEqual(NOW + 10 * MINUTE);
  });

  it('previews what follows while every court is busy, with start times in order', () => {
    const players = roster(16);
    const courts = [
      makeTestMatch({ id: 'c1', players: players.slice(0, 4), status: MatchStatus.PLAYING, startTime: NOW - 10 * MINUTE }),
      makeTestMatch({ id: 'c2', players: players.slice(4, 8), status: MatchStatus.PLAYING, startTime: NOW - 2 * MINUTE }),
    ];

    const plan = planLobby(input({ players, activeMatches: courts }));

    expect(plan.now).toEqual([]);
    expect(plan.upcoming).toHaveLength(2);
    expect(plan.upcoming[0].eta).toBe(NOW + 5 * MINUTE);
    expect(plan.upcoming[1].eta).toBe(NOW + 13 * MINUTE);
    plan.upcoming.forEach((g) => expect(idsOf(g.match).every((id) => Number(id.slice(1)) >= 8)).toBe(true));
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

  it('expects free courts now and busy ones an average match after they started', () => {
    const players = roster(4);
    const busy = makeTestMatch({ id: 'c', players, startTime: NOW - 4 * MINUTE });
    expect(estimateCourtFreeTimes([busy], 2, NOW, 15)).toEqual([NOW, NOW + 11 * MINUTE]);
  });
});

describe('getCourtsideStatuses', () => {
  it('lists everyone courtside, soonest on first, with what the plan says about them', () => {
    const players = roster(10).map((p, i) => ({ ...p, fairShare: i === 9 ? 1 : 0 }));
    const onCourt = makeTestMatch({ id: 'c1', players: players.slice(0, 4), status: MatchStatus.PLAYING, startTime: NOW - MINUTE });
    const state = { players, activeMatches: [onCourt], queue: [] as Match[], history: [] as Match[] };
    const plan = planLobby(input({ ...state, courtCount: 2 }));

    const statuses = getCourtsideStatuses(plan, state.players, state.activeMatches, state.history, state.queue);

    expect(statuses.map((s) => s.player.id)).not.toContain('p0');
    expect(statuses).toHaveLength(6);
    expect(statuses.slice(0, 4).every((s) => s.eta === NOW)).toBe(true);
    expect(statuses.find((s) => s.player.id === 'p9')?.owed).toBe(1);
    expect(statuses.slice(4).every((s) => s.eta === null)).toBe(true);
  });
});
