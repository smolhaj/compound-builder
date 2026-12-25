/**
 * What the land gives (docs/depth/wild_food_water.md). Pure, seeded, Standard only.
 * Foraging by region and season, the long memory of overhunting, trap lines and waterfowl,
 * and water by terrain: creek and spring seasons, spring boxes, the aquifer's dry and wet years.
 * Cozy and Hardcore skip every hook here (`landDepthOn`), so they replay as before.
 */
import type { GameState } from './state';
import { calendarOf } from './state';
import type { RegionId } from './regions';
import { REGIONS } from './regions';
import { mulberry32 } from './rng';
import { ownedAcres } from './wildlife';
import { hasFarmPond } from './farmPond';

export const landDepthOn = (s: GameState): boolean => (s.disaster.difficulty ?? 'standard') === 'standard';

// ── foraging ──
export type ForageId = 'greens' | 'berries' | 'nuts' | 'mushrooms';
export const FORAGE_IDS: ForageId[] = ['greens', 'berries', 'nuts', 'mushrooms'];
export interface ForageKind { id: ForageId; name: string; windows: Array<[number, number]>; calPerHour: number; perAcre: number; what: string }
export const FORAGE: Record<ForageId, ForageKind> = {
  greens: { id: 'greens', name: 'Wild greens', windows: [[95, 165]], calPerHour: 150, perAcre: 1500, what: 'ramps, nettle, dandelion, lamb\'s-quarters' },
  berries: { id: 'berries', name: 'Berries', windows: [[170, 255]], calPerHour: 300, perAcre: 3000, what: 'blackberry, huckleberry, serviceberry, elderberry' },
  nuts: { id: 'nuts', name: 'Nuts', windows: [[258, 325]], calPerHour: 700, perAcre: 5000, what: 'acorn, hickory, walnut, pecan, pinyon' },
  mushrooms: { id: 'mushrooms', name: 'Mushrooms', windows: [[112, 150], [262, 305]], calPerHour: 120, perAcre: 600, what: 'morel, chanterelle, hen of the woods' },
};
/** How rich the region's woods and fields are in each (1 = middling). Greens, berries, nuts, mushrooms. */
export const FORAGE_RICH: Record<RegionId, [number, number, number, number]> = {
  mountain_west: [0.7, 0.9, 0.1, 0.5], appalachia: [1, 1.1, 1.4, 1.2], desert: [0.3, 0.2, 0.5, 0.1], north_woods: [0.8, 1.3, 0.4, 1],
  plains: [0.6, 0.6, 0.3, 0.3], pnw: [1, 1.4, 0.5, 1.4], upper_midwest: [0.9, 1, 0.9, 0.8], new_england: [0.9, 1, 1.1, 1],
  ozarks: [1, 1.1, 1.3, 1], hill_country: [0.7, 0.7, 1, 0.3], rust_belt: [0.8, 0.8, 1, 0.6],
};
export const richOf = (s: GameState, k: ForageId): number => FORAGE_RICH[s.site.region][FORAGE_IDS.indexOf(k)];
export const forageInSeason = (doy: number, k: ForageId): boolean => FORAGE[k].windows.some(([a, b]) => doy >= a && doy <= b);
/** Timber and fields both feed foragers; a bare place gives about half. */
const habitatK = (s: GameState): number => 0.5 + 0.5 * Math.min(1.4, s.site.timber);
/** Calories a person-hour of picking brings now (density and skill; not yet picked-over). */
export function calPerHour(s: GameState, k: ForageId, skill: number): number {
  const dens = Math.min(1.3, 0.5 + 0.6 * richOf(s, k) * habitatK(s));
  return FORAGE[k].calPerHour * dens * (0.8 + 0.07 * skill);
}
/** Calories of a kind the place gives in a season, all picked (acres, region and timber). */
export const seasonCapacity = (s: GameState, k: ForageId): number => FORAGE[k].perAcre * Math.max(1, ownedAcres(s)) * richOf(s, k) * habitatK(s);
export const pickedLeft = (s: GameState, k: ForageId): number => s.wild.forage?.[k] ?? 1;

