import type { MatchMode, RestPreference } from '../domain';
import type { Match, Player } from '../domain';
import type { AppState, Stage } from './appState';

export type AppAction =
  // Navigation between the setup wizard's screens. No side effects beyond
  // changing which screen is shown.
  | { type: 'STAGE_CHANGED'; stage: Stage }
  | { type: 'COURT_COUNT_CHANGED'; count: number }
  | { type: 'MODE_CHANGED'; mode: MatchMode }
  | { type: 'REST_PREFERENCE_CHANGED'; preference: RestPreference }
  // Fired every time the Player List screen's "next" button moves into the
  // Run screen - both the very first time, and any time the user comes back
  // from "adjust roster" mid-game. Locks settings and resets the wait-time
  // fallback clock.
  | { type: 'GAME_STARTED'; now: number }
  | { type: 'GAME_FINISHED' }
  | { type: 'GAME_RESET' }
  // Persistence: replaces the whole state wholesale, e.g. when the user
  // chooses to restore a previous session, or imports the classic edition's.
  | { type: 'STATE_RESTORED'; state: AppState }
  // Player List screen roster editing.
  | { type: 'PLAYERS_ADDED'; players: Player[] }
  | { type: 'PLAYER_REMOVED'; playerId: string }
  | { type: 'PLAYER_ACTIVE_TOGGLED'; playerId: string }
  /** A hand-corrected rating ("this player is really stronger than their score says"). */
  | { type: 'PLAYER_MMR_CHANGED'; playerId: string; mmr: number }
  /** 固定搭檔: pair two players (mutually), or unpair with `partnerId: null`. */
  | { type: 'PARTNER_SET'; playerId: string; partnerId: string | null }
  // Run screen: the admin's locked groups, reshuffled by a domain function
  // (manual add/remove, swaps, edits, locking a suggestion, pruning).
  | { type: 'QUEUE_UPDATED'; queue: Match[] }
  // Run screen: match lifecycle. `updatedPlayers` is always the full roster
  // already recomputed by a domain function (wait time, fair share, results).
  | { type: 'MATCH_STARTED'; match: Match; updatedPlayers: Player[] }
  | { type: 'MATCH_FINISHED'; finishedMatch: Match; updatedPlayers: Player[] }
  // "重排": a match comes back off its court unplayed into the locked queue,
  // handing back the wait time and fair share recorded when it went on.
  | { type: 'MATCH_RETURNED_TO_QUEUE'; match: Match; updatedPlayers: Player[] }
  /** "復原": steps back over the last lobby action (handled by the provider). */
  | { type: 'UNDO' };
