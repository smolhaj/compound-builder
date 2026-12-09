/**
 * Terrain hazards by region (docs/depth/terrain_hazards.md): slow, readable ground hazards tied to the lot's geometry and the region. Standard
 * difficulty only: on Cozy and Hardcore every entry point returns before it reads or writes state, so those runs replay exactly as before.
 *
 * Every hazard is `events a year` (region x lot kind) times `the chance one building is hit when it happens` (geometry, material, works). The
 * product is the yearly chance the readouts show, so the number the player reads is the number the dice roll. Events roll from a seeded stream
 * of their own. Pure; no three.js.
 */
import { Ground, readout, ROCKFALL_MIN, ROCKFALL_PER_U } from './siting';
import { siteLot } from './lotListing';
import { LAKE_Y, type LotField } from './lots';
import type { RegionId } from './regions';
import type { Site } from './site';
import type { Rect } from './land';
import { calendarOf, dayIndex, type GameState, type Structure } from './state';
import { mulberry32 } from './rng';
import { isFinished, knockBack } from './construction';
import { blueprintOf } from './construction';
import { isHome } from './blueprints';
import { premium, materialsValue } from './paperwork';
import { domeImmune, shelterLine } from './domeShelter';
import { wallHoldsAt, wallOf } from './retaining';
import { nearDrain } from './drainage';
import { rainStormOn, weatherOf } from './weatherThreats';
import { lengthText } from './units';

export type HazardKind = 'slump' | 'rockfall' | 'avalanche' | 'ice_jam' | 'canyon_flood' | 'quake' | 'sinkhole';
export const HAZARD_KINDS: readonly HazardKind[] = ['slump', 'rockfall', 'avalanche', 'ice_jam', 'canyon_flood', 'quake', 'sinkhole'];

export const HAZARD_NAME: Record<HazardKind, string> = {
  slump: 'Landslide', rockfall: 'Rockfall', avalanche: 'Avalanche', ice_jam: 'Ice jam and bank shift', canyon_flood: 'Canyon flash flood', quake: 'Earthquake', sinkhole: 'Sinkhole',
};

export type RiskBand = 'low' | 'moderate' | 'high';
/** A yearly chance under this is not worth a line. */
export const SHOW_MIN = 0.01;
export const bandOf = (p: number): RiskBand | null => (p < SHOW_MIN ? null : p < 0.03 ? 'low' : p < 0.07 ? 'moderate' : 'high');

/** "about 1 year in 9" for a yearly chance. */
export const oddsText = (p: number): string => `about 1 year in ${Math.max(2, Math.round(1 / Math.max(p, 0.001)))}`;

/** Events a year at a place of this region (nominal: a slide season, a damaging shake, a jam). Absent = 0. */
export const EVENTS: Record<HazardKind, Partial<Record<RegionId, number>>> = {
  slump: { pnw: 1.0, appalachia: 0.9, new_england: 0.6, mountain_west: 0.5, ozarks: 0.5, rust_belt: 0.4, north_woods: 0.25, hill_country: 0.2, upper_midwest: 0.15, desert: 0.15, plains: 0.05 },
  rockfall: { mountain_west: 1.0, pnw: 0.9, appalachia: 0.8, new_england: 0.6, desert: 0.6, ozarks: 0.5, north_woods: 0.4, rust_belt: 0.3, hill_country: 0.3, upper_midwest: 0.15, plains: 0.05 },
  avalanche: { mountain_west: 0.8, pnw: 0.5 },
  ice_jam: { north_woods: 0.6, upper_midwest: 0.55, new_england: 0.55, mountain_west: 0.45, plains: 0.3, rust_belt: 0.3, appalachia: 0.2, ozarks: 0.12, pnw: 0.1 },
  canyon_flood: { desert: 0.9, hill_country: 0.9, ozarks: 0.7, appalachia: 0.6, mountain_west: 0.5, pnw: 0.25, plains: 0.2, rust_belt: 0.2, upper_midwest: 0.15, new_england: 0.2, north_woods: 0.1 },
  quake: { pnw: 0.035, mountain_west: 0.03, ozarks: 0.025, desert: 0.02, appalachia: 0.006, new_england: 0.005, plains: 0.004, rust_belt: 0.003, hill_country: 0.003, upper_midwest: 0.002, north_woods: 0.002 },
  sinkhole: { ozarks: 0.5, hill_country: 0.35, appalachia: 0.3, upper_midwest: 0.12, rust_belt: 0.08, new_england: 0.02 },
};

/** How a lot kind scales the hazards that read the lot as a whole (the others read the ground itself). The lots-2 kinds are named for when that branch lands. */
export const LOT_K: Partial<Record<HazardKind, Record<string, number>>> = {
  slump: { hillside: 1.2, bluff: 1.1, canyon_mouth: 1, alpine_bowl: 1, lake_cove: 0.9, bench: 0.9, gorge: 1, saddle: 0.8, ridge: 0.6, mesa: 0.5, plateau: 0.5, river_bend: 0.6, island: 0.1 },
  ice_jam: { river_bend: 1.5, bench: 1, hillside: 0.5, gorge: 0.4, canyon_mouth: 0.4 },
  canyon_flood: { canyon_mouth: 1.4, gorge: 1, bench: 0.5, river_bend: 0.4, hillside: 0.4 },
};

/** Conditional chance one building is hit when the event comes, at full exposure. */
const COND: Record<HazardKind, number> = { slump: 0.11, rockfall: 0.08, avalanche: 0.13, ice_jam: 0.14, canyon_flood: 0.17, quake: 0.6, sinkhole: 0.35 };

