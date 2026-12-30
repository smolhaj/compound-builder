/**
 * Where the county road crosses a gap (docs/DECISIONS.md, "Terrain and infrastructure pass"): a creek, a ravine, a gorge. The road
 * is drawn on the ground, so left alone it dives into the cut and climbs out the far wall. A sane county puts a bridge there: the
 * deck runs level-ish from rim to rim, never lower than the water.
 *
 * Pure, deterministic. The ground along the road is sampled every `step` units; a grey closing (the lowest the road could run if
 * it were allowed to bridge anything narrower than 2 x `reach` units) minus the ground is the depth of the cut under the road.
 * A run deeper than `minDepth`, or wet, is a gap; gaps closer than `merge` units are one.
 */

export interface CountyGap {
  /** The first and last z (along the road) the deck covers: the rims. */
  z0: number; z1: number;
  /** Ground height at each rim (the deck starts and ends level with it) and the deepest cut under the span, units. */
  y0: number; y1: number; depth: number;
  /** Water runs under it (the creek, a lake): the deck is kept above the surface. */
  wet: boolean;
  lengthM: number;
  /** A bridge drawn in to the water (`keepAtGrade`): its deck's height at each end, up to which the road's bench is cut (absent: a bridge from rim to rim). */
  ends?: [number, number];
}

export interface GapOptions {
  step?: number;
  /** Half the window the closing bridges, units (14 = 84 m each way). */
  reach?: number;
  /** A dry cut shallower than this is a dip, not a gap (units; 1 = 6 m: a county grades through anything lesser). Water is a gap at any depth. */
  minDepth?: number;
  merge?: number;
  /** Units added past each end so the deck rests on the rim. */
  pad?: number;
  /** A dry gap wider than this is a valley the road grades down into and out of, not a bridge (m; water is always bridged). */
  maxDryM?: number;
}

const U = 6;

/** Grey closing of `h` (dilate then erode, a window of ±`w` samples): fills every valley narrower than the window. */
export function closing(h: readonly number[], w: number): number[] {
  const n = h.length, dil = new Array<number>(n), out = new Array<number>(n);
  for (let i = 0; i < n; i++) { let m = -Infinity; for (let j = Math.max(0, i - w); j <= Math.min(n - 1, i + w); j++) if (h[j] > m) m = h[j]; dil[i] = m; }
  for (let i = 0; i < n; i++) { let m = Infinity; for (let j = Math.max(0, i - w); j <= Math.min(n - 1, i + w); j++) if (dil[j] < m) m = dil[j]; out[i] = m; }
  return out;
}

export function findCountyGaps(hAt: (z: number) => number, wetAt: (z: number) => boolean, zFrom: number, zTo: number, o: GapOptions = {}): CountyGap[] {
  const step = o.step ?? 0.5, w = Math.round((o.reach ?? 14) / step), minDepth = o.minDepth ?? 1.0, merge = o.merge ?? 2, pad = o.pad ?? 1;
  const n = Math.floor((zTo - zFrom) / step) + 1, z = (i: number) => zFrom + i * step;
  const h = Array.from({ length: n }, (_, i) => hAt(z(i))), wet = Array.from({ length: n }, (_, i) => wetAt(z(i)));
  const env = closing(h, w);
  // (the closing is unreliable within a window of the ends of the scan: nothing is a gap there)
  const bad = h.map((v, i) => wet[i] || (i > w && i < n - 1 - w && env[i] - v > minDepth));
  const runs: Array<[number, number]> = [];
  for (let i = 0; i < n;) {
    if (!bad[i]) { i++; continue; }
    let j = i; while (j + 1 < n && bad[j + 1]) j++;
    const last = runs[runs.length - 1];
    if (last && (i - last[1]) * step <= merge) last[1] = j; else runs.push([i, j]);
    i = j + 1;
  }
  const padN = Math.round(pad / step);
  const maxDryM = o.maxDryM ?? 72;
  return runs.map(([a0, b0]) => {
    // the deck rests on the rims: out along the walls to where the ground meets the closing again
    let a = a0, b = b0;
    while (a > 0 && env[a - 1] - h[a - 1] > 0.05) a--;
    while (b < n - 1 && env[b + 1] - h[b + 1] > 0.05) b++;
    const i0 = Math.max(0, a - padN), i1 = Math.min(n - 1, b + padN);
    let depth = 0, isWet = false;
    for (let i = a; i <= b; i++) { depth = Math.max(depth, env[i] - h[i]); if (wet[i]) isWet = true; }
    return { z0: z(i0), z1: z(i1), y0: h[i0], y1: h[i1], depth, wet: isWet, lengthM: (z(i1) - z(i0)) * U };
  }).filter(g => g.wet || g.lengthM <= maxDryM);
}

