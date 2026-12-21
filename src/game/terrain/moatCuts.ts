/**
 * moatCuts — a moat is dug in earth, not through a rock face (docs/terrain/cliff_walls.md). `moatDryRanges` finds the stretches of a moat's center line that
 * lie on a cut (the ground there, or a channel's width either side of it, is cliff-steep), and `splitMoat` breaks the run into the wet pieces between them:
 * the water ends at the foot of the face and starts again past it, as a crew would route it. Pure (tested); the world draws the pieces, the audit reports
 * the sim run (waterClips).
 */
export type Pt = readonly [number, number];
export interface MoatPiece { pts: Pt[]; /** Arc length of the piece's start along the whole run. */ from: number }

/** Arc ranges [a, b] of the line where `cliff(x, z)` holds at the center or `side` u to either side of it, widened by `margin` and with short gaps closed. */
export function moatDryRanges(pts: readonly Pt[], cliff: (x: number, z: number) => boolean, side = 1.6, margin = 0.9, step = 0.25): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let s = 0, open = -1;
  const total = pts.reduce((a, p, i) => a + (i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
  let acc = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-6) continue;
    const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len, n = Math.max(1, Math.ceil(len / step));
    for (let k = 0; k <= n; k++) {
      s = acc + len * k / n;
      const x = a[0] + dx * len * k / n, z = a[1] + dz * len * k / n;
      const hit = cliff(x, z) || cliff(x - dz * side, z + dx * side) || cliff(x + dz * side, z - dx * side);
      if (hit && open < 0) open = s;
      if (!hit && open >= 0) { out.push([open, s]); open = -1; }
    }
    acc += len;
  }
  if (open >= 0) out.push([open, total]);
  const grown = out.map(([a, b]) => [Math.max(0, a - margin), Math.min(total, b + margin)] as [number, number]);
  const merged: Array<[number, number]> = [];
  for (const r of grown) { const l = merged[merged.length - 1]; if (l && r[0] <= l[1] + 1.2) l[1] = Math.max(l[1], r[1]); else merged.push([r[0], r[1]]); }
  return merged;
}

function sub(pts: readonly Pt[], a: number, b: number): Pt[] {
  const out: Pt[] = [];
  let acc = 0;
  const at = (i: number, t: number): Pt => [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t];
  for (let i = 0; i + 1 < pts.length; i++) {
    const len = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    if (len < 1e-9) continue;
    const s0 = acc, s1 = acc + len;
    if (s1 > a && s0 < b) {
      const t0 = Math.max(0, (a - s0) / len), t1 = Math.min(1, (b - s0) / len);
      if (!out.length) out.push(at(i, t0));
      out.push(at(i, t1));
    }
    acc = s1;
  }
  return out;
}

/** The wet pieces of a moat between its dry ranges (pieces under 1.5 u are dropped). With no range the one piece is the run itself. */
export function splitMoat(pts: readonly Pt[], dry: ReadonlyArray<[number, number]>): MoatPiece[] {
  const total = pts.reduce((a, p, i) => a + (i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
  if (!dry.length) return [{ pts: pts.map(p => [p[0], p[1]] as Pt), from: 0 }];
  const out: MoatPiece[] = [];
  let at = 0;
  for (const [a, b] of [...dry, [total, total] as [number, number]]) {
    if (a - at >= 1.5) out.push({ pts: sub(pts, at, a), from: at });
    at = Math.max(at, b);
  }
  return out;
}

/** Length of a polyline (u). */
export const polyLength = (pts: readonly Pt[]): number => pts.reduce((a, p, i) => a + (i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
