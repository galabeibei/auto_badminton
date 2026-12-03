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

/**
 * A lobby with 2 free courts and `playerCount` players, all rated the same so
 * that who gets picked depends only on rest and games owed.
 */
const setUpLobby = (playerCount = 10) => {
  const rendered = renderHook(
    () => {
      const { state, dispatch, undoLabel } = useAppState();
      const { plan, planInput } = useLobbyPlan();
      const lobby = useRunLobbyActions();
      return { state, dispatch, undoLabel, plan, planInput, lobby };
    },
    { wrapper },
  );

  act(() => {
    rendered.result.current.dispatch({
      type: 'PLAYERS_ADDED',
      players: generateTestPlayers(playerCount, []).map((p) => ({ ...p, mmr: 1200, initialMmr: 1200 })),
    });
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

  it('reorders fixed groups', () => {
    const { result } = setUpLobby();
    const ids = result.current.state.players.map((p) => p.id);
    act(() => {
      result.current.lobby.addManualMatch(ids.slice(0, 4));
    });
    act(() => {
      result.current.lobby.addManualMatch(ids.slice(4, 8));
    });
    const [first, second] = result.current.plan.now.map((g) => g.match.id);

    let moved = false;
    act(() => {
      moved = result.current.lobby.moveLocked(result.current.planInput, second, 'up');
    });

    expect(moved).toBe(true);
    expect(result.current.plan.now.map((g) => g.match.id)).toEqual([second, first]);
  });

  it('says so when a move would change nothing', () => {
    const { result } = setUpLobby();
    act(() => {
      result.current.lobby.addManualMatch(result.current.state.players.slice(0, 4).map((p) => p.id));
    });
    const [first] = result.current.plan.now.map((g) => g.match.id);
    const queueBefore = result.current.state.queue;

    let moved = true;
    act(() => {
      moved = result.current.lobby.moveLocked(result.current.planInput, first, 'up');
    });

    expect(moved).toBe(false);
    expect(result.current.state.queue).toBe(queueBefore);
  });

  it('gives a started suggestion an id of its own, so the same four can play again', () => {
    const { result } = setUpLobby();
    const suggestion = result.current.plan.now[0].match;
    expect(suggestion.id.startsWith('suggested:')).toBe(true);

    act(() => {
      result.current.lobby.goToCourt(suggestion);
    });

    const [onCourt] = result.current.state.activeMatches;
    expect(onCourt.id).not.toBe(suggestion.id);
    expect(onCourt.id.startsWith('suggested:')).toBe(false);
    expect(onCourt.turn).toBeUndefined();
  });

  describe('previews', () => {
    /** 14 players with both courts busy: the next two groups are previews. */
    const setUpBusyLobby = () => {
      const rendered = setUpLobby(14);
      for (let court = 0; court < 2; court++) {
        act(() => {
          rendered.result.current.lobby.goToCourt(rendered.result.current.plan.now[0].match);
        });
      }
      return rendered;
    };
    const idsOf = (match: { team1: { players: { id: string }[] }; team2: { players: { id: string }[] } }) =>
      [...match.team1.players, ...match.team2.players].map((p) => p.id).sort();

    it('previews the next two groups while both courts are busy, counting on players who are still on court', () => {
      const { result } = setUpBusyLobby();
      const { plan, state } = result.current;
      const onCourt = getMatchPlayerIds(state.activeMatches);

      expect(plan.now).toEqual([]);
      expect(plan.upcoming.map((g) => g.source)).toEqual(['suggested', 'suggested']);
      expect(plan.upcoming.map((g) => g.turn)).toEqual([3, 4]);
      // Six are courtside: four go on first; the other two need two more, who are still playing.
      expect(idsOf(plan.upcoming[0].match).some((id) => onCourt.has(id))).toBe(false);
      expect(plan.upcoming[1].waitingOn).toHaveLength(2);
    });

    it('fixes a previewed group in the place it was shown', () => {
      const { result } = setUpBusyLobby();
      const second = result.current.plan.upcoming[1].match;

      act(() => {
        result.current.lobby.lockSuggested(second);
      });

      expect(result.current.state.queue).toHaveLength(1);
      expect(result.current.state.queue[0]).toMatchObject({ isManual: true, turn: 4 });
      const { upcoming } = result.current.plan;
      expect(upcoming.map((g) => g.source)).toEqual(['suggested', 'locked']);
      expect(idsOf(upcoming[1].match)).toEqual(idsOf(second));
    });

    it("doesn't let a fixed group jump ahead when its players come free before its turn", () => {
      const { result } = setUpBusyLobby();
      const first = result.current.plan.upcoming[0].match;
      const second = result.current.plan.upcoming[1].match;
      act(() => {
        result.current.lobby.lockSuggested(second);
      });

      // Court 1 finishes: now all four of the fixed group are free, and so is a court.
      act(() => {
        const court1 = result.current.state.activeMatches.find((m) => m.courtId === 1)!;
        result.current.lobby.matchOver(court1, 'team1');
      });

      const { now, upcoming } = result.current.plan;
      expect(now).toHaveLength(1);
      expect(now[0].source).toBe('suggested');
      expect(idsOf(now[0].match)).toEqual(idsOf(first));
      expect(upcoming[0].source).toBe('locked');
      expect(idsOf(upcoming[0].match)).toEqual(idsOf(second));

      // Once the group before it has gone on, it is next.
      act(() => {
        result.current.lobby.goToCourt(result.current.plan.now[0].match);
      });
      expect(result.current.plan.upcoming[0]).toMatchObject({ source: 'locked', turn: 4 });
    });

    it('fixes a preview where it is when one of its players is changed', () => {
      const { result } = setUpBusyLobby();
      const first = result.current.plan.upcoming[0].match;
      const outsider = result.current.state.players.find((p) => !idsOf(first).includes(p.id))!;

      act(() => {
        result.current.lobby.replacePlayer({ matchId: first.id, teamId: 'team1', index: 0, match: first }, outsider.id);
      });

      expect(result.current.state.queue[0]).toMatchObject({ isManual: true, turn: 3 });
      expect(result.current.state.queue[0].team1.players[0].id).toBe(outsider.id);
    });

    it('hands the place back to the engine when a fixed group is released', () => {
      const { result } = setUpBusyLobby();
      act(() => {
        result.current.lobby.lockSuggested(result.current.plan.upcoming[1].match);
      });

      act(() => {
        result.current.lobby.releaseFixedGroup(result.current.state.queue[0].id);
      });

      expect(result.current.state.queue).toEqual([]);
      expect(result.current.plan.upcoming.map((g) => g.source)).toEqual(['suggested', 'suggested']);
    });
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
