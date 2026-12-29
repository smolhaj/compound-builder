/**
 * The fair ribbons at home (sim/countyFair.ts `ribbonWall`): a short pine board with pegs on a clear stretch of the main home's wall, a pleated
 * rosette and two tails for each ribbon, blue, red, white, and gold with blue tails for best of show. The stretch is found from what is already
 * drawn: no window, door or arch, no partition, picture, shelf or tall piece in front. A home with no clear wall gets none. Pure geometry, no
 * random numbers, so a house without ribbons is drawn exactly as before.
 */
import * as THREE from 'three';
import { M, piece } from './interior';
import type { KitMaterialId } from './materials';
import { WIN, type FurnishCtx, type WallOpening } from './shell';

export type RibbonLook = 'best' | 'blue' | 'red' | 'white';
/** Meters: the board's height above the floor (its top), a ribbon's room along it, the room kept clear in front. */
const TOPS_M = [1.84, 2.05, 1.66, 2.2] as const, EACH_M = 0.17, HANG_M = 0.4, CLEAR_M = 0.14, END_M = 0.09;
const FACE: Record<RibbonLook, KitMaterialId> = { best: 'paint_yellow', blue: 'trim_blue', red: 'paint_red', white: 'linen' };
const TAIL: Record<RibbonLook, KitMaterialId> = { best: 'trim_blue', blue: 'trim_blue', red: 'paint_red', white: 'linen' };
type Add = (m: KitMaterialId, g: THREE.BufferGeometry) => void;

/** A pleated disc facing +z: a star of `n` points with a little thickness, so it catches light as folds do. */
function pleats(r: number, n: number, d: number): THREE.BufferGeometry {
  const v: number[] = [], rim = (i: number) => { const a = i / (2 * n) * Math.PI * 2; return [Math.cos(a) * r * (i % 2 ? 0.9 : 1), Math.sin(a) * r * (i % 2 ? 0.9 : 1), i % 2 ? d * 0.35 : d]; };
  for (let i = 0; i < 2 * n; i++) { const a = rim(i), b = rim((i + 1) % (2 * n)); v.push(0, 0, d * 0.9, a[0], a[1], a[2], b[0], b[1], b[2], a[0], a[1], a[2], a[0], a[1], 0, b[0], b[1], 0, a[0], a[1], a[2], b[0], b[1], 0, b[0], b[1], b[2]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(v.length / 3 * 2).fill(0), 2)); g.computeVertexNormals();
  return g;
}
/** One tail: a strip with a swallow cut, hanging a little open. */
function tail(w: number, h: number, side: number): THREE.BufferGeometry {
  const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, -h); s.lineTo(0, -h + w * 0.55); s.lineTo(-w / 2, -h); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: 0.006 * M, bevelEnabled: false }).rotateZ(side * 0.14).translate(side * w * 0.45, 0, 0);
}
/** The board and its ribbons in their own frame: the wall at z = 0, the room toward +z, y = 0 at the bottom of the longest tail. */
export function ribbonBoard(a: Add, looks: readonly RibbonLook[]): void {
  const w = looks.length * EACH_M + END_M;
  a('wood_mid', new THREE.BoxGeometry(w * M, 0.09 * M, 0.022 * M).translate(0, (HANG_M - 0.045) * M, 0.011 * M));
  looks.forEach((k, i) => {
    const x = (-w / 2 + END_M / 2 + EACH_M * (i + 0.5)) * M, y = (HANG_M - 0.115) * M, z = 0.026 * M;
    a('wood_dark', new THREE.CylinderGeometry(0.008 * M, 0.008 * M, 0.03 * M, 6).rotateX(Math.PI / 2).translate(x, (HANG_M - 0.045) * M, 0.034 * M));
    for (const s of [-1, 1]) a(TAIL[k], tail(0.036 * M, (0.26 - (s > 0 ? 0.03 : 0)) * M, s).translate(x, y, z + (s > 0 ? 0.007 : 0) * M));
    a(FACE[k], pleats(0.066 * M, 12, 0.018 * M).translate(x, y, z + 0.014 * M));
    a(k === 'white' ? 'paint_yellow' : 'linen', new THREE.CylinderGeometry(0.031 * M, 0.031 * M, 0.008 * M, 16).rotateX(Math.PI / 2).translate(x, y, z + 0.033 * M));
  });
}
export const boardWidth = (n: number): number => (n * EACH_M + END_M) * M;

interface Patch { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }
const TURN = { back: 0, left: Math.PI / 2, right: -Math.PI / 2, front: Math.PI } as const;
const NOT_IN_ROOM: ReadonlySet<string> = new Set(['roof', 'rafters', 'foundation', 'stakes', 'loft', 'cutwalls', 'frame', 'deck']);

