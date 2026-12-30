/**
 * The road of a place, derived (never saved): the world's own ground, camp and
 * county road, run through the planner (sim/roadPlan.ts). Cached per place so
 * the quote, the winter closure, the raid lanes and the world's mesh all read
 * one plan. Like sim/terrainState.ts this builds the very ground the world
 * draws (`ParcelTerrain`), headless.
 */
import { creekDist, creekY } from './creekLine';
import { ParcelTerrain, PARCEL_SIZE } from '../game/parcel/parcelTerrain';
import { pickCamp } from '../game/parcel/campSpot';
import { countyRoad, pastRoadEnd, ROAD_W, TURNAROUND_R, type RoadEnd } from '../game/region/countyRoad';
import { mulberry32 } from './rng';
import { pinSeed } from './lotSeed';
import { findCountyGaps, deckY, keepAtGrade, onGap, type CountyGap } from './countyCrossings';
import { countyProfile, countyBedOf, COUNTY_HALF, COUNTY_REACH, COUNTY_Z0, COUNTY_Z1 } from './countyBed';
import { RoadBed } from './roadBed';
import { planRoad, type RoadGround, type RoadPlan } from './roadPlan';
import type { Site } from './site';
import type { GameState } from './state';

type SiteKey = Pick<Site, 'region' | 'home' | 'lot' | 'creek' | 'timber' | 'listed' | 'entrance'> & Partial<Pick<Site, 'layout'>>;

const parcels = new Map<string, ParcelTerrain>();
const plans = new Map<string, RoadPlan>();

const keyOf = (site: SiteKey, seed: number) => `${pinSeed(site, seed)}|${site.region}|${site.creek ? 1 : 0}|${site.timber}|${JSON.stringify(site.lot ?? null)}|${JSON.stringify(site.layout ?? null)}|${site.entrance ?? ''}|${site.home.x0},${site.home.z0},${site.home.x1},${site.home.z1}`;

/** The seed a listing's road is planned with before there is a game: the lot's own, which the game then keeps for a listed lot (sim/lotSeed.ts), else a fixed one. */
export const listingSeed = (site: Pick<Site, 'lot'>): number => site.lot?.seed ?? 1;

/** The place's parcel terrain (cached). */
export function parcelFor(site: SiteKey, gameSeed: number): ParcelTerrain {
  const seed = pinSeed(site, gameSeed);
  const k = keyOf(site, seed);
  let p = parcels.get(k);
  if (!p) {
    if (parcels.size > 12) parcels.clear();
    p = new ParcelTerrain(seed, { creek: site.creek, timber: site.timber, region: site.region, lot: site.lot ?? null, home: site.home, layout: site.layout });
    attachCountyBed(p);
    parcels.set(k, p);
  }
  return p;
}

/** Kept clear of a deck on each side of the drive's center line where it meets the county road: half the drive and the turn of a truck (units; 26 ft). */
export const MOUTH_CLEAR = 1.3;

/** Everything the planner reads of the ground (`gaps`: the county road's bridges, which no gate stands beside). */
export function roadGroundOf(p: ParcelTerrain, gaps: readonly CountyGap[] = []): RoadGround {
  const lot = p.lot;
  // a dry wash (desert) is crossed like a creek: a dip
  const creek = p.wash
    ? { zAt: p.wash, waterY: (x: number) => p.naturalH(x, p.wash!(x)) - 0.02, halfWidth: 1.0 }
    : p.creek;
  return {
    // (the ground with the county road's bench in it: the way in meets the road at the road's own level)
    h: (x, z) => p.county ? p.county.apply(x, z, p.naturalH(x, z)).h : p.naturalH(x, z),
    sample: (x, z) => { const n = p.natural(x, z); return { h: p.county ? p.county.apply(x, z, n.h).h : n.h, forest: n.forest }; },
    creek,
    lakeY: p.lakeY,
    still: p.pond ? (x, z) => p.pondOff(x, z) < 1.0 : undefined,
    rock: lot ? (x, z) => lot.rock(x, z) : undefined,
    cover: (x, z) => p.natural(x, z).forest,
    // (nor in the bed of a dry wash, where the drive would begin on a slab under the road's own level)
    noGate: z => gaps.some(g => z > g.z0 - MOUTH_CLEAR && z < g.z1 + MOUTH_CLEAR) || (!!p.wash && [0, 1.5, 3].some(d => Math.abs(z - p.wash!(PARCEL_SIZE + d)) < 1.0 + 0.1 + MOUTH_CLEAR)),
  };
}

