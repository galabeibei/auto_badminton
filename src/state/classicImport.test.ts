import { beforeEach, describe, expect, it } from 'vitest';
import { gamesOwed, MatchMode, MatchStatus } from '../domain';
import { CLASSIC_STORAGE_KEY, convertClassicSave, readClassicSave } from './classicImport';
import { Stage } from './appState';

const classicPlayer = (id: string, matchesPlayed: number) => ({
  id,
  name: id.toUpperCase(),
  gender: '男',
  mmr: 1300,
  initialMmr: 1200,
  matchesPlayed,
  wins: 0,
  losses: 0,
  totalPoints: 0,
  totalMinutes: 0,
  totalWaitTime: 0,
  maxWaitTime: 0,
  lastMatchEndTime: 0,
  partners: {},
  opponents: {},
  isActive: true,
});

const classicMatch = (id: string, ids: string[], extra: Record<string, unknown> = {}) => ({
  id,
  team1: { players: ids.slice(0, 2).map((p) => classicPlayer(p, 1)) },
  team2: { players: ids.slice(2, 4).map((p) => classicPlayer(p, 1)) },
  status: MatchStatus.FINISHED,
  modeLabel: 'A. 相近 (Auto)',
  mode: MatchMode.SIMILAR,
  sessionId: 3,
  ...extra,
});

const saveClassic = (state: Record<string, unknown>) =>
  window.localStorage.setItem(CLASSIC_STORAGE_KEY, JSON.stringify({ version: 2, savedAt: 42, state }));

describe('classic import', () => {
  beforeEach(() => window.localStorage.clear());

  it('finds nothing when the classic edition has no saved game with players', () => {
    expect(readClassicSave()).toBeNull();
    saveClassic({ players: [] });
    expect(readClassicSave()).toBeNull();
    window.localStorage.setItem(CLASSIC_STORAGE_KEY, 'not json');
    expect(readClassicSave()).toBeNull();
  });

  it("carries over the roster, tonight's finished matches and live courts", () => {
    saveClassic({
      stage: 5,
      courtCount: 3,
      mode: MatchMode.BALANCED,
      hasGameStarted: true,
      sessionStartTime: 1000,
      players: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id, i) => classicPlayer(id, i < 4 ? 2 : 1)),
      queue: [classicMatch('queued', ['e', 'f', 'g', 'h'])],
      activeMatches: [classicMatch('live', ['e', 'f', 'g', 'h'], { status: MatchStatus.PLAYING, courtId: 1, startTime: 5000 })],
      history: [classicMatch('h1', ['a', 'b', 'c', 'd']), classicMatch('h2', ['a', 'b', 'c', 'd'])],
    });

    const save = readClassicSave();
    expect(save?.savedAt).toBe(42);
    const state = convertClassicSave(save!);

    expect(state.stage).toBe(Stage.PLAYER_LIST);
    expect(state.courtCount).toBe(3);
    expect(state.mode).toBe(MatchMode.BALANCED);
    expect(state.hasGameStarted).toBe(true);
    expect(state.players).toHaveLength(8);
    expect(state.history.map((m) => m.seq)).toEqual([1, 2]);
    expect(state.activeMatches.map((m) => [m.id, m.seq, m.courtId])).toEqual([['live', 3, 1]]);
    expect(state.matchCounter).toBe(3);
    expect(state.queue).toEqual([]);
    expect(state.history[0]).not.toHaveProperty('sessionId');
  });

  it('levels entitlement so whoever has played less is owed the difference', () => {
    saveClassic({
      players: [classicPlayer('a', 3), classicPlayer('b', 1), classicPlayer('c', 2), classicPlayer('d', 2)],
      activeMatches: [],
      history: [],
    });
    const state = convertClassicSave(readClassicSave()!);
    const owed = state.players.map((p) => gamesOwed(p, new Set()));
    expect(owed).toEqual([-1, 1, 0, 0]);
  });

  it("never changes the classic edition's save", () => {
    saveClassic({ players: [classicPlayer('a', 0)] });
    const before = window.localStorage.getItem(CLASSIC_STORAGE_KEY);
    convertClassicSave(readClassicSave()!);
    expect(window.localStorage.getItem(CLASSIC_STORAGE_KEY)).toBe(before);
  });
});
