import { describe, expect, it } from 'vitest';
import { appReducer } from './appReducer';
import { initialAppState, Stage } from './appState';
import { MatchMode, RestPreference } from '../domain';
import { makeTestMatch, makeTestPlayer } from '../domain/testHelpers';
import type { AppState } from './appState';

const four = (prefix = 'p') => Array.from({ length: 4 }, (_, i) => makeTestPlayer({ id: `${prefix}${i}` }));

describe('appReducer', () => {
  it('STAGE_CHANGED moves between wizard screens', () => {
    const next = appReducer(initialAppState, { type: 'STAGE_CHANGED', stage: Stage.COURTS });
    expect(next.stage).toBe(Stage.COURTS);
  });

  it('COURT_COUNT_CHANGED / MODE_CHANGED / REST_PREFERENCE_CHANGED update their own field only', () => {
    let state = appReducer(initialAppState, { type: 'COURT_COUNT_CHANGED', count: 4 });
    state = appReducer(state, { type: 'MODE_CHANGED', mode: MatchMode.BALANCED });
    state = appReducer(state, { type: 'REST_PREFERENCE_CHANGED', preference: RestPreference.MIX });

    expect(state.courtCount).toBe(4);
    expect(state.mode).toBe(MatchMode.BALANCED);
    expect(state.restPreference).toBe(RestPreference.MIX);
  });

  it('defaults to the balanced rest preference', () => {
    expect(initialAppState.restPreference).toBe(RestPreference.BALANCED);
  });

  it('GAME_STARTED locks the game, stamps sessionStartTime, and jumps to the Run stage', () => {
    const next = appReducer(initialAppState, { type: 'GAME_STARTED', now: 42 });
    expect(next.hasGameStarted).toBe(true);
    expect(next.sessionStartTime).toBe(42);
    expect(next.stage).toBe(Stage.RUN);
  });

  it('GAME_STARTED can be dispatched again after returning from "adjust roster" and resets the clock', () => {
    const started = appReducer(initialAppState, { type: 'GAME_STARTED', now: 1 });
    const backToList = appReducer(started, { type: 'STAGE_CHANGED', stage: Stage.PLAYER_LIST });
    const startedAgain = appReducer(backToList, { type: 'GAME_STARTED', now: 2 });

    expect(startedAgain.sessionStartTime).toBe(2);
    expect(startedAgain.stage).toBe(Stage.RUN);
  });

  it('GAME_FINISHED moves to Stats without touching any match data', () => {
    const withHistory: AppState = { ...initialAppState, history: [makeTestMatch({ id: 'm1', players: four() })] };
    const next = appReducer(withHistory, { type: 'GAME_FINISHED' });
    expect(next.stage).toBe(Stage.STATS);
    expect(next.history).toBe(withHistory.history);
  });

  it('GAME_RESET wipes everything back to a fresh initial state', () => {
    const dirty: AppState = { ...initialAppState, courtCount: 9, players: [makeTestPlayer({ id: 'a' })], stage: Stage.STATS };
    expect(appReducer(dirty, { type: 'GAME_RESET' })).toEqual(initialAppState);
  });

  it('STATE_RESTORED replaces state wholesale (persistence hydration)', () => {
    const restored: AppState = { ...initialAppState, courtCount: 6 };
    expect(appReducer(initialAppState, { type: 'STATE_RESTORED', state: restored })).toEqual(restored);
  });

  describe('roster editing', () => {
    it('PLAYERS_ADDED appends to the existing roster', () => {
      const state = { ...initialAppState, players: [makeTestPlayer({ id: 'p1' })] };
      const next = appReducer(state, { type: 'PLAYERS_ADDED', players: [makeTestPlayer({ id: 'p2' })] });
      expect(next.players.map((p) => p.id)).toEqual(['p1', 'p2']);
    });

    it('PLAYER_REMOVED drops exactly the targeted player and frees their fixed partner', () => {
      const state = {
        ...initialAppState,
        players: [makeTestPlayer({ id: 'p1', partnerId: 'p2' }), makeTestPlayer({ id: 'p2', partnerId: 'p1' })],
      };
      const next = appReducer(state, { type: 'PLAYER_REMOVED', playerId: 'p1' });
      expect(next.players.map((p) => p.id)).toEqual(['p2']);
      expect(next.players[0].partnerId).toBeUndefined();
    });

    it('PLAYER_ACTIVE_TOGGLED flips isActive only for the targeted player', () => {
      const state = { ...initialAppState, players: [makeTestPlayer({ id: 'p1' }), makeTestPlayer({ id: 'p2' })] };
      const next = appReducer(state, { type: 'PLAYER_ACTIVE_TOGGLED', playerId: 'p1' });
      expect(next.players.find((p) => p.id === 'p1')?.isActive).toBe(false);
      expect(next.players.find((p) => p.id === 'p2')?.isActive).toBe(true);
    });

    it('drops a locked group as soon as one of its players rests or is removed', () => {
      const players = [...four('a'), ...four('b')];
      const locked = [
        makeTestMatch({ id: 'la', players: players.slice(0, 4), isManual: true }),
        makeTestMatch({ id: 'lb', players: players.slice(4, 8), isManual: true }),
      ];
      const state = { ...initialAppState, players, queue: locked };

      expect(appReducer(state, { type: 'PLAYER_ACTIVE_TOGGLED', playerId: 'a0' }).queue.map((m) => m.id)).toEqual(['lb']);
      expect(appReducer(state, { type: 'PLAYER_REMOVED', playerId: 'b3' }).queue.map((m) => m.id)).toEqual(['la']);
    });

    it('PARTNER_SET pairs two players both ways and refreshes copies in queued and live matches', () => {
      const players = four();
      const state: AppState = {
        ...initialAppState,
        players,
        queue: [makeTestMatch({ id: 'q', players, isManual: true })],
      };

      const next = appReducer(state, { type: 'PARTNER_SET', playerId: 'p0', partnerId: 'p1' });

      expect(next.players.find((p) => p.id === 'p0')?.partnerId).toBe('p1');
      expect(next.players.find((p) => p.id === 'p1')?.partnerId).toBe('p0');
      expect(next.queue[0].team1.players[0].partnerId).toBe('p1');
    });
  });

  describe('hand-corrected ratings', () => {
    const started = (overrides: Partial<AppState> = {}): AppState => ({
      ...initialAppState,
      hasGameStarted: true,
      players: [makeTestPlayer({ id: 'p1', mmr: 1000, initialMmr: 1000 }), makeTestPlayer({ id: 'p2' })],
      ...overrides,
    });

    it('PLAYER_MMR_CHANGED writes the new rating for the targeted player only', () => {
      const next = appReducer(started(), { type: 'PLAYER_MMR_CHANGED', playerId: 'p1', mmr: 1350 });
      expect(next.players.find((p) => p.id === 'p1')?.mmr).toBe(1350);
      expect(next.players.find((p) => p.id === 'p2')?.mmr).toBe(1000);
    });

    it('PLAYER_MMR_CHANGED shifts initialMmr too, so the final stats still show only what was won on court', () => {
      const state = started({ players: [makeTestPlayer({ id: 'p1', mmr: 1030, initialMmr: 1000 })] });
      const p1 = appReducer(state, { type: 'PLAYER_MMR_CHANGED', playerId: 'p1', mmr: 1350 }).players[0];
      expect(p1.mmr - p1.initialMmr).toBe(30);
    });

    it('PLAYER_MMR_CHANGED refreshes the stale player copies inside queued and live matches', () => {
      const p1 = makeTestPlayer({ id: 'p1', mmr: 1000 });
      const others = [makeTestPlayer({ id: 'p2' }), makeTestPlayer({ id: 'p3' }), makeTestPlayer({ id: 'p4' })];
      const state = started({
        players: [p1, ...others],
        queue: [makeTestMatch({ id: 'q1', players: [p1, ...others] })],
        activeMatches: [makeTestMatch({ id: 'a1', players: [p1, ...others], courtId: 1 })],
      });

      const next = appReducer(state, { type: 'PLAYER_MMR_CHANGED', playerId: 'p1', mmr: 1400 });

      expect(next.queue[0].team1.players[0].mmr).toBe(1400);
      expect(next.activeMatches[0].team1.players[0].mmr).toBe(1400);
    });

    it('PLAYER_MMR_CHANGED is a no-op for an unchanged rating or an unknown player', () => {
      const state = started();
      expect(appReducer(state, { type: 'PLAYER_MMR_CHANGED', playerId: 'p1', mmr: 1000 })).toBe(state);
      expect(appReducer(state, { type: 'PLAYER_MMR_CHANGED', playerId: 'nobody', mmr: 1500 })).toBe(state);
    });
  });

  describe('match lifecycle', () => {
    const players = four();
    const lockedMatch = makeTestMatch({ id: 'm1', players, isManual: true });

    it('MATCH_STARTED puts a match on court with the next number and updates players', () => {
      const state = { ...initialAppState, queue: [lockedMatch], players, matchCounter: 4 };
      const updatedPlayers = players.map((p) => ({ ...p, totalWaitTime: 123 }));
      const startedMatch = { ...lockedMatch, startTime: 1000, courtId: 1 };

      const next = appReducer(state, { type: 'MATCH_STARTED', match: startedMatch, updatedPlayers });

      expect(next.queue).toEqual([]);
      expect(next.activeMatches).toEqual([{ ...startedMatch, seq: 5 }]);
      expect(next.matchCounter).toBe(5);
      expect(next.players).toBe(updatedPlayers);
    });

    it('MATCH_STARTED takes a suggestion that never sat in the queue straight to court', () => {
      const suggestion = makeTestMatch({ id: 'suggested:x', players, isManual: false, startTime: 1000, courtId: 2 });
      const state = { ...initialAppState, players, queue: [lockedMatch] };

      const next = appReducer(state, { type: 'MATCH_STARTED', match: suggestion, updatedPlayers: players });

      expect(next.queue).toEqual([lockedMatch]);
      expect(next.activeMatches.map((m) => m.id)).toEqual(['suggested:x']);
    });

    it('MATCH_FINISHED moves a match from active to history and updates players', () => {
      const activeMatch = { ...lockedMatch, startTime: 1000, courtId: 1, seq: 1 };
      const state = { ...initialAppState, activeMatches: [activeMatch], players };
      const finishedMatch = { ...activeMatch, endTime: 2000 };
      const updatedPlayers = players.map((p) => ({ ...p, matchesPlayed: 1 }));

      const next = appReducer(state, { type: 'MATCH_FINISHED', finishedMatch, updatedPlayers });

      expect(next.activeMatches).toEqual([]);
      expect(next.history).toEqual([finishedMatch]);
      expect(next.players).toBe(updatedPlayers);
    });

    it("MATCH_FINISHED refreshes a shared player's stale data (e.g. MMR) in locked groups", () => {
      const p2 = makeTestPlayer({ id: 'p2', mmr: 1800 });
      const activeMatch = makeTestMatch({ id: 'active', players: [p2, ...four('x').slice(0, 3)], startTime: 1000, courtId: 1 });
      const locked = makeTestMatch({ id: 'locked', players: [p2, ...four('y').slice(0, 3)], isManual: true });
      const state = { ...initialAppState, activeMatches: [activeMatch], queue: [locked], players: [p2] };

      const next = appReducer(state, {
        type: 'MATCH_FINISHED',
        finishedMatch: { ...activeMatch, endTime: 2000 },
        updatedPlayers: [{ ...p2, mmr: 1850 }],
      });

      expect(next.queue[0].team1.players.find((p) => p.id === 'p2')?.mmr).toBe(1850);
    });

    it('MATCH_RETURNED_TO_QUEUE moves a match from court to the front of the locked groups', () => {
      const activeMatch = { ...lockedMatch, startTime: 1000, courtId: 1 };
      const other = makeTestMatch({ id: 'other', players: four('o'), isManual: true });
      const state = { ...initialAppState, activeMatches: [activeMatch], queue: [other], players };
      const returned = { ...lockedMatch, courtId: undefined, startTime: undefined };
      const refunded = players.map((p) => ({ ...p, totalWaitTime: 0 }));

      const next = appReducer(state, { type: 'MATCH_RETURNED_TO_QUEUE', match: returned, updatedPlayers: refunded });

      expect(next.activeMatches).toEqual([]);
      expect(next.queue.map((m) => m.id)).toEqual(['m1', 'other']);
      expect(next.players).toBe(refunded);
    });

    it('QUEUE_UPDATED replaces the locked groups wholesale', () => {
      const queue = [makeTestMatch({ id: 'new', players, isManual: true })];
      expect(appReducer(initialAppState, { type: 'QUEUE_UPDATED', queue }).queue).toBe(queue);
    });
  });
});
