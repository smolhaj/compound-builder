/**
 * FL2: where each mark goes (docs/FELT_LAYER.md 5.2). Pure over a small `PlaceHost` (ground height, county road, creek, farmsteads, building
 * boxes, a blocked test), so the placement is tested without a canvas and the scene audit can run it over the corpus. It resolves anchors to
 * coordinates, never inside a building footprint or a neighbor yard (unless the mark is about that building), never on water except the flood
 * and the mud, and never on the drive. The output is plain lists the renderers turn into one decal mesh, one prop mesh and a fire source list.
 */
import type { FireSource } from '../../engine/world/fx/FireFx';
import type { Anchor, FeltKind, WorldMark } from '../../sim/felt/types';
import { FT_PER_UNIT, farmLooks, type FarmLook } from '../../sim/felt/marks';
import { mulberry32 } from '../../sim/rng';
import { onCountyRoad, pastRoadEnd, roadAt, roadStretch, sideRoadDist, type CountyRoad } from '../region/countyRoad';
import type { GameState } from '../../sim/state';

export interface Box { cx: number; cz: number; w: number; d: number; y0: number; h: number }
export interface PlaceHost {
  /** Side of the square parcel (world units). */
  size: number;
  camp: { x: number; z: number };
  groundAt(x: number, z: number): number;
  /** Center line of the county road at z, the half width of its carriageway, and the z of the gate. */
  roadX(z: number): number;
  roadHalf: number;
  /** The county road with its end and its side road (absent: `roadX`, straight on). */
  county?: Pick<CountyRoad, 'x' | 'end' | 'side'>;
  /** The road's surface as drawn, a bridge deck included (absent: the ground). */
  roadY?(x: number, z: number): number;
  /** The road stands on a bridge here, or within `pad` of one: nothing is set on it, nor under it. */
  bridge?(z: number, pad: number): boolean;
  /** On the place's own drive (either one), its mouth and `pad` round it. */
  drive?(x: number, z: number, pad: number): boolean;
  gateZ: number;
  /** The creek's course: the point at stream coordinate `u` (0 to `size` crosses the parcel), `lat` off its center line. */
  creekPt(u: number, lat?: number): [number, number];
  /** The point of the course abreast of (x, z). */
  creekNear(x: number, z: number): [number, number];
  creekWaterY(x: number, z: number): number;
  creekFar?: ((x: number, z: number) => number) | undefined;
  farms: ReadonlyArray<{ x: number; z: number; rot: number }>;
  boxOf(structureId: string): Box | undefined;
  /** The roof a tarp lies on (absent or null: no roof to cover, no tarp). */
  roofOf?(structureId: string): RoofShape | null;
  /** Inside a building, the drive, a neighbor yard or a fence line: nothing is laid there. */
  blocked(x: number, z: number): boolean;
  /** Open water (the pond, the creek channel, the lake). */
  water(x: number, z: number): boolean;
  /** Something of the land stands within `r` of here: a trunk or a low bough, a clump of brush, a rock, a fence line (absent: bare ground). */
  stands?(x: number, z: number, r: number): boolean;
}

export type DecalCell = 0 | 1 | 2 | 3;   // crack, soft dark, ash patch, dried-mud polygons
export interface Decal { x: number; y: number; z: number; rot: number; size: number; cell: DecalCell; r: number; g: number; b: number; a: number; markId: string; /** A contact shadow: its own depth (z; `size` is then the width) and the slope it lies on. */ d?: number; lean?: [number, number] }
export type PropType = 'barrier' | 'sandbags' | 'sign' | 'flag' | 'tent' | 'post' | 'figure' | 'tarp' | 'tag' | 'plank' | 'cone' | 'log' | 'tape' | 'wire' | 'bundle' | 'hearth';
export interface Prop { type: PropType; x: number; y: number; z: number; rot: number; scale: number; color: number; markId: string; /** Which one: a flag's emblem, a sign's words (a slash starts a new line), 'dome' for a tent, 'rope' for a tape (propShapes.ts). */ look?: string; /** The slope it lies on: how much the ground rises per unit along world x and z (absent: it stands plumb). */ lean?: [number, number]; /** Where a tape ends, from its own place (its `rot` is 0). */ to?: [number, number, number]; /** Afloat: it lies on the creek, whatever the ground under it. */ afloat?: boolean; /** A tarp's size on its roof: along the ridge, down the slope, and the pitch (rad). */ sheet?: { w: number; l: number; pitch: number } }
/** One building's roof (world space): its middle, half the span across the ridge, half the ridge, the eave and ridge heights, and whether the ridge runs along z. */
export interface RoofShape { cx: number; cz: number; across: number; along: number; eaveY: number; ridgeY: number; ridgeZ: boolean; /** Where the chimney or stovepipe comes out (world x, z). */ pipe?: [number, number] }
/** Something standing on the county road: the lane it closes is always the +x one (the far one from the place), from `z - half` to `z + half` along the road; who comes that way goes round (RoadTraffic.setWorks, DeliveryTruck.setWorks). */
export interface RoadWork { z: number; half: number }
export interface Placed { works: RoadWork[]; /** The camps' hearths: a fire each once it is dark. */ hearths: Array<[number, number, number]>; flood: { feet: number; sev: number } | null; decals: Decal[]; props: Prop[]; fires: FireSource[]; farms: FarmLook[]; dropped: number }

