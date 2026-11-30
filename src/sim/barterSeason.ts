/**
 * Seasonal scarcity for barter (GDS 10.10: "every good has a barter value that moves with local scarcity").
 * A bounded multiplier on the stock goods from the region's own calendar: food is cheap at harvest and dear in
 * the hungry gap before it, seed is dear before planting and cheap once it is in, firewood and fuel are dear in
 * winter and cheap in summer. It is scaled by how far the shops are gone (`strength`, 0 while the stores work),
 * so peacetime shelf prices do not swing. Pure.
 */
import type { StockGood } from './barter';
import { regionFor } from './climate';
import { seasons } from './regions';
import { seasonOf } from './newsPool';
import { calendarOf, type GameState } from './state';

/** The most a season moves a price either way (before the strength scale). */
export const SEASON_MIN = 0.85, SEASON_MAX = 1.25;

const FOOD: readonly StockGood[] = ['canned', 'staples', 'fresh', 'frozen'];

/** Days before the harvest window that count as the hungry gap, and before planting as the seed rush. */
export const GAP_DAYS = 60, RUSH_DAYS = 45;

const within = (doy: number, a: number, b: number) => doy >= a && doy < b;

/** The raw seasonal factor for a good on a day of the year (1 = no effect). */
export function seasonFactor(good: StockGood, doy: number, w: { garden: [number, number]; harvest: [number, number] }): number {
  const [h0, h1] = w.harvest, [g0, g1] = w.garden;
  if (FOOD.includes(good)) {
    if (within(doy, h0, h1)) return 0.88;                  // the crop is in: food is cheap
    if (within(doy, h1, h1 + 45)) return 0.95;
    if (within(doy, h0 - GAP_DAYS, h0)) return 1.2;        // the gap: last year's stores are low, this year's crop not ready
    return 1;
  }
  if (good === 'seed') {
    if (within(doy, g0 - RUSH_DAYS, g0 + 10)) return 1.25; // everyone wants seed now
    if (within(doy, g0 + 30, g1)) return 0.85;             // planting is over: what is left is cheap
    return 1;
  }
  if (good === 'firewood' || good === 'fuel') {
    const winter = seasonOf(doy) === 'winter', summer = seasonOf(doy) === 'summer';
    if (winter) return good === 'firewood' ? 1.25 : 1.12;
    if (summer) return good === 'firewood' ? 0.85 : 0.95;
    return 1;
  }
  return 1;
}

/** Multiplier for a good today at this place (clamped to the bounds; `strength` 0 returns 1). */
export function seasonMult(s: GameState, good: StockGood, strength: number): number {
  if (strength <= 0) return 1;
  const w = seasons(regionFor(s.site));
  const f = seasonFactor(good, calendarOf(s.clock).doy, w);
  const m = 1 + (f - 1) * Math.min(1, strength);
  return Math.max(SEASON_MIN, Math.min(SEASON_MAX, m));
}

/** One short word for the Neighbors panel: what the season is doing to prices (null: nothing notable). */
export function seasonNote(s: GameState): string | null {
  const w = seasons(regionFor(s.site)), doy = calendarOf(s.clock).doy;
  if (seasonFactor('canned', doy, w) > 1.1) return 'The hungry gap: food is dear until the crop comes in.';
  if (seasonFactor('canned', doy, w) < 0.9) return 'Harvest: food is cheap and neighbors have plenty.';
  if (seasonFactor('seed', doy, w) > 1.1) return 'Planting is near: seed is dear.';
  if (seasonFactor('firewood', doy, w) > 1.1) return 'Winter: firewood and fuel are dear.';
  return null;
}
