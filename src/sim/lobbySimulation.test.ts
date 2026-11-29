import { describe, expect, it } from 'vitest';
import { RestPreference } from '../domain';
import { averageSimulation, simulateLobby } from './lobbySimulation';

/**
 * The engine's promises, checked on simulated club nights (2 courts, Mixed
 * mode, 24 matches, 12-22 minute matches, averaged over seeded runs). The
 * thresholds leave some room over what the engine achieves today (see
 * docs/REDESIGN.md); a change that breaks one is a change in behaviour that
 * needs a deliberate decision, not a tweak.
 */
const RUNS = 12;
const night = { courts: 2, matches: 24 };

describe('simulated club nights', () => {
  it.each([10, 12, 14, 16])('%i players: everyone within about a game, courts never left idle', (players) => {
    const result = averageSimulation({ ...night, players }, RUNS);
    expect(result.gamesSpread).toBeLessThanOrEqual(1.3);
    expect(result.idleCourtMinutes).toBe(0);
    expect(result.longestWaitMinutes).toBeLessThanOrEqual(40);
    expect(result.averageTeamGap).toBeLessThanOrEqual(95);
  });

  it('lets people rest when there are enough others to play', () => {
    expect(averageSimulation({ ...night, players: 14 }, RUNS).backToBackStarts).toBeLessThanOrEqual(1);
    expect(averageSimulation({ ...night, players: 16 }, RUNS).backToBackStarts).toBeLessThanOrEqual(1);
  });

  it('breaks up the same four when 12 players share 2 courts', () => {
    expect(averageSimulation({ ...night, players: 12 }, RUNS).repeatPartnerships).toBeLessThanOrEqual(9);
  });

  it('trades rest for variety in the direction the club chose', () => {
    const rest = averageSimulation({ ...night, players: 12, restPreference: RestPreference.REST }, RUNS);
    const balanced = averageSimulation({ ...night, players: 12, restPreference: RestPreference.BALANCED }, RUNS);
    const mix = averageSimulation({ ...night, players: 12, restPreference: RestPreference.MIX }, RUNS);

    expect(rest.backToBackStarts).toBeLessThan(balanced.backToBackStarts);
    expect(balanced.backToBackStarts).toBeLessThan(mix.backToBackStarts);
    expect(rest.repeatPartnerships).toBeGreaterThan(balanced.repeatPartnerships);
    expect(balanced.repeatPartnerships).toBeGreaterThanOrEqual(mix.repeatPartnerships);
  });

  it.each([10, 12, 14, 16])('%i players: works off the extra games when a manual group is added every 4 matches', (players) => {
    expect(averageSimulation({ ...night, players, manualEvery: 4 }, RUNS).gamesSpread).toBeLessThanOrEqual(2);
  });

  it('never splits up fixed partners in its own groups', () => {
    const result = averageSimulation({ ...night, players: 14, fixedPairs: 3 }, RUNS);
    expect(result.fixedPairsSplit).toBe(0);
    expect(result.gamesSpread).toBeLessThanOrEqual(1.5);
  });

  it('gives the same night for the same seed', () => {
    expect(simulateLobby({ ...night, players: 13, seed: 7 })).toEqual(simulateLobby({ ...night, players: 13, seed: 7 }));
  });
});