/** The deck height at `z` over a gap: level between the rims, lifted to `minY` (the water surface plus clearance) when it would sag below it. */
export function deckY(g: CountyGap, zq: number, minY = -Infinity): number {
  const t = Math.max(0, Math.min(1, (zq - g.z0) / (g.z1 - g.z0 || 1)));
  return Math.max(g.y0 + (g.y1 - g.y0) * t, minY);
}

/** Is z on a gap's deck? */
export const onGap = (gaps: readonly CountyGap[], z: number): CountyGap | null => gaps.find(g => z >= g.z0 && z <= g.z1) ?? null;

/** What `keepAtGrade` needs of the road past a gap. */
export interface GradeInput {
  /** The natural ground along the road, and where it is wet. */
  h(z: number): number; wet(z: number): boolean;
  /** The highest ground across the width of the road there (absent: `h`): a deck laid on a slantwise bank rests on its high side. */
  top?(z: number): number;
  /** The road's height station by station from z0 to z1 (one a unit) with this deck in it. */
  profile(deck: CountyGap | null, z0: number, z1: number): ArrayLike<number>;
}
/** What a road is allowed on its way down to a bridge: its steepest (rise over run, station to station), and the tallest cut or fill on its line (units; 1 is 20 ft, what a county grades through: `GapOptions.minDepth`). */
export interface Approach { grade: number; dig: number }
/** The ordinary road grade with a little for a rounded sag; then, only where that leaves a whole front line under a bridge (a small lot in the mouth of a gorge), a road cut down into the gorge. */
export const APPROACH: readonly Approach[] = [{ grade: 0.115, dig: 1 }, { grade: 0.16, dig: 1.6 }, { grade: 0.22, dig: 2.4 }, { grade: 0.28, dig: 3.6 }];
/** A short bridge's deck ends this far past the water's edge (units; 9 ft: an abutment on the bank). */
const BANK_PAD = 1.5;
/** How far past a gap the approaches are looked at (units). */
const APPROACH_RUN = 24;

/** A deck drawn in to z0..z1, with the heights of its ends. */
function spanOf(g: CountyGap, o: Pick<GradeInput, 'h' | 'top'>, lim: Approach): (z0: number, z1: number) => CountyGap {
  // (the deck lies on the crown of the bank, which may stand a little inside its end: no turf comes up through it)
  const top = o.top ?? o.h, crown = (z: number, d: number): number => Math.max(top(z), top(z + d / 2), top(z + d));
  // (and where the banks differ in height the low end stands on a fill, so the deck itself is no steeper than a road: a bridge down to a gorge floor lay like a ladder)
  return (z0, z1) => {
    const a = crown(z0, 1), b = crown(z1, -1), fall = lim.grade * 0.95 * (z1 - z0);
    const y0 = Math.max(a, Math.min(b - fall, a + lim.dig)), y1 = Math.max(b, Math.min(a - fall, b + lim.dig));
    return { ...g, z0, z1, y0, y1, ends: [y0, y1], lengthM: (z1 - z0) * U };
  };
}

