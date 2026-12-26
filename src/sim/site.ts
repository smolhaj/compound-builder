/**
 * The land you buy (GDS §10.1, decided with the user: pick the region, say
 * what you're looking for, then choose from the listings; "Savings budget";
 * "5 to 80 acres"). Each listing is randomized within the region: how big,
 * whether the creek runs through it or a quarter mile off on a neighbor's, a
 * spring, how deep and how good the groundwater is, timber, soil, and how
 * far out on the county road. The price follows the region (regions.ts, 2025
 * land values) and the features, and comes out of the family's savings, so
 * cheap land leaves more to build and stock with. Pure.
 */
import { styleOff } from './housingStyles';
import { mulberry32 } from './rng';
import { REGION_IDS, REGIONS, SIZE_FACTOR, type RegionId } from './regions';
import type { LotSpec } from './lots';
import { GW_FACTOR, lotDriveFt, lotPriceFactor, rollLot } from './lotListing';
import { driveQuote, HOUSE_NAME, improvementValue, powerQuote, type Condition, type HouseKind, type Improvements } from './improvements';
import { lengthText } from './units';
import { entrance2Range, type SecondGate } from './sideRoad';
import { facingsFor, layText, lotLay, rollLayout, type SiteLayout } from './layout';
import type { Facing } from './compass';

/** The home square on the survey grid (world units; 67 = a quarter-quarter section, 40 acres). */
export const FORTY = 67;
export interface Rect { x0: number; z0: number; x1: number; z1: number }

export type Acres = 5 | 20 | 40 | 80;
/** Where the place sits on the survey grid. Every size fronts the county road on the east (x = 67). */
export const HOME_RECT: Record<Acres, Rect> = {
  5: { x0: FORTY - 23.7, z0: 21.6, x1: FORTY, z1: 45.3 },     // ≈ 142 m square off the road, mid-forty
  20: { x0: FORTY / 2, z0: 0, x1: FORTY, z1: FORTY },         // the east half
  40: { x0: 0, z0: 0, x1: FORTY, z1: FORTY },
  80: { x0: -FORTY, z0: 0, x1: FORTY, z1: FORTY },            // the home forty and the west forty
};

export type GroundwaterQuality = 'good' | 'hard' | 'iron' | 'arsenic';
export const GW_NAME: Record<GroundwaterQuality, string> = {
  good: 'good water', hard: 'hard water (scale)', iron: 'iron in it (stains, taste)', arsenic: 'arsenic over the limit: needs treatment',
};
export type Soil = 'thin' | 'fair' | 'deep';

export interface Site {
  id: string;
  name: string;
  region: RegionId;
  acres: Acres;
  home: Rect;
  /** The creek runs through the place, or on a neighbor's land about a quarter mile off. */
  creek: boolean;
  /** A spring on the place: a small free flow, year round. */
  spring: boolean;
  /** Depth to water for a well (m). Hand-dug wells reach about 9 m. */
  gwDepth: number;
  gwQuality: GroundwaterQuality;
  /** How much timber, against the usual (0.3 open ground … 1.5 heavy timber). */
  timber: number;
  soil: Soil;
  /** Miles to town on the county road. */
  miles: number;
  /** What's on it: a house, barn, well, septic, power, a drive (raw land: nothing). */
  improvements: Improvements;
  /** The shape of the ground (sim/lots.ts): a ridge, a gorge, a bench ...; null / absent on the classic ground. */
  lot?: LotSpec | null;
  /** Which side the road is on, how the creek lies, where the woods and the house are (sim/layout.ts, save v161); absent: the old map, the road on the east. */
  layout?: SiteLayout | null;
  /** A listing rolled by the land market (not a QA lot): its ground is pinned to the lot's own seed, so the listing and the game show the same road and camp (sim/lotSeed.ts). */
  listed?: boolean;
  /** Where the family chose the entrance on the east property line (z); absent: the habitual one (sim/roadEntrance.ts). Chosen before the drive is ordered. */
  entrance?: number | null;
  /** A corner lot's second gate, on the side road (sim/secondGate.ts, save v163); absent or null: there is none and the side road only runs past. */
  entrance2?: SecondGate | null;
  price: number;
}

