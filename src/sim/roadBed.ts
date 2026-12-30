/**
 * The road bed: the bench a road is cut into the ground, shared by the sim
 * (earthwork volume, retaining walls, guardrail where the fill drops away)
 * and the world (ParcelTerrain carves the very same bench, so what is priced
 * is what is drawn). A flat bench `halfW` either side of the centre line at
 * the road's height; beyond it a cut bank (uphill side) battered back at
 * `cutRatio` horizontal to 1 vertical, or a fill slope (downhill side) at
 * `fillRatio`, until it meets the natural ground. Pure.
 */
import type { Pt } from './perimeter';

export const BED = {
  /** Half the flat bench: the 0.55 drive (0.275) plus a shoulder (world units, 1 = 6 m). */
  halfW: 0.45,
  /** Cut bank batter (horizontal per vertical) and fill slope (rock cuts stand steeper; gravel fills lie flatter). */
  cutRatio: 1.2, fillRatio: 1.8,
  /** The furthest the bed reaches from the centre line. */
  reach: 3.2,
  /** A cut or fill taller than this at the bench edge wants a retaining wall (world units, 2.3 m), and a drop beyond this wants a guardrail (2.4 m). */
  wallAt: 0.38, railAt: 0.4,
} as const;

/**
 * Ground height after the bed: the road's `y` on the bench (tilted by `bank`, rise per unit across to the left of the
 * heading: the outside of a curve stands higher), banks beyond, the natural ground where they meet it. `o` is the signed
 * offset from the centre line (left positive).
 */
export function bedHeight(natural: number, y: number, o: number, bank = 0, half: number = BED.halfW, cutRatio: number = BED.cutRatio, fillRatio: number = BED.fillRatio): number {
  const d = Math.abs(o);
  if (d <= half) return y + bank * o;
  const edge = y + bank * Math.sign(o) * half, e = d - half;
  if (natural > edge) return Math.min(natural, edge + e / cutRatio);
  if (natural < edge) return Math.max(natural, edge - e / fillRatio);
  return natural;
}

/**
 * A station of the bed. The optional `half`, `cut`, `fill` and `reach` widen the bench and flatten the banks where the road needs a corridor (the last stretch into a dome's sally
 * port: the apron is wider than the road, and a truck cannot take a 1 : 1 cut bank beside its gate); they are interpolated along the segment like the height.
 */
export interface BedStation { x: number; z: number; y: number; bank?: number; half?: number; cut?: number; fill?: number; reach?: number }

/**
 * A spatial index of the bed segments (cells of 2 units), so the terrain can
 * ask "how does the road change the ground here?" for every vertex cheaply.
 * Segments flagged `skip` (bridge decks, bores, fords) carry no bed.
 */
export class RoadBed {
  private readonly _seg: Array<{ ax: number; az: number; bx: number; bz: number; ay: number; by: number; ka: number; kb: number; ha: number; hb: number; ca: number; cb: number; fa: number; fb: number; ra: number; rb: number }> = [];
  private readonly _cells = new Map<number, number[]>();
  /** The stretches with no bed (a deck, a bore, a slab): the ground there is left as it is, and the banks of the approaches do not spread under them. */
  private readonly _void: Array<{ ax: number; az: number; bx: number; bz: number }> = [];
  private readonly _voidCells = new Map<number, number[]>();
  readonly bbox: [number, number, number, number];
  private static readonly CELL = 2;