export interface ForageResult { fresh: number; dry: number }
const NONE: ForageResult = { fresh: 0, dry: 0 };
const bestHunter = (s: GameState): number => Math.max(0, ...s.people.filter((p, i) => !p.kid && s.personState[i]?.needs.died == null).map(p => p.skills.hunter));

/** Once a day: the family picks with a share of yesterday's Hunt hours; the picked-over bars refill out of season. */
export function forageDay(s: GameState, hunt: number): ForageResult {
  if (!landDepthOn(s)) return NONE;
  const w = s.wild, doy = calendarOf(s.clock).doy, day = Math.floor(s.clock.t + 0.25);
  const bar = (w.forage ??= {});
  for (const k of FORAGE_IDS) if (!forageInSeason(doy, k)) bar[k] = Math.min(1, (bar[k] ?? 1) + (1 - (bar[k] ?? 1)) * 0.012);
  const hours = Math.min(6, hunt * 0.3);
  if (hours <= 0.2) return NONE;
  const skill = bestHunter(s), hungry = s.disaster.tracks.stores < 0.5 || s.stock.fresh < 0.5;
  const kinds = FORAGE_IDS.filter(k => forageInSeason(doy, k) && richOf(s, k) >= 0.25 && (k !== 'mushrooms' || skill >= 2 || hungry));
  if (!kinds.length) return NONE;
  const r = mulberry32(s.seed * 7919 + day * 31 + 17);
  const out: ForageResult = { fresh: 0, dry: 0 };
  // pickers go where it pays: the best patch first, a second one when the first is picked over; mushrooms always get a quarter of the hours (the prize everyone hunts)
  const eff = (k: ForageId) => calPerHour(s, k, skill) * (0.25 + 0.75 * (bar[k] ?? 1));
  const plain = kinds.filter(k => k !== 'mushrooms').sort((x, y) => eff(y) - eff(x)), shrooms = kinds.includes('mushrooms');
  const share: Partial<Record<ForageId, number>> = {};
  const rest = shrooms ? 0.75 : 1;
  if (shrooms) share.mushrooms = 0.25;
  if (plain.length) { const first = plain[0], poor = (bar[first] ?? 1) < 0.3 && plain.length > 1; share[first] = rest * (poor ? 0.5 : 1); if (poor) share[plain[1]] = rest * 0.5; }
  for (const k of kinds) {
    const h = hours * (share[k] ?? 0);
    if (h <= 0) continue;
    const left = bar[k] ?? 1, cal = h * calPerHour(s, k, skill) * (0.25 + 0.75 * left);
    bar[k] = Math.max(0.02, left - cal / seasonCapacity(s, k));
    if (k === 'nuts') out.dry += cal; else out.fresh += cal;
    if (k === 'mushrooms' && r() < 0.03 * Math.max(0.1, 1 - skill / 4.5)) {
      const living = s.personState.filter(ps => ps.needs.died == null && !ps.needs.left);
      const ps = living[Math.floor(r() * living.length)];
      if (ps) { const bad = r() < 0.1; ps.needs.hurt.push({ what: 'mushroom poisoning', sev: bad ? 60 : 30, ...(bad ? { trauma: true } : {}) }); w.poisoned = (w.poisoned ?? 0) + 1; }
    }
  }
  return out;
}

// ── overhunting memory ──
export const pressureOf = (s: GameState): number => (landDepthOn(s) ? s.wild.pressure ?? 0 : 0);
/** The most full the woods can get with the pressure on them (1 with none, 0.6 at the worst). */
export const abundanceCap = (s: GameState): number => 1 - 0.4 * pressureOf(s);
/** Recovery runs slower under pressure (1 with none, 0.4 at the worst). */
export const recoveryK = (s: GameState): number => 1 - 0.6 * pressureOf(s);
/** A kill leaves a mark: bigger on a small place (the same animals again and again). */
export function addPressure(s: GameState, share: number): void {
  if (!landDepthOn(s)) return;
  s.wild.pressure = Math.min(1, (s.wild.pressure ?? 0) + Math.min(0.08, share * 0.35));
}
/** Years of rest clear it: about eight from the worst. */
export function pressureDay(s: GameState): void {
  if (!landDepthOn(s) || !(s.wild.pressure! > 0)) return;
  s.wild.pressure = Math.max(0, s.wild.pressure! - 0.00035);
}