/** The least a listing should leave to build and stock with (the agent flags anything tighter). */
export const MIN_LEFT = 20_000;
/**
 * How the family lives in peacetime (GDS §10.7) and what they have to spend:
 * people who build a compound are roughly the top 10–15 % of households
 * (about $1M+ net worth; the US median is about $190k).
 */
export type Lifestyle = 'weekend' | 'fulltime' | 'independent';
export const LIFESTYLE: Record<Lifestyle, { name: string; blurb: string; budget: number; passive: number; jobs: boolean; ready: boolean }> = {
  weekend: { name: 'Weekend getaway', blurb: 'They keep the town house and both jobs and drive up Friday night to Sunday afternoon, on holidays and on vacations. The place stands empty the rest of the week. When the warning signs grow, they decide whether to move in for good.', budget: 450_000, passive: 0, jobs: true, ready: true },
  fulltime: { name: 'Full-time, with jobs', blurb: 'They sold the town house and live on the place. Both still work in town on weekdays.', budget: 800_000, passive: 0, jobs: true, ready: true },
  independent: { name: 'Financially independent', blurb: 'No nine-to-five: they live on the place full time on savings and investment income.', budget: 1_400_000, passive: 45_000, jobs: false, ready: true },
};
/** What the family has to spend (the land comes out of it). */
export const SAVINGS = LIFESTYLE.fulltime.budget;
export const affordable = (s: Site, budget = SAVINGS) => s.price <= budget - MIN_LEFT;

export function sitePrice(s: Omit<Site, 'price' | 'id' | 'name'>): number {
  const r = REGIONS[s.region];
  let k = 1;
  if (s.creek) k *= 1.35;
  if (s.spring) k *= 1.12;
  k *= s.gwDepth < 12 ? 1.1 : s.gwDepth > 100 ? 0.85 : 1;
  k *= s.gwQuality === 'arsenic' ? 0.8 : s.gwQuality === 'iron' ? 0.93 : 1;
  k *= s.timber > 1.1 ? 1.08 : s.timber < 0.5 ? 0.95 : 1;
  k *= s.soil === 'deep' ? 1.1 : s.soil === 'thin' ? 0.9 : 1;
  k *= 1 + 0.2 * Math.max(0, 1 - s.miles / 20);       // close to town costs more
  if (s.layout?.creek === 'front') k *= 0.9;           // the drive needs its own way over the creek
  k *= lotPriceFactor(s);                              // flat pads and an easy road raise it, a lake raises it, cliffs lower it
  return Math.round(s.acres * r.perAcre * SIZE_FACTOR[s.acres] * k / 500) * 500 + improvementValue(s.improvements, s.gwDepth);
}

/** The place as it always was before listings (old saves, tests): 40 acres in the Mountain West, the creek through it. */
/** Raw land: nothing on it (sim/improvements.ts). */
export const RAW: Improvements = { house: null, barn: null, well: null, septic: null, power: false, poleFt: 0, drive: false, driveFt: 0 };
/** The old place (old saves, tests): raw land, with power and a drive at the road. */
export const CLASSIC_IMPROVEMENTS: Improvements = { ...RAW, power: true, drive: true };

export const CLASSIC: Site = {
  id: 'classic', name: 'The old place', region: 'mountain_west', acres: 40, home: HOME_RECT[40], creek: true, spring: false,
  gwDepth: 8, gwQuality: 'good', timber: 1, soil: 'fair', miles: 12, improvements: CLASSIC_IMPROVEMENTS, price: 0,
};

/** County roads the listings sit on (each listing is named for its road, so no two read alike). */
const ROADS = ['Cedar Creek', 'Old Mill', 'Haskell', 'Stony Point', 'Bear Hollow', 'Quarry', 'Sawtooth', 'Miller', 'Juniper Flat', 'Coyote Ridge', 'Schoolhouse', 'Pine Bench', 'Dutchman', 'Elk Draw', 'Lone Tree', 'Spring Gulch', 'Badger', 'Two Mile', 'Cottonwood', 'Hatchery'];
const KIND: Record<Acres, string[]> = { 5: ['lot', 'parcel'], 20: ['twenty', 'parcel'], 40: ['forty', 'quarter-quarter'], 80: ['eighty', 'half quarter'] };

