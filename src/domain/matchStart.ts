import { generateUUID } from './id';
import { accrueFairShare } from './ledger';
import { refreshMatchPlayers } from './matchPlayers';
import { MatchStatus } from './types';
import type { Match, Player } from './types';
import { applyWaitTimeOnStart } from './waitTime';

/** The lowest-numbered court with no match on it, or null when every court is in use. */
export const findFreeCourt = (activeMatches: Match[], courtCount: number): number | null => {
  const used = new Set(activeMatches.map((m) => m.courtId));
  for (let courtId = 1; courtId <= courtCount; courtId++) {
    if (!used.has(courtId)) return courtId;
  }
  return null;
};

/**
 * Everything that happens the moment a group takes a court: each of the four
 * is credited the wait that just ended, every active player gets their share
 * of the match (see `ledger.ts`), and the match gets its court and start time.
 *
 * A suggestion only becomes a real match here, so this is also where it gets
 * an id of its own. The id it carried while planned names a place in the
 * order and a line-up - and the same four may well be suggested, and play,
 * again later tonight.
 */
export const startMatch = (
  players: Player[],
  match: Match,
  courtId: number,
  now: number,
  sessionStartTime: number,
): { match: Match; players: Player[] } => {
  const waited = applyWaitTimeOnStart(players, match, now, sessionStartTime);
  const { players: updatedPlayers, accrual } = accrueFairShare(waited);

  return {
    players: updatedPlayers,
    match: {
      ...refreshMatchPlayers(match, updatedPlayers),
      id: match.isManual ? match.id : generateUUID(),
      status: MatchStatus.PLAYING,
      courtId,
      startTime: now,
      shareAccrual: accrual,
      // Its place in the order has been used up.
      turn: undefined,
    },
  };
};
