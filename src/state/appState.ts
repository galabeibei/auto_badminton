import { MatchMode, RestPreference } from '../domain';
import type { Match, Player } from '../domain';

/**
 * The wizard's screens, in flow order. Numeric so existing `stage` comparisons
 * and persisted state stay simple, but named so call sites read clearly.
 */
export const Stage = {
  HOME: 0,
  COURTS: 1,
  MODE: 2,
  SETTINGS: 3,
  PLAYER_LIST: 4,
  RUN: 5,
  STATS: 6,
} as const;

export type Stage = (typeof Stage)[keyof typeof Stage];

export interface AppState {
  stage: Stage;
  courtCount: number;
  mode: MatchMode;
  /** How hard the engine protects players from going straight back on (Step 2-2). */
  restPreference: RestPreference;
  /** Once true, court count/mode/rest preference are locked for the rest of this game. */
  hasGameStarted: boolean;
  /** Timestamp the Run screen was (re-)entered; the wait-time fallback for players who've never played. */
  sessionStartTime: number;
  players: Player[];
  /**
   * Groups the admin has fixed (手動分組, or suggestions they edited/locked),
   * in the order they should take a court. System suggestions are never
   * stored: they are worked out afresh from the current state whenever a
   * court is free (see `domain/lobbyPlan.ts`).
   */
  queue: Match[];
  activeMatches: Match[];
  history: Match[];
  /** How many matches have taken a court tonight; the next one gets `matchCounter + 1` as its `seq`. */
  matchCounter: number;
}

export const initialAppState: AppState = {
  stage: Stage.HOME,
  courtCount: 2,
  mode: MatchMode.MIXED,
  restPreference: RestPreference.BALANCED,
  hasGameStarted: false,
  sessionStartTime: 0,
  players: [],
  queue: [],
  activeMatches: [],
  history: [],
  matchCounter: 0,
};