/** What the family is looking for (the filters on the listings). */
export interface LandWish {
  acres: Acres | 'any';
  water: 'creek' | 'spring' | 'dry' | 'any';
  timber: 'open' | 'some' | 'heavy' | 'any';
  town: 'near' | 'far' | 'any';
  /** Raw land, or with a house on it. */
  built?: 'raw' | 'house' | 'any';
}
export const ANY_WISH: LandWish = { acres: 'any', water: 'any', timber: 'any', town: 'any', built: 'any' };

/**
 * What's on a listing (`r` its own random stream): about two in five come
 * improved (more of the small lots near town); which kind of house follows
 * the region's housing stock. Old farmhouses (1920–1975)
 * and manufactured homes (1985–2005) need work; a newer cabin or log house
 * (2005–2020) is sound.
 */
export function rollImprovements(r: () => number, acres: Acres, miles: number, gwDepth: number, want: 'raw' | 'house' | 'any' = 'any', region: RegionId = 'mountain_west'): Improvements {
  const improved = want === 'house' ? true : want === 'raw' ? false : r() < (acres === 5 ? 0.55 : 0.4);
  const driveFt = Math.round((acres === 5 ? 150 + r() * 250 : 300 + r() * 1000) / 10) * 10;
  if (!improved) {
    const poleFt = Math.round((acres === 5 ? 80 + r() * 600 : 200 + r() * 1200 + miles * 40 * r()) / 10) * 10;
    return { ...RAW, poleFt, driveFt };
  }
  const cond = (pGood: number, pFair: number): Condition => { const x = r(); return x < pGood ? 'good' : x < pGood + pFair ? 'fair' : 'poor'; };
  // the region's housing stock (regions.ts houses): Mountain West 45 / 35 / 13 / 7
  const h = r(), m = REGIONS[region].houses;
  const kind: HouseKind = h < m.farmhouse ? 'farmhouse' : h < m.farmhouse + m.trailer ? 'trailer' : h < m.farmhouse + m.trailer + m.timber_cabin ? 'timber_cabin' : 'log_house';
  const old = kind === 'farmhouse' || kind === 'trailer';
  const built = kind === 'farmhouse' ? 1920 + Math.round(r() * 55) : kind === 'trailer' ? 1985 + Math.round(r() * 20) : 2005 + Math.round(r() * 15);
  const house = old
    ? { kind, built, roof: cond(0.25, 0.45), wiring: cond(kind === 'farmhouse' ? 0.2 : 0.4, 0.45), plumbing: cond(0.3, 0.45) }
    : { kind, built, roof: 'good' as Condition, wiring: 'good' as Condition, plumbing: 'good' as Condition };
  const barn = r() < (acres === 5 ? 0.15 : acres === 20 ? 0.4 : 0.6) ? { built: 1910 + Math.round(r() * 90), roof: cond(0.35, 0.4) } : null;
  return {
    house, barn,
    well: { pump: gwDepth > 0 ? cond(0.5, 0.35) : 'good' },
    septic: { field: cond(0.55, 0.3) },
    power: true, poleFt: 0, drive: true, driveFt,
  };
}

/**
 * Listings for this seed, region and wish: six parcels. With no size asked
 * for, the first four are one of each size; with no water asked for, at
 * least one has the creek and one is dry. Prices follow the region and the
 * features; some may be over budget (the card says so).
 */
