import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RunScreen } from './RunScreen';
import { renderWithAppState } from '../../test/renderWithAppState';
import { initialAppState, Stage } from '../../state/appState';
import type { AppState } from '../../state/appState';
import { makeTestPlayer } from '../../domain/testHelpers';

/** A lobby that has just opened: 2 free courts, everyone rated the same. */
const lobbyWith = (playerCount: number): AppState => ({
  ...initialAppState,
  stage: Stage.RUN,
  hasGameStarted: true,
  courtCount: 2,
  sessionStartTime: Date.now(),
  players: Array.from({ length: playerCount }, (_, i) => makeTestPlayer({ id: `P${i + 1}`, mmr: 1200 })),
});

/** Sends the suggested group on to each of the two courts. */
const fillBothCourts = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('button', { name: '立即上場' }));
  await user.click(screen.getByRole('button', { name: '立即上場' }));
};

const upcoming = () => screen.getByRole('heading', { name: /預排上場順序/ }).closest('section') as HTMLElement;

describe('RunScreen', () => {
  it('previews the next two groups while both courts are busy, counting on players still on court', async () => {
    const user = userEvent.setup();
    renderWithAppState(<RunScreen />, lobbyWith(14));

    await fillBothCourts(user);

    expect(screen.queryByText('下一組上場')).not.toBeInTheDocument();
    const list = within(upcoming());
    expect(list.getAllByText(/預覽・/)).toHaveLength(2);
    expect(list.getAllByRole('button', { name: '鎖定' })).toHaveLength(2);
    // Six are courtside, so the second group needs two who are still playing.
    expect(list.getAllByText('場上')).toHaveLength(2);
    expect(list.getByText(/等場地 1 的 .+、.+ 下場/)).toBeInTheDocument();
    expect(list.getAllByText(/接場地 [12]/)).toHaveLength(2);
  });

  it('fixes a previewed group and releases it again', async () => {
    const user = userEvent.setup();
    renderWithAppState(<RunScreen />, lobbyWith(14));
    await fillBothCourts(user);

    await user.click(within(upcoming()).getAllByRole('button', { name: '鎖定' })[1]);

    let list = within(upcoming());
    expect(list.getAllByText(/預覽・/)).toHaveLength(1);
    expect(list.getByText(/已鎖定・/)).toBeInTheDocument();
    expect(list.getByRole('button', { name: '上移' })).toBeEnabled();

    await user.click(list.getByRole('button', { name: '解除鎖定' }));

    list = within(upcoming());
    expect(list.getAllByText(/預覽・/)).toHaveLength(2);
    expect(list.queryByText(/已鎖定・/)).not.toBeInTheDocument();
  });

  it("keeps a fixed group in its place when a court frees and all four of its players are free", async () => {
    const user = userEvent.setup();
    renderWithAppState(<RunScreen />, lobbyWith(14));
    await fillBothCourts(user);
    await user.click(within(upcoming()).getAllByRole('button', { name: '鎖定' })[1]);

    // Court 1 finishes: the two it was waiting for are free now, but it is second in line.
    await user.click(screen.getAllByRole('button', { name: '勝' })[0]);
    await user.click(screen.getByRole('button', { name: '確認' }));

    const nextUp = within(screen.getByRole('heading', { name: /下一組上場/ }).closest('section') as HTMLElement);
    expect(nextUp.queryByText(/已鎖定・/)).not.toBeInTheDocument();
    expect(nextUp.getByRole('button', { name: '立即上場' })).toBeInTheDocument();
    expect(within(upcoming()).getByText(/已鎖定・/)).toBeInTheDocument();
  });

  it('explains an empty court when fixed groups are holding the players who could fill it', async () => {
    const user = userEvent.setup();
    renderWithAppState(<RunScreen />, lobbyWith(10));
    await fillBothCourts(user);
    // Fix both previews: the first needs two players from court 1, the second the other two.
    await user.click(within(upcoming()).getAllByRole('button', { name: '鎖定' })[0]);
    await user.click(within(upcoming()).getAllByRole('button', { name: '鎖定' })[0]);
    expect(within(upcoming()).getAllByText(/已鎖定・/)).toHaveLength(2);

    // Court 2 finishes first instead.
    await user.click(screen.getAllByRole('button', { name: '勝' })[2]);
    await user.click(screen.getByRole('button', { name: '確認' }));

    expect(screen.getByText(/鎖定的分組還在等選手下場/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '立即上場' })).not.toBeInTheDocument();
  });
});
