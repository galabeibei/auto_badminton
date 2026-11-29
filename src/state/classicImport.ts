import { levelFairShare, MatchMode, RestPreference } from '../domain';
import type { Match, Player } from '../domain';
import { initialAppState, Stage } from './appState';
import type { AppState } from './appState';

/**
 * Carrying a game over from the classic edition.
 *
 * Both editions are served from the same origin while the redesign is on
 * trial, so this edition can read the classic one's save directly. It only
 * ever reads it: the classic edition keeps its own game untouched, and
 * people can go back to it at any time.
 */

/** Where the classic edition saves its game. */
export const CLASSIC_STORAGE_KEY = 'badminton-matchmaker:v2';

type ClassicPlayer = Omit<Player, 'fairShare' | 'partnerId'>;
type ClassicMatch = Omit<Match, 'seq' | 'shareAccrual' | 'team1' | 'team2'> & {
  sessionId?: number;
  team1: { players: ClassicPlayer[]; score?: number };
  team2: { players: ClassicPlayer[]; score?: number };
};

interface ClassicState {
  courtCount: number;
  mode: MatchMode;
  hasGameStarted: boolean;
  sessionStartTime: number;
  players: ClassicPlayer[];
  activeMatches: ClassicMatch[];
  history: ClassicMatch[];
}

export interface ClassicSave {
  state: ClassicState;
  savedAt: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

const isClassicPlayer = (value: unknown): value is ClassicPlayer =>
  isRecord(value) && typeof value.id === 'string' && typeof value.name === 'string' && typeof value.mmr === 'number';

const isClassicMatch = (value: unknown): value is ClassicMatch =>
  isRecord(value) &&
  isRecord(value.team1) &&
  isRecord(value.team2) &&
  Array.isArray(value.team1.players) &&
  Array.isArray(value.team2.players) &&
  [...value.team1.players, ...value.team2.players].every(isClassicPlayer);

/** The classic edition's saved game, or null if there isn't one with any players in it. */
export const readClassicSave = (storage: Storage = window.localStorage): ClassicSave | null => {
  try {
    const raw = storage.getItem(CLASSIC_STORAGE_KEY);
    if (!raw) return null;
    const envelope: unknown = JSON.parse(raw);
    if (!isRecord(envelope) || envelope.version !== 2 || !isRecord(envelope.state)) return null;

    const state = envelope.state;
    const players = Array.isArray(state.players) ? state.players.filter(isClassicPlayer) : [];
    if (players.length === 0) return null;

    return {
      savedAt: typeof envelope.savedAt === 'number' ? envelope.savedAt : 0,
      state: {
        courtCount: typeof state.courtCount === 'number' ? state.courtCount : initialAppState.courtCount,
        mode: Object.values(MatchMode).includes(state.mode as MatchMode) ? (state.mode as MatchMode) : initialAppState.mode,
        hasGameStarted: state.hasGameStarted === true,
        sessionStartTime: typeof state.sessionStartTime === 'number' ? state.sessionStartTime : 0,
        players,
        activeMatches: Array.isArray(state.activeMatches) ? state.activeMatches.filter(isClassicMatch) : [],
        history: Array.isArray(state.history) ? state.history.filter(isClassicMatch) : [],
      },
    };
  } catch {
    return null;
  }
};

const toPlayer = (p: ClassicPlayer): Player => ({
  id: p.id,
  name: p.name,
  gender: p.gender,
  mmr: p.mmr,
  initialMmr: p.initialMmr ?? p.mmr,
  matchesPlayed: p.matchesPlayed ?? 0,
  wins: p.wins ?? 0,
  losses: p.losses ?? 0,
  totalPoints: p.totalPoints ?? 0,
  totalMinutes: p.totalMinutes ?? 0,
  totalWaitTime: p.totalWaitTime ?? 0,
  maxWaitTime: p.maxWaitTime ?? 0,
  lastMatchEndTime: p.lastMatchEndTime ?? 0,
  partners: p.partners ?? {},
  opponents: p.opponents ?? {},
  isActive: p.isActive !== false,
  fairShare: 0,
});

const toMatch = (m: ClassicMatch, seq: number): Match => {
  // Drops the classic edition's session number; everything else carries over.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { sessionId, ...rest } = m;
  return {
    ...rest,
    seq,
    team1: { ...m.team1, players: m.team1.players.map(toPlayer) },
    team2: { ...m.team2, players: m.team2.players.map(toPlayer) },
  };
};

/**
 * This edition's state for a classic save: the roster with tonight's stats,
 * finished matches, and anything still on court. The classic edition's queue
 * isn't carried over (its suggestions were planned the old way; the lobby
 * here works out its own). Everyone's entitlement is levelled to the average
 * so whoever has played less so far is owed the difference. Opens on the
 * roster screen so fixed partners can be set before carrying on.
 */
export const convertClassicSave = ({ state }: ClassicSave): AppState => {
  const history = state.history.map((m, i) => toMatch(m, i + 1));
  const activeMatches = state.activeMatches.map((m, i) => toMatch(m, history.length + i + 1));
  const started = history.length + activeMatches.length;

  return {
    ...initialAppState,
    stage: Stage.PLAYER_LIST,
    courtCount: state.courtCount,
    mode: state.mode,
    restPreference: RestPreference.BALANCED,
    hasGameStarted: started > 0 && state.hasGameStarted,
    sessionStartTime: state.sessionStartTime,
    players: levelFairShare(state.players.map(toPlayer), activeMatches),
    activeMatches,
    history,
    matchCounter: started,
  };
};