/** What each priced work does, and what it costs for a home (outbuildings pay half). */
export interface WorkDef { kind: HazardKind; name: string; usd: number; cut: number; blurb: string }
export const WORKS: Record<HazardKind, WorkDef> = {
  slump: { kind: 'slump', name: 'Shore the slope', usd: 9000, cut: 0.25, blurb: 'Soldier piles and lagging above the pad, weep holes through them.' },
  rockfall: { kind: 'rockfall', name: 'Catch ditch and rock fence', usd: 6500, cut: 0.2, blurb: 'A ditch at the foot of the face and a cable fence to stop what rolls.' },
  avalanche: { kind: 'avalanche', name: 'Avalanche splitting wedge', usd: 12000, cut: 0.25, blurb: 'A stone and timber wedge uphill that splits a slide round the building.' },
  ice_jam: { kind: 'ice_jam', name: 'Bank riprap', usd: 5000, cut: 0.25, blurb: 'Quarry stone along the bank so the ice and the current cannot cut it.' },
  canyon_flood: { kind: 'canyon_flood', name: 'Check dam and culvert', usd: 7500, cut: 0.3, blurb: 'A stone check dam above and a culvert that carries a flash flood past.' },
  quake: { kind: 'quake', name: 'Bolt the foundation and brace it', usd: 4500, cut: 0.4, blurb: 'Anchor bolts, shear panels and strapping; a tall retaining wall behind it is tied back too.' },
  sinkhole: { kind: 'sinkhole', name: 'Soil survey and grout', usd: 8000, cut: 0.15, blurb: 'Borings find the voids; grout is pumped in until the ground is solid.' },
};
/** Existing mitigations that cut a slide (sim/retaining.ts, sim/drainage.ts). */
export const WALL_CUT = 0.3, DRAIN_CUT = 0.6;
/** The ground rider: a share of the yearly premium, and the share of materials it pays. */
export const RIDER = { SHARE: 0.35, PAYS: 0.7 } as const;

// ── the ground ──

export interface HazardGround { region: RegionId; field: LotField | null; home: Rect; siteId: string; elevM: number; lotKind: string | null; seedKey: number }

const hashStr = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };

export function groundFor(site: Pick<Site, 'lot' | 'home' | 'region' | 'id'>): HazardGround {
  const lot = siteLot(site);
  return { region: site.region, field: lot?.field ?? null, home: site.home, siteId: site.id, elevM: site.lot?.elevM ?? 0, lotKind: site.lot?.kind ?? null, seedKey: hashStr(site.id + '|karst') };
}

const grounds = new WeakMap<LotField, Ground>();
function groundOf(f: LotField): Ground {
  let g = grounds.get(f);
  if (!g) {
    g = new Ground({
      height: (x, z) => f.h(x, z), owned: () => true,
      water: (x, z) => (f.creek ? Math.abs(z - f.creek.zAt(x)) <= f.creek.halfWidth && f.h(x, z) < f.creek.bedY(x) + 0.5 : false) || (f.lake ? f.h(x, z) < f.lake.y : false),
    });
    grounds.set(f, g);
  }
  return g;
}
void LAKE_Y;

const sst = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const DIRS = Array.from({ length: 16 }, (_, i) => { const a = i / 16 * Math.PI * 2; return [Math.cos(a), Math.sin(a)] as const; });

/** A smooth hash noise, 0-1, cells of `cell` units (the karst's closed depressions). */
function vnoise(x: number, z: number, cell: number, key: number): number {
  const fx = x / cell, fz = z / cell, ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz;
  const h = (i: number, j: number) => { const v = Math.sin(i * 127.1 + j * 311.7 + key * 74.7) * 43758.5453; return v - Math.floor(v); };
  const u = tx * tx * (3 - 2 * tx), v = tz * tz * (3 - 2 * tz);
  return (h(ix, iz) * (1 - u) + h(ix + 1, iz) * u) * (1 - v) + (h(ix, iz + 1) * (1 - u) + h(ix + 1, iz + 1) * u) * v;
}

// ── a spot's risks ──

export interface Mitigation { works: ReadonlySet<HazardKind>; wall: boolean; drained: boolean }
export const NO_MIT: Mitigation = { works: new Set(), wall: false, drained: false };

export interface HazardRisk {
  kind: HazardKind;
  /** Chance a year this building is hit by it, with the works and walls it has. */
  pYear: number;
  /** The same with none of the works (what buying them cuts from). */
  pBare: number;
  band: RiskBand;
  /** Plain words: why the spot is exposed. */
  why: string;
  /** What would help, in a few words (null: nothing to buy). */
  fix: string | null;
}

/** Kinds that are open ground or water: no ground hazard "hits" them as a building, only a flood or a sinkhole. */
const OPEN = /^(garden|field|orchard|orchard_grove|orchard_terraced|apiary|fire_pit|play_area|barnyard|pond|reservoir|septic|equipment_yard|vehicle_yard|helipad|motor_court|terrace_|boat_dock|marina|solar_farm|polytunnel|high_tunnel)/;
const UNDER = /^(bunker_|root_cellar|escape)/;
const LOW_KINDS = new Set(['root_cellar', 'garden', 'field', 'outhouse', 'well_hand']);

