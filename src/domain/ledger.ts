import { getMatchPlayerIds } from './matchPlayers';
import type { Match, Player, ShareAccrual } from './types';

/**
 * The fairness ledger.
 *
 * Fairness is measured in games, directly: every match that takes a court
 * hands each *active* player 4/(active players) of a game they're entitled
 * to (`Player.fairShare`), and whoever is furthest behind that entitlement is
 * owed the next match. Because the entitlement only accrues while a player is
 * active, nobody is "paid back" for time spent resting or for arriving late,
 * and a manual group's extra game simply shows up as negative balance that
 * the engine then works off on its own.
 */

/** Games a player has played or is playing right now. */
export const committedGames = (player: Player, onCourtIds: Set<string>): number =>
  player.matchesPlayed + (onCourtIds.has(player.id) ? 1 : 0);

/** Positive: owed that many games. Negative: has had that many extra. */
export const gamesOwed = (player: Player, onCourtIds: Set<string>): number =>
  player.fairShare - committedGames(player, onCourtIds);

/**
 * Credits every active player their share of a match that is taking a court
 * now. Returns the updated roster plus the accrual, which belongs on the
 * match so `revertFairShare` can undo it exactly.
 */
export const accrueFairShare = (
  players: Player[],
): { players: Player[]; accrual: ShareAccrual } => {
  const active = players.filter((p) => p.isActive);
  const accrual: ShareAccrual = {
    playerIds: active.map((p) => p.id),
    amount: active.length > 0 ? 4 / active.length : 0,
  };
  const credited = new Set(accrual.playerIds);

  return {
    players: players.map((p) => (credited.has(p.id) ? { ...p, fairShare: p.fairShare + accrual.amount } : p)),
    accrual,
  };
};

/** Takes back the share a match handed out when it took a court (it is being pulled off unplayed). */
export const revertFairShare = (players: Player[], accrual: ShareAccrual | undefined): Player[] => {
  if (!accrual) return players;
  const credited = new Set(accrual.playerIds);
  return players.map((p) => (credited.has(p.id) ? { ...p, fairShare: p.fairShare - accrual.amount } : p));
};

/**
 * How many matches have taken a court since this player's last one ended -
 * matches they sat out, including one that started the very moment their
 * court freed. 0 means sending them on now would be back-to-back.
 * Never-played players count as fully rested.
 */
export const matchesSinceLastPlayed = (player: Player, startedMatches: Match[]): number => {
  if (player.lastMatchEndTime === 0) return Number.POSITIVE_INFINITY;
  return startedMatches.filter((m) => (m.startTime ?? 0) >= player.lastMatchEndTime).length;
};

/** Ids of players who would be going straight back on court without sitting out a match. */
export const getBackToBackIds = (players: Player[], startedMatches: Match[]): Set<string> =>
  new Set(players.filter((p) => matchesSinceLastPlayed(p, startedMatches) === 0).map((p) => p.id));

/**
 * Sets everyone's entitlement to the active players' average, so whoever has
 * played less than average so far is owed the difference. Used when a game
 * already under way is carried over from the classic edition.
 */
export const levelFairShare = (players: Player[], activeMatches: Match[]): Player[] => {
  const onCourt = getMatchPlayerIds(activeMatches);
  const active = players.filter((p) => p.isActive);
  if (active.length === 0) return players;
  const average = active.reduce((sum, p) => sum + committedGames(p, onCourt), 0) / active.length;
  return players.map((p) => ({ ...p, fairShare: average }));
};
