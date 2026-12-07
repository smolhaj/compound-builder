/**
 * "Lay out a starter compound" (docs/DECISIONS.md, "Starter compound"): one proposal for a new player, a small house that sleeps the
 * family, a well, solar and a battery, a garden and a root cellar, a privy and a first fence round the yard with a gate on the drive,
 * sited for THIS lot with the same rules a hand placement meets (the kit's placement problems, the graded-pad clash, the camp and the
 * drive, the privy kept 30 m from the well, everything inside the 70 m the utilities reach by themselves). Nothing is new here: it is a
 * smart batch over the existing placement, the existing blueprints (so slope grading, permits and the stock all count the usual way),
 * and the existing "wall my property" planner for the fence. Pieces the cash cannot cover are listed as "later", never blocking.
 * Deterministic: the same game, lot and query give the same layout. Pure; the HUD shows it as a ghost preview and the store lays it.
 */
import { CELL, KIT, footprint, snapCenter, type SiteQuery } from '../game/buildkit/kit';
import { siteProblem } from '../game/buildkit/underground';
import { padClash } from '../game/buildkit/padRules';
import { planPad } from './retainPlan';
import { BLUEPRINTS, HOME_BEDS, isHome, totalBill } from './blueprints';
import { blueprintOf } from './construction';
import { stampGrade } from './slope';
import { stampStyle } from './housingStyles';
import { orderCost } from './economy';
import { MATERIALS, type MaterialId } from './materials';
import { drillExtra } from './site';
import { countyWorks, needsPermit, permitFee } from './paperwork';
import { PERIMETER, type PerimeterKind } from './perimeter';
import { planPropertyWall, type PropertyGeometry, type WallPlan } from './propertyWall';
import { SAFE_M } from './sanitation';
import { mulberry32 } from './rng';
import type { Rect } from './land';
import type { GameState, Structure } from './state';
import { pluralize } from './words';
import { logSupply } from './forestry';
import { lengthText } from './units';
import { Ground, homeProblem, readout, siteScore, spurOf, sunProblem, type SitingProblem } from './siting';
import { REGION_LAT } from './shade';
import { parseDomeKind } from './dome/tiers';

export type StarterRole = 'shelter' | 'water' | 'power' | 'sanitation' | 'food' | 'defense';

export interface StarterPiece {
  /** Stable within a plan ("home", "well", "solar", "battery", "garden", "cellar", "privy"). */
  key: string;
  kind: string;
  role: StarterRole;
  name: string;
  x: number; z: number; rot: number;
  /** Materials to buy (net of the stockpile), plus a permit fee and the well's drilling extra, dollars; and the work, hours. */
  usd: number; permit: number; hours: number;
  /** True: not laid by "Place all" (cash, no room, or dropped by the player). */
  later: boolean;
  /** Why it is later (null when it is going in). */
  laterWhy: string | null;
  /** One line: what it is for. */
  why: string;
}

export interface StarterYard {
  kind: PerimeterKind;
  rect: Rect;
  plan: WallPlan;
  usd: number; hours: number;
  later: boolean; laterWhy: string | null;
}

export interface StarterPlan {
  pieces: StarterPiece[];
  yard: StarterYard | null;
  /** Totals for what goes in now: dollars (materials + permits), hours of work, permit fees. */
  usd: number; hours: number; permits: number;
  cash: number;
  /** Cash kept back for living costs while the family builds. */
  reserve: number;
  /** One line: "7 pieces · ~$102,000 · 2,600 h · permits $1,200" */
  line: string;
  /** Why nothing can be laid (null = something can). */
  problem: string | null;
  /** The site the home stands on (absent when there is no home). */
  siting?: StarterSiting;
}

export interface StarterOpts {
  query: SiteQuery;
  geo: PropertyGeometry;
  /** Piece keys the player dropped from the proposal ("yard" drops the fence). */
  skip?: readonly string[];
  /** The standing trees on the land that could be felled (kind and size). A log house is proposed only when these, the yard and the marked trees add up to its logs; omitted: none are known. */
  trees?: ReadonlyArray<{ kind: 'conifer' | 'oval' | 'broad' | 'juniper' | 'mesquite' | 'paloverde'; scale: number }>;
  /** QA and tests: the old rule (the home goes beside the camp; no physical siting rules) for before/after comparison. */
  legacy?: boolean;
}

/** Where the compound stands and how it reads (set on every plan with a home). */
export interface StarterSiting { x: number; z: number; score: number; fromCampU: number; movedFromCamp: boolean; problem: SitingProblem | null }

