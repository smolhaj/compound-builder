/**
 * Where the animals of the place are (docs/DECISIONS.md, "Wildlife, livestock and trucks use the route network"). The sim keeps only head counts
 * (`stock.goat`, `.cow`, ...) and the buildings; this draws them from that: by day they are turned out into the paddock in front of the barn, coop or
 * barnyard that houses them; at night, in the cold rain and when the place is raided they go in. A raid sends them to the innermost shelter, the one
 * inside the most rings (sim/rings.ts), not the one that is nearest. Pure (tested): the caller hands in the homes with their ring depth.
 */
import type { Pt } from '../../sim/pathRoute';

export type StockKind = 'goat' | 'sheep' | 'cow' | 'steer' | 'pig' | 'rabbit' | 'hen';
export const STOCK_KINDS: readonly StockKind[] = ['cow', 'steer', 'goat', 'sheep', 'pig', 'rabbit', 'hen'];

/** Most of one kind drawn at once (a herd of forty sheep is eight on the screen; the instance buffers are small). */
export const DRAW_CAP = 8;

/** A building that houses animals: where its door is and how many rings stand around it (0: outside the line). */
export interface Home { id: string; kind: string; x: number; z: number; rot: number; w: number; d: number; depth: number }

/** The buildings that house a kind, best first. */
export function housesFor(kind: StockKind): readonly string[] {
  switch (kind) {
    case 'hen': return ['chicken_coop'];
    case 'sheep': return ['sheep_barn', 'barn', 'barnyard'];
    case 'pig': case 'rabbit': return ['barnyard', 'barn'];
    default: return ['barn', 'barnyard', 'sheep_barn'];
  }
}

/** Kinds whose young are drawn at heel (a calf, a lamb, a kid, a piglet) in spring and early summer. Cosmetic: the sim keeps head counts only. */
export const YOUNG_KINDS: readonly StockKind[] = ['cow', 'sheep', 'goat', 'pig'];
/** The young of a herd: one when three or more adults are drawn, two from six. Pure. */
export function youngOf(kind: StockKind, adults: number): number {
  if (!YOUNG_KINDS.includes(kind) || adults < 3) return 0;
  return kind === 'cow' ? 1 : adults >= 6 ? 2 : 1;
}
/** Is this drawn animal a young one (`cowy0`), and its mother's id (the adult it follows). */
export const isYoung = (id: string): boolean => /^[a-z]+y\d+$/.test(id);
export const motherOf = (id: string, nAdults: number): string => { const m = /^([a-z]+)y(\d+)$/.exec(id); return m ? `${m[1]}${(Number(m[2]) * 3 + 1) % Math.max(1, nAdults)}` : id; };
/** Spring and early summer (day of year), when the young are out. */
export const youngSeason = (doy: number): boolean => doy >= 85 && doy <= 215;

/** Head of a kind on the place (hens: a dozen a coop; the hogs, the sow and the boar together). */
export const headOf = (stock: Readonly<Record<string, number>>, coops: number, kind: StockKind): number =>
  Math.max(0, kind === 'hen' ? coops * 12 : Math.floor(stock[kind] ?? 0) + (kind === 'pig' ? Math.floor(stock.sow ?? 0) + Math.floor(stock.boar ?? 0) : 0));
/** Head beyond the ones `drawnHerd` draws walking about: the most of a kind that may be drawn standing in the buildings (residents.ts), so nobody is shown twice. */
export const spareHead = (stock: Readonly<Record<string, number>>, coops: number, kind: StockKind): number => Math.max(0, headOf(stock, coops, kind) - DRAW_CAP);

/** The animals to draw, by kind: head counts capped for the screen (hens: a dozen a coop, eight drawn); young at heel when `young`. */
export function drawnHerd(stock: Readonly<Record<string, number>>, coops: number, young = false): Array<{ id: string; kind: StockKind }> {
  const out: Array<{ id: string; kind: StockKind }> = [];
  for (const kind of STOCK_KINDS) {
    const n = Math.min(DRAW_CAP, headOf(stock, coops, kind));
    for (let i = 0; i < n; i++) out.push({ id: `${kind}${i}`, kind });
    if (young) for (let i = 0; i < youngOf(kind, n); i++) out.push({ id: `${kind}y${i}`, kind });
  }
  return out;
}

