import { describe, expect, it } from 'vitest';
import { makeTestMatch, makeTestPlayer } from '../domain/testHelpers';
import { initialAppState, Stage } from './appState';
import type { AppState } from './appState';
import { createUndoableState, undoableReducer } from './undoHistory';

const players = Array.from({ length: 4 }, (_, i) => makeTestPlayer({ id: `p${i}` }));
const lobby: AppState = { ...initialAppState, stage: Stage.RUN, hasGameStarted: true, players };
const match = makeTestMatch({ id: 'm', players, isManual: true });

describe('undo history', () => {
  it('takes back the last lobby action and labels it', () => {
    let history = createUndoableState(lobby);
    history = undoableReducer(history, {
      type: 'MATCH_STARTED',
      match: { ...match, courtId: 2, startTime: 1 },
      updatedPlayers: players,
    });

    expect(history.past[0].label).toBe('場地 2 上場');
    history = undoableReducer(history, { type: 'UNDO' });
    expect(history.present).toBe(lobby);
    expect(history.past).toEqual([]);
  });

  it('puts a scored match back on its court with the ratings it had', () => {
    const onCourt: AppState = { ...lobby, activeMatches: [{ ...match, courtId: 1, startTime: 1, seq: 1 }] };
    let history = createUndoableState(onCourt);
    history = undoableReducer(history, {
      type: 'MATCH_FINISHED',
      finishedMatch: { ...match, courtId: 1, endTime: 2 },
      updatedPlayers: players.map((p) => ({ ...p, mmr: p.mmr + 16, matchesPlayed: 1 })),
    });

    history = undoableReducer(history, { type: 'UNDO' });

    expect(history.present.activeMatches).toHaveLength(1);
    expect(history.present.history).toEqual([]);
    expect(history.present.players).toBe(players);
  });

  it('steps back one action at a time', () => {
    let history = createUndoableState(lobby);
    history = undoableReducer(history, { type: 'QUEUE_UPDATED', queue: [match] });
    history = undoableReducer(history, { type: 'QUEUE_UPDATED', queue: [] });

    history = undoableReducer(history, { type: 'UNDO' });
    expect(history.present.queue).toEqual([match]);
    history = undoableReducer(history, { type: 'UNDO' });
    expect(history.present.queue).toEqual([]);
    expect(history.past).toEqual([]);
  });

  it('forgets the history once something outside the lobby changes the state', () => {
    let history = createUndoableState(lobby);
    history = undoableReducer(history, { type: 'QUEUE_UPDATED', queue: [match] });
    history = undoableReducer(history, { type: 'STAGE_CHANGED', stage: Stage.PLAYER_LIST });

    expect(history.past).toEqual([]);
  });

  it('does nothing when there is nothing to undo', () => {
    const history = createUndoableState(lobby);
    expect(undoableReducer(history, { type: 'UNDO' })).toBe(history);
  });
});
