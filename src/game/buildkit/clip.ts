/**
 * Clip audit (pure, no THREE): oriented boxes of every solid thing the interior kit places (each authored part of a furniture piece,
 * each wall segment, each clear zone in front of a door or a stair), so a test can fail on any piece that stands in a wall, in another
 * piece or in a doorway. `interior.ts` records into `CLIP` while `CLIP.on` (the build-kit audit switches it on); nothing is recorded in the game.
 * `piece()` also uses the same list to FIT each new piece: a piece that stands in a wall, another piece, a doorway or outside its room is nudged to the nearest clear spot (a few centimeters to a few decimeters), or dropped if it has none and is not essential.
 * Units are world units (1 = 6 m), the building's own frame. A box is a rectangle in plan (center, half sizes, turn) with a height range.
 */
export type SolidKind = 'item' | 'wall' | 'clear';

export interface Solid {
  kind: SolidKind;
  /** The building being built when this was recorded. */
  owner: string;
  /** Which placed piece it belongs to (parts of one piece never clash with each other). Walls: -1. */
  item: number;
  /** What the piece is (a `tag` set by the furniture function, else the layer). */
  tag: string;
  cx: number; cz: number; hx: number; hz: number;
  /** Turn about +y (three.js rotateY): local x maps to (cos, -sin). */
  rot: number;
  y0: number; y1: number;
  /** A piece placed non-solid (rug, wall shelf, pegs, a lamp) never blocks. */
  solid: boolean;
  /** Layer it was sent to (interior, loft, walls ...). */
  layer: string;
}

export interface RoomBox { owner: string; left: number; right: number; back: number; front: number; y0: number; y1: number }

export const CLIP: {
  on: boolean; owner: string; item: number;
  /** Set while clutter (things that stand on or hang by furniture: plates, jars, pictures) is placed: not recorded. */
  skip: boolean;
  solids: Solid[]; rooms: RoomBox[];
  /** The piece being built right now (furniture functions set `tag`, and add clear zones in its own frame). */
  cur: { tag: string; named: boolean; zones: Array<{ lx: number; lz: number; hx: number; hz: number; y0: number; y1: number }> } | null;
} = { on: false, owner: '', item: 0, skip: false, solids: [], rooms: [], cur: null };

/** Start recording a building (`buildLayers` does this): a fresh list, and furniture placed from now on is fitted against it. */
export function clipBegin(owner = ''): void { CLIP.on = true; CLIP.owner = owner; CLIP.item = 0; CLIP.skip = false; CLIP.solids = []; CLIP.rooms = []; CLIP.cur = null; }
/** Stop recording; the list of the building just built stays readable (the audit reads it). */
export function clipEnd(): void { CLIP.on = false; CLIP.skip = false; CLIP.cur = null; }

/** Name the piece being built (when auditing). */
export function clipTag(tag: string): void { if (CLIP.on && CLIP.cur && !CLIP.cur.named) { CLIP.cur.tag = tag; CLIP.cur.named = true; } }
/** A clear zone beside the piece being built, in the piece's own frame (a stair's landing). */
export function clipZone(lx: number, lz: number, hx: number, hz: number, y0 = 0, y1 = 0.3): void { if (CLIP.on && CLIP.cur) CLIP.cur.zones.push({ lx, lz, hx, hz, y0, y1 }); }

const corners = (a: Solid): Array<[number, number]> => {
  const c = Math.cos(a.rot), s = Math.sin(a.rot), ux = [c, -s], uz = [s, c];
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [a.cx + ux[0] * a.hx * i + uz[0] * a.hz * j, a.cz + ux[1] * a.hx * i + uz[1] * a.hz * j]);
};