const side = (ax: number, az: number, bx: number, bz: number, px: number, pz: number) => (bx - ax) * (pz - az) - (bz - az) * (px - ax);
/** Where the board can hang: in the room with the family's table if that has a clear wall, the nearest place to it, or null. Exported for the test. */
export function ribbonSpot(c: FurnishCtx, w: number, top: number): { wall: keyof typeof TURN; x: number; z: number; rot: number } | null {
  const y1 = c.y0 + top * M, y0 = y1 - HANG_M * M;
  if (y1 > c.yE - 0.05 * M) return null;
  // what is drawn at that height (the shell's own walls lie outside the patch, which starts at the wall's inner face)
  const solid: THREE.Box3[] = [];
  for (const [k, list] of c.parts.map) {
    if (NOT_IN_ROOM.has(k.split('|')[0]) || k.endsWith('_glow')) continue;
    for (const g of list) { g.computeBoundingBox(); const b = g.boundingBox!; if (b.max.y > y0 && b.min.y < y1) solid.push(b); }
  }
  const { ox, oz } = c.parts, hit = (p: Patch) => solid.some(b => b.max.x - ox > p.x0 && b.min.x - ox < p.x1 && b.max.z - oz > p.z0 && b.min.z - oz < p.z1 && b.max.y > p.y0 && b.min.y < p.y1);
  const half = (o: WallOpening) => (o.w ?? (o.kind === 'bay' ? 0.5 : o.kind === 'window' ? WIN.w : 0.16)) / 2 + 0.05 * M, overWindow = (o: WallOpening) => c.y0 + (o.sill ?? WIN.sill) + (o.h ?? WIN.h) + 0.06 * M < y0, e = 0.004, out = CLEAR_M * M;
  const tb = c.parts.tableAt ?? { x: 0, z: 0 };
  let best: { wall: keyof typeof TURN; x: number; z: number; rot: number; off: number } | null = null;
  for (const wall of ['back', 'left', 'right', 'front'] as const) {
    const alongX = wall === 'back' || wall === 'front', lo = (alongX ? c.left : c.back) + w / 2 + 0.06 * M, hi = (alongX ? c.right : c.front) - w / 2 - 0.06 * M;
    for (let a = lo; a <= hi; a += 0.02) {
      if ((c.spec[wall] ?? []).some(o => Math.abs(o.at - a) < half(o) + w / 2 && !(o.kind === 'window' && overWindow(o)))) continue;
      const p: Patch = alongX ? { x0: a - w / 2, x1: a + w / 2, y0, y1, z0: wall === 'back' ? c.back + e : c.front - out, z1: wall === 'back' ? c.back + out : c.front - e }
        : { x0: wall === 'left' ? c.left + e : c.right - out, x1: wall === 'left' ? c.left + out : c.right - e, y0, y1, z0: a - w / 2, z1: a + w / 2 };
      if (hit(p)) continue;
      const x = (p.x0 + p.x1) / 2, z = (p.z0 + p.z1) / 2;
      const apart = c.parts.partLines.some(([ax, az, bx, bz]) => side(ax, az, bx, bz, x, z) * side(ax, az, bx, bz, tb.x, tb.z) < 0 && side(x, z, tb.x, tb.z, ax, az) * side(x, z, tb.x, tb.z, bx, bz) < 0);
      const off = Math.hypot(x - tb.x, z - tb.z) + (apart ? 100 : 0);
      if (!best || off < best.off) best = { wall, off, rot: TURN[wall], x: alongX ? a : wall === 'left' ? c.left + 0.002 : c.right - 0.002, z: alongX ? (wall === 'back' ? c.back + 0.002 : c.front - 0.002) : a };
    }
  }
  return best;
}

/** Hang the ribbons: all of them on the longest board that fits, else fewer, best first. */
export function dressRibbons(c: FurnishCtx, looks: readonly RibbonLook[]): void {
  for (let n = looks.length; n > 0; n = n > 4 ? 4 : n > 2 ? 2 : n > 1 ? 1 : 0) {
    for (const top of TOPS_M) {
      const at = ribbonSpot(c, boardWidth(n), top);
      if (!at) continue;
      c.parts.ribbonAt = { x: at.x + c.parts.ox, y: c.y0 + (top - 0.12) * M, z: at.z + c.parts.oz, rot: at.rot };
      piece(c.parts.sink, 'decor', { x: at.x, z: at.z, rot: at.rot, y: c.y0 + (top - HANG_M) * M }, a => ribbonBoard(a, looks.slice(0, n)), false);
      return;
    }
  }
}
