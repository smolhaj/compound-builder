/**
 * Portal cuts: a rock tunnel's stone headwall stands in the face of the hill (game/perimeter/boreGeometry.ts: the block over the arch, then the wall that follows the
 * hill's surface out to either side, wing walls stepping back), so the rock wall strip that CliffWalls lays along the face line must not run through it. Where a
 * bore's portal meets a face, the strip is left out over the portal's footprint and the headwall is the face there. Pure (no THREE), tested.
 */
import type { CliffSeg } from './cliffFaces';
import { ARCH, HEAD_MAX } from '../perimeter/boreGeometry';
import type { Cutting } from '../parcel/parcelTerrain';
import type { Pt } from '../../sim/perimeter';

/** A portal's footprint in plan: the portal point, the unit vector into the hill, and how far the footprint reaches across, outward and inward (units). */
export interface PortalBox { x: number; z: number; fx: number; fz: number; half: number; out: number; inn: number }

/** The footprint of the cut: the headwall's widest spread to each side, and a little in front of and behind the face plane. */
export const CUT = { half: HEAD_MAX.half + 0.3, out: 1.2, inn: 1.0 } as const;
/** The headwall block itself (what must never be covered): the arch and its stone face, wings included. */
export const HEADWALL = { half: 1.4, out: 0.4, inn: 0.35 } as const;

interface RunLike { id?: string; kind: string; pts: readonly Pt[]; finishedAt?: number | null }
/** How far into the hill a mouth may be opened (units, 90 ft), the least worth a cutting, and the bench's half width (the road and a shoulder). */
export const CUT_MAX = 4.5, CUT_MIN = 0.5, CUT_HALF = ARCH.hw + 0.3;
/** A headwall's depth where it stands at the end of a cutting (the ramp where the cut fades out is buried in it). */
export const CUT_FACE_DEPTH = 0.8;

/** A mouth opened in a hillside: which run and end, the cutting (its start is the portal point; the headwall stands `len` into the hill). */
export interface PortalCut extends Cutting { runId: string; end: 0 | 1 }

/**
 * The cuttings of every finished rock tunnel's portals. A portal point is on the foot of its face, so on an oblique face the hill does not close over the bore until
 * some way in (the sim's "cutting at one end", sim/terrain.ts `BoreStats.openA`): the mouth is opened there, in a cutting, with the headwall across its end square to
 * the bore, instead of a stone block standing in the open with earth banked beside it. `natural` is the ground before any cutting. Pure (tested).
 */
export function portalCuttings(runs: readonly RunLike[], natural: (x: number, z: number) => number): PortalCut[] {
  const out: PortalCut[] = [];
  for (const r of runs) {
    if (r.kind !== 'rock_tunnel' || r.pts.length < 2 || r.finishedAt === null || r.finishedAt === undefined) continue;
    const a = r.pts[0], b = r.pts[r.pts.length - 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-6) continue;
    const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, ya = natural(a[0], a[1]), yb = natural(b[0], b[1]);
    for (const end of [0, 1] as const) {
      const p = end === 0 ? a : b, fx = end === 0 ? dx : -dx, fz = end === 0 ? dz : -dz, y0 = end === 0 ? ya : yb, y1 = end === 0 ? yb : ya;
      let len = 0;
      for (let s = 0.1; s <= Math.min(CUT_MAX, L / 2 - 1); s += 0.1) {
        const deck = y0 + (y1 - y0) * s / L, x = p[0] + fx * s, z = p[1] + fz * s;
        const lat = Math.min(natural(x + fz * 0.62, z - fx * 0.62), natural(x - fz * 0.62, z + fx * 0.62));
        if (natural(x, z) >= deck + ARCH.crown + 0.25 && lat >= deck + 0.4) { len = s; break; }
      }
      if (len < CUT_MIN) continue;
      out.push({ runId: r.id ?? '', end, x: p[0], z: p[1], dx: fx, dz: fz, len, y0, y1: y0 + (y1 - y0) * len / L, half: CUT_HALF });
    }
  }
  return out;
}

/** The headwall offsets (units from each end) of a run, 0 where an end has no cutting. */
export function cutOffsets(cuts: readonly PortalCut[], runId: string): { a: number; b: number } {
  return { a: cuts.find(c => c.runId === runId && c.end === 0)?.len ?? 0, b: cuts.find(c => c.runId === runId && c.end === 1)?.len ?? 0 };
}

/** One box per portal of every rock tunnel (both ends of a finished run, the first of one under way). */
export function portalBoxes(runs: readonly RunLike[], dims: { half: number; out: number; inn: number } = CUT, cuts: readonly PortalCut[] = []): PortalBox[] {
  const out: PortalBox[] = [];
  for (const r of runs) {
    if (r.kind !== 'rock_tunnel' || r.pts.length < 2) continue;
    const a = r.pts[0], b = r.pts[r.pts.length - 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-6) continue;
    const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
    const c = cutOffsets(cuts, r.id ?? '');
    out.push({ x: a[0], z: a[1], fx: dx, fz: dz, ...dims, inn: dims.inn + c.a, half: dims.half + (c.a ? 1.5 : 0) });
    if (r.finishedAt !== null && r.finishedAt !== undefined) out.push({ x: b[0], z: b[1], fx: -dx, fz: -dz, ...dims, inn: dims.inn + c.b, half: dims.half + (c.b ? 1.5 : 0) });   // (the second portal stands when the run is finished)
  }
  return out;
}

/** Is the plan point inside the box? */
export function inPortalBox(bx: PortalBox, x: number, z: number): boolean {
  const px = x - bx.x, pz = z - bx.z, along = px * bx.fx + pz * bx.fz, lat = px * bx.fz - pz * bx.fx;
  return Math.abs(lat) <= bx.half && along >= -bx.out && along <= bx.inn;
}

/** Does the segment (a, b) touch the box (sampled every 0.1 u)? */
export function segTouchesBox(bx: PortalBox, ax: number, az: number, bxp: number, bz: number): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(bxp - ax, bz - az) / 0.1));
  for (let i = 0; i <= n; i++) if (inPortalBox(bx, ax + (bxp - ax) * i / n, az + (bz - az) * i / n)) return true;
  return false;
}

/** The face segments left after the portals' footprints are cut out of them. */
export function cutFaces(segs: readonly CliffSeg[], boxes: readonly PortalBox[]): CliffSeg[] {
  if (!boxes.length) return segs as CliffSeg[];
  return segs.filter(s => !boxes.some(bx => segTouchesBox(bx, s.ax, s.az, s.bx, s.bz)));
}
