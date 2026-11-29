import { createContext } from 'react';
import type React from 'react';
import type { AppState } from './appState';
import type { AppAction } from './actions';

export interface AppStateContextValue {
  state: AppState;
  dispatch: React.Dispatch<AppAction>;
  /** What "復原" would take back right now, or null when there's nothing to undo. */
  undoLabel: string | null;
}

export const AppStateContext = createContext<AppStateContextValue | null>(null);