/** The reason a piece has no spot (it is not a cash matter). */
export const NO_ROOM = 'no clear, level enough ground near the house';
const usd = (n: number) => '$' + Math.round(n).toLocaleString('en-US');

/** The 70 m the utilities reach by themselves, in world units, less the room the pieces take: nothing stands farther than this from the house. */
export const STARTER_REACH = 10;
/** Pieces keep this much clear air between footprints (u, 4.5 m): room to walk and to carry. */
const GAP = 0.75, GAP_TIGHT = 0.5;
/** Share of the cash kept for living costs while the family builds, and its floor. */
export const RESERVE_SHARE = 0.25, RESERVE_MIN = 15000;

interface Spec {
  kind: string; key: string; role: StarterRole; why: string;
  /** Where to look: around the house, or around another piece (its key). */
  around: string; r: readonly [number, number]; ideal: number;
  slopeW: number;
}

const SPECS = {
  well: { key: 'well', role: 'water', around: 'home', r: [2, 7], ideal: 3, slopeW: 4 },
  solar: { key: 'solar', role: 'power', around: 'home', r: [3, 9], ideal: 4.5, slopeW: 10 },
  battery: { key: 'battery', role: 'power', around: 'solar', r: [1.5, 4], ideal: 2.5, slopeW: 6 },
  garden: { key: 'garden', role: 'food', around: 'home', r: [3, 9], ideal: 4.5, slopeW: 14 },
  cellar: { key: 'cellar', role: 'food', around: 'garden', r: [2, 6], ideal: 3, slopeW: 4 },
  privy: { key: 'privy', role: 'sanitation', around: 'home', r: [2.5, 9], ideal: 4, slopeW: 4 },
} as const;

const rectOverlap = (a: Rect, b: Rect, m: number) => a.x0 < b.x1 + m && a.x1 > b.x0 - m && a.z0 < b.z1 + m && a.z1 > b.z0 - m;

/** Grade over a footprint (rise over run across it), from the natural ground. */
function gradeOver(h: SiteQuery['height'], fp: Rect): number {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i <= 2; i++) for (let j = 0; j <= 2; j++) { const y = h(fp.x0 + (fp.x1 - fp.x0) * i / 2, fp.z0 + (fp.z1 - fp.z0) * j / 2); lo = Math.min(lo, y); hi = Math.max(hi, y); }
  return (hi - lo) / Math.max(0.5, Math.max(fp.x1 - fp.x0, fp.z1 - fp.z0));
}

/** Ground a fence post cannot stand on: open water, or a slope steeper than 150 %. */
const FENCE_STEEP = 1.5;
const badPost = (q: SiteQuery, x: number, z: number): boolean => {
  if (q.water(x, z)) return true;
  const d = 0.25;
  return (Math.abs(q.height(x + d, z) - q.height(x - d, z)) + Math.abs(q.height(x, z + d) - q.height(x, z - d))) / (2 * d) > FENCE_STEEP;
};

/**
 * Pull the edges of a fence rect in (never past `core`) while posts along them would stand in water or on a cliff; mutates `rect`.
 * Returns how many bad posts remain on the outline (0: a dry line).
 */
/** Does any sample of a graded pad stand on ground the site keeps clear (the road bed and its banks, the drive, the camp)? */
function padOnBlocked(r0: Rect, blocked: (x: number, z: number) => boolean): boolean {
  const m = 0.7, r = { x0: r0.x0 - m, z0: r0.z0 - m, x1: r0.x1 + m, z1: r0.z1 + m };   // (the pad a graded neighbor widens can reach this far past its own plan)
  const nx = Math.min(24, Math.ceil((r.x1 - r.x0) / 0.25)), nz = Math.min(24, Math.ceil((r.z1 - r.z0) / 0.25));
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) if (blocked(r.x0 + (r.x1 - r.x0) * i / nx, r.z0 + (r.z1 - r.z0) * j / nz)) return true;
  return false;
}