/** How fragile a kind is in a quake, 0-1 (masonry cracks, a timber frame rides it, a stilted house racks, an underground room is held by the earth). */
export function fragility(kind: string): number {
  if (UNDER.test(kind)) return 0.1;
  if (kind === 'stone_house' || kind === 'adobe_house' || kind === 'forge' || kind === 'grain_mill') return 0.9;
  if (kind === 'stilted_house' || kind === 'water_tower' || kind.startsWith('watchtower_')) return 0.8;
  if (kind.startsWith('dome_')) return 0.3;
  if (kind === 'trailer' || kind === 'travel_trailer' || kind === 'rv_camper' || kind === 'container_house' || kind === 'modular_home' || kind === 'barn' || kind === 'sheep_barn') return 0.5;
  if (kind === 'timber_cabin' || kind === 'timber_frame' || kind === 'log_house' || kind === 'cottage' || kind === 'farmhouse' || kind === 'guest_house' || kind === 'moms_house' || kind === 'lodge') return 0.4;
  return 0.45;
}

function eventsOf(g: HazardGround, kind: HazardKind): number {
  const base = EVENTS[kind][g.region] ?? 0;
  const k = LOT_K[kind];
  return base * (k ? (g.lotKind ? k[g.lotKind] ?? 0.3 : 0.3) : 1);
}

/** Seasonal weights of the high country (avalanche and rockfall read them). */
function snowW(g: HazardGround): number {
  if (g.region === 'mountain_west') return clamp((g.elevM - 1500) / 1000, 0, 1);
  if (g.region === 'pnw') return 0.7 * clamp((g.elevM - 700) / 800, 0, 1);
  return 0;
}

interface Expo { e: number; why: string; fix: string | null }

/** Exposure (0-1) of a point to each hazard, from the ground; with the reason in words. */
function exposure(g: HazardGround, G: Ground | null, kind: HazardKind, x: number, z: number, building: string, graded: boolean): Expo {
  const none: Expo = { e: 0, why: '', fix: null };
  const f = g.field;
  if (kind === 'quake') {
    if (OPEN.test(building) && !LOW_KINDS.has(building)) return none;
    let ground = 1, why = `a ${building.replace(/_/g, ' ')} ${fragility(building) >= 0.8 ? 'cracks and racks easily' : fragility(building) >= 0.5 ? 'shifts on its footing' : 'rides it out better than most'}`;
    if (G && f) {
      const soft = f.creek ? Math.abs(z - f.creek.zAt(x)) < 5 && G.h(x, z) - f.creek.bedY(x) < 1.2 : false;
      const steep = G.slope(x, z) > 0.3;
      const rocky = f.rock(x, z) > 0.55;
      ground = 1 + (soft ? 0.5 : 0) + (steep ? 0.4 : 0) - (rocky ? 0.35 : 0) + (graded ? 0.15 : 0);
      if (soft) why += ' on soft creek-bottom ground that shakes harder';
      else if (steep) why += ' on a slope that can slide when it shakes';
      else if (rocky) why += ' on bedrock that holds';
    }
    return { e: clamp(fragility(building) * ground, 0, 1.2), why, fix: 'bolt and brace the foundation' };
  }
  if (kind === 'sinkhole') {
    if (OPEN.test(building) && !['garden', 'field', 'orchard'].includes(building)) return none;
    const idx = 0.35 + 0.65 * g.seedKey;                       // how much of this place stands on limestone
    const spot = vnoise(x, z, 5, g.seedKey * 97);
    const sag = spot > 0.72;
    return { e: idx * (0.25 + 0.75 * spot) * (UNDER.test(building) ? 0.4 : 1), why: sag ? 'a closed depression is within a few paces: the ground there has gone down before' : 'limestone under thin soil: it dissolves, and the ground can drop without warning', fix: 'survey the voids and grout them' };
  }
  if (!f || !G) return none;                                   // the lot's own geometry drives the rest
  if (OPEN.test(building) && !LOW_KINDS.has(building)) return none;
  const h0 = G.h(x, z);
  if (kind === 'slump') {
    if (UNDER.test(building)) return none;
    const slope = G.slope(x, z);
    let up = 0, lip = 0;
    for (const [ca, sa] of DIRS) for (let r = 2; r <= 4; r++) { const d = (G.h(x + ca * r, z + sa * r) - h0) / r; if (d > up) up = d; }
    for (const [ca, sa] of DIRS) for (let r = 1; r <= 3; r++) { const dr = h0 - G.h(x + ca * r, z + sa * r); if (dr > 0.7 && G.slope(x + ca * r, z + sa * r) > 0.35) lip = Math.max(lip, dr); }
    const e = clamp(0.45 * sst(0.1, 0.45, slope) + 0.4 * sst(0.3, 0.7, up) + 0.4 * sst(0.7, 2, lip) + (graded ? 0.15 : 0), 0, 1);
    const parts: string[] = [];
    if (slope >= 0.15) parts.push(`the pad is on a ${Math.round(slope * 100)}% slope`);
    if (up > 0.3) parts.push('a steep slope climbs right above it');
    if (lip > 0.7) parts.push('the ground drops away steeply beside it');
    if (graded) parts.push('it is cut into the hill');
    return { e, why: `${parts.join(', ') || 'steep wet ground'}; the thaw and heavy rain loosen it`, fix: 'shore the slope, drain above it, or move the pad' };
  }
  if (kind === 'rockfall') {
    if (UNDER.test(building)) return none;
    const r = readout(G, g.home, x, z);
    if (!(r.faceU >= 0.8 && r.footU < Infinity)) return none;
    const setback = Math.max(ROCKFALL_MIN, r.faceU * ROCKFALL_PER_U), zone = setback * 3.2;
    const e = clamp((zone - r.footU) / (zone - setback * 0.5), 0, 1) * Math.min(1, r.faceU / 2.5);
    return { e, why: `a rock face ${lengthText(Math.round(r.faceU * 60) / 10)} high stands ${lengthText(Math.round(r.footU * 60) / 10)} away; frost works stones loose from it`, fix: 'a catch ditch and rock fence, or more room from the face' };
  }
  if (kind === 'avalanche') {
    if (UNDER.test(building) || snowW(g) <= 0) return none;
    let best = 0;
    for (const [ca, sa] of DIRS) for (let r = 3; r <= 13; r++) {
      const px = x + ca * r, pz = z + sa * r;
      if (G.slope(px, pz) >= 0.5 && G.h(px, pz) - h0 >= 1.5) {
        let top = G.h(px, pz); for (let t = 1; t <= 8; t++) top = Math.max(top, G.h(px + ca * t, pz + sa * t));
        const gain = top - h0;
        if (gain >= 2.5) best = Math.max(best, Math.min(1, gain / 7) * (1 - (r - 3) / 12));
        break;
      }
    }
    const e = best * (G.slope(x, z) < 0.35 ? 1 : 0.6);
    return { e, why: 'a steep open slope above it can hold deep snow, and the flat below is where a slide stops', fix: 'a splitting wedge uphill, or a pad out of the runout' };
  }
  // the creek hazards
  const cr = f.creek;
  if (!cr) return none;
  const dc = Math.abs(z - cr.zAt(x)), above = h0 - cr.bedY(x);
  if (kind === 'ice_jam') {
    const e = clamp(1 - dc / 7, 0, 1) * (above < 2 ? 1 : 0.5);
    return { e, why: `${lengthText(Math.round(dc * 60) / 10)} from the creek and ${lengthText(Math.max(0, Math.round(above * 60) / 10))} above it: breakup ice piles at the bend and the water backs up and cuts the bank`, fix: 'riprap the bank, or set it farther back' };
  }
  if (kind === 'canyon_flood') {
    if (above > 1.6) return none;
    const e = clamp(1 - dc / 4, 0, 1);
    return { e, why: `in the creek's own channel, ${lengthText(Math.max(0, Math.round(above * 60) / 10))} above the bed: a storm upstream sends a wall of water down it with little warning`, fix: 'a check dam and culvert, or higher ground' };
  }
  return none;
}

