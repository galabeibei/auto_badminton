import { MANUAL_MODE_LABEL } from './constants';
import { generateUUID } from './id';
import { MatchMode, MatchStatus } from './types';
import type { Match, Player } from './types';

/**
 * Builds a manual group (手動分組): the first two selected players are team 1
 * and the last two team 2, exactly as picked - a manual grouping fully
 * respects the admin's choice, with no auto-balancing.
 */
export const createManualMatch = (players: [Player, Player, Player, Player]): Match => ({
  id: generateUUID(),
  team1: { players: [players[0], players[1]] },
  team2: { players: [players[2], players[3]] },
  status: MatchStatus.QUEUED,
  modeLabel: MANUAL_MODE_LABEL,
  mode: MatchMode.MIXED,
  seq: 0,
  isManual: true,
});

/**
 * Turns a system suggestion into a group the admin owns (they fixed or
 * edited it): it gets a real id and joins the queue, keeping its teams, its
 * mode and - through the `turn` the lobby plan stamped on it - its place in
 * the order.
 */
export const lockSuggestion = (match: Match): Match => ({ ...match, id: generateUUID(), isManual: true });

/** Put together by hand (手動分組), as opposed to a suggestion the admin fixed. */
export const isHandMadeGroup = (match: Match): boolean => match.mode === MatchMode.MIXED;