export function fenceLineProblems(rect: Rect, core: Rect, q: SiteQuery): number {
  const badCount = (r: Rect): number => {
    let n = 0;
    for (let x = r.x0; x <= r.x1 + 1e-6; x += 0.25) { if (badPost(q, x, r.z0)) n++; if (badPost(q, x, r.z1)) n++; }
    for (let z = r.z0; z <= r.z1 + 1e-6; z += 0.25) { if (badPost(q, r.x1, z)) n++; if (badPost(q, r.x0, z)) n++; }
    // a straight run does not span a gully: ground that dips more than 12 ft under the line between an edge's two ends is as bad as water (terrain sense, SPAN_DIP)
    const dip = (ax: number, az: number, bx: number, bz: number): number => {
      const L = Math.hypot(bx - ax, bz - az), k = Math.max(1, Math.ceil(L / 0.5)), ha = q.height(ax, az), hb = q.height(bx, bz);
      let d = 0; for (let i = 1; i < k; i++) { const t = i / k; d = Math.max(d, ha + (hb - ha) * t - q.height(ax + (bx - ax) * t, az + (bz - az) * t)); }
      return d;
    };
    for (const [ax, az, bx, bz] of [[r.x0, r.z0, r.x1, r.z0], [r.x0, r.z1, r.x1, r.z1], [r.x0, r.z0, r.x0, r.z1], [r.x1, r.z0, r.x1, r.z1]]) if (dip(ax, az, bx, bz) > 0.5) n += 4;
    return n;
  };
  let best = badCount(rect);
  // greedy: each round pulls in the one edge (as far as it takes, never past the core) that clears the most bad posts, the shortest pull among equals
  for (let it = 0; it < 8 && best > 0; it++) {
    let pick: Rect | null = null, pickN = best, pickK = Infinity;
    const edges: Array<{ room: number; move: (r: Rect, d: number) => Rect }> = [
      { room: core.z0 - rect.z0, move: (r, d) => ({ ...r, z0: r.z0 + d }) },
      { room: rect.z1 - core.z1, move: (r, d) => ({ ...r, z1: r.z1 - d }) },
      { room: rect.x1 - core.x1, move: (r, d) => ({ ...r, x1: r.x1 - d }) },
      { room: core.x0 - rect.x0, move: (r, d) => ({ ...r, x0: r.x0 + d }) },
    ];
    for (const e of edges) for (let k = 1; k * 0.25 <= e.room + 1e-9; k++) {
      const m = e.move(rect, k * 0.25), n = badCount(m);
      if (n < pickN || (n === pickN && pick && k < pickK)) { pick = m; pickN = n; pickK = k; }
    }
    if (!pick) break;
    Object.assign(rect, pick);
    best = pickN;
  }
  return best;
}

/** The smallest home that gives the missing beds, or two of the biggest when the family is large. */
export function homeKinds(missing: number, logs = true): string[] {
  if (missing <= 0) return [];
  const opts = logs ? ['cottage', 'timber_cabin', 'log_house'] : ['cottage', 'timber_cabin'];
  const fit = opts.find(k => HOME_BEDS[k] >= missing);
  if (fit) return [fit];
  const big = opts[opts.length - 1];
  return [big, ...homeKinds(missing - HOME_BEDS[big], logs)];
}

/** Saw logs a kind's blueprint takes (logs cannot be bought: they come from the family's own trees). */
export const logsFor = (kind: string): number => (BLUEPRINTS[kind] ? totalBill(BLUEPRINTS[kind]).logs ?? 0 : 0);

const WATER = ['well_hand', 'well_drilled', 'cistern', 'water_tower'];
const POWER = ['solar_array', 'solar_farm', 'garage_solar', 'lodge_solar', 'generator_shed', 'battery_shed', 'battery_bank', 'micro_hydro', 'wind_turbine'];
const FOOD = ['garden', 'field', 'greenhouse', 'greenhouse_heated', 'polytunnel', 'high_tunnel', 'orchard', 'orchard_grove', 'orchard_terraced', 'aquaponics'];

/** What a piece costs here: the graded blueprint's buyable bill net of the stockpile, the permit fee, the work. Mutates `left` (the stock still unspent). */
function priceOf(s: GameState, kind: string, x: number, z: number, rot: number, left: Record<string, number>): { usd: number; permit: number; hours: number } {
  const st: Structure = { id: 'starter', kind, x, z, rot, stage: 0, done: 0, supplied: false, finishedAt: null };
  stampGrade(s, st);
  stampStyle(s, st);
  const bp = blueprintOf(st), bill = totalBill(bp);
  const lines = (Object.entries(bill) as Array<[MaterialId, number]>).filter(([m]) => MATERIALS[m].price !== null).map(([material, q]) => {
    const have = Math.min(left[material] ?? 0, q);
    left[material] = (left[material] ?? 0) - have;
    return { material, qty: Math.ceil(q - have - 1e-9) };
  }).filter(l => l.qty > 0);
  const permit = needsPermit(kind) && s.paper.permits && countyWorks(s) ? permitFee(s, kind) : 0;
  const extra = kind === 'well_drilled' ? drillExtra(s.site) : 0;
  return { usd: (lines.length ? orderCost(lines, 1) : 0) + extra, permit, hours: Math.round(bp.stages.reduce((a, g) => a + g.hours, 0)) };
}

