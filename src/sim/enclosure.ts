/**
 * Is the property line closed? The old barrier measure counted how much wall
 * there was; this walks the boundary of the land the family owns and asks how
 * well each stretch of it is actually held, so a gap, an open gate or an
 * unbarred creek is where the raiders come in. Pure (tested).
 *
 *  - Every metre or so of the boundary takes the best wall within reach of it
 *    (people-blocking × growth; a gate counts 0.6 of the run it is in).
 *  - Barrier = the average hold; any open stretch (hold < 0.2) is a way in, so
 *    it cuts the barrier to 60 % of that, less the share of the line it is.
 *  - A creek through the place crosses the line twice (in on the west, out on
 *    the east). Each crossing needs creek bars; with either open the creek is
 *    the way around every wall and gate, and the barrier can't pass 35.
 */
import { PERIMETER, PREDATOR_BLOCK, holdScale, peopleBlock, runFinished, runGrowth, type PerimeterRun, type Pt } from './perimeter';
import type { Rect } from './land';
import type { GameState } from './state';
import { GARAGE_HOLD, garageHolds } from './garage';
import { once } from './readOnce';

/** Closest approach of a point to a polyline, and how far along it that is. */
export function nearest(pts: readonly Pt[], x: number, z: number): { d: number; s: number } {
  let bd = Infinity, bs = 0, acc = 0, near2 = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1], q = pts[i], ax = p[0], az = p[1];
    const dx = q[0] - ax, dz = q[1] - az, l2 = dx * dx + dz * dz, l = Math.sqrt(l2);
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
    const ex = x - (ax + dx * t), ez = z - (az + dz * t), e2 = ex * ex + ez * ez;
    // (the plain square first: the exact distance only for a segment that can be the nearest)
    if (e2 <= near2) { const d = Math.hypot(ex, ez); if (d < bd) { bd = d; bs = acc + t * l; near2 = e2 * (1 + 1e-9) + 1e-300; } }
    acc += l;
  }
  return { d: bd, s: bs };
}

/** Points along the outer boundary of the owned rectangles (none where two of them meet), about `step` apart. */
export function ringPoints(rects: readonly Rect[], step = 1): Pt[] {
  const out: Pt[] = [];
  // a boundary point is on the outer line when a step outward from it leaves every owned rectangle
  const covered = (x: number, z: number) => rects.some(r => x >= r.x0 - 1e-6 && x <= r.x1 + 1e-6 && z >= r.z0 - 1e-6 && z <= r.z1 + 1e-6);
  for (const r of rects) {
    const sides: Array<[Pt, Pt, Pt]> = [[[r.x0, r.z0], [r.x1, r.z0], [0, -1]], [[r.x1, r.z0], [r.x1, r.z1], [1, 0]], [[r.x1, r.z1], [r.x0, r.z1], [0, 1]], [[r.x0, r.z1], [r.x0, r.z0], [-1, 0]]];
    for (const [a, b, nrm] of sides) {
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
      for (let i = 0; i < n; i++) {
        const x = a[0] + (b[0] - a[0]) * (i + 0.5) / n, z = a[1] + (b[1] - a[1]) * (i + 0.5) / n;
        if (!covered(x + nrm[0] * 0.05, z + nrm[1] * 0.05)) out.push([x, z]);
      }
    }
  }
  return out;
}

export const ownedRects = (s: GameState): Rect[] => [s.site.home, ...s.land.parcels.filter(p => p.owner === 'you').map(p => p.rect)];

/** How far a wall may sit from the line and still hold it (≈ 4.5 m). */
const REACH = 0.75;
/** A closed gate holds less than the fence it hangs in. */
const GATE_HOLD = 0.6;
/** What a creek left open caps the barrier at. */
export const CREEK_OPEN_CAP = 35;

export interface Enclosure {
  /** 0–100: how well the whole line holds. */
  barrier: number;
  /** Share (0–1) of the line that is open (nothing, or a barely-there fence). */
  openShare: number;
  /** Length of line, world units (≈ 6 m). */
  length: number;
  /** Creek crossings with no bars yet (0–2). */
  creekOpen: number;
  /** Where the line is open, a few sample points for the player to look at. */
  gaps: Pt[];
  /** Runs that lie along the property line (they count here, not as a compound ring). */
  onLine: Set<string>;
}

/** Who the line is held against: raiders (the default), predators (bears, cougars, wolves, coyotes) or hooved game. */
export type Against = 'people' | 'predators' | 'hoofed';
/** A stretch of line below this hold is open, per `Against` (people keep the old 0.2; a bear walks through anything under a solid fence). */
const OPEN_BELOW: Record<Against, number> = { people: 0.2, predators: 0.5, hoofed: 0.5 };
/** What a run holds against `who` right now (before growth and gates). */
function holdOf(s: GameState, r: PerimeterRun, who: Against): number {
  if (who === 'predators') return PREDATOR_BLOCK[r.kind];
  if (who === 'hoofed') return r.kind === 'creek_bars' ? 1 : PERIMETER[r.kind].blocks.animals;
  return peopleBlock(s, r);
}

