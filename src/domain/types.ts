/**
 * Core domain types. This module has zero dependencies on React and describes
 * the vocabulary every other domain module is built from.
 */

export enum Gender {
  MALE = '男',
  FEMALE = '女',
}

export interface Player {
  id: string;
  name: string;
  gender: Gender;
  /** Current skill rating. */
  mmr: number;
  /** Snapshot of `mmr` when the player joined this session, used to show net change at the end. */
  initialMmr: number;
  matchesPlayed: number;
  wins: number;
  losses: number;
  /** Sum of this player's own-team score across all matches (not win/loss). */
  totalPoints: number;
  /** Total minutes spent playing, accumulated across matches. */
  totalMinutes: number;
  /** Total time spent waiting between matches, in milliseconds. */
  totalWaitTime: number;
  /** The single longest wait interval recorded, in milliseconds. */
  maxWaitTime: number;
  /**
   * Timestamp (ms) this player's last match was marked finished (scored or
   * no-score). 0 means "never played". Doubles as the "wait start" reference
   * point for the next wait-time calculation once they're queued again.
   */
  lastMatchEndTime: number;
  /** playerId -> number of times this player has been teamed up with them. */
  partners: Record<string, number>;
  /** playerId -> number of times this player has faced them as an opponent. */
  opponents: Record<string, number>;
  /** false = resting; excluded from all matchmaking. */
  isActive: boolean;
  /**
   * The games this player is entitled to so far: every match that starts
   * while they're active adds 4/(active players) of a game. Comparing it with
   * the games they've actually played says who is owed a match next
   * (see `ledger.ts`). Resting or arriving late accrues nothing, so neither
   * is "paid back" later.
   */
  fairShare: number;
  /** 固定搭檔: always teamed with this player whenever both are courtside. Mutual. */
  partnerId?: string;
}

export enum MatchMode {
  SIMILAR = 'A',
  BALANCED = 'B',
  MIXED = 'C',
}

/**
 * How hard to protect a player from going straight back on court, versus
 * mixing people up. The two genuinely conflict when the roster is exactly
 * (courts + 1) x 4: the only rested players are the four who just played
 * together.
 */
export enum RestPreference {
  /** Nobody plays twice in a row if it can be helped, even if the same four keep meeting. */
  REST = 'REST',
  /** Default: rest first, but break up a group once it has met too often. */
  BALANCED = 'BALANCED',
  /** Mix people up, even if someone sometimes plays twice in a row. */
  MIX = 'MIX',
}

export enum MatchStatus {
  QUEUED = 'QUEUED',
  PLAYING = 'PLAYING',
  FINISHED = 'FINISHED',
}

export interface Team {
  players: Player[];
  score?: number;
}

export interface Match {
  id: string;
  team1: Team;
  team2: Team;
  status: MatchStatus;
  courtId?: number;
  /** Human readable label for the mode actually used (Mixed is always resolved before this is set). */
  modeLabel: string;
  /** The concrete mode this match was generated under; MIXED only for manual groups. */
  mode: MatchMode;
  /** Order in which matches took a court tonight (1 = first); 0 while still waiting. */
  seq: number;
  startTime?: number;
  endTime?: number;
  /**
   * true = a group the admin fixed (手動分組, or a suggestion they edited or
   * locked); it waits in the queue and the engine plans around it.
   * false/undefined = a system suggestion.
   */
  isManual?: boolean;
  /**
   * A fixed group's place in tonight's order: it should be the `turn`-th match
   * to take a court, and never goes on ahead of that (see `lobbyPlan.ts`).
   * Locking a previewed group stamps the place it was shown at. Unset means
   * "as soon as its players and a court are free" (手動分組, 重排).
   */
  turn?: number;
  /**
   * The fair share handed out when this match took a court, so it can be taken
   * back exactly if the match is pulled off court unplayed (重排).
   */
  shareAccrual?: ShareAccrual;
}

export interface ShareAccrual {
  playerIds: string[];
  /** Fraction of a game each of `playerIds` was credited: 4 / (active players). */
  amount: number;
}

export type MatchOutcome = 'team1' | 'team2' | 'draw';

export interface MatchResultChange {
  playerId: string;
  name: string;
  oldMMR: number;
  newMMR: number;
}
