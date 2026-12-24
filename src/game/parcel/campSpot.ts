/**
 * Where the camp goes on a parcel: open, level, dry ground a short walk from
 * the creek (water), or the lot archetype's best flat. Shared by the world and
 * by the road planner (sim/roadState.ts), so the road is planned to the very
 * yard the world builds. Pure.
 */
import { creekDist, creekNear } from '../../sim/creekLine';
import type { ParcelTerrain } from './parcelTerrain';
import { lotStatsOf } from '../../sim/lotListing';

export interface CampSpot { x: number; z: number; rot: number }

/** Facing the creek, whichever way it lies: snapped to the quarter turn nearest it. */
const campToward = (p: ParcelTerrain, x: number, z: number): number => { const [nx, nz] = creekNear(p.creek, x, z); return Math.round(Math.atan2(nx - x, nz - z) / (Math.PI / 2)) * Math.PI / 2; };

export function pickCamp(p: ParcelTerrain, h: { x0: number; z0: number; x1: number; z1: number }): CampSpot {
  // the camp goes on open ground as if the lot were lightly wooded; the dense woods of the green regions are then cleared around it
  p.sparseCover = true;
  try { const c = pickCampOn(p, h); p.campClear = [c.x, c.z]; return c; } finally { p.sparseCover = false; }
}

function pickCampOn(p: ParcelTerrain, h: { x0: number; z0: number; x1: number; z1: number }): CampSpot {
  // inside the home forty part of the place (the 80's west forty is the back forty)
  let x0 = Math.max(h.x0, 0) + 6, x1 = h.x1 - 6, z0 = h.z0 + 6, z1 = h.z1 - 6;
  let cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  if (p.lot) {
    // a lot archetype: the camp goes on its best flat (the knoll's crown, the bench, the island), not the middle of the rect
    const st = lotStatsOf(p.lot);
    [cx, cz] = p.lot.campAt ?? st.pad;
    x0 = Math.max(h.x0, 0) + 2; x1 = h.x1 - 2; z0 = h.z0 + 2; z1 = h.z1 - 2;
  }
  else if (p.layout?.camp) {
    // the house does not always stand in the middle: toward the road, at the back, or to one side
    const w = x1 - x0, d = z1 - z0;
    if (p.layout.camp === 'front') cx = x1 - 0.12 * w - 3; else if (p.layout.camp === 'back') cx = x0 + 0.14 * w;
    else cz = p.layout.camp === 'left' ? z0 + 0.14 * d : z1 - 0.14 * d;
  }
  const orch = p.orchard;
  let best: CampSpot | null = null, bestScore = Infinity;
  // the ground at integer points, once each (the slope reads the four neighbours of every candidate)
  const memo = new Map<number, { h: number; forest: number }>();
  const at = (x: number, z: number) => { const k = (x + 2048) * 8192 + (z + 2048); let v = memo.get(k); if (!v) { const n = p.natural(x, z); v = { h: n.h, forest: n.forest }; memo.set(k, v); } return v; };
  const whole = Number.isInteger(x0) && Number.isInteger(z0);
  // a lot archetype keeps the camp on its best flat: open ground within a short walk of it first, then (the dense woods are cleared around the camp) any ground
  // there, and only then open ground farther off. (A plateau's valley floor is under the wall: the open ground on the plateau top 25 u away is not the camp.)
  // (a lot that names its camp spot, the plateau, keeps to 6 u of it: the open ground beyond the wall's talus is on the wrong side of the rock)
  const NEAR = p.lot?.campAt ? 6 : 16;
  const PASSES: Array<{ forest: number; slope: number; near: number }> = p.lot
    ? [{ forest: 0.05, slope: 0.08, near: NEAR }, { forest: 0.95, slope: 0.1, near: NEAR }, { forest: 0.05, slope: 0.08, near: Infinity }, { forest: 0.3, slope: 0.16, near: Infinity }]
    : [{ forest: 0.05, slope: 0.08, near: Infinity }, { forest: 0.3, slope: 0.16, near: Infinity }];
  for (let pass = 0; pass < PASSES.length && !best; pass++) {
    const P = PASSES[pass];
    for (let x = x0; x <= x1; x += 1) {
      for (let z = z0; z <= z1; z += 1) {
        if (Math.hypot(x - cx, z - cz) > P.near) continue;
        const dc = creekDist(p.creek, x, z);
        // by the creek when it runs through (water), else anywhere open; the second pass takes whatever is level
        if (p.creekHome && !p.lot && pass === 0 && (dc < 5 || dc > 14)) continue;
        if (dc < 5 && p.hasStream) continue;
        if ((p.lot && p.isCreek(x, z)) || (p.pond && p.pondOff(x, z) < 6)) continue;
        if (orch && x > orch.x0 - 4 && x < orch.x1 + 4 && z > orch.z0 - 4 && z < orch.z1 + 4) continue;
        const s = whole ? at(x, z) : p.natural(x, z);
        if (s.forest > P.forest) continue;
        const hh = whole ? (a: number, b: number) => at(a, b).h : (a: number, b: number) => p.height(a, b);
        const slope = Math.hypot(hh(x + 1, z) - hh(x - 1, z), hh(x, z + 1) - hh(x, z - 1)) / 2;
        if (slope > P.slope) continue;
        const score = Math.hypot(x - cx, z - cz) + slope * (p.lot ? 25 : 40);
        if (score < bestScore) {
          bestScore = score;
          // tent door toward the creek (or the road)
          best = { x, z, rot: p.creekHome ? p.creek.frame ? campToward(p, x, z) : Math.atan2(0, p.creek.zAt(x) - z) : Math.PI / 2 };
        }
      }
    }
  }
  return best ?? { x: cx, z: cz, rot: 0 };
}
