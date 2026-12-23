/**
 * The lay of a place (docs/layout/variety.md): what differs from one listing to the next besides the
 * shape of the ground. Which side the county road is on, how the creek lies across the place, how
 * the road comes past, where the woods stand and where the house goes. All optional: a site with no
 * layout (every save before v161, the test places) is the old map, bit for bit. Pure.
 *
 * Directions here are the frame's: the road is always on +x ("the front"), left and right are as seen
 * standing at the back and looking at the road (left = -z). The compass comes from `facing` (sim/compass.ts).
 */
import type { Acres } from './site';
import type { RegionId } from './regions';
import type { LotKind, LotSpec } from './lots';
import { FACING_WORD, FACINGS, type Facing } from './compass';

/** How the creek lies: absent = across the place to the road; `diagL` / `diagR` slantwise; `front` between the house and the road; `back` behind the house. */
export type CreekLay = 'diagL' | 'diagR' | 'front' | 'back';
/** How the county road comes past: absent = straight past; `bendL` / `bendR` it swings away beyond that corner; `cornerL` / `cornerR` a second road runs along that side. */
export type RoadLay = 'bendL' | 'bendR' | 'cornerL' | 'cornerR';
/** Where the trees stand: absent = the region's habit. */
export type WoodsLay = 'front' | 'back' | 'left' | 'right' | 'belt' | 'meadow';
/** Where the house goes: absent = the middle. */
export type CampLay = 'front' | 'back' | 'left' | 'right';

export interface SiteLayout {
  facing?: Facing;
  creek?: CreekLay;
  road?: RoadLay;
  woods?: WoodsLay;
  camp?: CampLay;
}

/** Regions whose ordinary ground climbs steadily away from the road: a place there never faces its slope north (nothing would grow and no panel would earn). */
const CLIMBS = new Set<RegionId>(['mountain_west', 'hill_country', 'pnw', 'new_england']);
/** Kinds with a rock wall on one side that is meant to be at the family's back, out of the north wind. */
const WALLED = new Set<LotKind>(['plateau', 'river_bend', 'canyon_mouth', 'alpine_bowl']);

/** The sides the road may be on for this ground. */
export function facingsFor(region: RegionId, lot: LotSpec | null | undefined, acres: Acres = 40): Facing[] {
  if (!lot) return CLIMBS.has(region) ? ['E', 'S', 'W'] : [...FACINGS];
  // (on an eighty a wall turned to the back would stand across the middle of the place)
  if (WALLED.has(lot.kind) || lot.cutbank) return acres === 80 && 'turn' in lotLay(lot, 'S') ? ['E', 'W'] : ['E', 'S', 'W'];
  if (lot.kind === 'hillside') return lot.flip > 0 ? ['E', 'S', 'W'] : ['E', 'W', 'N'];
  return [...FACINGS];
}

/** How a lot's shape is laid for a facing: a wall that stands on the frame's north side is turned to the back or mirrored so it stays on the sheltering side. */
export function lotLay(lot: LotSpec, facing: Facing): Pick<LotSpec, 'turn' | 'mirror'> {
  const walled = lot.kind === 'plateau' || lot.kind === 'river_bend' || lot.cutbank;
  if (facing === 'W' && (walled || lot.kind === 'canyon_mouth' || lot.kind === 'alpine_bowl')) return { mirror: true };
  if (facing === 'S' && walled) return { turn: true };
  return {};
}

const pick = <T>(u: number, opts: ReadonlyArray<readonly [T, number]>): T => {
  let t = u * opts.reduce((a, [, w]) => a + w, 0);
  for (const [v, w] of opts) { if (t < w) return v; t -= w; }
  return opts[opts.length - 1][0];
};

/** How the open woodlands of a region may be laid. */
const WOODED = new Set<RegionId>(['appalachia', 'pnw', 'north_woods', 'new_england', 'ozarks', 'upper_midwest', 'rust_belt', 'mountain_west', 'hill_country']);
const NARROW = new Set<RegionId>(['appalachia', 'ozarks']);

/**
 * Roll a layout. `used`: the sides the listings before this one already took, so a page of listings shows every side.
 * `r` is a stream of its own (nothing else in a listing moves).
 */