/** The risks at a spot for a building of `kind` (only those of 1 percent a year or more), with the works and walls it has. */
export function risksAt(g: HazardGround, x: number, z: number, building: string, mit: Mitigation = NO_MIT, graded = false): HazardRisk[] {
  const G = g.field ? groundOf(g.field) : null;
  const out: HazardRisk[] = [];
  for (const kind of HAZARD_KINDS) {
    const ev = eventsOf(g, kind);
    if (ev <= 0) continue;
    const ex = exposure(g, G, kind, x, z, building, graded);
    if (ex.e <= 0) continue;
    const bare = ev * COND[kind] * ex.e;
    let p = bare;
    if (mit.works.has(kind)) p *= WORKS[kind].cut;
    if (kind === 'slump') { if (mit.wall) p *= WALL_CUT; if (mit.drained) p *= DRAIN_CUT; }
    if (kind === 'quake' && mit.works.has('quake')) p = bare * WORKS.quake.cut;
    const band = bandOf(bare);
    if (!band) continue;
    out.push({ kind, pYear: p, pBare: bare, band: bandOf(p) ?? 'low', why: ex.why, fix: mit.works.has(kind) ? null : ex.fix });
  }
  return out;
}

const LABEL = (k: string) => k.replace(/_/g, ' ');

/** One plain line for a risk. */
export function riskLine(r: HazardRisk, building?: string): string {
  const who = building ? ` for the ${LABEL(building)}` : '';
  const cut = r.pYear < r.pBare * 0.999 ? ` With the walls, drains and work it has, it is ${oddsText(r.pYear)}.` : '';
  const fix = r.fix && r.pYear >= r.pBare * 0.999 ? ` ${r.fix[0].toUpperCase()}${r.fix.slice(1)} (about $${WORKS[r.kind].usd.toLocaleString('en-US')} for a house; $${Math.round(WORKS[r.kind].usd / 2).toLocaleString('en-US')} for a shed).` : '';
  return `${HAZARD_NAME[r.kind]} risk${who}: ${r.band}, ${oddsText(r.pBare)}. ${r.why[0].toUpperCase()}${r.why.slice(1)}.${cut}${fix}`;
}

// ── a game's state ──

export interface HazardWork { kind: HazardKind; structureId: string; day: number }
export interface HazardPending { kind: HazardKind; at: number }
export interface HazardState {
  works: HazardWork[];
  pending: HazardPending[];
  /** The ground rider on the insurance (earth movement). */
  rider?: boolean;
  /** Last day each hazard struck (a quiet spell between two). */
  last: Partial<Record<HazardKind, number>>;
}
export const hazardsOf = (s: GameState): HazardState => (s.hazards ??= { works: [], pending: [], last: {} });

/** Standard only: Cozy and Hardcore keep the ground they have always had. */
export const hazardsOn = (s: GameState): boolean => (s.disaster.difficulty ?? 'standard') === 'standard';

const lived = (s: GameState): Structure[] => s.structures.filter(st => !st.unplaced && isFinished(st));

export function mitigationFor(s: GameState, st: Structure): Mitigation {
  const works = new Set<HazardKind>((s.hazards?.works ?? []).filter(w => w.structureId === st.id).map(w => w.kind));
  return { works, wall: wallHoldsAt(s, st.x, st.z) || !!wallOf(s, st)?.state && wallOf(s, st)!.state === 'standing', drained: nearDrain(s, st.x, st.z) };
}