/** Where the door is (local +z is the front of every building) and the way out from it. */
export function doorOf(h: Home): { x: number; z: number; ux: number; uz: number } {
  const r = h.rot * Math.PI / 2, ux = Math.sin(r), uz = Math.cos(r), half = h.d / 2 + 0.12;
  return { x: h.x + ux * half, z: h.z + uz * half, ux, uz };
}

const hash = (s: string, k: number): number => { let h = 2166136261 ^ k; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return ((h >>> 0) % 10000) / 10000; };

/**
 * The home an animal sleeps in. Normally the first kind of building that houses it, the animals shared out over the ones there are by animal; when
 * raided, the innermost (most rings around it), ties the one nearest the house. null: it has no roof (it sleeps out by the camp).
 */
export function shelterOf(kind: StockKind, id: string, homes: readonly Home[], raided: boolean, house: Pt, noWay: ReadonlySet<string> = new Set()): Home | null {
  const pref = housesFor(kind);
  let pool = homes.filter(h => pref.includes(h.kind));
  if (!pool.length) return null;
  // (a home there is no way to, across the creek or behind a wall, is passed over for the next best; when none is left the first is kept and the animal waits)
  const reachable = pool.filter(h => !noWay.has(h.id));
  if (reachable.length) pool = reachable;
  if (raided) {
    const deepest = Math.max(...pool.map(h => h.depth));
    pool = pool.filter(h => h.depth === deepest).sort((a, b) => Math.hypot(a.x - house[0], a.z - house[1]) - Math.hypot(b.x - house[0], b.z - house[1]));
    return pool[Math.floor(hash(id, 3) * Math.min(2, pool.length))] ?? pool[0];
  }
  const best = Math.min(...pool.map(h => pref.indexOf(h.kind)));
  pool = pool.filter(h => pref.indexOf(h.kind) === best).sort((a, b) => a.id.localeCompare(b.id));
  return pool[Math.floor(hash(id, 3) * pool.length)] ?? pool[0];
}

export interface AnimalGoal {
  x: number; z: number;
  /** Goes into the building (hidden once there). */
  inside: boolean;
  /** The home it heads for (null: none). */
  home: string | null;
  /** Hurrying (a raid). */
  panic: boolean;
  /** Where in the doorway it crosses (local lateral offset, world units); only for an animal going in. */
  across?: number;
  /** How it gets in: the spot outside the doorway it walks to by the route, the doorway in the wall, and just inside it. Set by `restSlots`. */
  entry?: Entry;
  /** No room under the roof: it lies out for the night by the yard (`sleepOut`). */
  out?: boolean;
}

/** The way in through a door: walk by the route to `stage` (clear of the wall), then straight in through `door` and `inner` to the rest spot. */
export interface Entry { stage: Pt; door: Pt; inner: Pt }

/** The doorway in the wall of a building (local +z is the front), and the way out from it. */
export function wallDoor(h: Home): { x: number; z: number; ux: number; uz: number } {
  const r = h.rot * Math.PI / 2, ux = Math.sin(r), uz = Math.cos(r), half = h.d / 2;
  return { x: h.x + ux * half, z: h.z + uz * half, ux, uz };
}

/** The doorway points for an animal of body length `len` crossing at lateral offset `across` (kept inside the door, which is about 60 % of the front). */
export function entryOf(h: Home, across: number, len: number): Entry {
  const w = wallDoor(h), px = -w.uz, pz = w.ux, lane = Math.max(-0.18, Math.min(0.18, across));
  const at = (o: number): Pt => [w.x + w.ux * o + px * lane, w.z + w.uz * o + pz * lane];
  return { stage: at(0.36 + len * 0.5), door: at(0), inner: at(-Math.min(0.3, h.d * 0.25)) };
}

/**
 * The spot each animal that is going in rests at: inside the footprint, packed in rows from the back wall toward the door (the doorway stays clear),
 * the rows kept off the side walls. Sets `x`, `z` and `entry` on the goals that are going in. Pure (tested).
 */
