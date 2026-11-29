import { beforeEach, describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HomeScreen } from './HomeScreen';
import { renderWithAppState } from '../test/renderWithAppState';
import { useAppState } from '../hooks/useAppState';
import { CLASSIC_STORAGE_KEY } from '../state/classicImport';
import { Stage } from '../state/appState';

const StageProbe = () => <output aria-label="stage">{useAppState().state.stage}</output>;

const classicPlayer = (id: string) => ({ id, name: id, gender: '男', mmr: 1200, matchesPlayed: 1, isActive: true });

describe('HomeScreen', () => {
  beforeEach(() => window.localStorage.clear());

  it('offers nothing extra when the classic edition has no saved game', () => {
    renderWithAppState(<HomeScreen />);
    expect(screen.queryByText('偵測到舊版的資料')).not.toBeInTheDocument();
  });

  it("brings the classic edition's game over and opens the roster", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(
      CLASSIC_STORAGE_KEY,
      JSON.stringify({
        version: 2,
        savedAt: 0,
        state: { players: ['A', 'B', 'C', 'D', 'E'].map(classicPlayer), history: [], activeMatches: [] },
      }),
    );

    renderWithAppState(
      <>
        <HomeScreen />
        <StageProbe />
      </>,
    );
    expect(screen.getByText(/5 位選手，已打 0 場/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '帶入舊版的名單和紀錄' }));

    expect(screen.getByLabelText('stage')).toHaveTextContent(String(Stage.PLAYER_LIST));
  });
});
