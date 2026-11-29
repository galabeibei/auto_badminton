import { appReducer } from './appReducer';
import { Stage } from './appState';
import type { AppState } from './appState';
import type { AppAction } from './actions';

/**
 * "復原上一步" for the lobby: the states just before each recent lobby action
 * (a match going on, a result, 重排, a change to the locked groups), newest
 * first. Undoing a result puts the match back on its court with everyone's
 * rating and stats as they were - the fix for tapping the wrong winner.
 *
 * Only an unbroken run of lobby actions can be undone. Anything else that
 * changes the state (editing the roster, say) clears the history, because
 * stepping back over it would silently throw that change away too.
 */

const UNDO_LIMIT = 30;

export interface UndoEntry {
  state: AppState;
  /** What undoing it takes back, for the button's label. */
  label: string;
}

export interface UndoableState {
  present: AppState;
  past: UndoEntry[];
}

const courtName = (courtId: number | undefined) => (courtId ? `場地 ${courtId}` : '場地');

/** What undoing `action` would take back, or null if it isn't a lobby action. */
export const undoLabelFor = (action: AppAction, before: AppState): string | null => {
  if (before.stage !== Stage.RUN) return null;
  switch (action.type) {
    case 'MATCH_STARTED':
      return `${courtName(action.match.courtId)} 上場`;
    case 'MATCH_FINISHED':
      return `${courtName(action.finishedMatch.courtId)} 比賽結果`;
    case 'MATCH_RETURNED_TO_QUEUE':
      return `${courtName(action.match.courtId)} 重排`;
    case 'QUEUE_UPDATED':
      return '分組調整';
    default:
      return null;
  }
};

export const createUndoableState = (present: AppState): UndoableState => ({ present, past: [] });

export const undoableReducer = (history: UndoableState, action: AppAction): UndoableState => {
  if (action.type === 'UNDO') {
    const [last, ...rest] = history.past;
    return last ? { present: last.state, past: rest } : history;
  }

  const next = appReducer(history.present, action);
  if (next === history.present) return history;

  const label = undoLabelFor(action, history.present);
  if (!label) return { present: next, past: [] };
  return { present: next, past: [{ state: history.present, label }, ...history.past].slice(0, UNDO_LIMIT) };
};