/** The stretch of the property line the entrance can be on (units of z): clear of the corners. */
export const entranceRange = (site: Pick<Site, 'home'>): [number, number] => {
  const h = site.home;
  return [Math.max(4, h.z0 + 3), Math.min(PARCEL_SIZE - 4, h.z1 - 3)];
};

/** Where the entrance is by habit (a field gate, the easement): seeded by the lot, or at the start of the causeway to an island. */
export function habitualEntrance(site: SiteKey, gameSeed: number, parcel?: ParcelTerrain): number {
  const seed = pinSeed(site, gameSeed), [zLo, zHi] = entranceRange(site), r = mulberry32(seed * 40503 + 11);
  let zc = zLo + (zHi - zLo) * (0.15 + 0.7 * r());
  const cw = (parcel ?? parcelFor(site, seed)).lot?.causeway;
  if (cw) { let bx = -Infinity; for (const q of cw.pts) if (q[0] > bx) { bx = q[0]; zc = q[1]; } }
  return zc;
}

/** Half the width of the band the planner may put the gate in. The habitual entrance is tried first with a wide one; a chosen entrance is held to a narrow one. */
const HABIT_HALF = 8, CHOSEN_HALF = 1.6;

/** The gate a family marked where a bridge of the county road stands is hung at the nearest place on the line where the road is on the ground. */
function openGate(z: number, zLo: number, zHi: number, ground: RoadGround): number {
  const ok = (v: number): boolean => v >= Math.ceil(zLo) && v <= Math.floor(zHi) && !ground.noGate!(v);
  for (let v = Math.ceil(z - CHOSEN_HALF); v <= z + CHOSEN_HALF; v++) if (ok(v)) return z;
  for (let d = 1; d < zHi - zLo; d++) for (const v of [Math.round(z) - d, Math.round(z) + d]) if (ok(v)) return v;
  return z;
}

/**
 * Plan the road of a place: from the county road, through a gate on the east line, to the yard beside the camp. The gate is where
 * the family chose (`site.entrance`, once they have), else the habitual entrance.
 */
export function roadPlanFor(site: SiteKey, gameSeed: number, parcel?: ParcelTerrain): RoadPlan {
  const seed = pinSeed(site, gameSeed), k = keyOf(site, seed);
  let plan = plans.get(k);
  if (plan) return plan;
  const p = parcel ?? parcelFor(site, seed), h = site.home;
  const camp = pickCamp(p, h);
  const yard: [number, number] = [camp.x + 2.2, camp.z + 1.2];
  const county = countyRoad(site.region, seed, site.layout);
  const fx = Math.min(h.x1, PARCEL_SIZE);
  const [zLo, zHi] = entranceRange(site), causeway = !!p.lot?.causeway;
  const chosen = !causeway && site.entrance != null ? Math.max(zLo, Math.min(zHi, site.entrance)) : null;
  const ground = roadGroundOf(p, countyGapsFor(p, county));
  const zc = chosen != null ? openGate(chosen, zLo, zHi, ground) : habitualEntrance(site, seed, p), half = chosen != null ? CHOSEN_HALF : HABIT_HALF;
  plan = planRoad({
    region: site.region, seed, ground,
    rect: { x0: h.x0, z0: h.z0, x1: fx, z1: h.z1 },
    frontage: chosen != null ? { x: fx, zMin: Math.max(zLo, zc - half), zMax: Math.min(zHi, zc + half), band: [zc - half, zc + half] } : { x: fx, zMin: zLo, zMax: zHi, band: [zc - half, zc + half] },
    county: county.x, roadHalf: ROAD_W / 2, yard, ...(site.layout?.drive === 'easy' ? { easy: true } : {}),
  });
  if (plans.size > 24) plans.clear();
  plans.set(k, plan);
  return plan;
}

/** The road of this game's place. */
export const roadPlanOf = (s: Pick<GameState, 'site' | 'seed'>): RoadPlan => roadPlanFor(s.site, s.seed);

/** The road of a listing (before there is a game): planned on the lot's own ground, so it matches the ground the family will see. */
export const listingRoad = (site: SiteKey): RoadPlan => roadPlanFor(site, listingSeed(site));

/** Tests and QA. */
export function clearRoadCaches(): void { parcels.clear(); plans.clear(); }

