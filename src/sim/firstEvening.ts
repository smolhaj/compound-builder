/**
 * The first evening (pure): a short tip for the family's first dusk in camp, so the first night is not
 * silent. It says what the camp is doing (the cookfire is lit, nobody is in danger) and what to do next.
 * Shown once per world (feedbackWatcher keeps the "shown" set); never in a game that already has a roof.
 */
import { dayIndex, hourOf, type GameState } from './state';
import { isHome } from './blueprints';

/** Dusk to bedtime on the first days: the fire is lit (game/atmosphere/nightLife.firePitLit) from 17:00. */
export const EVENING_FROM = 17.5;
export const EVENING_TO = 22;
/** Only the first days of a game: a late save loaded mid-evening is not a "first" night. */
export const FIRST_EVENING_DAYS = 3;

export interface EveningTip { id: 'first_evening'; title: string; line: string; kicker: string; footer: string }

export function firstEveningTip(g: GameState): EveningTip | null {
  const h = hourOf(g.clock.t);
  if (dayIndex(g.clock.t) >= FIRST_EVENING_DAYS || h < EVENING_FROM || h >= EVENING_TO) return null;
  if (g.structures.some(s => s.finishedAt !== null && isHome(s.kind))) return null;
  return {
    id: 'first_evening',
    title: 'The first evening',
    kicker: 'Tonight',
    line: 'The family has the cookfire going and will turn in at the tent. Nothing is on the clock tonight, so eat, rest and let the day end.',
    footer: 'Next: a roof. "Lay out a starter compound" on the left shows the plan and its cost before anything is placed.',
  };
}