const memo = new WeakMap<GameState, { key: string; map: Map<string, HazardRisk[]> }>();
/** The risks of a placed building (cached for the day's state of its works). */
export function structureRisks(s: GameState, st: Structure): HazardRisk[] {
  if (!hazardsOn(s) || st.unplaced || UNDER.test(st.kind) && st.kind !== 'root_cellar') return [];
  const g = groundFor(s.site), mit = mitigationFor(s, st);
  return risksAt(g, st.x, st.z, st.kind, mit, (st.grade ?? 0) >= 0.12);
}
void memo;

/** Every placed building with its risks (the worst first), for the overlay and the Defense tab. */
export function allRisks(s: GameState): Array<{ st: Structure; risks: HazardRisk[] }> {
  if (!hazardsOn(s)) return [];
  return s.structures.filter(st => !st.unplaced).map(st => ({ st, risks: structureRisks(s, st) })).filter(x => x.risks.length).sort((a, b) => Math.max(...b.risks.map(r => r.pYear)) - Math.max(...a.risks.map(r => r.pYear)));
}

export const worstBand = (risks: readonly HazardRisk[]): RiskBand | null => risks.reduce<RiskBand | null>((a, r) => (a === 'high' || r.band === 'high' ? 'high' : a === 'moderate' || r.band === 'moderate' ? 'moderate' : 'low'), null);

// ── works and the rider ──

export const workPrice = (kind: HazardKind, structureKind: string): number => Math.round(WORKS[kind].usd * (isHome(structureKind) ? 1 : 0.5));

/** Why this work cannot be bought for this building (null: it can). */
export function workProblem(s: GameState, structureId: string, kind: HazardKind): string | null {
  if (!hazardsOn(s)) return 'Not on this difficulty.';
  const st = s.structures.find(x => x.id === structureId);
  if (!st || st.unplaced) return 'No such building.';
  if ((s.hazards?.works ?? []).some(w => w.structureId === structureId && w.kind === kind)) return 'Already done.';
  if (!structureRisks(s, st).some(r => r.kind === kind)) return 'Nothing here for it to cut.';
  if (s.disaster.tracks.banks < 0.5 || s.disaster.tracks.deliveries < 0.3) return 'No contractor is working now.';
  const price = workPrice(kind, st.kind);
  if (s.money < price) return `It costs $${price.toLocaleString('en-US')}.`;
  return null;
}

/** Buy a work for a building. Returns a log line, or a refusal beginning "Cannot". */
export function buyWork(s: GameState, structureId: string, kind: HazardKind): string {
  const why = workProblem(s, structureId, kind);
  if (why) return `Cannot do that: ${why}`;
  const st = s.structures.find(x => x.id === structureId)!, price = workPrice(kind, st.kind);
  s.money -= price;
  hazardsOf(s).works.push({ kind, structureId, day: dayIndex(s.clock.t) });
  const line = `${WORKS[kind].name} at the ${LABEL(st.kind)}: $${price.toLocaleString('en-US')}. ${WORKS[kind].blurb}`;
  return line;
}

/** Yearly price of the ground rider (0: no policy to add it to). */
export const riderPrice = (s: GameState): number => (s.paper.insured ? Math.round(premium(s) * RIDER.SHARE) : 0);

export function toggleRider(s: GameState): string {
  const H = hazardsOf(s);
  if (!H.rider) {
    if (!s.paper.insured || riderPrice(s) <= 0) return 'Cannot add it: there is no homeowner policy to add it to.';
    H.rider = true;
    return `Added the ground rider: $${riderPrice(s).toLocaleString('en-US')} a year, paid monthly. It pays ${Math.round(RIDER.PAYS * 100)}% of the materials after a slide, rockfall, avalanche, sinkhole or earthquake.`;
  }
  H.rider = false;
  return 'Dropped the ground rider. Earth movement is excluded again.';
}

function groundClaim(s: GameState, st: Structure, share: number): string {
  const H = s.hazards;
  if (!s.paper.insured) return '';
  if (!H?.rider) return ' The policy excludes earth movement, so nothing was paid.';
  if (s.disaster.tracks.banks < 0.5) return '';
  const pay = Math.round(materialsValue(st.kind) * share * RIDER.PAYS);
  if (pay <= 0) return '';
  s.money += pay;
  return ` The ground rider paid $${pay.toLocaleString('en-US')}.`;
}

// ── the days ──

/** Days of each hazard's window (day of year, from-to; wraps), and how long it is. */
const WINDOW: Record<HazardKind, { from: number; to: number; days: number; lead: number }> = {
  slump: { from: 60, to: 150, days: 91, lead: 2 },
  rockfall: { from: 60, to: 120, days: 61, lead: 1 },
  avalanche: { from: 335, to: 90, days: 121, lead: 1 },
  ice_jam: { from: 60, to: 110, days: 51, lead: 1 },
  canyon_flood: { from: 150, to: 270, days: 121, lead: 0 },
  quake: { from: 1, to: 365, days: 365, lead: 2 },
  sinkhole: { from: 60, to: 150, days: 91, lead: 3 },
};
const inWindow = (doy: number, a: number, b: number) => (a <= b ? doy >= a && doy <= b : doy >= a || doy <= b);

