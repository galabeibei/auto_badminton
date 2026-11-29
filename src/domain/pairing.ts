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
 * Turns a system suggestion into a group the admin owns (they edited or
 * pinned it): it gets a real id and joins the locked queue, keeping its
 * teams and mode.
 */
export const lockSuggestion = (match: Match): Match => ({ ...match, id: generateUUID(), isManual: true });
