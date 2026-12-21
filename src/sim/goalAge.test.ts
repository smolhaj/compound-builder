import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { firstHour } from './firstHour';
import { activeTier, freshCurrent, goalAged, noteGoalAges, GOAL_AGE_DAYS } from './goalAge';
import { noteStalls } from './stalls';

/** A game with every Get operational goal reported complete, so the Settle-in tier leads. */
function settled(): { g: GameState; first: ReturnType<typeof firstHour> } {
  const g = newGame(11);
  g.clock.t = 5;
  const first = { ...firstHour(g), complete: true };
  return { g, first };
}

describe('goal rows age out', () => {
  it('remembers the day the leading tier goal first led, and keeps it across the daily stall pass', () => {
    const { g, first } = settled();
    noteGoalAges(g, first);
    const keys = Object.keys(g.stalls ?? {}).filter(k => k.startsWith('goal:'));
    expect(keys.length).toBe(1);
    noteStalls(g);
    expect(Object.keys(g.stalls!).filter(k => k.startsWith('goal:'))).toEqual(keys);
  });
  it('moves on to the next open goal after a season, and never ages the first-hour goals', () => {
    const { g, first } = settled();
    noteGoalAges(g, first);
    const fh = activeTier(g, first, false, false);
    const lead = fh.current!.id;
    expect(freshCurrent(g, fh)!.id).toBe(lead);
    g.clock.t += GOAL_AGE_DAYS + 1;
    expect(goalAged(g, lead)).toBe(true);
    const next = freshCurrent(g, fh);
    expect(next?.id).not.toBe(lead);
    // the first-hour tier is untouched
    const plain = firstHour(newGame(11));
    expect(freshCurrent(g, plain)).toBe(plain.current);
  });
});