/** How much likelier an event is today than the window's average (a rain storm, just after a blizzard, the fall freeze-thaw). */
function dayWeight(s: GameState, kind: HazardKind, doy: number, day: number): number {
  const rain = rainStormOn(s, day), w = weatherOf(s);
  const blizzard = w.active?.kind === 'blizzard' || (day - w.last <= 3 && w.last > 0);
  if (kind === 'slump') return rain ? 5 : inWindow(doy, 60, 150) ? 1 : 0;
  if (kind === 'sinkhole') return rain ? 4 : inWindow(doy, 60, 150) ? 1 : 0;
  if (kind === 'avalanche') return inWindow(doy, 335, 90) ? (blizzard ? 6 : 1) : 0;
  if (kind === 'rockfall') return inWindow(doy, 60, 120) || inWindow(doy, 280, 340) ? (inWindow(doy, 60, 120) ? 1 : 0.8) : 0;
  if (kind === 'ice_jam') return inWindow(doy, 60, 110) ? 1 : 0;
  if (kind === 'canyon_flood') return inWindow(doy, 150, 270) ? (w.active?.kind === 'flash_flood' ? 0 : 1) : 0;
  return 1;
}

const WARNING: Record<HazardKind, (where: string) => string> = {
  slump: w => `The slope is moving: cracks have opened in the hillside above ${w} and the springs are running muddy. A slide could come in a day or two.`,
  rockfall: w => `Stones are rattling down the face above ${w} in the night: the frost is working the rock loose.`,
  avalanche: w => `Avalanche bulletin: danger is considerable on the steep slopes above ${w}. Snow is loaded and unstable.`,
  ice_jam: w => `The ice is breaking up and piling at the bend near ${w}: the creek is backing up behind it.`,
  canyon_flood: w => `The creek has gone brown and is rising fast: a storm broke upstream. Stay out of the channel near ${w}.`,
  quake: () => 'A small shock rattled the dishes and the dogs are uneasy: foreshocks, perhaps.',
  sinkhole: w => `A pond has drained overnight and a dimple has opened in the ground near ${w}: the ground is going down.`,
};

/** The slow ground hazards of one day. Standard difficulty only. Returns log lines. */
export function hazardDay(s: GameState): string[] {
  if (!hazardsOn(s)) return [];
  const out: string[] = [];
  const day = dayIndex(s.clock.t), { doy } = calendarOf(s.clock);
  const g = groundFor(s.site);
  const built = lived(s);
  const H = s.hazards;
  // the ground rider is paid monthly with the policy
  if (H?.rider && s.paper.insured && day % 30 === 0 && s.disaster.tracks.banks >= 0.5) s.money -= Math.round(riderPrice(s) / 12);
  // warnings that come due
  if (H?.pending.length) {
    const due = H.pending.filter(p => p.at <= day);
    H.pending = H.pending.filter(p => p.at > day);
    for (const p of due) strike(s, g, p.kind, day, out);
  }
  if (!built.length) return out;
  for (let i = 0; i < HAZARD_KINDS.length; i++) {
    const kind = HAZARD_KINDS[i];
    const ev = eventsOf(g, kind);
    if (ev <= 0) continue;
    const wt = dayWeight(s, kind, doy, day);
    if (wt <= 0) continue;
    if (H && day - (H.last[kind] ?? -999) < 30) continue;
    if (H?.pending.some(p => p.kind === kind)) continue;
    const r = mulberry32(s.seed * 7121 + day * 131 + i * 977 + 11);
    // daily chance: the year's events spread over the window, weighted by today
    const p = kind === 'quake' ? ev / 365 : ev * wt / WINDOW[kind].days;
    if (r() >= p) continue;
    // nothing exposed enough to matter: the event passes unseen (the risk lines already said so)
    const exposed = built.some(st => structureRisks(s, st).some(x => x.kind === kind));
    if (!exposed) continue;
    const lead = kind === 'quake' ? (r() < 0.33 ? WINDOW.quake.lead : 0) : WINDOW[kind].lead;
    const hard = built.filter(st => structureRisks(s, st).some(x => x.kind === kind)).sort((a, b) => Math.max(...structureRisks(s, b).filter(x => x.kind === kind).map(x => x.pBare)) - Math.max(...structureRisks(s, a).filter(x => x.kind === kind).map(x => x.pBare)))[0];
    if (lead > 0) {
      hazardsOf(s).pending.push({ kind, at: day + lead });
      const line = WARNING[kind](`the ${LABEL(hard.kind)}`);
      out.push(line);
      s.disaster.news.push({ t: s.clock.t, text: line, tone: 1 });
    } else strike(s, g, kind, day, out, WARNING[kind](`the ${LABEL(hard.kind)}`));
  }
  return out;
}

/** The event comes: each exposed building rolls against its own chance. */
function strike(s: GameState, g: HazardGround, kind: HazardKind, day: number, out: string[], lead?: string): void {
  hazardsOf(s).last[kind] = day;
  if (lead) out.push(lead);
  const r = mulberry32(s.seed * 9173 + day * 53 + HAZARD_KINDS.indexOf(kind) * 389 + 5);
  const mag = 0.6 + 0.8 * r();     // a big one and a small one (quakes, floods)
  let hit = 0;
  for (const st of lived(s)) {
    const rk = structureRisks(s, st).find(x => x.kind === kind);
    if (!rk) continue;
    // the conditional chance: the yearly chance over the year's events
    const ev = Math.max(0.0001, eventsOf(g, kind));
    const cond = clamp(rk.pYear / ev * (kind === 'quake' ? mag / 1 : 1), 0, 0.95);
    if (r() >= cond) continue;
    if (domeImmune(s, kind === 'quake' ? 'quake' : kind === 'avalanche' ? 'snow' : 'storm', { structure: st })) { out.push(`${shelterLine(kind === 'quake' ? 'quake' : 'storm')}`); continue; }
    hit++;
    out.push(damage(s, st, kind, mag));
  }
  // a quake also brings down the tall retaining walls that are not tied back
  if (kind === 'quake') for (const st of lived(s)) {
    const w = wallOf(s, st);
    if (w && w.state === 'standing' && w.tall && r() < (mitigationFor(s, st).works.has('quake') ? 0.25 : 0.5) * mag) { st.slumpedAt = day; hit++; out.push(`The retaining wall behind the ${LABEL(st.kind)} came down in the shaking: ${w.pallets > 0 ? 'restack it from the fieldstone pile' : 'it needs restacking'}.`); }
  }
  if (!hit) out.push(EMPTY[kind]);
}

