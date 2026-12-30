/**
 * Where the wall lanterns stand (pure): the gate lamp on a pole beside the opening, a lantern on its other side, and one every `spacing` units
 * along the finished, closed wall rings. Each stands on its own iron pole, which runs down behind or beside the wall to the ground (WallLanterns.ts `BODY`), so
 * none hangs in the air over a dip in the wall top, a wire strand or an opening. Lit only at dusk and night and only while the household lights are allowed (not under a blackout).
 */
import { PERIMETER, runFinished, type PerimeterRun, type Pt } from '../../sim/perimeter';
import { headingAt, lineLen, pointAtArc } from '../perimeter/gateKitLayout';
import { compoundPolygons } from './compoundRegion';
import { phaseWeights } from '../../engine/world/sky/dayPhase';

export interface Lantern { x: number; z: number; /** Height above the ground (world units). */ y: number; /** 1 = the gate lamp, 0.55 = a wall lantern. */ size: number; gate: boolean; /** Unit vector pointing out of the compound (for the post's offset). */ ox: number; oz: number }

/** How large the body (WallLanterns.ts) is drawn. */
export const lanternScale = (l: Pick<Lantern, 'size' | 'gate'>): number => l.size * (l.gate ? 2.2 : 1.7);
/** How far the pole runs down below the lantern's foot (body units, times `lanternScale`): longer than the tallest wall is high, so its foot is in the ground. */
export const POLE = 1.05;
export const WALL_SPACING = 5;
export const MAX_LANTERNS = 96;

type RunLike = Pick<PerimeterRun, 'id' | 'kind' | 'pts' | 'gates' | 'finishedAt' | 'dropped' | 'hostId'>;

/** Lanterns for every closed ring plus the gates of any finished wall of height. */
export function lanternPlan(runs: readonly RunLike[], spacing = WALL_SPACING): Lantern[] {
  const out: Lantern[] = [];
  const rings = new Set(compoundPolygons(runs));
  for (const r of runs) {
    const d = PERIMETER[r.kind];
    if (!d || !runFinished(r as PerimeterRun) || r.dropped || r.hostId || r.pts.length < 2 || d.height < 0.3 || d.blocks.people < 0.3) continue;
    const len = lineLen(r.pts), top = d.height;
    const normal = (s: number): [number, number] => { const [hx, hz] = headingAt(r.pts, s, 0.6); return [hz, -hx]; };
    // which side is outside: for a ring, away from its centre; for an open run it does not matter (left of travel)
    const cen = ringCentre(r.pts);
    const outward = (s: number, p: Pt): [number, number] => { const n = normal(s); if (rings.has(r.pts as Pt[]) && cen) { const k = (p[0] - cen[0]) * n[0] + (p[1] - cen[1]) * n[1]; return k < 0 ? [-n[0], -n[1]] : n; } return n; };
    for (const g of r.gates) {
      if (g.garage || g.breach) continue;
      // (a stone gatehouse has piers wider than the wall: past them)
      const off = g.w / 2 + (r.kind === 'stone_wall' && g.w >= 0.35 ? 0.27 : 0.15);
      let lamp = false;   // (the big lamp takes the first side there is wall on; the other side has a lantern)
      for (const side of [1, -1]) {
        const s = g.at + side * off;
        if (s <= 0 || s >= len) continue;
        const p = pointAtArc(r.pts, s), o = outward(s, p);
        out.push({ x: p[0], z: p[1], y: top + (lamp ? 0.04 : 0.12), size: lamp ? 0.55 : 1, gate: !lamp, ox: o[0], oz: o[1] });
        lamp = true;
      }
    }
    if (!rings.has(r.pts as Pt[])) continue;
    const n = Math.max(0, Math.floor(len / spacing));
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) * (len / n);
      if (r.gates.some(g => Math.abs(g.at - s) < g.w / 2 + 1.6)) continue;
      const p = pointAtArc(r.pts, s), o = outward(s, p);
      out.push({ x: p[0], z: p[1], y: top + 0.04, size: 0.55, gate: false, ox: o[0], oz: o[1] });
    }
  }
  return out.slice(0, MAX_LANTERNS);
}

function ringCentre(pts: readonly Pt[]): Pt | null {
  if (pts.length < 4) return null;
  let x = 0, z = 0;
  for (let i = 1; i < pts.length; i++) { x += pts[i][0]; z += pts[i][1]; }
  return [x / (pts.length - 1), z / (pts.length - 1)];
}

/**
 * 0-1 how lit the lanterns are: lit as the sun goes (the golden evening hour), full at night, dark by day, out at dawn and never lit under
 * a blackout.
 */
export function lanternLevel(hour: number, lightsOut: boolean): number {
  if (lightsOut) return 0;
  const ph = phaseWeights(hour);
  const evening = hour >= 12 ? ph.golden : 0;
  const sm = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  return Math.max(sm(0.15, 0.55, ph.night), 0.9 * sm(0.35, 0.85, evening));
}
