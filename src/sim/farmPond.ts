/**
 * What open water on the place is good for (docs/layout/farm_ponds.md; owner, 2026-12-24: "Ponds are useful").
 * A farm pond (`Site.layout.pond`, dug where `ParcelTerrain` finds level ground) and the creek share these rules, and a pond never beats a creek:
 *
 *  Stock water  hens and stock drink from it: no buckets from the well (a lighter Livestock chore, and the coop's water off the household's use).
 *               Not in a drought, not from hot water, and not from a frozen pond (a creek keeps running).
 *  Fish         the pond's own bass and bluegill, a small sustainable take on top of the creek down the road, never past what a full creek on the
 *               place gives in a day. Overfished it thins; rested it comes back in about a year. With the stores shut others come to it too.
 *  Fire         a line of buckets or a pump and hose from the water when a building burns: best within 300 ft, half as good across the place.
 *
 * It is not drinking water, and it adds no water to the tanks or the garden (the dug `pond` kit piece does that: sim/pond.ts). Pure.
 */
import type { GameState } from './state';
import { parcelFor } from './roadState';
import { groundOf } from './terrainState';
import { creekDist } from './creekLine';
import { lakeIce, type Ice } from './waterfront';
import { inDrought } from './haying';
import type { Pt } from './perimeter';

/** The share of the Livestock chore left when the stock water themselves. */
export const STOCK_WATER_K = 0.85;
/** Fire reach: the full help inside `NEAR` units of the water (300 ft), half of it out to `FAR` (900 ft). */
export const FIRE_NEAR = 15, FIRE_FAR = 45;
/** What a full pond gives a day's fishing against a creek (0.15) and the walk to a neighbor's (0.06), what one catch takes of the pond, how fast it comes back. */
export const POND_FISH = 0.05, CREEK_FISH = 0.15, WALK_FISH = 0.06, POND_TAKE = 0.08, POND_GROW = 0.01, POND_MIN = 0.05;

/** The farm pond as it lies on this place, or null (no pond in the lay of the land, or no ground level enough to hold one). */
export const farmPond = (s: Pick<GameState, 'site' | 'seed'>) => (s.site.layout?.pond === 'yes' && !s.site.lot ? parcelFor(s.site, s.seed).pond : null);
export const hasFarmPond = (s: Pick<GameState, 'site' | 'seed'>): boolean => !!farmPond(s);
/** Ice on the pond: it freezes when a lake does. */
export const pondIce = (s: GameState): Ice => lakeIce(s);
const hot = (s: GameState): boolean => Math.floor(s.clock.t + 0.25) <= s.wild.hotUntil;

/** What the stock drink from now, or null (buckets from the well). */
export function stockWater(s: GameState): 'creek' | 'pond' | null {
  if (inDrought(s) || hot(s)) return null;
  if (s.site.creek) return 'creek';
  return hasFarmPond(s) && pondIce(s) === 'open' ? 'pond' : null;
}

/** How much open water helps at a fire at (x, z): 1 close by, a half across the place, 0 none (a drought, too far). A pond under ice gives half: a hole has to be cut. */
export function fireWaterAt(s: GameState, at: Pt): number {
  if (inDrought(s)) return 0;
  const reach = (d: number, k: number) => (d <= FIRE_NEAR ? k : d <= FIRE_FAR ? k / 2 : 0);
  const c = s.site.creek ? groundOf(s)?.creek : null, p = farmPond(s);
  return Math.max(c ? reach(creekDist(c, at[0], at[1]), 1) : 0, p ? reach(Math.hypot(at[0] - p.x, at[1] - p.z) - p.r, pondIce(s) === 'open' ? 1 : 0.5) : 0);
}

/** How full of fish the pond is, 0 to 1. */
export const pondFish = (s: GameState): number => s.wild.pond ?? 1;
/** The chance of a catch from the pond today; `effort` is the day's fishing (daily.ts huntFactor), `creek` the chance the creek already gives. Nobody fishes hot water or skim ice. */
export function pondFishChance(s: GameState, effort: number, creek: number): number {
  if (hot(s) || !hasFarmPond(s)) return 0;
  const ice = pondIce(s);
  if (ice === 'skim') return 0;
  return Math.max(0, Math.min(POND_FISH * effort * pondFish(s) * (ice === 'ice' ? 0.5 : 1), CREEK_FISH * effort - creek));
}
/** A day of the pond's fish: growth is fastest half full; with the stores shut others net it by night. `blow` is a one-time loss (ash, drought). */
export function pondFishDay(s: GameState, storesShut: boolean, blow = 1): void {
  if (s.site.layout?.pond !== 'yes') return;
  const a = pondFish(s) * blow;
  if (a >= 1 && blow === 1) return;
  s.wild.pond = Math.max(POND_MIN, Math.min(1, a + POND_GROW * a * (1 - a) * (storesShut ? 0.5 : 1)));
}
export function takePondFish(s: GameState): void { s.wild.pond = Math.max(POND_MIN, pondFish(s) - POND_TAKE); }

/** At this and over the pond is as good as full to the player. */
const PLENTY = 0.7;
/** How long the pond takes to be plentiful again if nobody fishes it, in words ('' when it is). */
export function pondRest(s: GameState): string {
  const f = pondFish(s);
  if (f > PLENTY) return '';
  const days = Math.log((PLENTY / (1 - PLENTY)) * ((1 - f) / f)) / (POND_GROW * (s.disaster.tracks.stores < 0.5 ? 0.5 : 1)), m = Math.max(1, Math.round(days / 30.4));
  return m === 1 ? 'about a month' : `about ${m} months`;
}
/** What the family still needs before anyone fishes the pond (null: they are fishing it now, out of the Hunt hours). */
export function pondFishNeeds(s: GameState, licensed: boolean, inSeason: boolean, law: boolean): string | null {
  if (s.stock.fishing_gear < 1) return 'Nobody fishes it yet: it takes fishing gear.';
  if (law && !licensed) return `Nobody fishes it yet: it takes a fishing license${inSeason ? '' : ', and the season opens in May'}.`;
  return law && !inSeason ? 'Nobody fishes it now: the season is May to October.' : null;
}

/** One line on how the pond does now (the Land, Water and Food pages); null with no pond. */
export function pondLine(s: GameState): { fish: string; fishTone?: 'good' | 'warn'; water: string; tone?: 'good' | 'warn' } | null {
  if (!hasFarmPond(s)) return null;
  const f = pondFish(s), ice = pondIce(s);
  const fish = hot(s) ? 'fallout in the water: leave the fish' : ice === 'skim' ? 'skim ice: no fishing until it opens or sets' : `${f > PLENTY ? 'plenty of bass and bluegill' : f > 0.35 ? `fished down, so fewer catches; plenty again in ${pondRest(s)} if you rest it` : `nearly fished out, so hardly a catch; plenty again in ${pondRest(s)} if you rest it`}${ice === 'ice' ? ', through a hole in the ice' : ''}`;
  const water = inDrought(s) ? 'low and muddy in the drought: no use for stock or a fire' : hot(s) ? 'fallout in it: stock drink from the well; good for a fire' : ice !== 'open' ? 'iced over: stock drink from the well; a hole gives water for a fire' : 'waters the stock and fights a fire; not for drinking';
  return { fish, fishTone: hot(s) || f <= 0.35 ? 'warn' : f > PLENTY && ice !== 'skim' ? 'good' : undefined, water, tone: inDrought(s) || hot(s) ? 'warn' : ice === 'open' ? 'good' : undefined };
}
