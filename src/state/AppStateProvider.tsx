import React, { useMemo, useReducer } from 'react';
import { initialAppState } from './appState';
import type { AppState } from './appState';
import { AppStateContext } from './appStateContext';
import { createUndoableState, undoableReducer } from './undoHistory';

interface AppStateProviderProps {
  children: React.ReactNode;
  /** Starting state, for tests that need a game already in progress. The app itself always starts fresh. */
  initialState?: AppState;
}

export const AppStateProvider: React.FC<AppStateProviderProps> = ({ children, initialState }) => {
  const [history, dispatch] = useReducer(undoableReducer, initialState ?? initialAppState, createUndoableState);

  const value = useMemo(
    () => ({ state: history.present, dispatch, undoLabel: history.past[0]?.label ?? null }),
    [history],
  );

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
};