export function restSlots(herd: ReadonlyArray<{ id: string; kind: StockKind }>, goals: AnimalGoal[], homes: readonly Home[], len: (k: StockKind) => number): void {
  const byId = new Map(homes.map(h => [h.id, h]));
  const per = new Map<string, number[]>();
  goals.forEach((g, i) => { if (g.home && !g.out && byId.has(g.home)) (per.get(g.home) ?? per.set(g.home, []).get(g.home)!).push(i); });
  for (const [hid, list] of per) {
    const h = byId.get(hid)!, w = wallDoor(h), px = -w.uz, pz = w.ux;
    const half = Math.max(0.1, h.w / 2 - Math.max(0.12, Math.min(0.4, h.w * 0.22)));
    const sMin = Math.min(0.3, h.d * 0.25), sMax = Math.max(sMin + 0.1, h.d - 0.45);
    // rows from the back: each row is as wide as the animals in it side by side
    const rows: Array<{ items: number[]; width: number; depth: number }> = [];
    let row = { items: [] as number[], width: 0, depth: 0 };
    for (const i of list) {
      const l = len(herd[i].kind), wd = l * 0.45 + 0.05;
      if (row.items.length && row.width + wd > half * 2) { rows.push(row); row = { items: [], width: 0, depth: 0 }; }
      row.items.push(i); row.width += wd; row.depth = Math.max(row.depth, l);
    }
    if (row.items.length) rows.push(row);
    const need = rows.reduce((t, r) => t + r.depth + 0.03, 0), room = sMax - sMin, squeeze = need > room ? room / need : 1;
    let s = sMax;
    for (const r of rows) {
      const d = (r.depth + 0.03) * squeeze, sc = s - d / 2;
      let x = -r.width / 2;
      for (const i of r.items) {
        const wd = len(herd[i].kind) * 0.45 + 0.05, l = x + wd / 2;
        if (goals[i].inside) {
          goals[i].x = w.x - w.ux * sc + px * l; goals[i].z = w.z - w.uz * sc + pz * l;
          goals[i].entry = entryOf(h, goals[i].across ?? 0, len(herd[i].kind));
        }
        x += wd;
      }
      s -= d;
    }
  }
}

/** Who gets the roof first when it does not hold them all: the small ones; cattle sleep out. */
const ROOF_ORDER: readonly StockKind[] = ['pig', 'rabbit', 'goat', 'sheep', 'cow', 'steer', 'hen'];
/** Head a barnyard's shed (an open front, half a barn's depth) holds without them standing in each other: its rows as `restSlots` packs them. */
function shedHolds(h: Home, list: ReadonlyArray<{ kind: StockKind }>, len: (k: StockKind) => number): number {
  // (a tenth of the room is left over: a young one at heel lies wider of its mother than the rows count)
  const width = 1.8 * Math.max(0.1, h.w / 2 - Math.max(0.12, Math.min(0.4, h.w * 0.22))), room = Math.max(0.1, h.d - 0.45 - Math.min(0.3, h.d * 0.25));
  let used = 0, w = 0, deep = 0;
  for (let i = 0; i < list.length; i++) {
    const l = len(list[i].kind), wd = l * 0.45 + 0.05;
    if (w + wd > width) { used += deep + 0.03; w = 0; deep = 0; }
    w += wd; deep = Math.max(deep, l);
    if (used + deep + 0.03 > room) return i;
  }
  return list.length;
}
/**
 * A barnyard's shed is small: at night the ones it does not hold lie out, spread along the near edge of the pasture (or round the yard where there is none), a body's
 * length and more apart, the young beside their mothers. On the alarm and in a storm they all crowd in as before. Run before `restSlots`. Pure (tested).
 */