export function listings(seed: number, region: RegionId = 'mountain_west', wish: LandWish = ANY_WISH, n = 6, budget = SAVINGS): Site[] {
  const R = REGIONS[region];
  const r = mulberry32(seed * 977 + 13 + REGION_IDS.indexOf(region) * 7919);
  const ri = mulberry32(seed * 3301 + 71 + REGION_IDS.indexOf(region) * 104729);
  const sizes: Acres[] = [5, 20, 40, 80];
  const creekAt = Math.floor(r() * 4), dryAt = (creekAt + 1 + Math.floor(r() * 3)) % 4;
  const out: Site[] = [], sides: Facing[] = [];
  for (let k = 0; k < n; k++) {
    const acres: Acres = wish.acres !== 'any' ? wish.acres : k < 4 ? sizes[k] : sizes[Math.floor(r() * 4)];
    const roll = r();
    const creek = wish.water === 'creek' ? true : wish.water === 'spring' || wish.water === 'dry' ? false
      : k === creekAt ? true : k === dryAt ? false : roll < R.creekOdds;
    const spring = wish.water === 'spring' ? true : wish.water === 'dry' ? false : !creek && r() < R.springOdds;
    const [g0, g1] = R.gwDepth;
    const gwDepth = Math.round(creek || spring ? g0 + (g1 - g0) * 0.35 * r() : g0 + (g1 - g0) * r());
    const q = r(), b = R.gwBad;
    const gwQuality: GroundwaterQuality = q < b.arsenic ? 'arsenic' : q < b.arsenic + b.iron ? 'iron' : q < b.arsenic + b.iron + b.hard ? 'hard' : 'good';
    const [t0, t1] = R.timber;
    const tw = wish.timber === 'open' ? [t0, Math.min(t1, 0.5)] : wish.timber === 'heavy' ? [Math.max(t0, 1.15), Math.max(t1, 1.3)] : wish.timber === 'some' ? [Math.max(t0, 0.5), Math.min(t1, 1.1)] : [t0, t1];
    const timberRoll = Math.round((tw[0] + (tw[1] - tw[0]) * r()) * 10) / 10;
    const s = r();
    const soilRoll: Soil = s < R.soil.thin ? 'thin' : s > 1 - R.soil.deep ? 'deep' : 'fair';
    const m = r();
    const ts = R.townScale ?? 1;
    const miles = Math.max(1, Math.round((wish.town === 'near' ? 2 + m * 8 : wish.town === 'far' ? 15 + m * 20 : acres === 5 ? 3 + m * 8 : 6 + m * 22) * ts));
    // the shape of the ground (sim/lotListing.ts), rolled on its own stream so the rest of the listing is what it always was
    const lotR = mulberry32(seed * 6007 + REGION_IDS.indexOf(region) * 131 + k * 17 + 5);
    const lr = rollLot(lotR, region, acres, wish.water !== 'any' ? wish.water : k === creekAt ? 'creek' : k === dryAt ? 'dry' : 'any', seed);
    // a forest clearing is heavy timber on forest soil: strong lumber, little ground for a field
    const clearing = lr?.spec.kind === 'forest_clearing', timber = clearing ? Math.max(1.3, timberRoll) : timberRoll, soil: Soil = clearing && soilRoll === 'deep' ? 'fair' : soilRoll;
    const gwLot = lr ? Math.max(3, Math.min(140, Math.round(gwDepth * GW_FACTOR[lr.spec.kind]))) : gwDepth;
    const improved = rollImprovements(ri, acres, miles, gwLot, wish.built ?? 'any', region);
    // which side the road is on, how the water lies, the woods and the house (sim/layout.ts), on a stream of its own too
    const layout = rollLayout(mulberry32(seed * 9176 + REGION_IDS.indexOf(region) * 389 + k * 61 + 7), region, acres, lr?.spec ?? null, lr ? lr.creek : creek, sides);
    sides.push(layout.facing!);
    const lot = lr ? { ...lr.spec, ...lotLay(lr.spec, layout.facing!) } : null;
    // the drive is as long as the run from the county road up to the best flat on this ground
    const driveFt = lr ? lotDriveFt({ lot, home: HOME_RECT[acres] }) : null;
    const improvements = driveFt ? { ...improved, driveFt } : improved;
    const base = { region, acres, home: HOME_RECT[acres], creek: lr ? lr.creek : creek, spring: lr ? lr.spring : spring, gwDepth: gwLot, gwQuality, timber, soil, miles, improvements, lot, layout, ...(lr ? { listed: true as const } : {}) };
    out.push({ id: `${region}-${k}`, name: `${ROADS[Math.floor(r() * ROADS.length)]} Road ${KIND[acres][Math.floor(r() * 2)]}`, ...base, price: sitePrice(base) });
  }
  // nothing in budget on an open search: the agent finds something that is (small, dry, way out)
  if (wish.acres === 'any' && !out.some(l => affordable(l, budget))) {
    const last = out[n - 1];
    // (the mountain lot it stands in for may front north; climbing ground with no lot never does)
    const sides5 = facingsFor(region, null, 5), facing: Facing = last.layout?.facing && sides5.includes(last.layout.facing) ? last.layout.facing : 'E';
    const cheap = { ...last, lot: null, layout: { facing }, acres: 5 as Acres, home: HOME_RECT[5], creek: false, spring: false, timber: Math.min(last.timber, 0.6), miles: 24, name: 'Two Mile Road lot', improvements: { ...RAW, poleFt: 400, driveFt: 200 } };
    out[n - 1] = { ...cheap, price: sitePrice(cheap) };
  }
  return out;
}