/** The ground each prop covers in its own frame: half its width (x) and half its depth (z), guy lines and all; `lies` for what leans with a slope. */
export const FOOT: Partial<Record<PropType, { w: number; d: number; lies?: true }>> = {
  tent: { w: 0.32, d: 0.47, lies: true }, sandbags: { w: 0.3, d: 0.11, lies: true }, barrier: { w: 0.25, d: 0.055, lies: true }, wire: { w: 0.41, d: 0.08, lies: true }, bundle: { w: 0.13, d: 0.11, lies: true },
  hearth: { w: 0.11, d: 0.11, lies: true }, cone: { w: 0.035, d: 0.035, lies: true }, log: { w: 0.42, d: 0.18, lies: true }, plank: { w: 0.32, d: 0.17, lies: true },
  sign: { w: 0.12, d: 0.025 }, flag: { w: 0.05, d: 0.05 }, post: { w: 0.015, d: 0.015 }, tag: { w: 0.04, d: 0.015 }, figure: { w: 0.06, d: 0.06 },
};
/** How wide and deep the soft shadow under a prop is. */
const SHADE: Partial<Record<PropType, [number, number]>> = { tent: [0.86, 1.12], sandbags: [0.92, 0.5], barrier: [0.78, 0.32], hearth: [0.4, 0.4], bundle: [0.4, 0.34], log: [0.9, 0.3], plank: [0.7, 0.4], sign: [0.36, 0.16], cone: [0.16, 0.16] };
/** Set level across their length, whatever the ground does under them. */
const SET_LEVEL = new Set<PropType>(['barrier', 'sandbags']);
interface Rect { x: number; z: number; rot: number; w: number; d: number }
/** The ground a prop stands on, as a turned rectangle. */
export const footOf = (p: Pick<Prop, 'type' | 'x' | 'z' | 'rot' | 'scale'>): Rect | null => { const f = FOOT[p.type]; if (!f) return null; const k = p.type === 'log' || p.type === 'plank' ? p.scale : 1; return { x: p.x, z: p.z, rot: p.rot, w: f.w * k, d: f.d * k }; };
/** Do two turned rectangles touch (closer than `gap`)? A prop's own x runs along (cos rot, -sin rot). */
export function touch(a: Rect, b: Rect, gap = 0): boolean {
  const dx = b.x - a.x, dz = b.z - a.z, ax = [Math.cos(a.rot), -Math.sin(a.rot)], bx = [Math.cos(b.rot), -Math.sin(b.rot)];
  for (const [ux, uz] of [ax, [-ax[1], ax[0]], bx, [-bx[1], bx[0]]]) {
    const reach = (r: Rect, e: number[]): number => r.w * Math.abs(e[0] * ux + e[1] * uz) + r.d * Math.abs(-e[1] * ux + e[0] * uz);
    if (Math.abs(dx * ux + dz * uz) > reach(a, ax) + reach(b, bx) + gap) return false;
  }
  return true;
}

/** What the flags of each kind of trouble show at a checkpoint and along the road (propShapes.ts EMBLEMS: all invented); the second is the other side's. */
const FLAGS: Partial<Record<FeltKind, [string, string]>> = { invasion: ['invader', 'invader'], civil_war: ['ridge', 'tally'], lawless: ['slash', 'slash'], cult_takeover: ['order', 'order'] };
/** What the hand-lettered sign by the gate says. */
const WORDS: Partial<Record<FeltKind, string>> = {
  dam_flood: 'ROAD/OUT', mega_quake: 'ROAD/OUT', wildfire: 'ROAD/CLOSED', mass_exodus: 'NO/ROOM', zombies: 'STAY/AWAY', pandemic: 'STAY/AWAY', bioweapon: 'STAY/AWAY', livestock_plague: 'NO/STOCK', invasion: 'KEEP/OUT', civil_war: 'KEEP/OUT',
  financial: 'CASH/ONLY', oil_shock: 'NO/FUEL', satellite_loss: 'NO/FUEL', grid_down: 'NO/FUEL', emp: 'NO/FUEL', cyberattack: 'NO/FUEL', solar_flare: 'NO/FUEL', drought: 'NO/WATER', runaway_heat: 'NO/WATER', water_war: 'NO/WATER', global_famine: 'NO/FOOD', crop_blight: 'NO/FOOD',
  nuclear: 'HOT/ZONE', reactor_meltdown: 'HOT/ZONE',
};
/** Tarps and old canvas: blue poly, olive, tan, a gray tarp, faded rust; nylon for the domes. */
const CLOTH = [0x3f6fa8, 0x6d7650, 0xa08a62, 0x7f868a, 0x9a5a3c], NYLON = [0xc4692a, 0x4f7a5a, 0x4a6a96, 0xc2a23a];
const hashOf = (str: string): number => { let h = 7; for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0; return Math.abs(h); };
/** What people put up stays where it was put: these draw their layout from the mark's name, not from the day's seed (a camp used to be pitched afresh somewhere else each time a mark changed). */
const STAYS = new Set<string>(['camp', 'checkpoint', 'barricade', 'banner', 'sign', 'zone', 'debris', 'tarp', 'red_tag']);

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const ROAD_FAR = 128;
/**
 * The marks stand on the county road itself (they were set on a copy of it 13 units from the camp, in a meadow with no road under it). Recipes speak in road
 * distances; the placement draws them in: the far ones are halved.
 */
/** Center line of the road the marks are drawn on. */
export const markRoadX = (h: Pick<PlaceHost, 'roadX'>, z: number): number => h.roadX(z);
export const near = (s: number): number => (s < 0 ? -8 + s * 0.5 : s * 0.5);
/** A camp or a line of people is by the mouth of the drive: 8 to 14 units off it. */
export const byMouth = (s: number): number => (s < 0 ? -1 : 1) * (7 + Math.min(7, Math.abs(s) * 0.08));
/** Nothing stands on the carriageway nearer the gate than this: the truck turns in there, and visitors stop there. */
const GATE_CLEAR = 8;
/** Works this near each other are one stretch to whoever drives past. */
export const WORK_JOIN = 10;

/** Cells of the decal atlas used by each decal kind, with its tint and size range (world units). */
const DECAL: Record<string, { cell: DecalCell; rgb: [number, number, number]; size: [number, number]; a: number }> = {
  crack: { cell: 0, rgb: [0.1, 0.08, 0.07], size: [1.2, 3.4], a: 0.95 },
  slump: { cell: 1, rgb: [0.16, 0.12, 0.09], size: [1.4, 2.8], a: 0.85 },
  ash_drift: { cell: 2, rgb: [0.66, 0.65, 0.63], size: [1.6, 4.2], a: 0.85 },
  burn_scar: { cell: 1, rgb: [0.05, 0.045, 0.04], size: [1.5, 4.5], a: 0.9 },
  mud_line: { cell: 1, rgb: [0.26, 0.19, 0.11], size: [3, 7], a: 0.85 },
  dead_field: { cell: 1, rgb: [0.5, 0.4, 0.17], size: [3, 8], a: 0.6 },
  dry_bed: { cell: 3, rgb: [0.72, 0.62, 0.45], size: [3, 6.5], a: 0.95 },
};