/** The same bridge begun at the edge of the drop: one that starts back on the level ground before it dives under that ground and comes out through the lip. */
export function fromTheRim(g: CountyGap, o: Pick<GradeInput, 'h' | 'top' | 'wet'>, lim: Approach): CountyGap {
  const span = spanOf(g, o, lim), top = o.top ?? o.h, step = 0.5;
  let a = g.z0, b = g.z1;
  for (let n = 0; n < 3; n++) {
    const d = span(a, b), over = (z: number): boolean => top(z) > d.y0 + (d.y1 - d.y0) * (z - d.z0) / (d.z1 - d.z0) + 0.02;
    let a1 = a, b1 = b;
    for (let z = a + step; z < b && !o.wet(z + BANK_PAD) && top(z) > d.y0 - 1; z += step) if (over(z)) a1 = z;
    for (let z = b - step; z > a1 && !o.wet(z - BANK_PAD) && top(z) > d.y1 - 1; z -= step) if (over(z)) b1 = z;
    if ((a1 === a && b1 === b) || b1 - a1 < 2 * BANK_PAD) break;
    a = a1; b = b1;
  }
  return a === g.z0 && b === g.z1 ? g : span(a, b);
}

/**
 * A road past somebody's front keeps to the ground (docs/DECISIONS.md, "Roads meet at the mouth"): the deck that `findCountyGaps` lays rim to rim
 * is a viaduct over the whole floor of a wide shallow valley, though the water in it is a few steps across, and every gate on that floor
 * was left under it. So the deck is drawn in to the water (each end by itself), as far as the road can come down to it and climb out at a road grade;
 * where the walls are steeper than that the bridge keeps the length it needs. A dry cut the road can run through needs no bridge at all (null).
 */
export function keepAtGrade(g: CountyGap, o: GradeInput, lim: Approach = APPROACH[0]): CountyGap | null {
  const step = 0.5, zs: number[] = [];
  for (let z = g.z0; z <= g.z1 + 1e-6; z += step) zs.push(z);
  const lo = Math.floor(g.z0 - APPROACH_RUN), hi = Math.ceil(g.z1 + APPROACH_RUN);
  /** How much of the limit the road uses on one side of `mid` (0: both): 1 is all of it. */
  const strain = (d: CountyGap | null, side: -1 | 0 | 1, mid: number, l: Approach): number => {
    const y = o.profile(d, lo, hi); let m = 0;
    for (let i = 0; i < y.length; i++) {
      const z = lo + i;
      if (side !== 0 && side * (z - mid) < 0) continue;
      if (i + 1 < y.length) m = Math.max(m, Math.abs(y[i + 1] - y[i]) / l.grade);
      if (!d || z < d.z0 || z > d.z1) m = Math.max(m, Math.abs(y[i] - o.h(z)) / l.dig);
    }
    return m;
  };
  const wetZ = g.wet ? zs.filter(z => o.wet(z)) : [];
  // (never held to more than the long bridge had: beyond it the hill may be steeper than any road grade)
  const most = Math.max(1, strain(g, 0, 0, lim) + 0.02);
  if (!wetZ.length && strain(null, 0, 0, lim) <= most) return null;
  let deep = zs[0]; for (const z of zs) if (o.h(z) < o.h(deep)) deep = z;
  const a0 = Math.max(g.z0, wetZ.length ? wetZ[0] - BANK_PAD : deep - BANK_PAD), b0 = Math.min(g.z1, wetZ.length ? wetZ[wetZ.length - 1] + BANK_PAD : deep + BANK_PAD), mid = (a0 + b0) / 2;
  const span = spanOf(g, o, lim);
  let a = a0, b = b0;
  while (a > g.z0 && strain(span(a, b), -1, mid, lim) > most) a = Math.max(g.z0, a - 1);
  while (b < g.z1 && strain(span(a, b), 1, mid, lim) > most) b = Math.min(g.z1, b + 1);
  // (the deck's own slope moved with its far end)
  while (a > g.z0 && strain(span(a, b), -1, mid, lim) > most) a = Math.max(g.z0, a - 1);
  return span(a, b);
}
/** The gap whose deck the road is held to at z: on it, or on the level approach (a unit long) at either end of a drawn-in one, so the road does not turn up sharply off the deck. */
export const heldBy = (gaps: readonly CountyGap[], z: number): CountyGap | null => onGap(gaps, z) ?? gaps.find(g => !!g.ends && z >= g.z0 - 1 && z <= g.z1 + 1) ?? null;