const rangeMemo = new Map<RegionId, [number, number]>();
/**
 * What land in a region actually lists for, per acre (the middle 80% of a sample of listings, so the setup card
 * quotes the same price model the listings use, size and features included).
 */
export function landPriceRange(region: RegionId): [number, number] {
  const hit = rangeMemo.get(region);
  if (hit) return hit;
  const per: number[] = [];
  for (let seed = 1; seed <= 10; seed++) for (const l of listings(seed, region, { ...ANY_WISH, built: 'raw' }, 6, Infinity)) per.push(l.price / l.acres);
  per.sort((a, b) => a - b);
  const q = (f: number) => Math.round(per[Math.min(per.length - 1, Math.floor(f * per.length))] / 100) * 100;
  const out: [number, number] = [q(0.1), q(0.9)];
  rangeMemo.set(region, out);
  return out;
}

export interface Fact { label: string; value: string; tone?: 'good' | 'bad' }
/** The listing card's rows. `pond`: the ground really holds the farm pond the layout asks for (sim/farmPond.ts hasFarmPond; a caller with the game's seed knows). */
export function siteFacts(s: Site, pond = s.layout?.pond === 'yes' && !s.lot): Fact[] {
  return [
    { label: 'Lay', value: layText(pond ? s.layout : { ...s.layout, pond: undefined }, s.creek, !!s.lot) },
    ...(entrance2Range(s) ? [{ label: 'Second road', value: 'Room for a second gate: nearer for trucks and visitors, but half again as many people pass and a raid has two ways in' }] : []),
    { label: 'Water', value: !s.creek && !s.spring && s.lot && (s.lot.kind === 'ridge' || s.lot.kind === 'mesa' || s.lot.kind === 'saddle') ? `Dry heights: the well is ${lengthText(s.gwDepth)} down, haul or catch the rest` : s.creek ? 'Creek runs through' : s.spring ? 'Spring, no creek' : s.region === 'desert' ? 'Dry: a wash runs only after storms' : 'Dry (creek on the neighbor\'s)', tone: s.creek || s.spring ? 'good' : 'bad' },
    ...(pond ? [{ label: 'Pond', value: 'Farm pond: stock water, a few fish, water for a fire', tone: 'good' as const }] : []),
    { label: 'Well', value: `${lengthText(s.gwDepth)}${s.gwDepth <= 9 ? ' (hand-dug OK)' : ''}`, tone: s.gwDepth <= 20 ? 'good' : s.gwDepth > 90 ? 'bad' : undefined },
    { label: 'Groundwater', value: GW_SHORT[s.gwQuality], tone: s.gwQuality === 'good' ? 'good' : s.gwQuality === 'arsenic' ? 'bad' : undefined },
    { label: 'Timber', value: s.timber > 1.1 ? 'Heavy' : s.timber < 0.5 ? 'Open ground' : 'Some' },
    { label: 'Soil', value: s.soil === 'deep' ? 'Deep' : s.soil === 'thin' ? 'Thin, rocky' : 'Fair', tone: s.soil === 'deep' ? 'good' : s.soil === 'thin' ? 'bad' : undefined },
    { label: 'Town', value: `${s.miles} mi` },
  ];
}
/** The listing card's "on the place" rows: the house and its condition, barn, well, septic, power, drive. */
export function builtFacts(s: Site): Fact[] {
  const i = s.improvements, out: Fact[] = [];
  const word = (c: Condition) => c === 'good' ? 'good' : c === 'fair' ? 'fair' : 'poor';
  const tone = (cs: Condition[]) => cs.includes('poor') ? 'bad' as const : cs.every(c => c === 'good') ? 'good' as const : undefined;
  if (i.house) {
    const h = i.house;
    out.push({ label: 'House', value: `${HOUSE_NAME[h.kind]}, ${h.built}`, tone: tone([h.roof, h.wiring, h.plumbing]) === 'good' ? 'good' : undefined });
    if (h.kind === 'farmhouse' || h.kind === 'trailer') out.push({ label: '', value: `roof ${word(h.roof)} · wiring ${word(h.wiring)} · plumbing ${word(h.plumbing)}`, tone: tone([h.roof, h.wiring, h.plumbing]) });
  } else out.push({ label: 'House', value: 'None: raw land' });
  if (i.barn) out.push({ label: 'Barn', value: `${i.barn.built}, roof ${word(i.barn.roof)}`, tone: i.barn.roof === 'poor' ? 'bad' : undefined });
  if (i.well) out.push({ label: 'Well', value: i.well.pump === 'poor' ? 'Drilled, pump worn out' : 'Drilled, pump in', tone: i.well.pump === 'poor' ? 'bad' : 'good' });
  if (i.septic) out.push({ label: 'Septic', value: i.septic.field === 'poor' ? 'In, leach field failing' : 'In', tone: i.septic.field === 'poor' ? 'bad' : 'good' });
  const pq = powerQuote(i, s), dq = driveQuote(i, s);
  out.push(i.power ? { label: 'Power', value: 'On the grid', tone: 'good' } : { label: 'Power', value: `${i.poleFt.toLocaleString('en-US')} ft to the pole (~$${Math.round(pq.usd / 1000)}k)`, tone: 'bad' });
  out.push(i.drive ? { label: 'Drive', value: 'Gravel', tone: 'good' } : { label: 'Drive', value: `None: ${(dq.plan ? dq.plan.lengthFt : i.driveFt).toLocaleString('en-US')} ft (~$${Math.round(dq.usd / 1000)}k)`, tone: 'bad' });
  return out;
}