// ── game seasons the base module lacks ──
/** Ducks and geese come down the flyway in the fall and stay while the water is open. */
export const waterfowlSeason = (doy: number): boolean => doy >= 275 || doy <= 45;
export function waterfowlHere(s: GameState): boolean {
  return REGIONS[s.site.region].game.includes('waterfowl') && (s.site.creek || s.structures.some(x => x.kind === 'pond' && x.stage >= 5) || hasFarmPond(s));
}
/** Fall and winter, when furs are prime and the small game is moving. */
export const trapSeason = (doy: number): boolean => doy >= 290 || doy <= 75;
export const TRAP_LINE_USD = 140, SPRING_BOX_USD = 450;

// ── water by terrain ──
/** A seeded wet or dry factor for a year from the region's rain: 0.55 (a bad dry year) to 1.45 (a wet one). */
export function yearWet(s: GameState, year: number): number {
  const r = mulberry32(s.seed * 4093 + year * 131 + 7);
  return Math.max(0.55, Math.min(1.45, 1 + (r() + r() - 1) * 0.55));
}
export const aquiferOf = (s: GameState): number => (landDepthOn(s) ? s.wild.aquifer ?? 1 : 1);
/** The water table through the years: dry years draw it down (a shallow one fastest), wet ones fill it back. */
export function aquiferDay(s: GameState): void {
  if (!landDepthOn(s)) return;
  const year = calendarOf(s.clock).year, a = s.wild.aquifer ?? 1;
  const wet = yearWet(s, year), shallow = s.site.gwDepth < 20, rate = shallow ? 0.0012 : 0.0005;
  s.wild.aquifer = Math.max(0.55, Math.min(1, a + (wet - 1) * rate * (wet < 1 ? 1 : 0.8)));
}
/** How much a well's yield swings with the table: a hand-dug well most, a deep drilled one least. */
export function aquiferK(s: GameState, kind: string): number {
  if (!landDepthOn(s)) return 1;
  const a = aquiferOf(s);
  if (kind === 'well_hand') return a < 0.62 ? 0 : Math.max(0.2, 1 - (1 - a) * 1.6);
  const sens = s.site.gwDepth < 20 ? 0.8 : s.site.gwDepth >= 60 ? 0.3 : 0.55;
  return 1 - (1 - a) * sens;
}
const snowy = (s: GameState): boolean => REGIONS[s.site.region].snowCm >= 60;
export interface CreekNow { flow: number; turbid: boolean; label: string }
/** The creek by season: snowmelt runs high and muddy in snow country, late summer runs low. */
export function creekNow(s: GameState): CreekNow {
  const doy = calendarOf(s.clock).doy;
  if (snowy(s) && doy >= 95 && doy <= 150) return { flow: 1.8, turbid: true, label: 'running high and muddy with snowmelt' };
  if (doy >= 200 && doy <= 270) return { flow: 0.55 * (0.6 + 0.4 * aquiferOf(s)), turbid: false, label: 'low and slow' };
  if (doy >= 60 && doy <= 150) return { flow: 1.2, turbid: false, label: 'up with the spring rains' };
  return { flow: 1, turbid: false, label: 'running steady' };
}
export const hasSpringBox = (s: GameState): boolean => (s.stock.spring_box ?? 0) >= 1;
/** A spring's flow against its usual: the melt peak and the late-summer low, the table, and the box that catches it all. */
export function springK(s: GameState): number {
  if (!landDepthOn(s)) return 1;
  const doy = calendarOf(s.clock).doy;
  const season = snowy(s) && doy >= 100 && doy <= 160 ? 1.35 : doy >= 200 && doy <= 270 ? 0.75 : 1;
  return season * (1 - (1 - aquiferOf(s)) * 0.5) * (hasSpringBox(s) ? 1.25 : 1);
}
/** Gallons a 1,000 sq ft roof catches in a year here, 80 percent captured. */
export const roofCatchGal = (s: GameState): number => Math.round(1000 * REGIONS[s.site.region].rainMm * 0.0393700787 * 0.623 * 0.8 / 10) * 10;