/** Is there anything left for a starter compound to propose (a home, water, privy, power or food still missing)? Cheap: no siting. */
export function starterWanted(s: GameState): boolean {
  const k = s.structures.filter(st => !st.unplaced).map(st => st.kind), has = (l: string[]) => k.some(x => l.includes(x));
  const beds = s.structures.reduce((a, st) => a + (HOME_BEDS[st.kind] ?? 0), 0);
  return beds < s.people.length || !has(WATER) || !has(['outhouse', 'septic']) || !has(POWER) || !has(FOOD);
}

/** How far from the camp (u, 6 m) a better site is looked for: 84 m, a short walk from the yard. */
export const SITE_SEARCH_U = 14;

function yardOf(o: StarterOpts, camp: readonly [number, number]): { x: number; z: number } {
  const d = o.geo.drive; const e = d && d.length ? d[d.length - 1] : camp;
  return { x: e[0], z: e[1] };
}

/** Score the home a plan stands on (null: no home). */
function sitingOf(s: GameState, o: StarterOpts, G: Ground, plan: StarterPlan, campPt: readonly [number, number]): StarterSiting | null {
  const hp = plan.pieces.find(p => p.key === 'home' && !p.later) ?? plan.pieces.find(p => isHome(p.kind) && !p.later);
  if (!hp) return null;
  const y = yardOf(o, campPt), sp = spurOf(G, y, hp.x, hp.z), r = readout(G, s.site.home, hp.x, hp.z);
  const problem = homeProblem(G, s.site.home, hp.x, hp.z, y);
  return { x: hp.x, z: hp.z, score: siteScore(r, sp.lenU, sp.maxGrade), fromCampU: Math.hypot(hp.x - campPt[0], hp.z - campPt[1]), movedFromCamp: false, problem };
}

/** The ground questions remembered by point: the placement rules ask the same spots over and over (a plan is several searches, each over a grid). */
function memoQuery(q: SiteQuery): SiteQuery {
  const key = (x: number, z: number) => Math.round(x * 1000) * 1e7 + Math.round(z * 1000);
  const hm = new Map<number, number>(), wm = new Map<number, boolean>(), om = new Map<number, boolean>(), bm = new Map<number, boolean>();
  const memo = <T,>(m: Map<number, T>, f: (x: number, z: number) => T) => (x: number, z: number): T => { const k = key(x, z); let v = m.get(k); if (v === undefined) { v = f(x, z); m.set(k, v); } return v; };
  return { ...q, height: memo(hm, q.height), water: memo(wm, q.water), owned: memo(om, q.owned), ...(q.blocked ? { blocked: memo(bm, q.blocked) } : {}) };
}