/** Plan penetration depth of two oriented boxes (SAT: the smallest overlap over the four axes), 0 when they are apart. */
export function planDepth(a: Solid, b: Solid): number {
  const ca = corners(a), cb = corners(b);
  let best = Infinity;
  for (const s of [a, b]) {
    for (const ang of [s.rot, s.rot + Math.PI / 2]) {
      const ax = Math.cos(ang), az = -Math.sin(ang);
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (const [x, z] of ca) { const d = x * ax + z * az; a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
      for (const [x, z] of cb) { const d = x * ax + z * az; b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
      const o = Math.min(a1, b1) - Math.max(a0, b0);
      if (o <= 0) return 0;
      if (o < best) best = o;
    }
  }
  return best === Infinity ? 0 : best;
}

export const heightOverlap = (a: Solid, b: Solid): number => Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);

/** How far two solids stand in each other: the smaller of the plan depth and the height overlap (0 when they only touch or are apart). */
export function penetration(a: Solid, b: Solid): number {
  const h = heightOverlap(a, b);
  if (h <= 0) return 0;
  const d = planDepth(a, b);
  return d <= 0 ? 0 : Math.min(d, h);
}

/** How far a solid stands outside the room's inner faces (its corners beyond left/right/back/front), 0 when inside. */
export function outsideRoom(a: Solid, r: RoomBox): number {
  let worst = 0;
  for (const [x, z] of corners(a)) worst = Math.max(worst, r.left - x, x - r.right, r.back - z, z - r.front);
  return worst;
}

/** Clip depth the fitter accepts (a little under the audit's, so a fitted piece always passes it), world units. */
export const FIT_TOL = 0.003;
/** The farthest a piece may be nudged to clear a clip (world units, 1 = 6 m), and the step of the search. */
export const FIT_REACH = 0.14;
/** The gap (u, 1 = 6 m; 0.012 is 7 cm) the fitter first tries to leave between a piece and its neighbors and the room partitions; when no spot gives it, a spot that only clears the tolerance is taken. */
export const FIT_GAP = 0.012;
const FIT_STEP = 0.01;

const exOf = (a: Solid): number => Math.abs(Math.cos(a.rot)) * a.hx + Math.abs(Math.sin(a.rot)) * a.hz;
const ezOf = (a: Solid): number => Math.abs(Math.sin(a.rot)) * a.hx + Math.abs(Math.cos(a.rot)) * a.hz;

/** Does a piece (its part boxes, shifted by dx, dz) stand in the walls, the other pieces, the room's outside or a doorway recorded so far? */
export function clips(parts: readonly Solid[], dx: number, dz: number, solid: boolean, solids: readonly Solid[] = CLIP.solids, rooms: readonly RoomBox[] = CLIP.rooms, ext?: { ex: number[]; ez: number[] }, gap = 0): boolean {
  const moved: Solid = { ...parts[0] };
  const ex = ext?.ex ?? solids.map(exOf), ez = ext?.ez ?? solids.map(ezOf);
  for (const a0 of parts) {
    Object.assign(moved, a0, { cx: a0.cx + dx, cz: a0.cz + dz });
    const ax = exOf(a0), az = ezOf(a0);
    for (let k = 0; k < solids.length; k++) {
      const b = solids[k];
      if (b.kind === 'clear' && !solid) continue;
      // a visible gap (`gap`) is kept from other pieces and from room partitions; against an outer wall (thicker than 0.03 u) a piece may stand flush
      const g = gap > 0 && (b.kind === 'item' || (b.kind === 'wall' && Math.min(b.hx, b.hz) < 0.015)) ? gap : 0;
      if (Math.abs(b.cx - moved.cx) >= ax + ex[k] + g - FIT_TOL || Math.abs(b.cz - moved.cz) >= az + ez[k] + g - FIT_TOL) continue;
      if (g > 0) { moved.hx = a0.hx + g; moved.hz = a0.hz + g; }
      const d = penetration(moved, b);
      if (g > 0) { moved.hx = a0.hx; moved.hz = a0.hz; }
      if (d > FIT_TOL) return true;
    }
    for (const r of rooms) {
      if (!(moved.y0 < r.y1 && moved.y1 > r.y0)) continue;
      const was = a0.cx > r.left && a0.cx < r.right && a0.cz > r.back && a0.cz < r.front;
      const is = moved.cx > r.left && moved.cx < r.right && moved.cz > r.back && moved.cz < r.front;
      if (was && !is) return true;                      // a piece that stood in the room stays in it (never nudged out through a wall)
      if (is && outsideRoom(moved, r) > FIT_TOL) return true;
    }
  }
  return false;
}

/** The smallest nudge (dx, dz) that makes a piece clear, or null when none within reach does. (0, 0) first, then rings outward. */
export function fitNudge(parts: readonly Solid[], solid: boolean): { dx: number; dz: number } | null {
  if (!parts.length) return { dx: 0, dz: 0 };
  // only what is near the piece can matter
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const a of parts) { const r = Math.hypot(a.hx, a.hz); x0 = Math.min(x0, a.cx - r); x1 = Math.max(x1, a.cx + r); z0 = Math.min(z0, a.cz - r); z1 = Math.max(z1, a.cz + r); y0 = Math.min(y0, a.y0); y1 = Math.max(y1, a.y1); }
  const m = FIT_REACH + FIT_TOL;
  const near = CLIP.solids.filter(b => { const r = Math.hypot(b.hx, b.hz); return b.cx + r > x0 - m && b.cx - r < x1 + m && b.cz + r > z0 - m && b.cz - r < z1 + m && b.y1 > y0 && b.y0 < y1; });
  const rooms = CLIP.rooms.filter(r => r.y1 > y0 && r.y0 < y1);
  const ext = { ex: near.map(exOf), ez: near.map(ezOf) };
  // (bunker rooms and sheds record no door clearance, so a piece there is not nudged for a gap: it could be nudged into a doorway)
  for (const gap of CLIP.rooms.length ? [FIT_GAP, 0] : [0]) {
    if (!clips(parts, 0, 0, solid, near, rooms, ext, gap)) return { dx: 0, dz: 0 };
    // (a gap is only worth a small move: a piece is not shifted far from where its layout put it just to stand off a neighbor)
    for (let r = FIT_STEP; r <= (gap > 0 ? 0.03 : FIT_REACH) + 1e-9; r += FIT_STEP) {
      const n = Math.max(8, Math.round(r / FIT_STEP) * 6);
      for (let k = 0; k < n; k++) {
        const th = (k / n) * Math.PI * 2, dx = Math.cos(th) * r, dz = Math.sin(th) * r;
        if (!clips(parts, dx, dz, solid, near, rooms, ext, gap)) return { dx, dz };
      }
    }
  }
  return null;
}
