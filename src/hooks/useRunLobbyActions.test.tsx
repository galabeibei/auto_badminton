import React from 'react';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { gamesOwed, generateTestPlayers, getMatchPlayerIds, getMatchPlayers } from '../domain';
import { AppStateProvider } from '../state/AppStateProvider';
import { ThemeProvider } from '../theme/ThemeProvider';
import { useAppState } from './useAppState';
import { useLobbyPlan } from './useLobbyPlan';
import { useRunLobbyActions } from './useRunLobbyActions';

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <ThemeProvider>
    <AppStateProvider>{children}</AppStateProvider>
  </ThemeProvider>
);

/** A lobby with 10 players and 2 free courts. */
const setUpLobby = () => {
  const rendered = renderHook(
    () => {
      const { state, dispatch, undoLabel } = useAppState();
      const { plan } = useLobbyPlan();
      const lobby = useRunLobbyActions();
      return { state, dispatch, undoLabel, plan, lobby };
    },
    { wrapper },
  );

  act(() => {
    rendered.result.current.dispatch({ type: 'PLAYERS_ADDED', players: generateTestPlayers(10, []) });
  });
  act(() => {
    rendered.result.current.dispatch({ type: 'GAME_STARTED', now: Date.now() });
  });
  return rendered;
};

describe('useRunLobbyActions', () => {
  it('suggests a group for each free court, from players who are courtside', () => {
    const { result } = setUpLobby();
    const { now } = result.current.plan;

    expect(now).toHaveLength(2);
    const [first, second] = now.map((g) => getMatchPlayerIds([g.match]));
    expect([...first].some((id) => second.has(id))).toBe(false);
  });

  it("sends a suggestion to a court and credits everyone's fair share", () => {
    const { result } = setUpLobby();
    const suggestion = result.current.plan.now[0].match;

    act(() => {
      result.current.lobby.goToCourt(suggestion);
    });

    const { state } = result.current;
    expect(state.activeMatches).toHaveLength(1);
    expect(state.activeMatches[0]).toMatchObject({ seq: 1, courtId: 1 });
    expect(state.players.every((p) => Math.abs(p.fairShare - 0.4) < 1e-9)).toBe(true);
    const onCourt = getMatchPlayerIds(state.activeMatches);
    const owed = state.players.map((p) => gamesOwed(p, onCourt));
    expect(owed.filter((o) => o < 0)).toHaveLength(4);
  });

  it('gives back the fair share and wait time when a match is pulled off court (重排)', () => {
    const { result } = setUpLobby();
    act(() => {
      result.current.lobby.goToCourt(result.current.plan.now[0].match);
    });
    const onCourt = result.current.state.activeMatches[0];

    act(() => {
      result.current.lobby.returnToQueue(onCourt);
    });

    const { state } = result.current;
    expect(state.activeMatches).toEqual([]);
    expect(state.queue[0]).toMatchObject({ isManual: true, seq: 0 });
    expect(state.players.every((p) => Math.abs(p.fairShare) < 1e-9)).toBe(true);
  });

  it('turns a suggestion into a locked group when one of its players is replaced', () => {
    const { result } = setUpLobby();
    const suggestion = result.current.plan.now[0].match;
    const outsider = result.current.state.players.find((p) => !getMatchPlayerIds([suggestion]).has(p.id))!;

    act(() => {
      result.current.lobby.replacePlayer({ matchId: suggestion.id, teamId: 'team1', index: 0, match: suggestion }, outsider.id);
    });

    const { queue } = result.current.state;
    expect(queue).toHaveLength(1);
    expect(queue[0].isManual).toBe(true);
    expect(queue[0].team1.players[0].id).toBe(outsider.id);
    expect(queue[0].id).not.toBe(suggestion.id);
  });

  it('swaps players between two suggestions by locking both', () => {
    const { result } = setUpLobby();
    const [a, b] = result.current.plan.now.map((g) => g.match);

    act(() => {
      result.current.lobby.trySwapPlayers(
        { matchId: a.id, teamId: 'team1', index: 0, match: a },
        { matchId: b.id, teamId: 'team2', index: 1, match: b },
      );
    });

    const { queue } = result.current.state;
    expect(queue).toHaveLength(2);
    expect(queue[0].team1.players[0].id).toBe(b.team2.players[1].id);
    expect(queue[1].team2.players[1].id).toBe(a.team1.players[0].id);
  });

  it('reorders locked groups', () => {
    const { result } = setUpLobby();
    const ids = result.current.state.players.map((p) => p.id);
    act(() => {
      result.current.lobby.addManualMatch(ids.slice(0, 4));
    });
    act(() => {
      result.current.lobby.addManualMatch(ids.slice(4, 8));
    });
    const [first, second] = result.current.state.queue.map((m) => m.id);

    act(() => {
      result.current.lobby.moveLocked(second, 'up');
    });

    expect(result.current.state.queue.map((m) => m.id)).toEqual([second, first]);
  });

  it('puts a scored match back on court with everyone as they were when undone', () => {
    const { result } = setUpLobby();
    act(() => {
      result.current.lobby.goToCourt(result.current.plan.now[0].match);
    });
    const before = result.current.state;
    const onCourt = before.activeMatches[0];

    act(() => {
      result.current.lobby.matchOver(onCourt, 'team1');
    });
    expect(result.current.undoLabel).toBe('場地 1 比賽結果');

    act(() => {
      result.current.lobby.undo();
    });

    expect(result.current.state.activeMatches).toEqual(before.activeMatches);
    expect(result.current.state.players).toEqual(before.players);
    expect(result.current.state.history).toEqual([]);
  });

  it('never suggests players who are in a locked group', () => {
    const { result } = setUpLobby();
    const ids = result.current.state.players.map((p) => p.id).slice(0, 4);
    act(() => {
      result.current.lobby.addManualMatch(ids);
    });

    const suggested = result.current.plan.now.filter((g) => g.source === 'suggested').flatMap((g) => getMatchPlayers(g.match));
    expect(suggested.some((p) => ids.includes(p.id))).toBe(false);
    expect(result.current.plan.now[0].source).toBe('locked');
  });
});