  constructor(pts: readonly BedStation[], skip: ReadonlyArray<boolean> = []) {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    let maxReach: number = BED.reach;
    const index = (cells: Map<number, number[]>, id: number, a: BedStation, b: BedStation) => {
      const c = RoadBed.CELL, lo = Math.max(BED.reach, a.reach ?? 0, b.reach ?? 0);
      const ix0 = Math.floor((Math.min(a.x, b.x) - lo) / c), ix1 = Math.floor((Math.max(a.x, b.x) + lo) / c);
      const iz0 = Math.floor((Math.min(a.z, b.z) - lo) / c), iz1 = Math.floor((Math.max(a.z, b.z) + lo) / c);
      for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) {
        const k = ix * 8191 + iz, l = cells.get(k);
        if (l) l.push(id); else cells.set(k, [id]);
      }
    };
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      if (skip[i - 1] || skip[i]) { this._void.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z }); index(this._voidCells, this._void.length - 1, a, b); continue; }
      this._seg.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, ay: a.y, by: b.y, ka: a.bank ?? 0, kb: b.bank ?? 0, ha: a.half ?? BED.halfW, hb: b.half ?? BED.halfW, ca: a.cut ?? BED.cutRatio, cb: b.cut ?? BED.cutRatio, fa: a.fill ?? BED.fillRatio, fb: b.fill ?? BED.fillRatio, ra: a.reach ?? BED.reach, rb: b.reach ?? BED.reach });
      maxReach = Math.max(maxReach, a.reach ?? 0, b.reach ?? 0);
      index(this._cells, this._seg.length - 1, a, b);
      x0 = Math.min(x0, a.x, b.x); z0 = Math.min(z0, a.z, b.z); x1 = Math.max(x1, a.x, b.x); z1 = Math.max(z1, a.z, b.z);
    }
    this.bbox = [x0 - maxReach, z0 - maxReach, x1 + maxReach, z1 + maxReach];
  }

  /** Two roads in one bed (a second drive that joins the first): each point of the ground follows the nearer bench. */
  static join(a: RoadBed, b: RoadBed): RoadBed {
    const out = new RoadBed([]);
    for (const src of [a, b]) {
      const s0 = out._seg.length, v0 = out._void.length;
      out._seg.push(...src._seg); out._void.push(...src._void);
      for (const [from, to, off] of [[src._cells, out._cells, s0], [src._voidCells, out._voidCells, v0]] as const) for (const [k, l] of from) { const c = to.get(k), m = l.map(i => i + off); if (c) c.push(...m); else to.set(k, m); }
    }
    out.bbox[0] = Math.min(a.bbox[0], b.bbox[0]); out.bbox[1] = Math.min(a.bbox[1], b.bbox[1]); out.bbox[2] = Math.max(a.bbox[2], b.bbox[2]); out.bbox[3] = Math.max(a.bbox[3], b.bbox[3]);
    return out;
  }

  /** True when `new RoadBed(pts, skip)` would be this very bed. */
  madeFrom(pts: readonly BedStation[], skip: ReadonlyArray<boolean> = []): boolean {
    if (this._seg.length + this._void.length !== Math.max(0, pts.length - 1)) return false;
    let s = 0, v = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      if (skip[i - 1] || skip[i]) { const q = this._void[v++]; if (!q || q.ax !== a.x || q.az !== a.z || q.bx !== b.x || q.bz !== b.z) return false; continue; }
      const q = this._seg[s++];
      if (!q || q.ax !== a.x || q.az !== a.z || q.bx !== b.x || q.bz !== b.z || q.ay !== a.y || q.by !== b.y || q.ka !== (a.bank ?? 0) || q.kb !== (b.bank ?? 0) || q.ha !== (a.half ?? BED.halfW) || q.hb !== (b.half ?? BED.halfW)
        || q.ca !== (a.cut ?? BED.cutRatio) || q.cb !== (b.cut ?? BED.cutRatio) || q.fa !== (a.fill ?? BED.fillRatio) || q.fb !== (b.fill ?? BED.fillRatio) || q.ra !== (a.reach ?? BED.reach) || q.rb !== (b.reach ?? BED.reach)) return false;
    }
    return true;
  }

  get empty(): boolean { return this._seg.length === 0; }

  /** Nearest bed segment to (x, z): its signed offset (left of the heading positive), the road's height and bank there; null beyond the reach. */
  nearest(x: number, z: number): { o: number; y: number; bank: number; half: number; cut: number; fill: number } | null {
    const c = RoadBed.CELL, l = this._cells.get(Math.floor(x / c) * 8191 + Math.floor(z / c));
    if (!l) return null;
    let best: number = Infinity, y = 0, bank = 0, o = 0, half: number = BED.halfW, cut: number = BED.cutRatio, fill: number = BED.fillRatio, found = false;
    for (const id of l) {
      const s = this._seg[id], dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l2)) : 0;
      const px = s.ax + dx * t, pz = s.az + dz * t, d = Math.hypot(x - px, z - pz);
      if (d < best && d < s.ra + (s.rb - s.ra) * t) {
        best = d; y = s.ay + (s.by - s.ay) * t; bank = s.ka + (s.kb - s.ka) * t; found = true;
        half = s.ha + (s.hb - s.ha) * t; cut = s.ca + (s.cb - s.ca) * t; fill = s.fa + (s.fb - s.fa) * t;
        // (the sign from the cross product; the size is the true distance, which beyond a segment's end is not the perpendicular one)
        o = (((x - px) * dz - (z - pz) * dx) >= 0 ? 1 : -1) * d;
      }
    }
    return found ? { o, y, bank, half, cut, fill } : null;
  }

  /** Distance to the nearest stretch with no bed (Infinity beyond the reach). */
  private _voidDist(x: number, z: number): number {
    const c = RoadBed.CELL, l = this._voidCells.get(Math.floor(x / c) * 8191 + Math.floor(z / c));
    let best = Infinity;
    if (!l) return best;
    for (const id of l) {
      const s = this._void[id], dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l2)) : 0;
      best = Math.min(best, Math.hypot(x - (s.ax + dx * t), z - (s.az + dz * t)));
    }
    return best;
  }

  /** The ground after the bed. `cleared` is true inside the bench and its banks (no trees). */
  apply(x: number, z: number, natural: number): { h: number; cleared: boolean } {
    const n = this.nearest(x, z), v = this._void.length ? this._voidDist(x, z) : Infinity;
    // nearer a deck or a bore than a bench: the ground is left as it is
    if (v < Infinity && (!n || v < Math.abs(n.o))) return { h: natural, cleared: v <= BED.halfW + 0.35 };
    if (!n) return { h: natural, cleared: false };
    return { h: bedHeight(natural, n.y, n.o, n.bank, n.half, n.cut, n.fill), cleared: Math.abs(n.o) <= n.half + 0.35 };
  }
}

/** Distance from a point to a polyline of [x, z] points. */
export function distToPolyline(pts: readonly Pt[], x: number, z: number): number {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
    best = Math.min(best, Math.hypot(x - (ax + dx * t), z - (az + dz * t)));
  }
  return best;
}

/**
 * Does the (planned or built) road re-shape the ground at (x, z) by more than `tol` (world units, 24 cm): the bench, a cut bank or a fill slope? A building
 * graded onto ground the road's banks run over would be buried in the cut or hover over the fill, so placement keeps its pads off it. `natural` is the ground
 * height there with no road, asked for only where the bed reaches (a dome's search for ground asks this 2.7 million times, nearly always far from any road).
 */
export function bedMoves(bed: RoadBed, natural: (x: number, z: number) => number, x: number, z: number, tol = 0.04): boolean {
  const b = bed.bbox;
  if (bed.empty || x < b[0] || x > b[2] || z < b[1] || z > b[3]) return false;
  if (!bed.nearest(x, z)) return false;
  const n = natural(x, z);
  return Math.abs(bed.apply(x, z, n).h - n) > tol;
}
