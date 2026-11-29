import { getMatchPlayers } from './matchPlayers';
import type { Match, Player } from './types';

/**
 * Drops any locked group as soon as one of its players no longer exists or is
 * resting - it could never take a court as fixed. Players merely on court
 * don't count: the group simply waits for them.
 */
export const pruneInactiveOrRemovedPlayers = (queue: Match[], players: Player[]): Match[] =>
  queue.filter((m) => getMatchPlayers(m).every((p) => players.find((cp) => cp.id === p.id)?.isActive));