// ring points and their cell buckets, ring "within REACH of a point" lookups look at 9 cells instead of every point (same predicate, same answer);
// the ring only depends on the owned rectangles, which change on a land purchase, so the last one is kept
const CELL = 2 * REACH, cellKey = (cx: number, cz: number) => cx * 65536 + cz;
let ringMemo: { key: string; ring: Pt[]; cells: Map<number, Pt[]> } | null = null;
function ringOf(rects: readonly Rect[]): { ring: Pt[]; cells: Map<number, Pt[]> } {
  const key = rects.map(r => `${r.x0},${r.z0},${r.x1},${r.z1}`).join(';');
  if (ringMemo && ringMemo.key === key) return ringMemo;
  const ring = ringPoints(rects), cells = new Map<number, Pt[]>();
  for (const p of ring) { const k = cellKey(Math.floor(p[0] / CELL), Math.floor(p[1] / CELL)); const c = cells.get(k); if (c) c.push(p); else cells.set(k, [p]); }
  ringMemo = { key, ring, cells };
  return ringMemo;
}

export const enclosure = (s: GameState, t = s.clock.t, who: Against = 'people'): Enclosure => once(s, `enclosure|${t}|${who}`, () => enclosureNow(s, t, who));
function enclosureNow(s: GameState, t: number, who: Against): Enclosure {
  const { ring, cells } = ringOf(ownedRects(s));
  const openBelow = OPEN_BELOW[who];
  // a gate is shut unless somebody is at it (a crew at the gate, a raid): then it is a hole in the line for animals too
  const gateHold = who === 'people' ? GATE_HOLD : s.gate.pending ? 0 : 0.95;
  const runs = s.perimeter.filter(r => runFinished(r) && r.kind !== 'creek_bars' && holdOf(s, r, who) > 0 && r.pts.length > 1);
  // creek bars that stand on the line close the gap the wall leaves at the creek (bars out in the middle of the place touch no ring point)
  const holders = [...runs, ...s.perimeter.filter(r => runFinished(r) && r.kind === 'creek_bars' && r.pts.length > 1)];
  let sum = 0, open = 0;
  const gaps: Pt[] = [];
  // a point farther than REACH outside a run's bounding box cannot be within REACH of the run: skip `nearest` for it (same result, far fewer segment scans)
  const boxes = holders.map(r => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [px, pz] of r.pts) { if (px < x0) x0 = px; if (px > x1) x1 = px; if (pz < z0) z0 = pz; if (pz > z1) z1 = pz; }
    return [x0 - REACH - 1e-9, x1 + REACH + 1e-9, z0 - REACH - 1e-9, z1 + REACH + 1e-9] as const;
  });
  // (no line built anywhere, as on most young places: every point is open)
  if (!holders.length) { open = ring.length; for (let i = 0; i < ring.length && gaps.length < 8; i += 6) gaps.push([ring[i][0], ring[i][1]]); }
  else for (const [x, z] of ring) {
    let hold = 0, strong = 0;
    for (let hi = 0; hi < holders.length; hi++) {
      const r = holders[hi], bb = boxes[hi];
      if (x < bb[0] || x > bb[1] || z < bb[2] || z > bb[3]) continue;
      const { d, s: along } = nearest(r.pts, x, z);
      if (d > REACH) continue;
      const gate = r.gates.find(g => Math.abs(along - g.at) <= g.w / 2);
      // a finished gatehouse garage fills its gap: nearly as good as the wall (steel gates, roll-up doors); for animals it is shut unless somebody is at the gate
      const garaged = !!gate?.garage && garageHolds(s, x, z);
      const gateF = garaged ? (who === 'people' ? GARAGE_HOLD : s.gate.pending ? 0.5 : 1) : gate ? gateHold : 1;
      const h = holdOf(s, r, who) * runGrowth(r, t) * gateF;
      hold = Math.max(hold, h);
      strong = Math.max(strong, who === 'people' ? h * holdScale(r.kind) : h);   // (walls matter) the strength of the line is the tier's toughness too; whether it is open is not
    }
    sum += strong;
    if (hold < openBelow) { open++; if (gaps.length < 8 && (open - 1) % 6 === 0) gaps.push([x, z]); }
  }
  const n = Math.max(1, ring.length), avg = sum / n, openShare = open / n;
  let barrier = 100 * avg * (open === 0 ? 1 : 0.6 * (1 - openShare));
  // the creek: in at the west, out at the east; bars west or east of the middle of the place count for that crossing
  let creekOpen = 0;
  if (s.site.creek) {
    const mid = (s.site.home.x0 + s.site.home.x1) / 2;
    const bars = s.perimeter.filter(r => r.kind === 'creek_bars' && runFinished(r) && r.pts.length > 1);
    const x = (r: typeof bars[number]) => r.pts.reduce((a, p) => a + p[0], 0) / r.pts.length;
    creekOpen = (bars.some(r => x(r) < mid) ? 0 : 1) + (bars.some(r => x(r) >= mid) ? 0 : 1);
    if (creekOpen > 0) barrier = Math.min(barrier, CREEK_OPEN_CAP);
  }
  // which runs are the property line itself: nearly all of their length lies within reach of it (a compound ring that only touches the line is not it)
  const onLine = new Set<string>();
  const nearRing = (x: number, z: number): boolean => {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) {
      const c = cells.get(cellKey(i, j));
      if (c) for (const [px, pz] of c) if (Math.hypot(px - x, pz - z) <= REACH) return true;
    }
    return false;
  };
  for (const r of runs) {
    let near = 0, tot = 0;
    for (let i = 1; i < r.pts.length; i++) {
      const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i], k = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 2));
      for (let j = 0; j < k; j++) {
        const x = ax + (bx - ax) * (j + 0.5) / k, z = az + (bz - az) * (j + 0.5) / k;
        tot++;
        if (nearRing(x, z)) near++;
      }
    }
    if (tot > 0 && near / tot >= 0.8) onLine.add(r.id);
  }
  return { barrier: Math.min(100, barrier), openShare, length: n, creekOpen, gaps, onLine };
}