const EMPTY: Record<HazardKind, string> = {
  slump: 'The slope slid in the night, but nothing of ours was in the way.',
  rockfall: 'Rock came down the face and stopped short of the buildings.',
  avalanche: 'A slide ran down the slope and stopped in the meadow below us.',
  ice_jam: 'The ice jam let go downstream before the water reached anything of ours.',
  canyon_flood: 'The flood roared down the channel and missed the buildings.',
  quake: 'The earthquake shook everything and broke dishes, but the buildings came through.',
  sinkhole: 'The ground dropped in a field away from the buildings.',
};

const NARRATIVE: Record<HazardKind, (what: string, big: boolean) => string> = {
  slump: what => `The hillside slid and took the ${what}: the pad is racked and the walls are cracked.`,
  rockfall: what => `A rock fall hit the ${what} and went through the roof.`,
  avalanche: what => `The avalanche hit the ${what} and filled it with snow.`,
  ice_jam: what => `The ice jam backed the creek up over its bank and the water and ice got into the ${what}.`,
  canyon_flood: what => `The flash flood hit the ${what} in the channel.`,
  quake: (what, big) => `The earthquake ${big ? 'racked' : 'cracked'} the ${what}.`,
  sinkhole: what => `The ground dropped under the ${what}: it has settled and cracked.`,
};

/** Share of the building lost and the stage it is knocked back to, by hazard (0 = from the foundation, 1 = from the frame, a roof = the roof). */
function damage(s: GameState, st: Structure, kind: HazardKind, mag: number): string {
  const stages = blueprintOf(st).stages;
  const roof = stages.findIndex(x => x.id === 'roof');
  const frame = Math.min(stages.length - 1, Math.max(0, Math.floor(stages.length * 0.4)));
  const share = kind === 'rockfall' ? 0.25 : kind === 'slump' || kind === 'avalanche' ? 0.6 : kind === 'quake' ? 0.3 + 0.4 * mag : 0.5;
  const to = kind === 'rockfall' ? (roof >= 0 ? roof : stages.length - 1) : kind === 'quake' && mag < 0.9 ? (roof >= 0 ? roof : frame) : LOW_KINDS.has(st.kind) ? 0 : frame;
  knockBack(s, st, to, kind);
  const what = LABEL(st.kind);
  return `${NARRATIVE[kind](what, mag >= 0.9)} It has to be rebuilt from ${to === roof && roof >= 0 ? 'the roof' : to === 0 ? 'the foundation' : 'the frame'}.${groundClaim(s, st, share)}`;
}

/** Plain lines for the Defense tab: each building's worst risks, and the rider. */
export function hazardLines(s: GameState): string[] {
  if (!hazardsOn(s)) return [];
  const rows = allRisks(s);
  const out: string[] = [];
  for (const { st, risks } of rows.slice(0, 6)) for (const r of risks.slice(0, 2)) out.push(riskLine(r, st.kind));
  if (rows.length > 6) out.push(`${rows.length - 6} more buildings have a ground risk (Terrain overlay: Hazards).`);
  const H = s.hazards;
  if (H?.pending.length) out.push(`Watch: ${H.pending.map(p => HAZARD_NAME[p.kind].toLowerCase()).join(', ')} expected within days.`);
  return out;
}

/** The note under the Hazards overlay: the worst building's worst risk and its fix. */
export function hazardOverlayNote(s: GameState): string | null {
  if (!hazardsOn(s)) return 'Ground hazards are part of the Standard game only.';
  const rows = allRisks(s);
  const g = groundFor(s.site);
  if (!rows.length) return s.structures.some(st => !st.unplaced && isFinished(st)) ? 'No finished building stands in a ground hazard of 1 chance in 100 a year or worse.' : `The tint shows where the ground can hurt a building here (${hazardRegionWords(g)}). Nothing is built yet: rings appear on buildings.`;
  const { st, risks } = rows[0], r = risks.slice().sort((a, b) => b.pYear - a.pYear)[0];
  return riskLine(r, st.kind);
}

/** What kinds of ground hazard this region and lot can have, in a few words. */
export function hazardRegionWords(g: HazardGround): string {
  const ks = HAZARD_KINDS.filter(k => eventsOf(g, k) > 0).filter(k => g.field || k === 'quake' || k === 'sinkhole').map(k => HAZARD_NAME[k].toLowerCase());
  return ks.length ? ks.join(', ') : 'none to speak of';
}

// ── the listing and the overlay ──

export interface HazardGrid { x0: number; z0: number; nx: number; nz: number; step: number; worst: Float32Array; kind: Uint8Array }
const gridMemo = new WeakMap<LotField, HazardGrid>();

