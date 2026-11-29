import { pruneInactiveOrRemovedPlayers, refreshMatchPlayers, releasePartnerOf, setFixedPartner } from '../domain';
import { initialAppState, Stage } from './appState';
import type { AppState } from './appState';
import type { AppAction } from './actions';

/**
 * The entire app's state machine as one pure function. Every field that must
 * change together (queue/activeMatches/history/players/matchCounter) is
 * updated atomically by a single action.
 *
 * Heavy lifting (MMR math, picking groups, wait time, fair share) is done by
 * `src/domain` *before* an action is dispatched - this reducer only ever
 * rearranges already-computed data between lists.
 */
export const appReducer = (state: AppState, action: AppAction): AppState => {
  switch (action.type) {
    case 'STAGE_CHANGED':
      return { ...state, stage: action.stage };

    case 'COURT_COUNT_CHANGED':
      return { ...state, courtCount: action.count };

    case 'MODE_CHANGED':
      return { ...state, mode: action.mode };

    case 'REST_PREFERENCE_CHANGED':
      return { ...state, restPreference: action.preference };

    case 'GAME_STARTED':
      return { ...state, hasGameStarted: true, sessionStartTime: action.now, stage: Stage.RUN };

    case 'GAME_FINISHED':
      return { ...state, stage: Stage.STATS };

    case 'GAME_RESET':
      return { ...initialAppState };

    case 'STATE_RESTORED':
      return action.state;

    case 'PLAYERS_ADDED':
      return { ...state, players: [...state.players, ...action.players] };

    case 'PLAYER_REMOVED': {
      const players = releasePartnerOf(
        state.players.filter((p) => p.id !== action.playerId),
        action.playerId,
      );
      // A locked group missing one of its four could never take a court.
      return { ...state, players, queue: pruneInactiveOrRemovedPlayers(state.queue, players) };
    }

    case 'PLAYER_ACTIVE_TOGGLED': {
      const players = state.players.map((p) => (p.id === action.playerId ? { ...p, isActive: !p.isActive } : p));
      return { ...state, players, queue: pruneInactiveOrRemovedPlayers(state.queue, players) };
    }

    case 'PLAYER_MMR_CHANGED': {
      const target = state.players.find((p) => p.id === action.playerId);
      if (!target || target.mmr === action.mmr) return state;

      const delta = action.mmr - target.mmr;
      const players = state.players.map((p) =>
        p.id === action.playerId
          ? // The correction shifts the starting point by the same amount, so
            // the final stats keep showing only what this player actually
            // won/lost on court rather than counting the correction as form.
            { ...p, mmr: action.mmr, initialMmr: p.initialMmr + delta }
          : p,
      );

      return {
        ...state,
        players,
        // Queued/live matches carry their own copy of each player, so refresh
        // them or they would keep displaying the pre-correction rating.
        queue: state.queue.map((m) => refreshMatchPlayers(m, players)),
        activeMatches: state.activeMatches.map((m) => refreshMatchPlayers(m, players)),
      };
    }

    case 'PARTNER_SET': {
      const players = setFixedPartner(state.players, action.playerId, action.partnerId);
      return {
        ...state,
        players,
        queue: state.queue.map((m) => refreshMatchPlayers(m, players)),
        activeMatches: state.activeMatches.map((m) => refreshMatchPlayers(m, players)),
      };
    }

    case 'QUEUE_UPDATED':
      return { ...state, queue: action.queue };

    case 'MATCH_STARTED': {
      const seq = state.matchCounter + 1;
      return {
        ...state,
        queue: state.queue
          .filter((m) => m.id !== action.match.id)
          .map((m) => refreshMatchPlayers(m, action.updatedPlayers)),
        activeMatches: [...state.activeMatches, { ...action.match, seq }],
        players: action.updatedPlayers,
        matchCounter: seq,
      };
    }

    case 'MATCH_FINISHED':
      return {
        ...state,
        activeMatches: state.activeMatches.filter((m) => m.id !== action.finishedMatch.id),
        history: [...state.history, action.finishedMatch],
        // Locked groups may share a player with the one that just finished -
        // refresh their embedded copies so stats like MMR don't go stale.
        queue: state.queue.map((m) => refreshMatchPlayers(m, action.updatedPlayers)),
        players: action.updatedPlayers,
      };

    case 'MATCH_RETURNED_TO_QUEUE':
      return {
        ...state,
        activeMatches: state.activeMatches.filter((m) => m.id !== action.match.id),
        queue: [action.match, ...state.queue],
        players: action.updatedPlayers,
      };

    case 'UNDO':
      // Undo needs the previous states, which live in the provider's history.
      return state;

    default:
      return state;
  }
};
