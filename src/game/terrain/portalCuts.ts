/**
 * Portal cuts: a rock tunnel's stone headwall stands in the face of the hill (game/perimeter/boreGeometry.ts: the block over the arch, then the wall that follows the
 * hill's surface out to either side, wing walls stepping back), so the rock wall strip that CliffWalls lays along the face line must not run through it. Where a
 * bore's portal meets a face, the strip is left out over the portal's footprint and the headwall is the face there. Pure (no THREE), tested.
 */
import type { CliffSeg } from './cliffFaces';
import { HEAD_MAX } from '../perimeter/boreGeometry';
import type { Pt } from '../../sim/perimeter';

/** A portal's footprint in plan: the portal point, the unit vector into the hill, and how far the footprint reaches across, outward and inward (units). */
export interface PortalBox { x: number; z: number; fx: number; fz: number; half: number; out: number; inn: number }

/** The footprint of the cut: the headwall's widest spread to each side, and a little in front of and behind the face plane. */
export const CUT = { half: HEAD_MAX.half + 0.3, out: 1.2, inn: 1.0 } as const;
/** The headwall block itself (what must never be covered): the arch and its stone face, wings included. */
export const HEADWALL = { half: 1.4, out: 0.4, inn: 0.35 } as const;

interface RunLike { kind: string; pts: readonly Pt[]; finishedAt?: number | null }

/** One box per portal of every rock tunnel (both ends of a finished run, the first of one under way). */
export function portalBoxes(runs: readonly RunLike[], dims: { half: number; out: number; inn: number } = CUT): PortalBox[] {
  const out: PortalBox[] = [];
  for (const r of runs) {
    if (r.kind !== 'rock_tunnel' || r.pts.length < 2) continue;
    const a = r.pts[0], b = r.pts[r.pts.length - 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-6) continue;
    const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
    out.push({ x: a[0], z: a[1], fx: dx, fz: dz, ...dims });
    if (r.finishedAt !== null && r.finishedAt !== undefined) out.push({ x: b[0], z: b[1], fx: -dx, fz: -dz, ...dims });   // (the second portal stands when the run is finished)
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