export function sleepOut(herd: ReadonlyArray<{ id: string; kind: StockKind }>, goals: AnimalGoal[], homes: readonly Home[], c: HerdCtx, len: (k: StockKind) => number, free?: (x: number, z: number) => boolean): void {
  if (c.raided || c.storm) return;
  for (const h of homes) {
    if (h.kind !== 'barnyard') continue;
    const mine = herd.map((a, i) => ({ ...a, i })).filter(a => goals[a.i].home === h.id && !isYoung(a.id)).sort((a, b) => ROOF_ORDER.indexOf(a.kind) - ROOF_ORDER.indexOf(b.kind) || a.i - b.i);
    const young = herd.filter((a, i) => goals[i].home === h.id && isYoung(a.id)), all = [...mine, ...young].sort((a, b) => ROOF_ORDER.indexOf(a.kind) - ROOF_ORDER.indexOf(b.kind) || Number(isYoung(a.id)) - Number(isYoung(b.id)));
    const over = mine.slice(all.slice(0, shedHolds(h, all, len)).filter(a => !isYoung(a.id)).length);
    if (!over.length) continue;
    const door = doorOf(h), px = -door.uz, pz = door.ux, P = c.pasture, spots: Pt[] = [], step = 0.62;
    if (P) {
      const l: Pt[] = [];
      for (let x = P.x0 + 0.5; x < P.x1 - 0.4; x += step) for (let z = P.z0 + 0.5; z < P.z1 - 0.4; z += step) l.push([x, z]);
      l.sort((a, b) => Math.hypot(a[0] - door.x, a[1] - door.z) - Math.hypot(b[0] - door.x, b[1] - door.z));
      spots.push(...l.filter(([x, z]) => inRing(P.ring, x, z)));
    }
    // round the yard: rows out from the front and past the two sides
    for (let r = 0; r < 7; r++) for (let k = 0; k < 11; k++) { const a = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * step + (r % 2) * step * 0.5, o = 0.55 + r * step; spots.push([door.x + door.ux * o + px * a, door.z + door.uz * o + pz * a]); }
    const at = new Map<string, Pt>();
    let s = 0;
    for (const a of over) {
      let p: Pt | null = null;
      while (s < spots.length && !p) { const q = spots[s++], jx = q[0] + (hash(a.id, 51) - 0.5) * 0.2, jz = q[1] + (hash(a.id, 52) - 0.5) * 0.2; if (!free || free(jx, jz)) p = [jx, jz]; }
      if (p) at.set(a.id, p);
    }
    const n: Partial<Record<StockKind, number>> = {};
    for (const a of mine) n[a.kind] = (n[a.kind] ?? 0) + 1;
    herd.forEach((a, i) => {
      const g = goals[i], young = isYoung(a.id), p = at.get(young ? motherOf(a.id, n[a.kind] ?? 1) : a.id);
      if (!p || !g.inside || g.home !== h.id) return;
      const t = hash(a.id, 21) * 6.283;
      g.x = p[0] + (young ? Math.cos(t) * 0.2 : 0); g.z = p[1] + (young ? Math.sin(t) * 0.2 : 0); g.inside = false; g.out = true; delete g.across;
    });
  }
}

/** In the cold rain, or at night, or on the alarm, they are shut in. */
export interface HerdCtx { /** A fenced pasture the grazers are turned out into by day (cosmetic; `pastureOf`). */ pasture?: Pasture | null; hour: number; raided: boolean; storm: boolean; house: Pt; clock: number; /** Spring or early summer: the young are out (cosmetic). */ young?: boolean }

/** A fenced pasture: its ring (closed) and bounding box, in world units. */
export interface Pasture { ring: Pt[]; x0: number; z0: number; x1: number; z1: number; cx: number; cz: number; /** The run's id (the animals cross its rails: a gate is assumed). */ id: string }

const inRing = (ring: readonly Pt[], x: number, z: number): boolean => {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
  }
  return c;
};

/**
 * The pasture the herd grazes in by day: a finished, closed stock fence (split-rail, barbed or woven wire) with a gate in it, of grazing size, with no dwelling inside, the
 * one nearest the barn. Cosmetic: the herd walks in and out by the gate. null when there is none. Pure (tested).
 */