export function rollLayout(r: () => number, region: RegionId, acres: Acres, lot: LotSpec | null, creek: boolean, used: readonly Facing[] = []): SiteLayout {
  const [a, b, c, d, e] = [r(), r(), r(), r(), r()];
  const sides = facingsFor(region, lot, acres);
  const facing = pick(a, sides.map(f => [f, 1 / (1 + 3 * used.filter(u => u === f).length)] as const));
  const out: SiteLayout = { facing };
  if (lot) return out;   // (an archetype brings its own water, woods and camp)
  const roomy = acres !== 5;
  if (creek) {
    // (in the old industrial country the creek runs in a ravine 40 to 60 ft deep: no drive goes over it to the house; a small New England lot has no room to climb out of its brook either)
    // (a hollow's or a ridge's sides climb from the creek: with the creek at the back the road would run along the ridge top)
    const lay = pick<CreekLay | null>(b, roomy ? [[null, 3], ['diagL', 2.5], ['diagR', 2.5], ['front', region === 'rust_belt' || (region === 'new_england' && acres < 40) ? 0 : 2.2], ['back', NARROW.has(region) ? 0 : 2.5]] : [[null, 2], ['diagL', 1.5], ['diagR', 1.5]]);
    if (lay) out.creek = lay;
  }
  // (a second road along a side only where no creek would cross it)
  const corner = !out.creek && region !== 'appalachia';
  const bends = region !== 'plains' && acres !== 80;   // (the survey grid's roads are straight; an eighty needs the fine ground on its back forty)
  const road = pick<RoadLay | null>(c, [[null, 3.5], ['bendL', bends ? 2 : 0], ['bendR', bends ? 2 : 0], ['cornerL', corner ? 1.6 : 0], ['cornerR', corner ? 1.6 : 0]]);
  if (road) out.road = road;
  const woods = pick<WoodsLay | null>(d, WOODED.has(region)
    ? [[null, 2], ['front', 1.6], ['back', 1.2], ['left', 1.3], ['right', 1.3], ['belt', 1], ['meadow', 1.2]]
    : region === 'desert' ? [[null, 1]] : [[null, 2], ['belt', 4], ['front', 0.6], ['left', 0.7], ['right', 0.7]]);
  if (woods) out.woods = woods;
  if (roomy && !creek) {
    const camp = pick<CampLay | null>(e, [[null, 2], ['front', 1.5], ['back', 1.5], ['left', acres === 20 ? 1.5 : 1.3], ['right', 1.3]]);
    if (camp) out.camp = camp;
  } else if (roomy && out.creek !== 'front' && out.creek !== 'back') {
    const camp = pick<CampLay | null>(e, [[null, 2], ['front', 2], ['back', 2]]);
    if (camp) out.camp = camp;
  }
  return out;
}

/** One line for the listing card: where the road, the water and the woods are. */
export function layText(l: SiteLayout | null | undefined, creek: boolean, lot: boolean): string {
  const i = FACINGS.indexOf(l?.facing ?? 'E');
  const side = (q: number) => FACING_WORD[FACINGS[(i + q) & 3]];   // 0 front, 1 right, 2 back, 3 left (clockwise)
  const parts: string[] = [];
  const road = l?.road;
  parts.push(road === 'cornerL' || road === 'cornerR' ? `county roads on the ${side(0)} and ${side(road === 'cornerL' ? 3 : 1)}: a corner lot`
    : `county road on the ${side(0)}${road ? `, bending away past the ${side(road === 'bendL' ? 3 : 1)} corner` : ''}`);
  if (creek && !lot) parts.push(l?.creek === 'front' ? 'the creek between the house and the road' : l?.creek === 'back' ? 'the creek behind the house' : l?.creek ? 'the creek slantwise across the place' : 'the creek across the place to the road');
  if (l?.woods) parts.push(l.woods === 'belt' ? 'open ground behind a shelterbelt' : l.woods === 'meadow' ? 'open meadow' : `woods along the ${side({ front: 0, right: 1, back: 2, left: 3 }[l.woods])}`);
  const t = parts.join('; ');
  return t[0].toUpperCase() + t.slice(1);
}

/** Parse a layout from a query string: `facing:N,creek:front,road:cornerL,woods:belt,camp:back` (QA starts). */
export function parseLayout(q: string | null | undefined): SiteLayout | null {
  if (!q) return null;
  const out: Record<string, string> = {};
  const ok: Record<string, readonly string[]> = { facing: FACINGS, creek: ['diagL', 'diagR', 'front', 'back'], road: ['bendL', 'bendR', 'cornerL', 'cornerR'], woods: ['front', 'back', 'left', 'right', 'belt', 'meadow'], camp: ['front', 'back', 'left', 'right'] };
  for (const part of q.split(',')) { const [k, v] = part.split(':'); if (ok[k]?.includes(v)) out[k] = v; }
  return Object.keys(out).length ? out as SiteLayout : null;
}