/** The whole home block read for a house: the worst risk at each cell (yearly chance) and which hazard it is. Cached per lot. Null with no lot. */
export function hazardGrid(site: Pick<Site, 'lot' | 'home' | 'region' | 'id'>, step = 3): HazardGrid | null {
  const g = groundFor(site);
  if (!g.field) return null;
  const hit = gridMemo.get(g.field);
  if (hit && hit.step === step) return hit;
  const h = site.home, nx = Math.ceil((h.x1 - h.x0) / step) + 1, nz = Math.ceil((h.z1 - h.z0) / step) + 1;
  const worst = new Float32Array(nx * nz), kind = new Uint8Array(nx * nz);
  const G = groundOf(g.field);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = h.x0 + i * step, z = h.z0 + j * step;
    if (G.wet(x, z)) continue;
    for (let k = 0; k < HAZARD_KINDS.length; k++) {
      const hk = HAZARD_KINDS[k];
      if (hk === 'quake' || hk === 'sinkhole') continue;     // not a ground tint: they read the building and the region, not the spot
      const ev = eventsOf(g, hk);
      if (ev <= 0) continue;
      const p = ev * COND[hk] * exposure(g, G, hk, x, z, 'cottage', false).e;
      if (p > worst[j * nx + i]) { worst[j * nx + i] = p; kind[j * nx + i] = k + 1; }
    }
  }
  const grid = { x0: h.x0, z0: h.z0, nx, nz, step, worst, kind };
  gridMemo.set(g.field, grid);
  return grid;
}

/** The listing card's rows: for each hazard the lot can have, how much of the buildable ground is exposed, in words. */
export function hazardFacts(site: Pick<Site, 'lot' | 'home' | 'region' | 'id'>): Array<{ label: string; value: string; tone?: 'good' | 'bad' }> {
  const g = groundFor(site);
  const out: Array<{ label: string; value: string; tone?: 'good' | 'bad' }> = [];
  const f = g.field;
  const G = f ? groundOf(f) : null;
  const h = site.home;
  for (const kind of HAZARD_KINDS) {
    const ev = eventsOf(g, kind);
    if (ev <= 0) continue;
    if (!f && kind !== 'quake' && kind !== 'sinkhole') continue;
    if (kind === 'quake' || kind === 'sinkhole') {
      const p = ev * COND[kind] * (kind === 'quake' ? 0.5 : (0.35 + 0.65 * g.seedKey) * 0.5);
      if (ev < (kind === 'quake' ? 0.01 : 0.1)) continue;
      out.push({ label: HAZARD_NAME[kind], value: kind === 'quake' ? `A damaging shake about once in ${Math.round(1 / ev)} years here: masonry and stilts fare worst, a timber frame best, an underground room best of all. Bolting the foundation cuts it to 40%.` : `Limestone country: ground can drop where it has dissolved. ${(g.seedKey > 0.6 ? 'A lot of this place is on it.' : 'Some of this place is on it.')} Read the rings on each building (Terrain overlay: Hazards); a survey and grout cut it to 15%.`, tone: p >= 0.03 ? 'bad' : undefined });
      continue;
    }
    // the share of flat, dry ground (where a house would go) in each band
    let pad = 0, mod = 0, high = 0;
    for (let z = h.z0 + 2; z < h.z1 - 1; z += 3) for (let x = h.x0 + 2; x < h.x1 - 1; x += 3) {
      if (!G || G.wet(x, z) || G.slope(x, z) > 0.18) continue;
      pad++;
      const p = ev * COND[kind] * exposure(g, G, kind, x, z, 'cottage', false).e;
      if (p >= 0.07) high++; else if (p >= 0.03) mod++;
    }
    if (!pad || high + mod === 0) continue;
    const sh = (n: number) => Math.round(100 * n / pad);
    out.push({ label: HAZARD_NAME[kind], value: `${sh(high + mod)}% of the flat ground is exposed${high ? ` (${sh(high)}% high)` : ''}. ${WORKS[kind].name.toLowerCase()} cuts it by ${Math.round((1 - WORKS[kind].cut) * 100)}%, or build elsewhere on the lot.`, tone: high ? 'bad' : undefined });
  }
  return out;
}

/** The line for a spot under the placement cursor (null: nothing worth saying). */
export function placementRiskLine(s: Pick<GameState, 'site'>, x: number, z: number, building: string): string | null {
  const g = groundFor(s.site);
  const rs = risksAt(g, x, z, building).sort((a, b) => b.pBare - a.pBare);
  if (!rs.length) return null;
  const r = rs[0];
  return `${HAZARD_NAME[r.kind]} risk here: ${r.band}, ${oddsText(r.pBare)}${rs.length > 1 ? ` (and ${rs.length - 1} more)` : ''}. ${r.fix ? r.fix[0].toUpperCase() + r.fix.slice(1) + '.' : ''}`;
}

/** For the Field Guide: when each hazard comes, the warning you get, and what it does (one row each). */
export const HAZARD_GUIDE: Record<HazardKind, { when: string; does: string }> = {
  slump: { when: 'The spring thaw, and any rain storm', does: 'The slope slides onto or under a building on a steep wet pad, under a cut or on a lip, and it is rebuilt from the frame' },
  rockfall: { when: 'Freeze-thaw weeks, spring and fall', does: 'Stones from a cliff or scarp face go through the roof of a building set too near its foot' },
  avalanche: { when: 'Deep snow, December to March, likeliest just after a blizzard', does: 'A slide from a steep open slope above a flat runout fills the building and it is rebuilt from the frame' },
  ice_jam: { when: 'The breakup in spring', does: 'Ice piles at a bend, backs the creek up and cuts the bank under what stands close to it' },
  canyon_flood: { when: 'Summer storms', does: 'A wall of water down a narrow channel takes what stands in the creek bed' },
  quake: { when: 'Any day; rare, and a foreshock warns about a third of the time', does: 'Cracks and racks buildings (masonry and stilts worst, timber frames and underground rooms best) and can bring down a tall retaining wall' },
  sinkhole: { when: 'Rain after the thaw', does: 'The ground drops under a building over limestone; a drained pond or a dimple warns days before' },
};