export function pastureOf(runs: ReadonlyArray<{ id: string; kind: string; pts: ReadonlyArray<Pt>; gates?: ReadonlyArray<unknown>; finishedAt: number | null }>, near: Pt | null, dwellings: ReadonlyArray<Pt>): Pasture | null {
  let best: Pasture | null = null, bd = Infinity;
  for (const r of runs) {
    if (r.finishedAt === null || !['split_rail', 'barbed_wire', 'woven_wire'].includes(r.kind) || r.pts.length < 4) continue;
    const a = r.pts[0], b = r.pts[r.pts.length - 1];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.3) continue;
    const ring = r.pts.map(p => [p[0], p[1]] as Pt);
    const x0 = Math.min(...ring.map(p => p[0])), x1 = Math.max(...ring.map(p => p[0])), z0 = Math.min(...ring.map(p => p[1])), z1 = Math.max(...ring.map(p => p[1]));
    const area = (x1 - x0) * (z1 - z0);
    if (!r.gates || r.gates.length === 0) continue;       // (a gate in the line is the way in: the herd walks through it, never through the rails)
    if (area < 20 || area > 900 || dwellings.some(d => inRing(ring, d[0], d[1]))) continue;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, d = near ? Math.hypot(cx - near[0], cz - near[1]) : 0;
    if (d < bd) { bd = d; best = { ring, x0, z0, x1, z1, cx, cz, id: r.id }; }
  }
  return best;
}

/** Kinds that graze the pasture by day (pigs, hens and rabbits keep to the yard). */
export const GRAZERS: ReadonlySet<StockKind> = new Set<StockKind>(['cow', 'steer', 'sheep', 'goat']);

/** Kinds that graze as a herd: one shared spot per spell, each animal a little off it (the rest scatter, hens and rabbits each by themselves). */
export const HERD_KINDS: ReadonlySet<StockKind> = new Set<StockKind>(['cow', 'steer', 'sheep', 'goat', 'pig']);

export function animalGoal(a: { id: string; kind: StockKind }, homes: readonly Home[], c: HerdCtx, noWay: ReadonlySet<string> = new Set(), free?: (x: number, z: number) => boolean, adults = 8): AnimalGoal {
  if (isYoung(a.id)) {
    // a young one stays at its mother's heel: her spot, a hand's breadth off
    const m = animalGoal({ id: motherOf(a.id, adults), kind: a.kind }, homes, c, noWay, free, adults), t = hash(a.id, 21) * 6.283;
    const r = m.inside ? 0.05 : 0.13 + hash(a.id, 22) * 0.07;
    return { ...m, x: m.x + Math.cos(t) * r, z: m.z + Math.sin(t) * r, across: m.across };
  }
  // dusk and dawn are staggered by animal (some go in at 19.5, the last about 20.8; out between 6.2 and 7), so they file through the door, not all at once
  const night = c.hour >= 19.5 + hash(a.id, 13) * 1.3 || c.hour < 6.2 + hash(a.id, 14) * 0.8;
  const home = shelterOf(a.kind, a.id, homes, c.raided, c.house, noWay);
  if (!home) {
    // no roof: lying up by the camp (on ground they may stand on: when the house stands where the camp spot is, as in a showcase with no barn, they lie up on the
    // nearest free ground around it, never inside a building)
    const first = { x: c.house[0] + (hash(a.id, 1) - 0.5) * 1.6, z: c.house[1] + 1.4 + hash(a.id, 2) * 0.8 };
    if (!free || free(first.x, first.z)) return { ...first, inside: false, home: null, panic: c.raided };
    for (let t = 1; t <= 24; t++) {
      const ang = hash(a.id, 40 + t) * 6.283, r = 1.4 + t * 0.35;
      const x = c.house[0] + Math.cos(ang) * r, z = c.house[1] + Math.sin(ang) * r;
      if (free(x, z)) return { x, z, inside: false, home: null, panic: c.raided };
    }
    return { ...first, inside: false, home: null, panic: c.raided };
  }
  const door = doorOf(home);
  if (c.raided || night || c.storm) {
    // in through the door one by one: each aims for its own spot across the doorway, so they file in instead of piling at one point
    const across = (hash(a.id, 12) - 0.5) * 0.5, px = -door.uz, pz = door.ux;
    return { x: door.x + px * across, z: door.z + pz * across, inside: true, home: home.id, panic: c.raided, across };
  }
  // turned out: a spot in the paddock in front of the door, moving on every few game hours; a herd shares one spot per spell (grazing in a loose cluster)
  const herd = HERD_KINDS.has(a.kind), k0 = herd ? Math.floor(c.clock / 0.2 + hash(a.kind, 4) * 40) : Math.floor(c.clock / 0.12 + hash(a.id, 4) * 40);
  // (a paddock wide enough for the herd to graze apart: about 5 m deep for the big animals, a coop yard for the hens)
  const small = a.kind === 'hen' || a.kind === 'rabbit', px = -door.uz, pz = door.ux;      // across the front
  // a fenced pasture: the grazers are out in it by day, a loose cluster that moves on every few game hours
  if (c.pasture && GRAZERS.has(a.kind)) {
    const P = c.pasture, inset = 1.0, k0p = Math.floor(c.clock / 0.25 + hash(a.kind, 4) * 40);
    for (let t = 0; t < PADDOCK_TRIES; t++) {
      const k = k0p + t * 13, sx = hash(a.kind + k, 5), sz = hash(a.kind + k, 6);
      const x = P.x0 + inset + sx * Math.max(0.1, P.x1 - P.x0 - 2 * inset) + (hash(a.id + k, 5) - 0.5) * 0.6, z = P.z0 + inset + sz * Math.max(0.1, P.z1 - P.z0 - 2 * inset) + (hash(a.id + k, 6) - 0.5) * 0.6;
      if (inRing(P.ring, x, z) && (!free || free(x, z))) return { x, z, inside: false, home: home.id, panic: false };
    }
  }
  // (a spot in another building, the creek or the road is passed over for the next: the herd never has a goal it cannot stand on)
  for (let t = 0; t < PADDOCK_TRIES; t++) {
    const k = k0 + t * 17, key = herd ? a.kind : a.id;
    let along = (hash(key + k, 5) - 0.5) * (home.w + (small ? 1.6 : 4.5)), out = 0.35 + hash(key + k, 6) * (small ? 0.6 : 3.2);
    if (herd) { along = along * 0.8 + (hash(a.id + k, 5) - 0.5) * 0.9; out = Math.max(0.35, out + (hash(a.id + k, 6) - 0.5) * 0.8); }
    const x = door.x + door.ux * out + px * along, z = door.z + door.uz * out + pz * along;
    if (!free || free(x, z)) return { x, z, inside: false, home: home.id, panic: false };
  }
  // nowhere free in the paddock: at the door
  return { x: door.x + door.ux * 0.3, z: door.z + door.uz * 0.3, inside: false, home: home.id, panic: false };
}

