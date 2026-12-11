/**
 * When practice runs show: a mid-game planning loop, not a first-hour nag. Kept apart from drills.ts because it reads the Get operational
 * checklist, which would pull the shop modules into the daily morale path (an import cycle).
 */
import { dayIndex, type GameState } from './state';
import { homeBeds, isHome } from './blueprints';
import { isFinished } from './construction';
import { daysOfFood } from './needs';
import { OPEN_DAY, drillsOn, untrainedGoods } from './drills';

/** The basics first (a home with beds for all, a water source and a month of food) and two weeks in. */
export function drillsOpen(s: GameState): boolean {
  if (!drillsOn(s) || dayIndex(s.clock.t) < OPEN_DAY) return false;
  // the same three ticks the Get operational list shows (shelter, water, food), worked out here so this module stays out of the shop import cycle
  const fin = (kinds: string[]) => s.structures.some(st => kinds.includes(st.kind) && isFinished(st));
  const shelter = s.structures.some(st => isHome(st.kind) && isFinished(st)) && homeBeds(s) >= s.people.length;
  const water = fin(['well_hand', 'well_drilled', 'cistern', 'water_tower']);
  const food = daysOfFood(s) >= 30;
  return shelter && water && food;
}

/** The one-line readout beside Get operational, or null while drills are not open or every owned thing has a trained hand. */
export function readinessLine(s: GameState): string | null {
  if (!drillsOpen(s)) return null;
  const u = untrainedGoods(s);
  return u.length ? `Owned, nobody trained: ${u.map(x => x.own.replace(/^the /, '')).join(', ')}` : null;
}
