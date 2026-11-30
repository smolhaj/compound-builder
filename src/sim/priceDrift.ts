/**
 * Fuel and ammunition drift (money sinks, owner-approved 2026-11-30): a price is not a constant. Each year the going rate for
 * fuel and for ammunition takes a seeded step (fuel creeps up about 4 percent a year with swings of 12 percent; ammunition about
 * 3 percent with bigger swings), so a stockpile bought early is worth more each year and a late top-up costs more. A leaf module
 * (seed and clock only) so economy.ts and armory.ts can read it. Pure.
 *
 *  fuelIndex / ammoIndex  1.0 at the start, a seeded random walk by year, eased through the year, kept between 0.85 and 3
 *  freightDrift           what fuel does to every delivered order: a third of the fuel swing (freight is part of the price)
 */
import { mulberry32 } from './rng';

export interface Walk { drift: number; swing: number; salt: number }
export const FUEL_DRIFT: Walk = { drift: 0.04, swing: 0.12, salt: 4409 };
export const AMMO_DRIFT: Walk = { drift: 0.03, swing: 0.16, salt: 6113 };

/** The price index at the start of year `y` (0-based): a random walk, one step a year. */
function walk(seed: number, w: Walk, y: number): number {
  let idx = 1;
  const r = mulberry32(seed * w.salt + 17);
  for (let i = 0; i < y; i++) idx = Math.min(3, Math.max(0.85, idx * (1 + w.drift + w.swing * (r() * 2 - 1))));
  return idx;
}

/** The index on day `t` (game days since the start): eased from this year's start to the next. */
function indexAt(seed: number, w: Walk, t: number): number {
  const y = Math.max(0, Math.floor(t / 365)), f = Math.max(0, Math.min(1, (t - y * 365) / 365));
  return walk(seed, w, y) * (1 - f) + walk(seed, w, y + 1) * f;
}

export const fuelIndex = (seed: number, t: number): number => indexAt(seed, FUEL_DRIFT, t);
export const ammoIndex = (seed: number, t: number): number => indexAt(seed, AMMO_DRIFT, t);
/** The share of the fuel swing that reaches every delivered order. */
export const FREIGHT_SHARE = 0.3;
export const freightDrift = (seed: number, t: number): number => 1 + FREIGHT_SHARE * (fuelIndex(seed, t) - 1);