const gapsOf = new WeakMap<ParcelTerrain, CountyGap[]>();
/** Where the county road bridges a creek, a ravine or a gorge on this ground (the world and the headless audit read the same). Kept with the parcel: it reads only its natural ground and its own county road. */
export function countyGapsFor(p: ParcelTerrain, county: { x(z: number): number; end?: RoadEnd | null }): CountyGap[] {
  let l = gapsOf.get(p);
  if (!l) gapsOf.set(p, l = findGaps(p, county));
  return l;
}
function findGaps(p: ParcelTerrain, county: { x(z: number): number; end?: RoadEnd | null }): CountyGap[] {
  const cz = p.hasStream ? p.creek : null, ly = p.lakeY;
  const h = (z: number) => p.naturalH(county.x(z), z);
  const wet = (z: number) => (!!cz && creekDist(cz, county.x(z), z) < cz.halfWidth + 0.5) || (ly !== null && h(z) < ly + 0.05);
  const all = findCountyGaps(h, wet, -250, PARCEL_SIZE + 250).filter(g => !pastRoadEnd(county, g.z0) && !pastRoadEnd(county, g.z1));
  // (past the family's own front the road keeps to the ground, so the way in meets it: a bridge there is no longer than the water and the walls ask)
  const [f0, f1] = p.frontage;
  return all.flatMap(g => {
    if (g.z1 < f0 || g.z0 > f1) return [g];
    const k = keepAtGrade(g, { h, wet, profile: (d, z0, z1) => countyProfile(h, z => (d && onGap([d], z) ? countyDeckY(p, county, d, z) : null), z0, z1).y });
    return k ? [k] : [];
  });
}


/** The height of a county-road deck over `g` at z (the water's surface plus clearance where it spans water). */
export function countyDeckY(p: ParcelTerrain, county: { x(z: number): number }, g: CountyGap, z: number): number {
  const cz = p.hasStream ? p.creek : null, ly = p.lakeY;
  const water = Math.max(cz ? creekY(cz, county.x(z), z) : -Infinity, ly ?? -Infinity);
  return deckY(g, z, g.wet ? water + 0.35 : -Infinity);
}

/** Half the level platform of a T junction (units: 110 ft each way). */
const TEE_FLAT = 5.5;
/**
 * Grade the county road into this ground (sim/countyBed.ts): a smooth profile within the road grade, its bench and banks cut into the
 * terrain the parcel returns. Everything that builds a ParcelTerrain for a place calls this before it reads the ground.
 */
export function attachCountyBed(p: ParcelTerrain): void {
  const county = countyRoad(p.regionId, p.seed, p.layout), gaps = countyGapsFor(p, county);
  // (a T junction is a level platform a rig can turn on, both roads coming in at its height: it lies past the terrain's fine core, so it is wider than the ground's cells there)
  const e = county.end, tee = e?.kind === 'tee' ? p.naturalH(county.x(e.z), e.z) : null;
  const profile = countyProfile(z => p.naturalH(county.x(z), z), z => { const g = onGap(gaps, z); return g ? countyDeckY(p, county, g, z) : tee !== null && Math.abs(z - e!.z) < TEE_FLAT ? tee : null; }, COUNTY_Z0, COUNTY_Z1);
  const wide = (d: number): number => COUNTY_HALF + (TEE_FLAT - COUNTY_HALF) * Math.max(0, Math.min(1, (TEE_FLAT + 1 - Math.abs(d)) / 2));
  // (a road that ends has no bench past its turnaround)
  const over = TURNAROUND_R + 0.5, none: CountyGap[] = e ? [{ z0: e.dir < 0 ? -1e6 : e.z + over, z1: e.dir < 0 ? e.z - over : 1e6 } as CountyGap] : [];
  p.setCountyBed(countyBedOf(profile, county.x, none.length ? [...gaps, ...none] : gaps, e?.kind === 'dead' ? z => (Math.abs(z - e.z) < TURNAROUND_R + 0.4 ? TURNAROUND_R + 0.35 : COUNTY_HALF) : e?.kind === 'tee' ? z => wide(z - e.z) : undefined), profile);
  const sd = county.side;
  if (sd) {
    // the second road (a corner lot's, a T junction's) is graded the same way and meets the first at its own level
    const jx = e?.kind === 'tee' ? county.x(e.z) : sd.x0 > PARCEL_SIZE ? sd.x0 : sd.x1, join = p.countyProfileY(sd.z(jx)), z = (x: number) => sd.z(x);
    const pr = countyProfile(x => p.naturalH(x, z(x)), x => (join !== null && Math.abs(x - jx) < (tee !== null ? TEE_FLAT : 1.5) ? join : null), sd.x0, Math.floor(sd.x1));
    const pts = Array.from(pr.y, (y, i) => ({ x: pr.z0 + i * pr.step, z: z(pr.z0 + i * pr.step), y, half: tee !== null ? wide(pr.z0 + i * pr.step - jx) : COUNTY_HALF, reach: COUNTY_REACH }));
    p.setSideBed(new RoadBed(pts, pts.map(() => false)));
  }
}
