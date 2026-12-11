import { RestPreference } from './types';

/**
 * All tunable weights for matchmaking, collected in one place so the
 * trade-offs are explicit (see docs/REDESIGN.md). Every cost is in the same
 * currency, so the numbers can be read against each other: being a game
 * behind on fairness (800) outweighs a repeat partnership (500), and so on.
 * The simulation tests (`src/sim/`) hold the overall results in place.
 */

/** Elo K-factor: how many points change hands on any single result. */
export const K_FACTOR = 32;

/** Per prior time (decayed, see `pairHistory.ts`) two players in a group were team-mates. */
export const WEIGHT_PARTNER_HISTORY = 500;
/**
 * Per prior time (decayed) two players in a group were opponents. Sharing a
 * court again is a repeat on either side of the net. At 100 the engine kept
 * bringing the same people back together and only swapped the teams round
 * (last match's opponents became this match's partners), so people saw the
 * same faces all evening: with 12 players on 2 courts the very same four met
 * again in 7 of a night's 24 matches; at 300, in 2-3. The price is a few more
 * back-to-back starts when the roster is exactly (courts + 1) x 4
 * (see docs/REDESIGN.md, section 7).
 */
export const WEIGHT_OPPONENT_HISTORY = 300;

/**
 * Per game a picked player is owed less than the most-owed player in the
 * group. Games are what fairness is measured in, so this outweighs a repeat
 * partnership; at 400 a club that adds a manual group every few matches drifted
 * to a 2-3 game spread, at 800 it stays under 2.
 */
export const WEIGHT_OWED_GAME = 800;
/** Per place a picked player stands behind in the priority order (a tie-breaker, mostly). */
export const WEIGHT_QUEUE_POSITION = 30;

/** Per player sent straight back on without sitting out a single match. */
export const REST_WEIGHTS: Record<RestPreference, number> = {
  [RestPreference.REST]: 5000,
  [RestPreference.BALANCED]: 1000,
  [RestPreference.MIX]: 300,
};

/**
 * Team balance, per unit of predicted win probability away from 50/50.
 * 1400 makes a small gap cost about 2 per rating point.
 */
export const WEIGHT_WIN_PROBABILITY = 1400;
/** Per rating point between a group's strongest and weakest player, in Similar mode... */
export const WEIGHT_SPREAD_SIMILAR = 1;
/** ...and in Balanced mode, which wants strong and weak players mixed. */
export const WEIGHT_SPREAD_BALANCED = 0.25;
/**
 * Mixed mode alternates per player: per game a player has already had more
 * of this mode than of the other one.
 */
export const WEIGHT_MODE_EXPERIENCE = 100;

/** Discount for keeping the group the lobby was already showing as "next", so it doesn't flicker. */
export const STABILITY_BONUS = 300;

/** How many of the highest-priority courtside players are searched alongside the most-owed one. */
export const CANDIDATE_POOL_SIZE = 10;
/** Several courts free at once are filled together: partial plans kept per step... */
export const BEAM_WIDTH = 6;
/** ...and alternative groups tried per partial plan. */
export const BEAM_BRANCH = 6;

/** Assumed match length until a few matches have been played tonight. */
export const DEFAULT_MATCH_MINUTES = 15;
/** Anyone courtside longer than this many average matches jumps to the front of the line. */
export const MAX_WAIT_MATCHES = 2.5;
/**
 * The lobby shows the next groups to go on, one per court up to this many
 * (see `previewGroupCount`). Looking further ahead isn't worth showing: in
 * simulated nights the third group ahead changed about a quarter of the time.
 */
export const MAX_PREVIEW_GROUPS = 3;
/** The look-ahead stops after this many slots, however far a fixed group has been pushed back. */
export const MAX_PLANNED_SLOTS = 8;

/** Lowest / highest rating a human may type into a rating field. */
export const MMR_MIN = 0;
export const MMR_MAX = 5000;

export const MODE_LABELS: Record<'SIMILAR' | 'BALANCED', string> = {
  SIMILAR: 'A. 相近',
  BALANCED: 'B. 平衡',
};

export const MANUAL_MODE_LABEL = 'Manual';
