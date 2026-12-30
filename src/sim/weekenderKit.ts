/** The weekend family's games for weekender.test.ts and weekenderNights.test.ts. */
import { newGame, type GameState } from './state';
import { CLASSIC } from './site';
import { variedFamily } from './family';
import { step, SUBSTEP } from './engine';

export const game = (seed = 3, o: { mode?: 'scenario' | 'sandbox'; peace?: 'short' | 'medium'; kind?: 'grid_down' | 'wildfire' | 'financial' | 'zombies' } = {}): GameState =>
  newGame(seed, 105, 2027, { site: CLASSIC, lifestyle: 'weekend', dayJobs: true, family: variedFamily(seed, 0).people, mode: o.mode ?? 'scenario', kind: o.mode === 'sandbox' ? null : o.kind ?? 'grid_down', peace: o.peace ?? 'short' });
/** Jump the clock to a day and hour (day 0 is a Monday), keeping the family where the calendar puts them. */
export const at = (s: GameState, d: number, h: number): GameState => {
  const g = structuredClone(s);
  g.clock.t = d + (h - 6) / 24; g.clock.ticks = Math.round(g.clock.t / (0.25 / 24));
  return step(g, SUBSTEP);
};
/** A Monday after the first week (day 14) at 10:00. */
export const MONDAY = 14, FRIDAY = 18, SATURDAY = 19, SUNDAY = 20;
