import { describe, expect, it } from 'vitest';
import { RestPreference } from '../domain';
import { averageSimulation, simulateLobby } from './lobbySimulation';
import type { SimulationConfig, SimulationResult } from './lobbySimulation';

/**
 * The engine's promises, checked on simulated club nights (2 courts, Mixed
 * mode, 24 matches, 12-22 minute matches, averaged over seeded runs). The
 * thresholds leave some room over what the engine achieves today (see
 * docs/REDESIGN.md); a change that breaks one is a change in behaviour that
 * needs a deliberate decision, not a tweak.
 */
const RUNS = 12;

const results = new Map<string, SimulationResult>();
/** A night with `players` players (and whatever else), simulated once however many tests look at it. */
const night = (players: number, extra: Partial<Omit<SimulationConfig, 'seed' | 'players'>> = {}): SimulationResult => {
  const config = { courts: 2, matches: 24, players, ...extra };
  const key = JSON.stringify(config);
  if (!results.has(key)) results.set(key, averageSimulation(config, RUNS));
  return results.get(key) as SimulationResult;
};

describe('simulated club nights', () => {
  it.each([10, 12, 14, 16])('%i players: everyone within about a game, courts never left idle', (players) => {
    const result = night(players);
    expect(result.gamesSpread).toBeLessThanOrEqual(1.3);
    expect(result.idleCourtMinutes).toBe(0);
    expect(result.longestWaitMinutes).toBeLessThanOrEqual(40);
    expect(result.averageTeamGap).toBeLessThanOrEqual(95);
  });

  it('lets people rest when there are enough others to play', () => {
    expect(night(14).backToBackStarts).toBeLessThanOrEqual(1);
    expect(night(16).backToBackStarts).toBeLessThanOrEqual(1);
  });

  it('breaks up the same four when 12 players share 2 courts', () => {
    expect(night(12).repeatPartnerships).toBeLessThanOrEqual(9);
    // Not just by swapping the teams round: the very same four rarely meet again.
    // (When facing someone counted for little, this was 7-8 a night.)
    expect(night(12).sameFourAgain).toBeLessThanOrEqual(4);
  });

  // Everyone plays 8 / about 7 / 6 matches. When facing someone counted for
  // little, each player shared 5.7 / 4.2 / 3.4 of them with the same person.
  it.each([
    [12, 5.1],
    [14, 4],
    [16, 3.2],
  ])('%i players: nobody keeps sharing a court with the same person (at most %f matches on average)', (players, most) => {
    expect(night(players).mostSharedMatches).toBeLessThanOrEqual(most);
  });

  it('trades rest for variety in the direction the club chose', () => {
    const rest = night(12, { restPreference: RestPreference.REST });
    const balanced = night(12);
    const mix = night(12, { restPreference: RestPreference.MIX });

    expect(rest.backToBackStarts).toBeLessThan(balanced.backToBackStarts);
    expect(balanced.backToBackStarts).toBeLessThan(mix.backToBackStarts);
    expect(rest.repeatPartnerships).toBeGreaterThan(balanced.repeatPartnerships);
    expect(balanced.repeatPartnerships).toBeGreaterThanOrEqual(mix.repeatPartnerships);
  });

  it.each([10, 12, 14, 16])('%i players: works off the extra games when a manual group is added every 4 matches', (players) => {
    expect(night(players, { manualEvery: 4 }).gamesSpread).toBeLessThanOrEqual(2);
  });

  it('never splits up fixed partners in its own groups', () => {
    const result = night(14, { fixedPairs: 3 });
    expect(result.fixedPairsSplit).toBe(0);
    expect(result.gamesSpread).toBeLessThanOrEqual(1.5);
  });

  it('gives the same night for the same seed', () => {
    const config = { courts: 2, matches: 24, players: 13, seed: 7 };
    expect(simulateLobby(config)).toEqual(simulateLobby(config));
  });
});

/**
 * The lobby previews the next two groups while both courts are busy. A
 * preview is a forecast - mostly, it changes when the other court finishes
 * first - so these hold how often the four people shown are the four who
 * then go on.
 */
describe('previews of the next groups', () => {
  const kept = (result: SimulationResult) => ({
    first: result.firstPreviewsKept / result.firstPreviews,
    second: result.secondPreviewsKept / result.secondPreviews,
  });

  it.each([
    [10, 0.8, 0.7],
    [12, 0.9, 0.75],
    [14, 0.97, 0.8],
    [16, 0.97, 0.85],
  ])('%i players: the next group holds %f of the time, the one after it %f', (players, first, second) => {
    const result = night(players);
    expect(result.firstPreviews).toBeGreaterThan(20);
    expect(kept(result).first).toBeGreaterThanOrEqual(first);
    expect(kept(result).second).toBeGreaterThanOrEqual(second);
  });

  /** How the night went for the players, whatever was shown along the way. */
  const outcome = (result: SimulationResult) => ({
    gamesSpread: result.gamesSpread,
    longestWaitMinutes: result.longestWaitMinutes,
    idleCourtMinutes: result.idleCourtMinutes,
    backToBackStarts: result.backToBackStarts,
  });

  it.each([14, 16])('%i players: fixing the next group changes nothing - it was going to play anyway', (players) => {
    const fixed = night(players, { lockPreviews: 1 });
    const free = night(players);
    expect(outcome(fixed)).toEqual(outcome(free));
    // A fixed group keeps the teams it was shown with; left alone, the same four
    // are split again with the ratings of the moment, and once in a while (when a
    // result has just come in) that comes out the other way round.
    expect(Math.abs(fixed.averageTeamGap - free.averageTeamGap)).toBeLessThan(1);
    expect(Math.abs(fixed.repeatPartnerships - free.repeatPartnerships)).toBeLessThanOrEqual(0.25);
  });

  it.each([
    [14, 8],
    [16, 4],
  ])('%i players: fixing the next two costs a few back-to-back starts and nothing else', (players, backToBack) => {
    const result = night(players, { lockPreviews: 2 });
    expect(result.gamesSpread).toBeLessThanOrEqual(1.3);
    expect(result.idleCourtMinutes).toBe(0);
    expect(result.backToBackStarts).toBeLessThanOrEqual(backToBack);
    expect(kept(result).second).toBe(1);
  });

  it('10 players: fixing the next two keeps games even, at the price of a court sometimes waiting', () => {
    const result = night(10, { lockPreviews: 2 });
    expect(result.gamesSpread).toBeLessThanOrEqual(1.3);
    expect(result.idleCourtMinutes).toBeGreaterThan(0);
    expect(result.idleCourtMinutes).toBeLessThanOrEqual(15);
  });
});