export function planStarter(s: GameState, o0: StarterOpts): StarterPlan {
  const o: StarterOpts = { ...o0, query: memoQuery(o0.query) };
  const camp = o.geo.center ?? [(s.site.home.x0 + s.site.home.x1) / 2, (s.site.home.z0 + s.site.home.z1) / 2] as const;
  if (o.legacy) return planAt(s, o, null, null);
  const G = new Ground(o.query), lat = REGION_LAT[s.site.region] ?? 40, h = s.site.home;
  const existingHome = s.structures.some(st => !st.unplaced && KIT[st.kind] && isHome(st.kind));
  // the site is decided once per place and household (the ground and the pieces already standing), then reused while the player drops pieces or the cash moves
  const key = `${s.seed}|${s.site.id}|${h.x0},${h.z0},${h.x1},${h.z1}|${s.people.length}|${s.structures.filter(st => !st.unplaced).map(st => `${st.kind}@${st.x},${st.z}`).join(';')}`;
  const finish2 = (r: { plan: StarterPlan; site: StarterSiting | null }, moved: boolean) => { if (r.site) r.site.movedFromCamp = moved; return r.site ? { ...r.plan, siting: r.site } : r.plan; };
  const hit = existingHome ? undefined : ANCHORS.get(key);
  if (hit !== undefined) { const plan = planAt(s, o, hit, G, lat); return finish2({ plan, site: sitingOf(s, o, G, plan, camp) }, hit !== null); }
  const base = planAt(s, o, null, G, lat);
  const baseSite = sitingOf(s, o, G, base, camp);
  if (existingHome) return finish2({ plan: base, site: baseSite }, false);
  // candidate anchors: sound ground within a short walk of the camp, best-scoring first, spread apart
  const y = yardOf(o, camp), standing = s.structures.filter(st => !st.unplaced && KIT[st.kind] && KIT[st.kind].level !== 'underground');
  const cands: Array<{ x: number; z: number; sc: number }> = [];
  const cx = Math.round(camp[0]), cz = Math.round(camp[1]);
  // (only a site that beats the camp's own by a margin is worth a whole layout run)
  const floor = baseSite && !baseSite.problem ? baseSite.score + 1 : -Infinity;
  for (let dx = -SITE_SEARCH_U; dx <= SITE_SEARCH_U; dx += 2) for (let dz = -SITE_SEARCH_U; dz <= SITE_SEARCH_U; dz += 2) {
    const x = cx + dx, z = cz + dz;
    if (Math.hypot(dx, dz) > SITE_SEARCH_U || x < h.x0 + 4 || z < h.z0 + 4 || x > h.x1 - 4 || z > h.z1 - 4) continue;
    if (!o.query.owned(x, z) || G.wet(x, z) || o.query.blocked?.(x, z)) continue;
    if (standing.some(st => Math.hypot(st.x - x, st.z - z) > STARTER_REACH - 1)) continue;
    if (G.slope(x, z) > 0.1) continue;
    const rd = readout(G, h, x, z);
    if (homeProblem(G, h, x, z, y, rd)) continue;
    const sp = spurOf(G, y, x, z), sc = siteScore(rd, sp.lenU, sp.maxGrade);
    if (sc > floor) cands.push({ x, z, sc });
  }
  cands.sort((a, b) => b.sc - a.sc || a.x - b.x || a.z - b.z);
  const picks: typeof cands = [];
  for (const c of cands) { if (picks.length >= 3) break; if (picks.every(p => Math.hypot(p.x - c.x, p.z - c.z) >= 5)) picks.push(c); }
  type Res = { plan: StarterPlan; site: StarterSiting | null };
  const rank = (r: Res) => (r.plan.problem ? -1e6 : 0) + r.plan.pieces.filter(p => !p.later).length * 1000 + (r.site && !r.site.problem ? r.site.score : -500);
  let best: Res = { plan: base, site: baseSite }, bestAnchor: { x: number; z: number } | null = null;
  for (const c of picks) {
    const plan = planAt(s, o, { x: c.x, z: c.z }, G, lat);
    const r: Res = { plan, site: sitingOf(s, o, G, plan, camp) };
    if (rank(r) > rank(best) + 0.01) { best = r; bestAnchor = { x: c.x, z: c.z }; }
  }
  if (ANCHORS.size > 64) ANCHORS.clear();
  ANCHORS.set(key, bestAnchor);
  return finish2(best, bestAnchor !== null);
}

/** The anchor the scoring chose for a place and household (null: beside the camp), so the card does not search again. */
const ANCHORS = new Map<string, { x: number; z: number } | null>();