const GW_SHORT: Record<GroundwaterQuality, string> = { good: 'Good', hard: 'Hard', iron: 'Iron', arsenic: 'Arsenic: treat it' };

/** Land beyond the home forty that comes with the place (the 80's west forty), for planting and pins. */
export function homeOutsideForty(s: Site): Rect[] {
  const h = s.home;
  return h.x0 < 0 ? [{ x0: h.x0, z0: h.z0, x1: 0, z1: h.z1 }] : [];
}

/** Why a piece can't go on this land (null = it can): a hand-dug well needs water within about 9 m. */
export function siteProblem(s: Site, kind: string): string | null {
  if (kind === 'well_hand' && s.gwDepth > 9) return `Water is ${lengthText(s.gwDepth)} down here: too deep to dig by hand (drill a well)`;
  return styleOff(s, kind);   // the housing styles: logs need timber, adobe a dry climate, the lodge a slope (sim/housingStyles.ts)
}

/** What the driller charges past the usual 60 m bore ($/m, about $45 a foot). */
export const DRILL_PER_M = 150;
export const drillExtra = (s: Site) => Math.max(0, s.gwDepth - 60) * DRILL_PER_M;

/** Crop yield by soil. */
export const SOIL_YIELD: Record<Soil, number> = { thin: 0.75, fair: 1, deep: 1.2 };
/** A spring's flow (L a day, carried: no pressure without a pump). */
export const SPRING_LPD = 1200;