/**
 * An animal standing still outside any shelter on ground that is inside a building's footprint (a building raised where the herd already stood, or a herd first
 * placed before the buildings were): it is set down at its own goal, which is free ground. One that is going in or out, or walking, is left to walk. Pure (tested).
 */
export function strandedInBuilding(a: { x: number; z: number; inside: boolean; goingIn: boolean; shelter: string | null; v: number }, goal: { x: number; z: number; inside: boolean }, inBuilding: (x: number, z: number) => boolean): boolean {
  if (a.inside || a.goingIn || a.shelter || goal.inside || a.v > 0.01) return false;
  return inBuilding(a.x, a.z) && !inBuilding(goal.x, goal.z);
}

/** Spots tried in the paddock before the animal stands at the door. */
export const PADDOCK_TRIES = 8;

/** Is the crew at the gate one that means harm (the animals are driven in), as against a trader, a neighbour or refugees? */
export function hostileAtGate(enc: { kind: string; armed: boolean } | null | undefined): boolean {
  return !!enc && enc.armed && ['looters', 'gang', 'horde', 'break_in', 'tunnelers', 'militia', 'ransom'].includes(enc.kind);
}

/** Kinds that lie down to rest in the warm part of the day (and at night, when left out). */
const LIES: Partial<Record<StockKind, number>> = { cow: 0.5, steer: 0.5, sheep: 0.45, goat: 0.35, pig: 0.55 };
/**
 * Does this animal lie down now? The warm hours (about 11 to 15, a little staggered by animal) a share of the herd (decided per animal per day)
 * chews its cud lying down; a young one lies when its mother does. Never on the alarm. Pure.
 */
export function restWant(a: { id: string; kind: StockKind }, hour: number, clock: number, raided: boolean, adults = 8): boolean {
  if (raided) return false;
  const id = isYoung(a.id) ? motherOf(a.id, adults) : a.id, share = LIES[a.kind];
  if (!share) return false;
  const from = 11 + hash(id, 31) * 1.6, len = 2.2 + hash(id, 32) * 1.8;
  return hour >= from && hour < from + len && hash(id + Math.floor(clock), 33) < share;
}