function planAt(s: GameState, o: StarterOpts, anchor: { x: number; z: number } | null, G: Ground | null, lat = 40): StarterPlan {
  const { query: site, geo } = o, skip = new Set(o.skip ?? []);
  const rnd = mulberry32(s.seed * 7919 + 17);
  const phase = rnd() * Math.PI * 2, rotBias = Math.floor(rnd() * 2);
  const standing = s.structures.filter(st => !st.unplaced && KIT[st.kind]);
  const placed: Array<{ id: string; kind: string; x: number; z: number; rot: number }> = standing.map(st => ({ id: st.id, kind: st.kind, x: st.x, z: st.z, rot: st.rot }));
  const spots = new Map<string, { x: number; z: number }>();
  const h = s.site.home;
  const has = (kinds: string[]) => standing.some(st => kinds.includes(st.kind));

  // where the house is (or goes): an existing home is the center; else the camp
  const existingHome = standing.find(st => isHome(st.kind));
  const camp = geo.center ?? [(h.x0 + h.x1) / 2, (h.z0 + h.z1) / 2];
  if (existingHome) spots.set('home', { x: existingHome.x, z: existingHome.z });

  /** The best clear spot for a kind around a center (null: none). Lower score wins; the seeded jitter breaks ties the same way every time. */
  const findPass = (relaxed: boolean, kind: string, c: { x: number; z: number }, r: readonly [number, number], ideal: number, slopeW: number, extra?: (x: number, z: number) => number | null, maxD = Infinity, from: { x: number; z: number } = c): { x: number; z: number; rot: number } | null => {
    const def = KIT[kind];
    let best: { x: number; z: number; rot: number; sc: number } | null = null;
    // (a crowded lot, a farmstead with its barn and yard: the second pass looks a little farther, within what the utilities still reach, and keeps 3 m of air instead of 4.5)
    const R = relaxed ? Math.max(r[1], Math.min(maxD, STARTER_REACH + 1)) : r[1], step = CELL * 2, gap = relaxed ? GAP_TIGHT : GAP, edge = relaxed ? 0.5 : 1;
    for (let dx = -R; dx <= R; dx += step) for (let dz = -R; dz <= R; dz += step) {
      const d = Math.hypot(dx, dz);
      if (d < r[0] || d > R) continue;
      for (const rot of [rotBias, 1 - rotBias]) {
        const [x, z] = snapCenter(def, c.x + dx, c.z + dz, rot);
        if (Math.hypot(x - from.x, z - from.z) > (relaxed ? Math.min(maxD, STARTER_REACH + 1) : maxD)) continue;
        const fp = footprint(def, x, z, rot);
        if (fp.x0 < h.x0 + edge || fp.z0 < h.z0 + edge || fp.x1 > h.x1 - edge || fp.z1 > h.z1 - edge) continue;
        // clear air round every other footprint (the new piece's whole footprint, front included)
        if (placed.some(p => KIT[p.kind] && KIT[p.kind].level !== 'underground' && rectOverlap(footprint(def, x, z, rot), footprint(KIT[p.kind], p.x, p.z, p.rot), gap))) continue;
        if (def.level !== 'underground' && def.maxSlope !== undefined && Math.max(Math.abs(site.height(fp.x1, fp.z0) - site.height(fp.x0, fp.z0)), Math.abs(site.height(fp.x1, fp.z1) - site.height(fp.x0, fp.z1))) / Math.max(1e-6, fp.x1 - fp.x0) > def.maxSlope + 1e-9 && !parseDomeKind(kind) && kind !== 'bunker_floorhatch') continue;   // (cheap: too steep on an edge; the kit's full test follows)
        if (siteProblem(def, x, z, rot, site, placed as never) !== null) continue;
        if (padClash(def, x, z, rot, site.height, placed as never)) continue;
        // the graded pad reaches past the footprint: it must not be cut into the road's bank or the drive either
        if (site.blocked) { if (def.level !== 'underground' && padOnBlocked(planPad(footprint(def, x, z, rot), site.height).rect, site.blocked)) continue; }
        const ex = extra ? extra(x, z) : 0;
        if (ex === null) continue;
        const sc = Math.abs(Math.hypot(x - c.x, z - c.z) - ideal) + gradeOver(site.height, fp) * slopeW + ex + Math.sin((x * 12.9898 + z * 78.233) + phase) * 0.15;
        if (!best || sc < best.sc) best = { x, z, rot, sc };
      }
    }
    return best;
  };
  const find = (...a: Parameters<typeof findPass> extends [boolean, ...infer A] ? A : never) => findPass(false, ...a) ?? findPass(true, ...a);

  const pieces: StarterPiece[] = [];
  const left: Record<string, number> = { ...s.stock };
  const add = (key: string, kind: string, role: StarterRole, why: string, spot: { x: number; z: number; rot: number } | null) => {
    const base = { key, kind, role, name: KIT[kind].name, why };
    if (!spot) { pieces.push({ ...base, x: 0, z: 0, rot: 0, usd: 0, permit: 0, hours: 0, later: true, laterWhy: NO_ROOM }); return; }
    const p = priceOf(s, kind, spot.x, spot.z, spot.rot, left);
    placed.push({ id: `starter_${key}`, kind, x: spot.x, z: spot.z, rot: spot.rot });
    spots.set(key, { x: spot.x, z: spot.z });
    pieces.push({ ...base, x: spot.x, z: spot.z, rot: spot.rot, ...p, later: false, laterWhy: null });
  };

  // 1. the home: beds for everyone, counting homes already staked
  const people = s.people.length, beds = standing.reduce((a, st) => a + (HOME_BEDS[st.kind] ?? 0), 0);
  const logsOk = logSupply(s, o.trees ?? []) >= logsFor('log_house') * 1.15;   // (a little to spare: a tree is a handful of logs)
  const homes = homeKinds(people - beds, logsOk);
  homes.forEach((kind, i) => {
    const key = i === 0 ? 'home' : `home${i + 1}`;
    const c = i === 0 ? (spots.get('home') ?? anchor ?? { x: camp[0], z: camp[1] }) : spots.get('home')!;
    // a first home goes beside the anchor (the camp, or the better site the scoring found); it is flat ground first, then near the drive
    const first = i === 0 && !existingHome;
    const yard = { x: (geo.drive?.at(-1)?.[0]) ?? camp[0], z: (geo.drive?.at(-1)?.[1]) ?? camp[1] };
    const homeOk = G && first ? (x: number, z: number) => (homeProblem(G, h, x, z, yard) ? null : 0) : undefined;
    const spot = find(kind, c, first ? (anchor ? [0, 3] : [0, 8]) : [2, 8], first ? 2 : 4, 18, homeOk, Infinity);
    add(key, kind, 'shelter', `${pluralize(HOME_BEDS[kind], 'bed')} for the family of ${people}`, spot);
    if (i === 0 && spot && !existingHome) spots.set('home', spot);
  });
  const home = spots.get('home');
  if (!home) {
    return finish(s, pieces, null, [], G ? 'There is no clear, level ground by the camp to start from that is also sound (not a flood plain, not under a cliff, with a way in from the yard). Place the first building by hand.' : 'There is no clear ground by the camp to start from. Place the first building by hand.');
  }

  const near = (key: string) => spots.get(key) ?? home;
  const put = (spec: Spec, kind: string, wanted: boolean, extra?: (x: number, z: number) => number | null) => {
    if (!wanted) return;
    const c = near(spec.around);
    add(spec.key, kind, spec.role, spec.why, find(kind, c, spec.r, spec.ideal, spec.slopeW, extra, STARTER_REACH, home));
  };

  const sunOk = G ? (x: number, z: number) => (sunProblem(G, lat, x, z) ? null : 0) : undefined;
  // 2. water: a drilled well where the water is deep, a hand-dug one where it is near
  const deep = s.site.gwDepth > 9;
  put({ ...SPECS.well, kind: deep ? 'well_drilled' : 'well_hand', why: deep ? `water is ${lengthText(s.site.gwDepth)} down: drilled and cased` : 'water is near: dug by hand, with a pump' }, deep ? 'well_drilled' : 'well_hand', !has(WATER),
    (x, z) => (site.height(x, z) - site.height(home.x, home.z)) * -0.5);
  // 3. the privy, uphill-of-nothing: downhill of the well and 30 m from it
  const wells = () => [...standing.filter(st => st.kind.startsWith('well_')).map(st => ({ x: st.x, z: st.z })), ...(['well'].map(k => spots.get(k)).filter(Boolean) as Array<{ x: number; z: number }>)];
  put({ ...SPECS.privy, kind: 'outhouse', why: 'a privy, well away from the well' }, 'outhouse', !has(['outhouse', 'septic']),
    (x, z) => (wells().some(w => Math.hypot(w.x - x, w.z - z) < SAFE_M / 6 + 0.3 || (G && site.height(x, z) > site.height(w.x, w.z) + 0.4)) ? null : Math.max(0, site.height(x, z) - Math.min(...wells().map(w => site.height(w.x, w.z)), 9e9)) * 2));
  // 4. power: solar with a battery beside it
  if (!has(POWER)) {
    const grid = !!s.site.improvements?.power;
    put({ ...SPECS.solar, kind: 'solar_array', why: grid ? 'your own power for when the grid goes down' : 'power for the pump, lights and the freezer' }, 'solar_array', true, sunOk);
    if (spots.has('solar')) put({ ...SPECS.battery, kind: 'battery_shed', why: 'keeps it running through the night' }, 'battery_shed', true);
  }
  // 5. food: a garden, and a root cellar to keep what it grows
  if (!has(FOOD)) put({ ...SPECS.garden, kind: 'garden', why: 'the first food, on the flattest ground by the house' }, 'garden', true, sunOk);
  if (!has(['root_cellar']) && (spots.has('garden') || has(FOOD))) put({ ...SPECS.cellar, kind: 'root_cellar', why: 'somewhere cool to keep it' }, 'root_cellar', true);

  // 6. the first defense step: a fence round the yard, with a gate where the drive comes in
  const live = pieces.filter(p => !p.later && !skip.has(p.key));
  let yard: StarterYard | null = null;
  const around = [...live.map(p => footprint(KIT[p.kind], p.x, p.z, p.rot)), ...standing.filter(st => Math.hypot(st.x - home.x, st.z - home.z) < 12 && KIT[st.kind].level !== 'underground').map(st => footprint(KIT[st.kind], st.x, st.z, st.rot))];
  if (live.length && !skip.has('yard') && s.perimeter.every(r => PERIMETER[r.kind].blocks.people <= 0.1 || r.pts.length < 2)) {
    const pad = 1.3;
    const rect: Rect = {
      x0: Math.max(h.x0 + 0.5, Math.min(...around.map(r => r.x0)) - pad), z0: Math.max(h.z0 + 0.5, Math.min(...around.map(r => r.z0)) - pad),
      x1: Math.min(h.x1 - 0.5, Math.max(...around.map(r => r.x1)) + pad), z1: Math.min(h.z1 - 0.5, Math.max(...around.map(r => r.z1)) + pad),
    };
    // the line must stand on dry, walkable ground: an edge whose posts would stand in the creek, the lake or on a cliff is pulled in toward the pieces
    const core: Rect = { x0: Math.min(...around.map(r => r.x0)) - 0.3, z0: Math.min(...around.map(r => r.z0)) - 0.3, x1: Math.max(...around.map(r => r.x1)) + 0.3, z1: Math.max(...around.map(r => r.z1)) + 0.3 };
    const wet = fenceLineProblems(rect, core, site);
    yard = { kind: 'woven_wire', rect, plan: null as never, usd: 0, hours: 0, later: wet > 0, laterWhy: wet > 0 ? 'the line would stand in water or on a cliff: wall it by hand' : null };
  }
  return finish(s, pieces, yard, [...skip], null, geo);
}