/** The wind is one wind: every flag streams the same way. */
const WIND = -0.5;

export function placeMarks(s: GameState, marks: readonly WorldMark[], h: PlaceHost, flat = false): Placed {
  const out: Placed = { flood: null, decals: [], props: [], works: [], hearths: [], fires: [], farms: farmLooks(s, marks, h.farms.length || 3), dropped: 0 };
  const farmBlock = (x: number, z: number): boolean => h.farms.some(f => Math.abs(x - f.x) < 10.5 && Math.abs(z - f.z) < 10.5);
  const ok = (x: number, z: number, allowWater = false): boolean =>
    x > 2 && z > 2 && x < h.size + ROAD_FAR && z < h.size + ROAD_FAR && !h.blocked(x, z) && (allowWater || !h.water(x, z));
  const C: Pick<CountyRoad, 'x' | 'end' | 'side'> = h.county ?? { x: h.roadX };
  const nearRoad = (x: number, z: number): boolean => onCountyRoad(C as CountyRoad, x, z, 0.15);

  const around = (cx: number, cz: number, r0: number, r1: number, r: () => number, allowWater = false, tries = 8): [number, number] | null => {
    for (let k = 0; k < tries; k++) {
      const a = r() * Math.PI * 2, d = r0 + (r1 - r0) * Math.sqrt(r());
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (ok(x, z, allowWater) && !nearRoad(x, z) && !farmBlock(x, z)) return [x, z];
    }
    return null;
  };
  /** How far (x, z) is from the road's center line, square to it. */
  const offRoad = (x: number, z: number): number => { const k = h.roadX(z + 0.4) - h.roadX(z - 0.4); return Math.abs(x - h.roadX(z)) / Math.hypot(1, k / 0.8); };
  /** `s` units up the road from the gate; past a dead end, as far on the other side of it. */
  const open = (sRoad: number): number => (pastRoadEnd(C, h.gateZ + sRoad + Math.sign(sRoad) * 3) && C.end?.kind === 'dead' ? -sRoad : sRoad);
  /** A point on the road, `lat` across it (+ is the far side from the place), at `s` units from the gate along it, and the road's heading there. */
  const onRoad = (sRoad: number, lat: number): [number, number, number] => {
    const z0 = h.gateZ + open(sRoad), [ax, az] = roadAt(C, z0 - 0.5), [bx, bz] = roadAt(C, z0 + 0.5), [mx, mz] = roadAt(C, z0), l = Math.hypot(bx - ax, bz - az) || 1, tx = (bx - ax) / l, tz = (bz - az) / l;
    return [mx + lat * tz, mz - lat * tx, Math.atan2(tx, tz)];
  };
  const shoulder = (sRoad: number, side: 1 | -1, lat = 0.55): [number, number, number] => onRoad(sRoad, side * (h.roadHalf + lat));
  /** The surface something stands on: the road as drawn on the road, the ground beside it. */
  const surf = (x: number, z: number): number => (h.roadY && offRoad(x, z) < h.roadHalf + 0.12 ? h.roadY(x, z) : h.groundAt(x, z));

  /** The highest ground under a decal of this size (the quad is flat, so on a slope it must clear the high side). */
  const topOf = (x: number, z: number, size: number): number => { const q = size * 0.45; return Math.max(surf(x, z), surf(x + q, z), surf(x - q, z), surf(x, z + q), surf(x, z - q)); };
  const decal = (m: WorldMark, x: number, z: number, r: () => number, scale = 1): void => {
    const d = DECAL[m.kind]; if (!d) return;
    const size = (d.size[0] + (d.size[1] - d.size[0]) * r()) * scale * (0.6 + 0.4 * m.sev);
    out.decals.push({ x, y: topOf(x, z, size) + 0.03, z, rot: r() * Math.PI * 2, size, cell: d.cell, r: d.rgb[0] * (0.9 + 0.2 * r()), g: d.rgb[1] * (0.9 + 0.2 * r()), b: d.rgb[2] * (0.9 + 0.2 * r()), a: d.a * (0.5 + 0.5 * m.sev), markId: m.id });
  };
  const prop = (m: WorldMark, type: PropType, x: number, z: number, rot: number, scale = 1, color = 0xffffff, dy = 0, look?: string): Prop => {
    const p: Prop = { type, x, y: surf(x, z) + dy, z, rot: type === 'flag' ? WIND : rot, scale, color, markId: m.id, ...(look ? { look } : {}) };
    const f = FOOT[type];
    if (f?.lies) {   // it lies with the slope: the rise measured across the ground it covers
      const e = Math.max(f.w, f.d), gx = (surf(x + e, z) - surf(x - e, z)) / (2 * e), gz = (surf(x, z + e) - surf(x, z - e)) / (2 * e), k = Math.min(1, 0.4 / Math.max(1e-6, Math.hypot(gx, gz)));
      if (SET_LEVEL.has(type)) {   // it leans along its length only; across, it is set level, its low side dug in
        const ux = Math.cos(rot), uz = -Math.sin(rot), a = gx * ux + gz * uz;
        p.lean = [a * ux, a * uz]; p.y = surf(x, z) - Math.abs(gz * ux - gx * uz) * f.d * 0.8 + dy;
      } else {
        p.lean = [gx * k, gz * k];
        p.y = (surf(x, z) + (surf(x + e, z) + surf(x - e, z) + surf(x, z + e) + surf(x, z - e)) / 4) / 2 + dy;
      }
    }
    out.props.push(p);
    return p;
  };

  // ── room to stand ────────────────────────────────────────────────────────────────────────────────────────────────────────
  /** One piece of a set, from the middle of the set: `on` for what belongs on the carriageway (a barrier, a stake of a cordon). */
  interface Piece { type: PropType; dx: number; dz: number; rot: number; color?: number; look?: string; scale?: number; on?: boolean }
  /** In the creek, its edge included (drawn wider than its channel). */
  const wet = (x: number, z: number): boolean => { const [cx, cz] = h.creekNear(x, z); return Math.hypot(cx - x, cz - z) < 4 && h.groundAt(x, z) < h.creekWaterY(x, z) + 0.05; };
  /** Room for a piece: dry, off the real road and the drive, clear of trees, brush, rocks and fences, and of everything laid before it. */
  const clear = (p: Piece, x: number, z: number): boolean => {
    const f = footOf({ type: p.type, x, z, rot: p.rot, scale: p.scale ?? 1 });
    if (!f) return true;
    const r = Math.min(f.w, f.d) + 0.6 * (Math.max(f.w, f.d) - Math.min(f.w, f.d)), off = offRoad(x, z);
    if (x < 2 || z < 2 || x > h.size + ROAD_FAR || z > h.size + ROAD_FAR) return false;
    const onIt = Math.abs(x - h.roadX(z)) < 4 && !pastRoadEnd(C, z);
    if (h.drive?.(x, z, r + 0.12)) return false;
    // (the place's keep-off ground takes in a strip along the county road: that strip is where these belong)
    if (h.blocked(x, z) && !(onIt && off < h.roadHalf + 1.6 && Math.abs(z - h.gateZ) > 1.2)) return false;
    if (onIt && h.bridge?.(z, 1 + r)) return false;
    // off the carriageway, and off the verge that people walk and dead cars stand on; what closes a lane keeps to that lane
    if (!p.on && (off < h.roadHalf + 0.42 + Math.min(f.w, f.d) || onCountyRoad(C as CountyRoad, x, z, r))) return false;
    if (sideRoadDist(C.side, x, z) < h.roadHalf + 0.3 + r) return false;
    if (h.water(x, z) || h.water(x + r, z) || h.water(x - r, z) || h.water(x, z + r) || h.water(x, z - r)) return false;
    if (out.props.some(q => { const g = footOf(q); return !!g && Math.abs(q.x - x) < 1.4 && touch(f, g, 0.02); })) return false;
    if (p.type === 'flag' && out.props.some(q => q.type === 'flag' && Math.hypot(q.x - x, q.z - z) < 1.5)) return false;   // (two poles side by side, one cloth through the other)
    if (wet(x, z)) return false;
    const c = Math.cos(p.rot) * f.w, n = -Math.sin(p.rot) * f.w;
    // not on a bank: what is long and heavy lies nearly level along its length (about 11 degrees; a barrier on a steeper one looked tipped over) and may be let a little into a road that climbs under it; the rest lies up to 22
    if (FOOT[p.type]?.lies) {
      const heavy = SET_LEVEL.has(p.type), e = Math.max(f.w, f.d), ux = c / f.w, uz = n / f.w, gx = (surf(x + e, z) - surf(x - e, z)) / (2 * e), gz = (surf(x, z + e) - surf(x, z - e)) / (2 * e);
      if (Math.abs(surf(x + c, z + n) - surf(x - c, z - n)) > (heavy ? 0.2 : 0.4) * 2 * f.w) return false;
      if (heavy ? Math.abs(gx * ux + gz * uz) > 0.2 || Math.abs(gz * ux - gx * uz) > 0.32 : Math.hypot(gx, gz) > 0.4) return false;
    }
    return !h.stands?.(x, z, r) && !(f.w > 2 * f.d && (h.stands?.(x + c, z + n, f.d) || h.stands?.(x - c, z - n, f.d)));
  };
  /**
   * Lays a set of pieces: the nearest spot within `reach` where all of it stands clear on fairly level ground. `at` gives a spot; one that gives a heading too
   * lies along the road, and then the set moves up and down the road only, each piece placed across and along it (`dx`, `dz`) and turned with it.
   * A piece that still has no room is left out; null when none has.
   */
  interface Laid { x: number; z: number; /** How far along the road the set moved. */ along: number; put: Array<Prop | null> }
  const lay = (m: WorldMark, at: (dx: number, dz: number) => [number, number, number?], pieces: readonly Piece[], reach: number, road = false): Laid | null => {
    const spot = (p: Piece, ox: number, oz: number): [number, number, number] => { if (road) { const [x, z, yaw = 0] = at(p.dx, p.dz + oz); return [x, z, p.rot + yaw]; } const [x, z] = at(ox, oz); return [x + p.dx, z + p.dz, p.rot]; };
    let best: { cost: number; ox: number; oz: number } | null = null;
    const rings = Math.round(reach / 0.8);
    for (let k = 0; k <= rings && !(best && best.cost < k * 0.24); k++) for (let j = 0, n = k === 0 ? 1 : road ? 2 : 10; j < n; j++) {
      const a = j / n * Math.PI * 2 + (road ? 0 : k * 0.7), ox = road ? 0 : Math.cos(a) * k * 0.8, oz = (road ? Math.cos(a) : Math.sin(a)) * k * 0.8;
      let lo = Infinity, hi = -Infinity, miss = 0;
      for (const p of pieces) { const [x, z, rot] = spot(p, ox, oz), y = surf(x, z); lo = Math.min(lo, y); hi = Math.max(hi, y); if (!clear({ ...p, rot }, x, z)) miss++; }
      const cost = miss * 4 + Math.max(0, hi - lo - 0.05) * 5 + k * 0.24;
      if (miss < pieces.length && (!best || cost < best.cost)) best = { cost, ox, oz };
    }
    if (!best) { out.dropped++; return null; }
    const { ox, oz } = best, [x, z] = at(ox, oz);
    return { x, z, along: oz, put: pieces.map(p => { const [px, pz, rot] = spot(p, ox, oz); return clear({ ...p, rot }, px, pz) ? prop(m, p.type, px, pz, rot, p.scale ?? 1, p.color, 0, p.look) : null; }) };
  };
  /** What of a set closes the far lane, noted for the traffic. */
  const works = (sRoad: number, set: Laid | null, pieces: readonly Piece[]): void => {
    if (!set) return;
    const on = pieces.filter((p, i) => p.on && set.put[i] && Math.abs(p.dx) < h.roadHalf + 0.2);
    if (!on.length) return;
    const z0 = h.gateZ + open(sRoad), k = roadStretch(C, z0), lo = Math.min(...on.map(p => p.dz - 0.12)), hi = Math.max(...on.map(p => p.dz + 0.12));
    out.works.push({ z: z0 + (set.along + (lo + hi) / 2) / k, half: (hi - lo) / 2 / k });
  };
  /** A tape or a rope from one stake to the next. */
  const tie = (m: WorldMark, a: Prop | null | undefined, b: Prop | null | undefined, look?: string): void => { if (a && b) prop(m, 'tape', a.x, a.z, 0, 1, 0xffffff, 0, look).to = [b.x - a.x, b.y - a.y, b.z - a.z]; };
  /** Along the road: (dx, dz) from the point `sRoad` up it: across the road and along it. */
  const along = (sRoad: number) => (dx: number, dz: number): [number, number, number] => { const s0 = open(sRoad); return onRoad(s0 + dz / roadStretch(C, h.gateZ + s0), dx); };
  /** Where a thing on the carriageway goes: at the mark's distance, never at the mouth of the drive. */
  const onWay = (sRoad: number): number => { const v = near(sRoad); return (v < 0 ? -1 : 1) * Math.max(GATE_CLEAR, Math.abs(v)); };
  const flags = FLAGS[s.disaster.kind as FeltKind] ?? ['cordon', 'cordon'];
  const jitter = (r: () => number, k: number): number => (r() - 0.5) * k;
  const fire = (x: number, z: number, o: Partial<FireSource>): void => {
    out.fires.push({ x, y: h.groundAt(x, z) + 0.2, z, radius: 0.4, height: 1.0, intensity: 0, smolder: 0.9, ...o });
  };
  const people = (m: WorldMark, x: number, z: number, dir: number, n: number, r: () => number, color = 0x5a5448): void => {
    for (let i = 0; i < n; i++) lay(m, (dx, dz) => [x + Math.cos(dir) * i * 0.5 + dx, z + Math.sin(dir) * i * 0.5 + dz], [{ type: 'figure', dx: jitter(r, 0.2), dz: jitter(r, 0.2), rot: r() * 6.28, scale: 0.78 + 0.14 * r(), color }], 1.6);
  };

  /** The center of the anchor: where a decal or prop cluster goes, or null if it cannot be resolved. */
  const center = (a: Anchor, r: () => number): [number, number] | null => {
    switch (a.at) {
      case 'compound': return [h.camp.x, h.camp.z];
      case 'structure': { const b = h.boxOf(a.id); return b ? [b.cx, b.cz] : null; }
      case 'neighbor': case 'field': { const f = h.farms[a.at === 'neighbor' ? a.i : a.i % Math.max(1, h.farms.length)]; return f ? [f.x, f.z] : null; }
      case 'road': { const [x, z] = onRoad(near(a.s), 0); return [x, z]; }
      case 'creek': { const x = 8 + r() * (h.size - 16); return h.creekPt(x); }
      case 'town': { const [x, z] = onRoad(-ROAD_FAR + 8, 0); return [x, z]; }
      case 'lowland': return h.creekNear(h.camp.x, h.camp.z);
      case 'sky': return [h.camp.x + Math.sin(a.bearing) * 190, h.camp.z + Math.cos(a.bearing) * 190];
    }
  };

  for (const m of marks) {
    const r = mulberry32(STAYS.has(m.kind) ? hashOf(m.id) ^ (s.seed * 7919) : m.seed);
    const a = m.anchor;
    switch (m.kind) {
      case 'flood': if (a.at === 'lowland') out.flood = { feet: a.level, sev: m.sev }; break;
      case 'crack': case 'slump': case 'ash_drift': case 'burn_scar': case 'dead_field': case 'mud_line': case 'dry_bed': {
        if (flat && m.kind !== 'crack' && m.kind !== 'ash_drift') break;
        let p: [number, number] | null = null;
        const c = center(a, r);
        if (!c) { out.dropped++; break; }
        if (m.kind === 'dead_field' && a.at === 'structure') {   // a home field or garden: the whole plot goes yellow and bare
          const b = h.boxOf(a.id)!, size = Math.max(b.w, b.d) * 1.15;
          out.decals.push({ x: b.cx, y: topOf(b.cx, b.cz, size) + 0.04, z: b.cz, rot: r() * 3, size, cell: 1, r: 0.62, g: 0.5, b: 0.22, a: 0.92 * (0.6 + 0.4 * m.sev), markId: m.id });
          break;
        }
        if (a.at === 'structure') {
          const b = h.boxOf(a.id)!; const side = Math.floor(r() * 4), t = r() - 0.5;
          const x = side < 2 ? b.cx + (side === 0 ? -1 : 1) * (b.w / 2 + 0.3) : b.cx + t * b.w, z = side < 2 ? b.cz + t * b.d : b.cz + (side === 2 ? -1 : 1) * (b.d / 2 + 0.3);
          p = ok(x, z) ? [x, z] : null;
        } else if (a.at === 'compound') p = around(c[0], c[1], 2.5, m.kind === 'ash_drift' || m.kind === 'dead_field' ? 20 : 15, r, false, 10);
        else if (a.at === 'creek') {
          const u = 6 + r() * (h.size - 12), dz = (r() - 0.5) * (m.kind === 'dry_bed' ? 2 : 7);
          const [x, z] = h.creekPt(u, dz);
          p = ok(x, z, m.kind === 'mud_line' || m.kind === 'dry_bed') && !farmBlock(x, z) ? [x, z] : null;
        } else p = around(c[0], c[1], 12, m.kind === 'dead_field' ? 38 : 28, r, false, 10);
        if (p) decal(m, p[0], p[1], r); else out.dropped++;
        break;
      }
      case 'road_cut': {
        if (a.at !== 'road') break;
        const [x, z] = onRoad(onWay(a.s), 0);
        out.decals.push({ x, y: topOf(x, z, h.roadHalf * 2.6) + 0.035, z, rot: Math.PI / 2 + (r() - 0.5) * 0.3, size: h.roadHalf * 2.6, cell: 0, r: 0.09, g: 0.075, b: 0.065, a: 0.95, markId: m.id });
        out.decals.push({ x: x + 0.2, y: topOf(x, z, h.roadHalf * 1.6) + 0.034, z: z + 0.1, rot: r() * 3, size: h.roadHalf * 1.6, cell: 1, r: 0.14, g: 0.11, b: 0.08, a: 0.85, markId: m.id });
        break;
      }
      case 'barricade': {
        if (a.at === 'road') {   // the far lane and its shoulder closed with jersey barriers, cones on both sides of them; a second one adds sandbags behind, and wire on the other shoulder
          const second = !m.id.endsWith('.0'), s0 = onWay(a.s) + (second ? 1.6 : 0), e = h.roadHalf;
          const pieces: Piece[] = second
            ? [{ type: 'sandbags', dx: 0.38, dz: 0, rot: jitter(r, 0.08), on: true }, { type: 'sandbags', dx: 1.02, dz: 0.05, rot: jitter(r, 0.2), on: true }, { type: 'wire', dx: -e - 0.9, dz: -0.2, rot: jitter(r, 0.2) }]
            : [...[0.31, 0.85].map((dx): Piece => ({ type: 'barrier', dx, dz: jitter(r, 0.06), rot: jitter(r, 0.06), on: true })), ...[[0.12, -0.5], [0.34, -0.85], [0.12, 0.5], [0.34, 0.85]].map(([dx, dz]): Piece => ({ type: 'cone', dx, dz: dz + jitter(r, 0.1), rot: r() * 3, on: true }))];
          works(s0, lay(m, along(s0), pieces, 9.6, true), pieces);
        } else if (a.at === 'creek') { const c = around(...h.creekPt(h.size * 0.5), 2, 12, r, true); if (c) lay(m, (dx, dz) => [c[0] + dx, c[1] + dz], [{ type: 'plank', dx: 0, dz: 0, rot: r() * 3, color: 0x7a5c3a }, { type: 'sign', dx: 0.55, dz: 0.25, rot: jitter(r, 1), color: 0xcfc4a6, look: 'NO/WATER' }], 3.2); }
        break;
      }
      case 'checkpoint': {   // it stands across the far lane: a barrier at each end, men between them who stop whoever comes by the open one; a sandbagged post on that shoulder with its flag, wire on the other, a stop sign up the road
        if (a.at !== 'road') break;
        const e = h.roadHalf, s0 = onWay(a.s), pieces: Piece[] = [
          { type: 'barrier', dx: 0.32, dz: -0.8, rot: jitter(r, 0.06), on: true }, { type: 'barrier', dx: 0.32, dz: 0.8, rot: jitter(r, 0.06), on: true },
          { type: 'sandbags', dx: e + 0.7, dz: -0.42, rot: Math.PI, on: true }, { type: 'sandbags', dx: e + 0.35, dz: 0, rot: -Math.PI / 2, on: true }, { type: 'sandbags', dx: e + 0.8, dz: 0.42, rot: 0, on: true },
          { type: 'flag', dx: e + 1.16, dz: 0.2, rot: 0, look: flags[0] },
          { type: 'wire', dx: -e - 0.95, dz: -0.55, rot: jitter(r, 0.1) }, { type: 'wire', dx: -e - 0.95, dz: 0.45, rot: jitter(r, 0.1) }, { type: 'sign', dx: -e - 0.62, dz: -2.4, rot: Math.PI, look: 'STOP' },
          ...[[0.36, -0.35], [0.4, 0.3], [e + 0.8, 0]].map(([dx, dz]): Piece => ({ type: 'figure', dx: dx + jitter(r, 0.06), dz: dz + jitter(r, 0.1), rot: r() * 6.28, scale: 0.85, color: 0x4c5640, on: true }))];
        works(s0, lay(m, along(s0), pieces, 9.6, true), pieces);
        break;
      }
      case 'queue': {   // a line of people behind a rope from stake to stake
        if (a.at !== 'road') break;
        const side: 1 | -1 = r() < 0.5 ? 1 : -1, s0 = byMouth(a.s), way = Math.sign(s0);
        const n = Math.round(4 + 6 * m.sev);
        let last: Prop | null = null;
        for (let i = 0; i < n; i++) {
          const at = along(s0 + way * i * 0.42);
          if (i % 3 === 0 || i === n - 1) { const p = lay(m, at, [{ type: 'post', dx: side * (h.roadHalf + 0.5), dz: 0, rot: 0 }], 0, true)?.put[0] ?? null; if (p) { if (last && Math.hypot(p.x - last.x, p.z - last.z) < 2.8) tie(m, last, p, 'rope'); last = p; } }
          lay(m, at, [{ type: 'figure', dx: side * (h.roadHalf + 0.76) + jitter(r, 0.1), dz: 0, rot: (way > 0 ? Math.PI : 0) + jitter(r, 0.8), scale: 0.8 + 0.12 * r(), color: [0x6a5f52, 0x44503f, 0x5a4a44, 0x4a5568][i % 4] }], 0.8, true);
        }
        break;
      }
      case 'column': {
        if (a.at === 'compound') {   // a crowd at the wall: figures shuffling about 9 to 14 units from the camp, all facing in
          const c0 = around(h.camp.x, h.camp.z, 9, 14, r, false, 12);
          if (!c0) { out.dropped++; break; }
          const n = Math.round(8 + 8 * m.sev);
          for (let i = 0; i < n; i++) { const x = c0[0] + (r() - 0.5) * 3.2, z = c0[1] + (r() - 0.5) * 3.2; lay(m, (dx, dz) => [x + dx, z + dz], [{ type: 'figure', dx: 0, dz: 0, rot: Math.atan2(h.camp.x - x, h.camp.z - z), scale: 0.82 + 0.14 * r(), color: [0x4a5240, 0x3f4650, 0x5b5148, 0x4a4238][i % 4] }], 0.8); }
          break;
        }
        if (a.at !== 'road') break;
        const n = Math.round(6 + 10 * m.sev), dir = r() < 0.5 ? 1 : -1;
        // on foot along the shoulder, two and two (they stood about in the lanes)
        const side: 1 | -1 = r() < 0.5 ? 1 : -1;
        for (let i = 0; i < n; i++) lay(m, along(onWay(a.s) + dir * Math.floor(i / 2) * 0.7 + jitter(r, 0.3)), [{ type: 'figure', dx: side * (h.roadHalf + (i % 2 ? 0.86 : 0.54) + jitter(r, 0.08)), dz: 0, rot: dir > 0 ? 0 : Math.PI, scale: 0.78 + 0.14 * r(), color: [0x5b5148, 0x3f4650, 0x6b5b4a, 0x4a4238][i % 4] }], 0.8, true);
        break;
      }
      case 'camp': {
        let c: [number, number] | null = null;
        if (a.at === 'road') { const [x, z] = shoulder(byMouth(a.s), r() < 0.5 ? 1 : -1, 2.1); c = [x, z]; }
        else { const f = center(a, r); c = f ? around(f[0], f[1], 7, 14, r) : null; }
        if (!c) { out.dropped++; break; }
        // tents round a fire, their doors to it, one side left open; what they carried here beside them
        const turn = r() * 6.28, hue = Math.floor(r() * 5), at0 = c;
        const pieces: Piece[] = [{ type: 'hearth', dx: 0, dz: 0, rot: r() * 6 }];
        for (let i = 0; i < 3; i++) {
          const t = turn + i * 1.55 + jitter(r, 0.15), d = 0.92 + jitter(r, 0.12), dome = i === 1;
          pieces.push({ type: 'tent', dx: Math.sin(t) * d, dz: Math.cos(t) * d, rot: t + Math.PI + jitter(r, 0.3), color: dome ? NYLON[hue % 4] : CLOTH[(hue + i) % 5], ...(dome ? { look: 'dome' } : {}) });
        }
        for (let i = 0; i < 2; i++) { const t = turn + 0.78 + i * 1.55; pieces.push({ type: 'bundle', dx: Math.sin(t) * 0.74, dz: Math.cos(t) * 0.74, rot: t + jitter(r, 1), color: [0x7d8a5c, 0x8f6a55][i] }); }
        const camp = lay(m, (dx, dz) => [at0[0] + dx, at0[1] + dz], pieces, 7.2);
        if (camp?.put[0]) out.hearths.push([camp.put[0].x, camp.put[0].y, camp.put[0].z]);
        if (camp) people(m, camp.x + Math.sin(turn + 4.4) * 0.4, camp.z + Math.cos(turn + 4.4) * 0.4, turn, 2, r);
        break;
      }
      case 'banner': {
        if (a.at !== 'road') break;
        const other = m.id.endsWith('.1');
        const [x0, z0] = shoulder(onWay(a.s) + (other ? -2 : 2), other ? -1 : 1, 0.75);
        lay(m, (dx, dz) => [x0 + dx, z0 + dz], [{ type: 'flag', dx: 0, dz: 0, rot: WIND, look: flags[other ? 1 : 0] }], 2.4);
        break;
      }
      case 'sign': {   // facing whoever comes down the road from town
        if (a.at !== 'road' || !m.id.endsWith('.0')) break;   // (the services' own mark asks for the same sign: one stands there)
        const k = s.disaster.kind as FeltKind, s0 = Math.sign(near(a.s)) * Math.max(3, Math.abs(near(a.s)) * 0.4);
        lay(m, along(s0), [{ type: 'sign', dx: -h.roadHalf - 0.62, dz: 0, rot: Math.PI + 0.3 + jitter(r, 0.3), color: 0xcfc4a6, look: k === 'cult_takeover' && a.s < -10 ? 'TITHE/HERE' : WORDS[k] ?? 'KEEP/OUT' }], 3.2, true);
        break;
      }
      case 'zone': {   // caution tape across the far lane, stake to stake (it was strung along the road, beside its stakes)
        if (a.at !== 'road') break;
        const e = h.roadHalf, s0 = onWay(a.s) + (m.id.endsWith('.0') ? 0 : 1.4);
        // (the far lane and its shoulder: the near one is left to the traffic)
        const pieces = [0.06, e + 0.2, e + 0.95].map((dx, i): Piece => ({ type: 'post', dx, dz: i === 1 ? 0.12 : jitter(r, 0.1), rot: r() * 3, on: true }));
        const set = lay(m, along(s0), pieces, 9.6, true);
        works(s0, set, pieces);
        if (set) { const [p, q, t] = set.put; if (q) { tie(m, p, q); tie(m, q, t); } else tie(m, p, t); }
        break;
      }
      case 'debris': {
        const c = center(a, r);
        if (!c) break;
        const log = r() < 0.5, one: Piece = { type: log ? 'log' : 'plank', dx: 0, dz: 0, rot: r() * 3.14, scale: 0.8 + 0.6 * r(), color: log ? 0x6a5440 : [0x8a7452, 0x7a7468, 0x9a5a48][Math.floor(r() * 3)] };
        if (a.at === 'creek') {   // what the water brought: caught in the creek and riding on it, or left on the bank above it
          const u = 6 + r() * (h.size - 12), [x, z] = h.creekPt(u, (r() - 0.5) * 8);
          if (!ok(x, z, true) || farmBlock(x, z) || h.stands?.(x, z, 0.2)) { out.dropped++; break; }
          if (wet(x, z)) { const p = prop(m, one.type, x, z, one.rot, one.scale, one.color); p.y = h.creekWaterY(x, z); p.afloat = true; delete p.lean; }
          else lay(m, (dx, dz) => [x + dx, z + dz], [one], 3.2);
          break;
        }
        const p = a.at === 'road' ? shoulder(near(a.s) + (r() - 0.5) * 4, r() < 0.5 ? 1 : -1, 0.7) : around(c[0], c[1], 3, 15, r);
        if (p) lay(m, (dx, dz) => [p[0] + dx, p[1] + dz], [one], 3.2); else out.dropped++;
        break;
      }
      case 'tarp': case 'red_tag': {
        if (a.at !== 'structure') break;
        const b = h.boxOf(a.id);
        if (!b) { out.dropped++; break; }
        // a tarp lies on a roof: not on a tower, a long wall or a mast (their box is tall or long, which hung a slab in the air), and never bigger than a roof
        if (m.kind === 'tarp') {
          if (b.h > 1.6 || Math.max(b.w, b.d) > 3.5) { out.dropped++; break; }
          // laid on one slope of the real roof (regress 142: a level sheet at the ridge's height stood over the house like a table top)
          const f = h.roofOf?.(a.id); if (!f) { out.dropped++; break; }
          // (on the slope without the stovepipe: a sheet laid over a pipe had it, and its smoke, coming up through the cloth)
          const u = r(), off = f.pipe ? (f.ridgeZ ? f.pipe[0] - f.cx : f.pipe[1] - f.cz) : 0, side = Math.abs(off) > 0.05 ? -Math.sign(off) : u < 0.5 ? 1 : -1, rise = Math.max(0, f.ridgeY - f.eaveY), pitch = Math.atan2(rise, f.across), nx = f.ridgeZ ? side : 0, nz = f.ridgeZ ? 0 : side;
          const x = f.cx + nx * f.across * 0.52, z = f.cz + nz * f.across * 0.52;
          prop(m, 'tarp', x, z, Math.atan2(nx, nz), 1, r() < 0.5 ? 0x3d6fb0 : 0x8a8f94, f.eaveY + rise * 0.48 + 0.02 / Math.cos(pitch) - h.groundAt(x, z));
          out.props[out.props.length - 1].sheet = { w: f.along * 1.1, l: Math.hypot(rise, f.across) * 0.7, pitch };
        }
        else {   // a red placard on a stake in front of the house, on a side one can walk up to (it hung in the air off the eaves)
          const sides = [0, 1, 2, 3].map(i => { const rot = i * Math.PI / 2, ux = Math.sin(rot), uz = Math.cos(rot), d = (ux ? b.w : b.d) / 2 + 0.14; return { rot, x: b.cx + ux * d + uz * 0.2, z: b.cz + uz * d - ux * 0.2, bx: b.cx + ux * (d + 0.5), bz: b.cz + uz * (d + 0.5) }; });
          const q = sides.find(q => !h.blocked(q.bx, q.bz) && !h.water(q.x, q.z) && !h.stands?.(q.x, q.z, 0.05)) ?? sides[0];
          prop(m, 'tag', q.x, q.z, q.rot, 1, 0xd8432b);
        }
        break;
      }
      case 'ruin': {
        const c = center(a, r); if (!c) break;
        if (a.at === 'structure') { const b = h.boxOf(a.id); if (b) { out.decals.push({ x: b.cx, y: b.y0 + 0.05, z: b.cz, rot: r() * 3, size: Math.max(b.w, b.d) * 1.6, cell: 1, r: 0.05, g: 0.045, b: 0.04, a: 0.85, markId: m.id }); fire(b.cx, b.cz, { radius: Math.min(b.w, b.d) * 0.3, height: 0.5, smolder: 0.8 * m.sev }); } }
        else { out.decals.push({ x: c[0] - 2, y: h.groundAt(c[0], c[1]) + 0.03, z: c[1] - 2, rot: r() * 3, size: 6, cell: 1, r: 0.05, g: 0.045, b: 0.04, a: 0.85, markId: m.id }); fire(c[0] - 2, c[1] - 2, { radius: 0.9, height: 1.2, smolder: 0.8 * m.sev, intensity: 0 }); }
        break;
      }
      case 'pyre': {
        const c = center(a, r); if (!c) break;
        const p = a.at === 'neighbor' ? [c[0] - 2, c[1] - 2] as [number, number] : around(c[0], c[1], 4, 18, r) ?? null;
        if (p) fire(p[0], p[1], { radius: 0.5, height: 1.1, intensity: 0.5 + 0.5 * m.sev, smolder: 0 }); else out.dropped++;
        break;
      }
      case 'smoke': {
        const c = center(a, r); if (!c) break;
        if (a.at === 'sky') fire(c[0], c[1], { y: h.groundAt(c[0], c[1]) + 0.4, radius: 2.4, height: 7, intensity: 0, smolder: clamp01(m.sev) });
        else { const p = around(c[0], c[1], 6, 22, r); if (p) fire(p[0], p[1], { radius: 0.8, height: 1.6, intensity: 0.35 * m.sev, smolder: clamp01(0.6 + 0.4 * m.sev) }); else out.dropped++; }
        break;
      }
      default: break;   // ash (the look's ground cover), stalled (RoadTraffic), open_door / boarded / dark_house (farm looks), dead_lights
    }
  }
  // works close together are one stretch to whoever drives past
  out.works.sort((p, q) => p.z - q.z);
  out.works = out.works.reduce<RoadWork[]>((l, w) => { const p = l[l.length - 1]; if (p && w.z - w.half - (p.z + p.half) < WORK_JOIN) { const lo = p.z - p.half, hi = Math.max(p.z + p.half, w.z + w.half); l[l.length - 1] = { z: (lo + hi) / 2, half: (hi - lo) / 2 }; } else l.push(w); return l; }, []);
  // a soft shadow where each heavy thing meets the ground (the set casts none), drawn with the decals
  for (const p of out.props) { const f = SHADE[p.type]; if (f && !p.afloat) out.decals.push({ x: p.x, y: p.y + 0.008, z: p.z, rot: p.rot, size: f[0], d: f[1], cell: 1, r: 0.01, g: 0.01, b: 0.012, a: 0.62, markId: p.markId, ...(p.lean ? { lean: p.lean } : {}) }); }
  // the fire list: flames first, then nearest the compound, at most what FireFx can hold
  out.fires.sort((p, q) => (q.intensity - p.intensity) || (Math.hypot(p.x - h.camp.x, p.z - h.camp.z) - Math.hypot(q.x - h.camp.x, q.z - h.camp.z)));
  out.fires.length = Math.min(out.fires.length, 6);
  return out;
}

/** Feet to world units. */
export const feetToUnits = (ft: number): number => ft / FT_PER_UNIT;