/** Totals, affordability (in priority order), the one-line summary. */
function finish(s: GameState, pieces: StarterPiece[], yard: StarterYard | null, skip: string[], problem: string | null, geo: PropertyGeometry = {}): StarterPlan {
  const cash = Math.max(0, s.money), reserve = Math.max(RESERVE_MIN, Math.round(cash * RESERVE_SHARE));
  let room = cash - reserve;
  const order: StarterRole[] = ['shelter', 'water', 'sanitation', 'power', 'food', 'defense'];
  const ranked = [...pieces].sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role));
  for (const p of ranked) {
    if (p.later) continue;
    if (skip.includes(p.key)) { p.later = true; p.laterWhy = 'left out by you'; continue; }
    const cost = p.usd + p.permit;
    if (cost > room) { p.later = true; p.laterWhy = `${usd(cost)} is more than the ${usd(Math.max(0, room))} to spare`; continue; }
    room -= cost;
  }
  if (yard) {
    const tiers: PerimeterKind[] = ['woven_wire', 'barbed_wire', 'split_rail'];
    let chosen: { kind: PerimeterKind; plan: WallPlan; cost: number } | null = null;
    for (const kind of tiers) {
      const plan = planPropertyWall(s, kind, geo, { rects: [yard.rect] });
      if (!plan.runs.length) continue;
      const cost = plan.cost;
      chosen = { kind, plan, cost };
      if (cost <= room) break;
    }
    if (!chosen) yard = null;
    else {
      yard.kind = chosen.kind; yard.plan = chosen.plan; yard.usd = chosen.cost; yard.hours = chosen.plan.hours;
      if (chosen.cost > room) { yard.later = true; yard.laterWhy = `${usd(chosen.cost)} is more than the ${usd(Math.max(0, room))} to spare`; }
      else room -= chosen.cost;
    }
  }
  const now = pieces.filter(p => !p.later);
  const total = now.reduce((a, p) => a + p.usd + p.permit, 0) + (yard && !yard.later ? yard.usd : 0);
  const hours = now.reduce((a, p) => a + p.hours, 0) + (yard && !yard.later ? yard.hours : 0);
  const permits = now.reduce((a, p) => a + p.permit, 0);
  const count = now.length + (yard && !yard.later ? 1 : 0), later = pieces.length - now.length + (yard?.later ? 1 : 0);
  const noRoom = pieces.filter(p => p.laterWhy === NO_ROOM).length, cashLater = pieces.filter(p => p.later && p.laterWhy !== NO_ROOM && p.laterWhy !== 'left out by you').length + (yard?.later ? 1 : 0);
  const none = count === 0 ? (noRoom > 0 && cashLater === 0 ? 'there is no clear, level ground left by the house for what is missing. Place it by hand from the Build list' : cashLater === 0 && noRoom === 0 ? 'everything is left out' : 'nothing fits the cash yet') : null;
  const line = problem ?? (none ? `${none[0].toUpperCase()}${none.slice(1)}${noRoom > 0 && cashLater === 0 ? '.' : ': see the list below.'}` : `${count} ${count === 1 ? 'piece' : 'pieces'} · ~${usd(total)} · ${hours.toLocaleString('en-US')} h${permits ? ` · permits ${usd(permits)}` : ''}${later ? ` · ${later} later` : ''}`);
  return { pieces, yard, usd: total, hours, permits, cash, reserve, line, problem: problem ?? none };
}
