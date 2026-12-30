/**
 * The cutscene's camera operator (the user: "ground-level/follow shots of the
 * party reacting … cutting between wall, house and raiders"). Pure: it sees where
 * everyone is and what just happened and picks a shot. The frame loop eases to it.
 *
 * Scale: 1 unit = 6 m, a person is 0.28 tall, so a shoulder-height shot is ~0.24
 * and the tower is 0.9. Cuts are hard; inside a shot the camera drifts slowly.
 */
import type { BattleEvent } from '../../sim/battleTypes';
import { mulberry32 } from '../../sim/rng';
import type { Box } from './cameraObstacles';
import type { Named, Seen } from '../../sim/captionShows';
import { ribGapAll, RIB_EYE, RIB_VIEW, RIB_LOOK, type Shell } from './domeStruts';

export type { Box } from './cameraObstacles';
export interface Actor { id: string; side: 'home' | 'raider'; post?: string; x: number; y: number; z: number; dead: boolean; gone: boolean }
export interface V3 { x: number; y: number; z: number }
export type ShotKind = 'establish' | 'wide' | 'wall' | 'house' | 'raiders' | 'close' | 'gate' | 'vigil' | 'strike' | 'fire' | 'shoulder';
export interface Shot { /** Two people talking, both in the frame: it stays while they talk. */ talk?: boolean; /** The crew walking off after the fight: held and followed as long as they go. */ retreat?: boolean; /** Points the picture must show unblocked (a heavy weapon's impact on the shell): a shot where one is out of frame or behind a wall or the plant yard is no shot. */ mustSee?: V3[]; /** A beat holds the shot until this time (the death scene's cuts are not cut away from by the next wound). */ pinUntil?: number; kind: ShotKind; subject?: string; eye: V3; look: V3; fov: number; since: number; hold: number; drift: V3; /** Who the shot is about (ids), and how many of them must be in frame. */ subjects?: string[]; need?: number; /** The fewest pixels tall (on a 720-line picture) the subjects must stand in the picture; unset = any. */ minPx?: number; /** The unit the operator pans after (the look eases to it as it moves). */ track?: string; /** The picture is about one man (the envoy under the white flag): no bush may stand anywhere on the line from the lens to him (ground cover normally only counts right beside the subject). */ clearBrush?: boolean; /** The lens walks with the tracked one (a captive led off): it never falls further than `d` units behind, `h` above the ground. */ follow?: { d: number; h: number } }

const MIN_HOLD = 3.2;
/** How long a spoken line stays worth a cut to the one who says it (battle seconds). */
const SAID = 3.4;
/** The vigil's subject while a grave is open: the pit itself (see `Director._grave`). */
export const GRAVE_SUBJECT = '@grave';
/** The questioning's lens must lie within this cosine of the line from the prisoner to his questioner (0.5 = within 60 degrees: a 3/4 front shot). */
const FRONT_COS = 0.5;
/** A figure other than the shot's subjects within this radius of the first ACTOR_LENS of the view axis fills the picture. */
const ACTOR_LENS = 0.7, ACTOR_LENS_R = 0.28;
const ORDER: ShotKind[] = ['wall', 'raiders', 'house', 'wide', 'gate', 'raiders'];
/** A fight at a dome nothing can breach: the picture is the crew at the shell, never the family's yard or the house. */
export const SEALED_ORDER: ShotKind[] = ['raiders', 'wide', 'gate', 'raiders'];
/** The lead-in is only 3-9 s of playback: a wide pose, the crew from the side, a low shot out through the gate from the defenders' side (the caption is about the raiders, so never a defender's close-up), each held a few seconds and never twice running. */
const LEAD_ORDER: ShotKind[] = ['wide', 'raiders', 'gate'];
/** The white-flag scene: the man at the gate and the crew behind him first, the family at the wall in between (never the empty yard of a wide). */
const ENVOY_ORDER: ShotKind[] = ['raiders', 'wall', 'raiders', 'gate'];
/** The shortest a scheduled shot is held in the lead-in (s). */
const LEAD_HOLD = 3.1;
const EYE_MIN = 0.12;
const POSE_SPAN = 12;
/** An establishing shot (the card between scenes) drifts for longer: the picture is never still while the player reads. */
const spanOf = (s: Pick<Shot, 'kind'>): number => (s.kind === 'establish' ? 30 : POSE_SPAN);
/** A standing figure's height in world units, and the picture height the pixel rule is measured on. */
const FIG_H = 0.28, VIEW_H = 720;

/** The least distance (world units, 1 = 6 m) from the camera to what a shot is about, by shot type. */
export const STANDOFF: Record<ShotKind, number> = { establish: 3, wide: 3, wall: 0.9, house: 2, raiders: 1.6, close: 0.8, gate: 1.2, vigil: 0.6, strike: 1.0, fire: 1.5, shoulder: 0.4 };
/** The farthest a subject may be before it is a speck. */
export const REACH = 30;
/** The camera stays this far from every wall and roof (the near plane is 0.02, so nothing clips). */
export const CLEAR = 0.3;
/** How far along the view axis nothing solid may sit (a frame filled with shingles). */
export const VIEW_CLEAR = 1.0;
const CHEST = 0.17;
/** The picture area left by the letterbox, as a fraction of the frame's half-extent (vertical, horizontal tangent scale). */
const FRAME = { aspect: 1.78, v: 0.66, h: 0.8 };

const sub = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const len2 = (a: { x: number; z: number }) => Math.hypot(a.x, a.z) || 1;
const centroid = (xs: Actor[]): V3 => xs.length ? { x: xs.reduce((a, u) => a + u.x, 0) / xs.length, y: xs.reduce((a, u) => a + u.y, 0) / xs.length, z: xs.reduce((a, u) => a + u.z, 0) / xs.length } : { x: 0, y: 0, z: 0 };
type Ground = (x: number, z: number) => number;

/** Distance from a point to a box on the ground plane (0 inside). */
const flatDist = (x: number, z: number, b: Box): number => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1));

/** The point where an actor's chest is. */
export const chestOf = (a: Actor, ground: Ground): V3 => ({ x: a.x, y: ground(a.x, a.z) + a.y + CHEST, z: a.z });

/** Is a point (world y) within `m` of a box (the box stands `h` tall from the ground under the point)? */
export function nearBox(p: V3, b: Box, ground: Ground, m: number): boolean {
  if (b.kind === 'brush') return false;   // (ground cover only hides a figure; a camera may stand among it: see `blockedBetween`)
  const dx = Math.max(b.x0 - p.x, 0, p.x - b.x1), dz = Math.max(b.z0 - p.z, 0, p.z - b.z1);
  if (dx >= m || dz >= m || (dx > 0 && dz > 0 && Math.hypot(dx, dz) >= m)) return false;   // (`flatDist`, the root only at a corner)
  const up = p.y - ground(p.x, p.z);
  return up < b.h + m && up > (b.y0 ?? 0) - m;
}

/** Is a view point (x, z at height y) inside a box, with `m` of margin on the plan? */
const insideBox = (p: V3, b: Box, ground: Ground, m = 0): boolean => b.kind !== 'brush' && insideAny(p, b, ground, m);
/** (Asked for every step of every sight line against every box, two thirds of what a cut costs: the plain gaps first, the root only at a corner. `m` is 0 or more.) */
const insideAny = (p: V3, b: Box, ground: Ground, m = 0): boolean => {
  const x = p.x, z = p.z;
  if (b.x0 - x > m || x - b.x1 > m || b.z0 - z > m || z - b.z1 > m) return false;
  if (m > 0 && flatDist(x, z, b) > m) return false;
  const up = p.y - ground(x, z);
  return up < b.h && up >= (b.y0 ?? 0);
};

/** How far right of the middle a point stands in the picture, as a share of the half width (-1 the left edge, 1 the right). */
export function sideOf(eye: V3, look: V3, fov: number, p: V3): number {
  const f = norm3(sub(look, eye)), r = norm3({ x: -f.z, y: 0, z: f.x }), v = sub(p, eye);
  return (v.x * r.x + v.z * r.z) / (Math.max(0.05, v.x * f.x + v.y * f.y + v.z * f.z) * Math.tan(fov * Math.PI / 360) * FRAME.aspect);
}
/** Is `p` inside the picture of a camera at `eye` looking at `look`? Returns the depth too. */
export function inFrame(eye: V3, look: V3, fov: number, p: V3): boolean {
  const f = norm3(sub(look, eye));
  const r = norm3({ x: f.z, y: 0, z: -f.x });          // right = f x up, flattened
  const u = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
  const v = sub(p, eye);
  const z = v.x * f.x + v.y * f.y + v.z * f.z;
  if (z < 0.25) return false;
  const th = Math.tan(fov * Math.PI / 360);
  const x = (v.x * r.x + v.y * r.y + v.z * r.z), y = (v.x * u.x + v.y * u.y + v.z * u.z);
  return Math.abs(x) / z <= th * FRAME.aspect * FRAME.h && Math.abs(y) / z <= th * FRAME.v;
}
/**
 * Does `p` sit in the outer band of the picture (about the outer third each side, a little past the edge too)? The questioning's second questioner is
 * either well inside the frame or out of it: a figure cut by the edge, half in the shadow of the lens, reads as a dark blob.
 */
export function edgeOfFrame(eye: V3, look: V3, fov: number, p: V3): boolean {
  const f = norm3(sub(look, eye)), r = norm3({ x: f.z, y: 0, z: -f.x }), v = sub(p, eye);
  const z = v.x * f.x + v.y * f.y + v.z * f.z;
  if (z < 0.25) return false;
  const nx = Math.abs(v.x * r.x + v.y * r.y + v.z * r.z) / (z * Math.tan(fov * Math.PI / 360) * FRAME.aspect);
  return nx > 0.55 && nx < 1.2;
}
function norm3(a: V3): V3 { const l = Math.hypot(a.x, a.y, a.z) || 1; return { x: a.x / l, y: a.y / l, z: a.z / l }; }


/** A near surface may not cover more than this share of the picture (a roof skimmed from just above, a wall the camera is pressed against). */
export const MAX_SURFACE_COVER = 0.35;
/** "Near": within this many units (about 9 m) of the eye. */
const SURFACE_NEAR = 1.5;

/**
 * The share of the picture covered by one solid close to the camera: a grid of rays across the picture (9 x 5), each marched to SURFACE_NEAR, counted when it
 * ends inside a building, wall or tree box (the ground does not count: every overview looks down at it). A roof plane filling the view, or a wall plane
 * over half of it, reads near 0.5 to 1; an ordinary shot reads 0 to 0.1. Pure; the harness and the director use the same number.
 */
export function surfaceCover(eye: V3, look: V3, fov: number, boxes: readonly Box[], ground: Ground): number {
  const near = boxes.filter(b => b.kind !== 'brush' && flatDist(eye.x, eye.z, b) < SURFACE_NEAR + 0.2);
  if (!near.length) return 0;
  const f = norm3(sub(look, eye)), r = norm3({ x: f.z, y: 0, z: -f.x });
  const u = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
  const th = Math.tan(fov * Math.PI / 360);
  let hit = 0, total = 0;
  for (let ix = -4; ix <= 4; ix++) for (let iy = -2; iy <= 2; iy++) {
    total++;
    const a = ix / 4 * th * FRAME.aspect * FRAME.h, c = iy / 2 * th * FRAME.v;
    const d = norm3({ x: f.x + r.x * a + u.x * c, y: f.y + r.y * a + u.y * c, z: f.z + r.z * a + u.z * c });
    for (let k = 0.06; k <= SURFACE_NEAR; k += 0.06) {
      const q = { x: eye.x + d.x * k, y: eye.y + d.y * k, z: eye.z + d.z * k };
      if (near.some(b => insideAny(q, b, ground, b.kind === 'building' ? 0.1 : 0))) { hit++; break; }
    }
  }
  return hit / total;
}

/** A bush or hedge this close to the lens (units, about 7 m) hides the picture behind it. */
export const BRUSH_NEAR = 1.2;
export const MAX_BRUSH_COVER = 0.2;
export const NIGHT_BRUSH_COVER = 0.5;
/**
 * The share of the picture ground cover (a bush, a hedge) fills within BRUSH_NEAR of the eye: the same 9 x 5 rays as `surfaceCover`, counting brush only.
 * A leaf wall across the frame is a bad shot even when it is nowhere near the subject. Pure.
 */
export function brushCover(eye: V3, look: V3, fov: number, boxes: readonly Box[], ground: Ground): number {
  const near = boxes.filter(b => b.kind === 'brush' && flatDist(eye.x, eye.z, b) < BRUSH_NEAR + 0.2);
  if (!near.length) return 0;
  const f = norm3(sub(look, eye)), r = norm3({ x: f.z, y: 0, z: -f.x });
  const u = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
  const th = Math.tan(fov * Math.PI / 360);
  let hit = 0, total = 0;
  for (let ix = -4; ix <= 4; ix++) for (let iy = -2; iy <= 2; iy++) {
    total++;
    const a = ix / 4 * th * FRAME.aspect * FRAME.h, c = iy / 2 * th * FRAME.v;
    const d = norm3({ x: f.x + r.x * a + u.x * c, y: f.y + r.y * a + u.y * c, z: f.z + r.z * a + u.z * c });
    for (let k = 0.05; k <= BRUSH_NEAR; k += 0.05) {
      const q = { x: eye.x + d.x * k, y: eye.y + d.y * k, z: eye.z + d.z * k };
      if (near.some(b => insideAny(q, b, ground, 0))) { hit++; break; }
    }
  }
  return hit / total;
}

/** A house or wall within this many units (about 18 m) of the eye may not cover more than MAX_WALL_COVER of the picture: a gable wall filling a third of the frame is a bad frame even when the camera is not touching it. */
export const WALL_REACH = 3;
export const MAX_WALL_COVER = 0.25;

/**
 * The share of the picture a building or wall covers within WALL_REACH of the eye (the same 9 x 5 rays as `surfaceCover`, marched further and counting only
 * buildings only: a tree crown or a bush is not a flat grey slab, and a fence is thin enough for `surfaceCover` to deal with). Pure.
 */
export function wallCover(eye: V3, look: V3, fov: number, boxes: readonly Box[], ground: Ground): number {
  const near = boxes.filter(b => b.kind === 'building' && flatDist(eye.x, eye.z, b) < WALL_REACH + 0.2);
  if (!near.length) return 0;
  const f = norm3(sub(look, eye)), r = norm3({ x: f.z, y: 0, z: -f.x });
  const u = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
  const th = Math.tan(fov * Math.PI / 360);
  let hit = 0, total = 0;
  for (let ix = -4; ix <= 4; ix++) for (let iy = -2; iy <= 2; iy++) {
    total++;
    const a = ix / 4 * th * FRAME.aspect * FRAME.h, c = iy / 2 * th * FRAME.v;
    const d = norm3({ x: f.x + r.x * a + u.x * c, y: f.y + r.y * a + u.y * c, z: f.z + r.z * a + u.z * c });
    for (let k = 0.25; k <= WALL_REACH; k += 0.25) {
      const q = { x: eye.x + d.x * k, y: eye.y + d.y * k, z: eye.z + d.z * k };
      if (near.some(b => insideAny(q, b, ground, 0))) { hit++; break; }
    }
  }
  return hit / total;
}

/**
 * The best of a few candidate eyes for a shot that looks at `look`: out of every obstacle by `margin`, and the one with the least surface in the way (a wall or
 * roof filling the picture is the worst frame there is). When none is clear of the obstacles, the least covered of all of them.
 */
export function bestEye(list: readonly V3[], look: V3, fov: number, boxes: readonly Box[], ground: Ground, margin: number): V3 {
  const scored = list.map(p => ({ p, clear: !boxes.some(b => nearBox(p, b, ground, margin)), cover: Math.max(surfaceCover(p, look, fov, boxes, ground), wallCover(p, look, fov, boxes, ground) * MAX_SURFACE_COVER / MAX_WALL_COVER) }));
  const pool = scored.some(c => c.clear) ? scored.filter(c => c.clear) : scored;
  const ok = pool.find(c => c.cover <= MAX_SURFACE_COVER);
  return (ok ?? pool.reduce((a, c) => (c.cover < a.cover ? c : a))).p;
}

/** How close to the subject (units) a bush on the ray counts as hiding it. */
const COVER_NEAR = 0.9;

/** Does something solid stand between the eye and the point? Boxes the point stands in or on (a tower, a wall walk) are skipped. */
export function blockedBetween(eye: V3, p: V3, boxes: readonly Box[], ground: Ground, rayBrush?: readonly Box[]): boolean {
  // (a subject standing on top of a box, on a tower or a wall walk, is not hidden by it; one in its footprint or beside a wall is)
  const up = p.y - ground(p.x, p.z);
  const own = boxes.filter(b => b.kind !== 'brush' && flatDist(p.x, p.z, b) <= 0.02 && up >= b.h - 0.4);
  const len = Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z) || 1;
  let under = 0;
  const buried = up < -0.05;   // (a figure below the surface, as a staged test can have, is not hidden by it)
  const N = 28;
  for (let i = 1; i < N; i++) {
    const t = i / N;
    // the last stretch beside the subject is not tested: a figure at a wall is seen against it, not through it
    const tail = (1 - t) * len < 0.35;
    const q = { x: eye.x + (p.x - eye.x) * t, y: eye.y + (p.y - eye.y) * t, z: eye.z + (p.z - eye.z) * t };
    // ground cover hides a figure only when it stands right in front of it, down to the figure's feet (the renderer moves a crew out of the brush; a bush far down the ray is not in the way)
    if ((1 - t) * len < COVER_NEAR) for (const b of boxes) if (b.kind === 'brush' && insideAny(q, b, ground, 0.04)) return true;
    // a clear line asked for (the envoy): any bush on the ray that reaches the ray's height hides him, however far from him it stands
    // (a bush he stands in hides him from a low lens as much as one in front: the crown overhangs his torso; only a lens above the crown sees him)
    if (rayBrush) for (const b of rayBrush) if (insideAny(q, b, ground, 0.04)) return true;
    if (tail) continue;
    // (a rise of the ground between the eye and the subject hides it too)
    // (a hill, not a lip: two samples in a row below the surface; a podium's edge or a kerb a hand high does not hide a chest)
    if (!buried && q.y < ground(q.x, q.z) - 0.03) { if (++under >= 2) return true; } else under = 0;
    // a hand's breadth and a half of margin: eaves, foundation courses, posts and rails stand proud of the box
    for (const b of boxes) if (b.kind !== 'brush' && insideAny(q, b, ground, 0.2) && !own.includes(b)) return true;
  }
  return false;
}

/** How tall (px, on a 720-line picture) a standing figure at `c` (its chest) looks from `eye` with a vertical field of view `fov`. */
export function figurePx(eye: V3, c: V3, fov: number, viewH = VIEW_H): number {
  const d = Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z) || 1e-3;
  return FIG_H * viewH / (2 * d * Math.tan(fov * Math.PI / 360));
}

/** The boxes that can matter to a camera at `eyes` and subjects at `pts` (a box well away from all of them cannot be touched by any ray the checks cast). */
function localBoxes(boxes: readonly Box[], pts: readonly V3[], pad: number): Box[] {
  if (boxes.length < 24) return boxes as Box[];
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  return boxes.filter(b => b.x1 >= x0 - pad && b.x0 <= x1 + pad && b.z1 >= z0 - pad && b.z0 <= z1 + pad);
}

const LENS_COLS = Array.from({ length: 15 }, (_, i) => -0.95 + i * (1.9 / 14));
const LENS_ROWS = [-0.7, 0, 0.7];
/** A tree this close to the lens (units) is a trunk across the picture. */
const LENS_NEAR = 2.5;
/** Rays through the picture that may end on a tree or a hillside within LENS_FAR before the frame counts as filled by it. */
const LENS_FAR = 5;
const LENS_FILL = 0.34;

/**
 * What stands in the lens: a tree trunk or crown within 2.5 units, or trees and a rising hillside (more than 1.5 m above the ground
 * the camera stands on) within 5 units across a third of the picture. Casts a grid of rays through the picture; `trees` are the tree
 * boxes near the camera. Returns a message, or null.
 */
export function lensProblem(eye: V3, look: V3, fov: number, trees: readonly Box[], ground: Ground): string | null {
  const f = norm3(sub(look, eye));
  const r = norm3({ x: f.z, y: 0, z: -f.x });
  const u = { x: f.y * r.z - f.z * r.y, y: f.z * r.x - f.x * r.z, z: f.x * r.y - f.y * r.x };    // f x r: up
  const th = Math.tan(fov * Math.PI / 360), g0 = ground(eye.x, eye.z);
  let hit = 0, n = 0;
  for (const cx of LENS_COLS) for (const cy of LENS_ROWS) {
    n++;
    const dir = norm3({ x: f.x + r.x * cx * th * FRAME.aspect * FRAME.h + u.x * cy * th * FRAME.v, y: f.y + r.y * cx * th * FRAME.aspect * FRAME.h + u.y * cy * th * FRAME.v, z: f.z + r.z * cx * th * FRAME.aspect * FRAME.h + u.z * cy * th * FRAME.v });
    for (let t = 0.3; t <= LENS_FAR; t += 0.25) {
      const q = { x: eye.x + dir.x * t, y: eye.y + dir.y * t, z: eye.z + dir.z * t };
      const g = ground(q.x, q.z);
      if (t <= LENS_NEAR && trees.some(b => insideBox(q, b, ground, 0.1))) return 'a tree stands in the lens';
      if ((q.y < g && g - g0 > 0.25) || trees.some(b => insideBox(q, b, ground, 0))) { hit++; break; }
    }
  }
  return hit / n >= LENS_FILL ? 'trees or a hillside fill the picture' : null;
}

/** A tree this near the lens line (units, sideways) and within `TRUNK_DEPTH` ahead of the eye is a trunk in the foreground. */
const TRUNK_SIDE = 2;
const TRUNK_DEPTH = 12;

/**
 * True when a tree stands ahead of the eye in the picture's foreground: within `TRUNK_DEPTH` units, inside the middle of the lens cone (or within
 * a few units of the lens line), and tall enough to reach the lower part of the frame (an eye looking down over a row of firs sees their crowns
 * fill the bottom third: the night "At the gate" shot). Pure; the establishing search prefers eyes where this is false.
 */
export function trunkInLine(eye: V3, look: V3, trees: readonly Box[], ground: Ground, fov = 56): boolean {
  const dx = look.x - eye.x, dz = look.z - eye.z, dl = Math.hypot(dx, dz);
  if (dl < 1e-6) return false;
  const fx = dx / dl, fz = dz / dl, slope = (look.y - eye.y) / dl, th = Math.tan(fov * Math.PI / 360);
  for (const b of trees) {
    if (b.kind !== 'tree') continue;
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, hw = Math.max(b.x1 - b.x0, b.z1 - b.z0) / 2;
    const rx = cx - eye.x, rz = cz - eye.z, dep = rx * fx + rz * fz;
    if (dep < 0.3 || dep > TRUNK_DEPTH) continue;
    if (Math.abs(rx * fz - rz * fx) > Math.max(TRUNK_SIDE, dep * th * FRAME.aspect * 0.7) + hw) continue;
    const top = ground(cx, cz) + b.h, lowEdge = eye.y + slope * dep - dep * th * 0.8;
    if (top > lowEdge) return true;
  }
  return false;
}

export interface ShotCtx { boxes: readonly Box[]; /** Every solid that can hide a figure, trunks included: set when `boxes` leaves the trees out (a forest lot's last-resort passes), so a trunk-only frame never passes for a shot of the action. Defaults to `boxes`. */ solid?: readonly Box[]; /** The frame ribs of the domes standing: the eye keeps off them and the line of sight does not run along one. */ shells?: readonly Shell[]; ground: Ground; /** A shot already running is being re-checked: the wall rule (a choice made at the cut) is left out. */ live?: boolean; /** Everyone alive, by id. */ actors: ReadonlyMap<string, Actor>; /** By night, the ground cover left out of `boxes`: only a bush that fills the lens (over `NIGHT_BRUSH_COVER`) still spoils the shot. */ brush?: readonly Box[]; /** All the ground cover, for the shots that need a clear line along the whole ray (`Shot.clearBrush`). */ rayBrush?: readonly Box[] }

/** The pose of a shot `t` seconds in. */
const poseOf = (s: Shot, t: number): { eye: V3; look: V3 } => {
  const k = Math.min(t, spanOf(s));
  return { eye: { x: s.eye.x + s.drift.x * k, y: s.eye.y, z: s.eye.z + s.drift.z * k }, look: { x: s.look.x + s.drift.x * k * 0.5, y: s.look.y, z: s.look.z + s.drift.z * k * 0.5 } };
};

/**
 * Everything wrong with a shot, or an empty list: the camera inside or hugging a building or wall (at the cut, mid-hold and
 * at the end of the drift), a solid within a metre dead ahead, the subjects too close or too far, out of the picture,
 * or behind a roof. Pure; the director only cuts to a shot that passes, and the tests run it over thousands.
 */
export function shotProblems(s: Shot, ctx: ShotCtx): string[] {
  const out: string[] = [];
  // (only the boxes near the camera and its subjects can matter: a forest of tree boxes costs nothing at the far end of the yard)
  const subs0 = (s.subjects ?? []).map(id => ctx.actors.get(id)).filter((a): a is Actor => !!a && !a.dead && !a.gone);
  const span = Math.min(s.hold, spanOf(s));
  const keyPts: V3[] = [poseOf(s, 0).eye, poseOf(s, span).eye, ...subs0.map(a => chestOf(a, ctx.ground))];
  const boxes = localBoxes(ctx.boxes, keyPts, LENS_FAR + 1);
  ctx = { ...ctx, boxes, solid: ctx.solid ? localBoxes(ctx.solid, keyPts, LENS_FAR + 1) : undefined, rayBrush: s.clearBrush && ctx.rayBrush ? localBoxes(ctx.rayBrush, keyPts, LENS_FAR + 1) : undefined };
  const hold = Math.min(s.hold, spanOf(s));
  for (const t of [0, hold / 2, hold]) {
    const { eye, look } = poseOf(s, t);
    if (![eye.x, eye.y, eye.z, look.x, look.y, look.z].every(Number.isFinite)) { out.push('not finite'); break; }
    if (eye.y - ctx.ground(eye.x, eye.z) < EYE_MIN - 1e-6) out.push(`eye on the ground at t=${t.toFixed(1)}`);
    for (const b of ctx.boxes) if (nearBox(eye, b, ctx.ground, CLEAR)) { out.push(`eye ${insideBox(eye, b, ctx.ground) ? 'inside' : 'against'} a ${b.kind} at t=${t.toFixed(1)}`); break; }
    if (ctx.shells?.length) {
      if (ribGapAll(eye, ctx.shells, ctx.ground, RIB_EYE) < RIB_EYE) out.push(`eye against a frame strut at t=${t.toFixed(1)}`);
      else {
        const rf = norm3(sub(look, eye)), rd = Math.hypot(look.x - eye.x, look.y - eye.y, look.z - eye.z);
        for (const d of [0.1, 0.2, 0.35, 0.55, 0.8]) {
          const dd = Math.min(d * RIB_LOOK / 0.8, rd * 0.9), q = { x: eye.x + rf.x * dd, y: eye.y + rf.y * dd, z: eye.z + rf.z * dd };
          if (ribGapAll(q, ctx.shells, ctx.ground, RIB_VIEW) < RIB_VIEW) { out.push(`a frame strut fills the view at t=${t.toFixed(1)}`); break; }
        }
      }
    }
    // another figure in the lens: a body a step from the eye fills the picture with a dark slab (the subjects are meant to be there, a step further)
    // (the lens is a cone, not only its axis: a figure at the edge of the picture a step from the eye is a dark blob in the corner)
    { const fl = norm3(sub(look, eye)), L = ACTOR_LENS, th = Math.tan(s.fov * Math.PI / 360);
      for (const a of ctx.actors.values()) {
        if (a.dead || a.gone || (s.subjects ?? []).includes(a.id)) continue;
        const rx = a.x - eye.x, rz = a.z - eye.z, dep = rx * fl.x + rz * fl.z, u = Math.max(0, Math.min(L, dep)), dx = rx - fl.x * u, dz = rz - fl.z * u;
        if (dep > L * 1.15) continue;
        if (Math.hypot(dx, dz) < Math.max(ACTOR_LENS_R, u * th + 0.06)) { out.push(`a figure stands in the lens at t=${t.toFixed(1)}`); break; }
      } }
    if (PITCH_KINDS.has(s.kind) && lookPitch(eye, look) > (s.kind === 'vigil' ? MAX_VIGIL_PITCH : MAX_PITCH)) out.push(`the lens looks steeply down (${Math.round(lookPitch(eye, look))} deg) at t=${t.toFixed(1)}`);
    { const cov = surfaceCover(eye, look, s.fov, ctx.boxes, ctx.ground); if (cov > (TIGHT_KINDS.has(s.kind) ? MAX_TIGHT_SURFACE_COVER : MAX_SURFACE_COVER)) out.push(`a surface covers ${Math.round(cov * 100)}% of the picture at t=${t.toFixed(1)}`); }
    if (ctx.brush) { const nb = brushCover(eye, look, s.fov, ctx.brush, ctx.ground); if (nb > NIGHT_BRUSH_COVER) out.push(`a bush covers ${Math.round(nb * 100)}% of the picture at t=${t.toFixed(1)} (night)`); }
    { const bc = brushCover(eye, look, s.fov, ctx.boxes, ctx.ground); if (bc > MAX_BRUSH_COVER) out.push(`a bush covers ${Math.round(bc * 100)}% of the picture at t=${t.toFixed(1)}`); }
    if (t === 0 && !out.length && !ctx.live) { const wc = wallCover(eye, look, s.fov, ctx.boxes, ctx.ground); if (wc > MAX_WALL_COVER) out.push(`a wall covers ${Math.round(wc * 100)}% of the picture at t=${t.toFixed(1)}`); }
    // dead ahead: nothing solid within VIEW_CLEAR (or before the look target, whichever is nearer)
    const f = norm3(sub(look, eye)), dist = Math.hypot(look.x - eye.x, look.y - eye.y, look.z - eye.z);
    for (const d of [0.1, 0.25, 0.5, 0.75, 1]) {
      const dd = d * Math.min(VIEW_CLEAR, dist * 0.9);
      const q = { x: eye.x + f.x * dd, y: eye.y + f.y * dd, z: eye.z + f.z * dd };
      if (ctx.boxes.some(b => insideBox(q, b, ctx.ground, 0.08))) { out.push(`a solid fills the view at t=${t.toFixed(1)}`); break; }
    }
  }
  const subs = (s.subjects ?? []).map(id => ctx.actors.get(id)).filter((a): a is Actor => !!a && !a.dead && !a.gone);
  if ((s.subjects?.length ?? 0) > 0 && !subs.length) out.push('no subject left alive in the shot');
  if (subs.length) {
    const need = Math.max(1, Math.ceil((s.need ?? 1) * subs.length - 0.5));
    // at the cut and at the end of the drift (a subject at the edge of the picture would slide out of it a second later and force a cut)
    for (const t of span > 0 ? [0, span] : [0]) {
      const { eye, look } = poseOf(s, t);
      let seen = 0, big = 0;
      for (const a of subs) {
        const c = chestOf(a, ctx.ground), d = Math.hypot(a.x - eye.x, a.z - eye.z);
        if (d < STANDOFF[s.kind] - 1e-6) out.push(`${s.kind} too close to ${a.id} (${d.toFixed(2)})`);
        if (d > REACH) continue;
        if (inFrame(eye, look, s.fov, c) && !blockedBetween(eye, c, ctx.solid ?? ctx.boxes, ctx.ground, ctx.rayBrush)) { seen++; if (!s.minPx || figurePx(eye, c, s.fov) >= s.minPx) big++; }
      }
      if (seen < need) out.push(`only ${seen} of ${subs.length} subjects in frame (need ${need})`);
      else if (big < need) out.push(`only ${big} of ${subs.length} subjects at least ${Math.round(s.minPx ?? 0)} px tall (need ${need})`);
      if (out.length) break;
    }
  }
  // a shot with no named subject (a wide, a house or yard shot) is still about the action: the nearest live figure must be in the lens with no trunk, wall or rise between
  // (playthru82: the assault scene showed only tree trunks and a slope; `solid` keeps the trunks counting when the tree boxes were left out of `boxes`)
  if (!out.length && !(s.subjects?.length) && s.kind !== 'establish' && s.kind !== 'fire' && s.kind !== 'strike' && ctx.actors.size > 0) {
    for (const t of span > 0 ? [0, span] : [0]) {
      const { eye, look } = poseOf(s, t);
      let near: Actor | null = null, nd = Infinity;
      for (const a of ctx.actors.values()) { if (a.dead || a.gone) continue; const d = Math.hypot(a.x - eye.x, a.z - eye.z); if (d < nd) { nd = d; near = a; } }
      if (!near || nd > REACH) continue;
      const c = chestOf(near, ctx.ground);
      if (!inFrame(eye, look, s.fov, c) || blockedBetween(eye, c, ctx.solid ?? ctx.boxes, ctx.ground)) { out.push(`the nearest figure is ${inFrame(eye, look, s.fov, c) ? 'hidden' : 'out of the picture'} at t=${t.toFixed(1)}`); break; }
    }
  }
  // a point the picture is about (the burst on the shell) must be in it, with no wall, building or yard between it and the lens
  if (!out.length && s.mustSee?.length) {
    for (const t of span > 0 ? [0, span] : [0]) {
      const { eye, look } = poseOf(s, t);
      const bad = s.mustSee.find(p => !inFrame(eye, look, s.fov, p) || blockedBetween(eye, p, ctx.boxes, ctx.ground));
      if (bad) { out.push(`the mark is ${inFrame(eye, look, s.fov, bad) ? 'hidden' : 'out of the picture'} at t=${t.toFixed(1)}`); break; }
    }
  }
  // the lens: no tree trunk across it, no hillside or wall of trees filling it (last: the dearest check)
  if (!out.length) {
    const trees = boxes.filter(b => b.kind === 'tree');
    for (const t of [0, span / 2, span]) {
      const { eye, look } = poseOf(s, t);
      const lp = lensProblem(eye, look, s.fov, trees, ctx.ground);
      if (lp) { out.push(`${lp} at t=${t.toFixed(1)}`); break; }
    }
  }
  return out;
}

export interface PoseAudit {
  /** The kind of solid the eye is inside (never expected), or null. */
  inside: string | null;
  /** Plan distance from the eye to the nearest wall or roof it is low enough to meet. */
  nearest: number;
  /** Eye height above the ground. */
  aboveGround: number;
  /** How far ahead along the view axis the first solid stands (99 = clear to 8 units). */
  ahead: number;
  /** Live actors, those inside the picture, and those inside it with nothing solid in the way. */
  live: number; inPicture: number; visible: number;
  /** The tallest visible raider in the picture, in pixels on a 720-line picture (0 = none). */
  raiderPx: number;
  /** The share of the picture covered by one near solid (a roof or a wall the camera is up against): over MAX_SURFACE_COVER is a bad frame. */
  cover: number;
  /** The share of the picture a building or wall covers within WALL_REACH (over MAX_WALL_COVER is a bad frame). */
  wall: number;
}

/** A measurement of a camera pose against the world, independent of how the shot was chosen (the tests and the screenshot harness use it). */
export function auditPose(eye: V3, look: V3, fov: number, boxes: readonly Box[], actors: readonly Actor[], ground: Ground, viewH = VIEW_H): PoseAudit {
  let inside: string | null = null, nearest = 99;
  for (const b of boxes) {
    if (b.kind === 'brush') continue;   // (ground cover is not solid: a camera may stand in it)
    if (eye.y - ground(eye.x, eye.z) < b.h) nearest = Math.min(nearest, flatDist(eye.x, eye.z, b));
    if (insideBox(eye, b, ground)) inside = b.kind;
  }
  const f = norm3(sub(look, eye));
  let ahead = 99;
  for (let d = 0.05; d <= 8; d += 0.05) {
    const q = { x: eye.x + f.x * d, y: eye.y + f.y * d, z: eye.z + f.z * d };
    if (q.y - ground(q.x, q.z) < 0 || boxes.some(b => insideBox(q, b, ground))) { ahead = d; break; }
  }
  const live = actors.filter(a => !a.dead && !a.gone);
  let inPicture = 0, visible = 0, raiderPx = 0;
  for (const a of live) {
    const c = chestOf(a, ground);
    if (!inFrame(eye, look, fov, c)) continue;
    inPicture++;
    if (!blockedBetween(eye, c, boxes, ground)) { visible++; if (a.side === 'raider') raiderPx = Math.max(raiderPx, figurePx(eye, c, fov, viewH)); }
  }
  return { inside, nearest: Math.round(nearest * 100) / 100, aboveGround: Math.round((eye.y - ground(eye.x, eye.z)) * 100) / 100, ahead: Math.round(ahead * 100) / 100, live: live.length, inPicture, visible, raiderPx: Math.round(raiderPx), cover: Math.round(surfaceCover(eye, look, fov, boxes, ground) * 100) / 100, wall: Math.round(wallCover(eye, look, fov, boxes, ground) * 100) / 100 };
}

/** The fewest pixels tall (720-line picture) a figure is before the picture shows it at all. */
const SEEN_PX = 12;
/** What a frame shows of what a caption can name (sim/captionShows.ts): people large enough and not hidden, the crew's trucks, the fires they lit. Pure. */
export function seenIn(pose: { eye: V3; look: V3; fov: number }, actors: readonly Actor[], marks: { trucks: readonly { x: number; z: number }[]; fires: readonly { x: number; z: number }[]; near?: { gate: (x: number, z: number) => boolean; wall: (x: number, z: number) => boolean } }, boxes: readonly Box[], ground: Ground): Seen {
  const { eye, look, fov } = pose, solid = boxes.filter(b => b.kind !== 'brush');
  const clear = (p: V3): boolean => inFrame(eye, look, fov, p) && !blockedBetween(eye, p, solid, ground);
  // (far figures are drawn larger: BattleRenderer)
  const shown = (side: Actor['side']): Actor[] => actors.filter(a => { if (a.side !== side || a.gone || (a.dead && side === 'raider')) return false; const c = chestOf(a, ground), d = Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z); return figurePx(eye, c, fov) * Math.min(2.4, Math.max(1, d / 16)) >= SEEN_PX && clear(c); });
  const place = (l: readonly { x: number; z: number }[], h: number): boolean => l.some(p => clear({ x: p.x, y: ground(p.x, p.z) + h, z: p.z }));
  const crew = shown('raider'), near = marks.near;
  return { crew: crew.length, family: shown('home').length, truck: place(marks.trucks, MARK_H), fire: place(marks.fires, MARK_H), ...(near ? { gate: crew.some(a => near.gate(a.x, a.z)), wall: crew.some(a => near.wall(a.x, a.z)) } : {}) };
}
/** Where a truck or a small fire is looked for: about hood height. */
const MARK_H = 0.22;

/**
 * People with the thing beside them that the words name (the truck they came in, the fire they lit): the mark and most of them in one frame, from the side of
 * `toward` when that is clear (they look that way), else from round about. `pan` turns the lens to its right by that share of the half width, so the group stands left of the
 * middle (the gate card covers the right of the picture while the player chooses). Null: no clean angle.
 */
export function markShot(time: number, hold: number, who: readonly Actor[], marks: readonly { x: number; z: number }[], toward: { x: number; z: number }, ctx: ShotCtx, o: { fov?: number; pan?: number; minPx?: number; reach?: number } = {}): Shot | null {
  const g = ctx.ground, fov = o.fov ?? 52, reach = o.reach ?? 6;
  const near = [...who].sort((a, b) => Math.min(...marks.map(m => Math.hypot(a.x - m.x, a.z - m.z))) - Math.min(...marks.map(m => Math.hypot(b.x - m.x, b.z - m.z)))).filter(a => marks.some(m => Math.hypot(a.x - m.x, a.z - m.z) < reach)).slice(0, 8);
  if (!marks.length && !who.length) return null;
  const crew = marks.length ? near : [...who].slice(0, 8);
  if (!crew.length && !(marks.length && !who.length)) return null;   // (nobody asked for: the place alone)
  const pts = [...crew, ...marks], cx = pts.reduce((a, p) => a + p.x, 0) / pts.length, cz = pts.reduce((a, p) => a + p.z, 0) / pts.length;
  const R = Math.max(0.6, ...pts.map(p => Math.hypot(p.x - cx, p.z - cz))), th = Math.tan(fov * Math.PI / 360) * FRAME.aspect, pan = o.pan ?? 0;
  const face = Math.atan2(toward.z - cz, toward.x - cx), must = marks.map(m => ({ x: m.x, y: g(m.x, m.z) + MARK_H, z: m.z }));
  // (with the group to one side it has the part of the picture from there to the edge)
  const base = R / (th * FRAME.h * (1 - pan)) + 0.6;
  for (const need of [0.8, 0.5]) for (const k of [1, 1.3, 0.8, 1.7, 2.3]) for (const h of [0.45, 0.8, 1.3, 2]) for (const a of [0.35, -0.35, 0, 0.75, -0.75, 1.2, -1.2, 1.7, -1.7, 2.3, -2.3, Math.PI]) {
    const d = Math.max(2, base * k), an = face + a, ex = cx + Math.cos(an) * d, ez = cz + Math.sin(an) * d, eye = { x: ex, y: g(ex, ez) + h, z: ez };
    // turned right by `pan`: the look point swings round the eye
    const t = Math.atan(pan * th), dx = cx - ex, dz = cz - ez, lx = ex + dx * Math.cos(t) - dz * Math.sin(t), lz = ez + dx * Math.sin(t) + dz * Math.cos(t);
    const s: Shot = { kind: crew.length ? 'raiders' : 'fire', since: time, hold, fov, eye, look: { x: lx, y: g(cx, cz) + 0.2, z: lz }, ...(crew.length ? { subject: crew[0].id, subjects: crew.map(q => q.id) } : {}), need, minPx: o.minPx, mustSee: must, drift: { x: 0, y: 0, z: 0 } };
    if (shotProblems(s, ctx).length) continue;
    if (pan && pts.some(p => sideOf(eye, s.look, fov, { x: p.x, y: g(p.x, p.z) + CHEST, z: p.z }) > 0.22)) continue;
    return s;
  }
  return null;
}

/** The talk frame (both sides of a gate in one picture): how far apart the two may stand, how long it holds, by how much each new line keeps it, the longest it stays, how tall they are at least (px), how long nobody has fired, the share of the frame a wall may fill, and how old the shot before it is. */
const TALK_REACH = 7, TALK_HOLD = 6, TALK_MORE = 3.6, TALK_MAX = 14, TALK_PX = 34, TALK_CALM = 12, TALK_WALL = 0.12, TALK_CUT = 1;
/** Somebody this near the lens and this far from the middle of the picture (a share of its half width) is a slab across a corner. */
const CORNER_NEAR = 1.7, CORNER_SIDE = 0.55;
export function crowdsCorner(eye: V3, look: V3, fov: number, p: V3): boolean {
  const f = norm3(sub(look, eye)), dep = (p.x - eye.x) * f.x + (p.y - eye.y) * f.y + (p.z - eye.z) * f.z;
  if (dep < 0.15 || dep > CORNER_NEAR) return false;
  const s = Math.abs(sideOf(eye, look, fov, p));
  return s > CORNER_SIDE && s < 1.25;
}

export class Director {
  shot: Shot | null = null;
  private readonly _r: () => number;
  private _cycle = 0;
  private _last = new Map<string, number>();
  private _boxes: readonly Box[] = [];
  private _shells: readonly Shell[] = [];
  private _lastCheck = -99;
  /** Somebody spoke while the last cut was still too fresh to leave: the lens goes to him as soon as it may, while the line is still on. */
  private _said: { who: string; until: number } | null = null;
  /** When the last shot was fired (the talk frame is for a gate where nobody is shooting). */
  private _shotAt = -99;
  /** The fight is over and the line held (or the crew was let go): what is left of it goes back the way it came. */
  private _over = false;
  /** The raiders on their way off now, and how far from the house each was on the last call. */
  private _away: Actor[] = [];
  private readonly _farOut = new Map<string, number>();
  /** The raiders with something on their backs (`loot` events). */
  private readonly _loaded = new Set<string>();
  /** The latest heavy-weapon strike on a dome's shell (sim/dome/heavyFire.ts): the next cut is to it. */
  private _strike: Extract<BattleEvent, { kind: 'heavy' }> | null = null;
  /** The arson being shown (its place): the camera cuts to the burning building a moment after it is lit. */
  private _fire: { x: number; z: number } | null = null;
  private _fireCut = false;
  /** The latest crew member seen at work on a dome's shell (sim/dome/domeBeats.ts probes): the next cut is to him while the work is on. */
  private _probe: { unit: string; t: number } | null = null;
  /** The fight is at a sealed dome (Battle.sealed): no house or wall shots of the family's side. */
  sealed = false;
  private _t = 0;
  private _g: Ground = () => 0;
  private _byId: ReadonlyMap<string, Actor> = new Map();
  private _with: string[] | undefined;
  /** The close shot now being cut is a grab: the captive and his captor in one frame. */
  private _pairClose = false;
  /** The close shot now being cut is the moment before a grab: over the captive toward the raider coming. */
  private _seize = false;
  /** The lead-in (the approach, time-lapsed): the camera shows the raiders coming, whatever the caption says is out there. */
  leadIn = false;
  /** The gate on the road (HomesteadWorld `gateStage`), and how many lead-in cuts have been taken with it known. */
  gate: { x: number; z: number; ox: number; oz: number } | null = null;
  private _gateCuts = 0;
  /** Far-crew lead-in cuts so far: every second one is the closer picture of the compound. */
  private _farCuts = 0;
  /** What the caption on screen names (sim/captionShows.ts), and whether this is the quiet after the fight: the lead-in and the tail show that. Null: the operator's own choice. */
  about: Named | null = null;
  tail = false;
  /** The crew's trucks and the fires it lit: in the frame when the caption names them. */
  marks: { trucks: ReadonlyArray<{ x: number; z: number }>; fires: ReadonlyArray<{ x: number; z: number }> } = { trucks: [], fires: [] };
  /** The scene is the envoy under the white flag at the gate (sim/siege.ts `Scene.envoy`): the rotation opens on him. */
  envoy = false;
  /** Night scene (the loved look: no pixel rule on the crew). Set by the player per scene. */
  night = false;
  /** The scene's index: each scene mirrors and varies its frames so two scenes never open on the same one. */
  variant = 0;
  /** The last few cuts (eye, look): a new cut that repeats one is passed over when another candidate is clean. */
  private _recent: Array<{ eye: V3; look: V3; fov: number }> = [];
  /** The frame each scene opened on (kept for the whole raid: a later scene never opens on one of them again). */
  private _openers: Array<{ eye: V3; look: V3; fov: number }> = [];
  /** Shots that needed the pixel rule relaxed (the crew was too far to be drawn that large from any clean angle). */
  softened = 0;
  /** Shots that could not be made clean (should stay 0; the tests and the harness read it). */
  fallbacks = 0;
  /** What the last few fallbacks looked like (QA). */
  fallbackLog: string[] = [];

  constructor(seed: number) { this._r = mulberry32(seed * 3119 + 11); }

  /** The buildings and walls the camera must keep out of. */
  setObstacles(boxes: readonly Box[], shells: readonly Shell[] = []): void { this._shells = shells; this._boxes = boxes; this._nightBoxes = null; this._quiet = false; this._over = false; this._away = []; this._farOut.clear(); this._loaded.clear(); this._shotAt = -99; this._fireCut = false; this._grave = null; this._pend = null; }
  /** The quiet after the fight: ground cover counts at night too (a bush in front of the people being shown hides them). */
  private _quiet = false;
  get quiet(): boolean { return this._quiet; }
  /** The wake's opening beat, deferred while its mourners are still walking in: until then the picture is the fallen with the mourners coming (a looser group), not the rotation (raiders, house). */
  private _pend: { unit: string; with: string[]; until: number } | null = null;
  private _loose = false;
  private _nightBoxes: { src: readonly Box[]; list: Box[] } | null = null;
  /**
   * The obstacles a shot is checked against. By night ground cover is left out (a dark figure in the sage is a silhouette against the moonlit field,
   * and the night frames the user liked stay as they were); by day a bush right in front of the crew hides it, so it counts.
   */
  private _brushList: { src: readonly Box[]; list: Box[] } | null = null;
  /** By night the ground cover that `_shotBoxes` leaves out, for the one rule that still applies to it (a bush filling the lens). */
  private _nightBrush(): readonly Box[] | undefined {
    if (!this.night || this._quiet) return undefined;
    if (this._brushList?.src !== this._boxes) this._brushList = { src: this._boxes, list: this._boxes.filter(b => b.kind === 'brush') };
    return this._brushList.list;
  }
  /** The ground cover for a clear line to the envoy (day and night): only the white-flag scene asks. */
  private _rayBrush(): readonly Box[] | undefined {
    if (!this.envoy) return undefined;
    if (this._brushList?.src !== this._boxes) this._brushList = { src: this._boxes, list: this._boxes.filter(b => b.kind === 'brush') };
    return this._brushList.list;
  }
  /** The best-attended person to show in the quiet after: the one with the most people within a vigil's reach, not the one the camera is already on. */
  private _quietPick(live: readonly Actor[], cur: Shot | null): { id: string; with: string[] } | null {
    let best: { id: string; with: string[] } | null = null;
    for (const a of live) {
      if ((cur?.kind === 'vigil' && cur.subject === a.id)) continue;
      const near = live.filter(o => o !== a && Math.hypot(o.x - a.x, o.z - a.z) < 1.4).map(o => o.id);
      if (!best || near.length > best.with.length) best = { id: a.id, with: near };
    }
    return best;
  }
  /** The open grave (a `grave` event: where, and until when the dig, the laying in or the filling runs). */
  private _grave: { x: number; z: number; until: number } | null = null;
  /** Who is at the open grave: the named people and anyone else out of doors within a step or two of it. */
  private _graveFolk(_time: number, named: readonly (string | undefined)[]): string[] {
    const g = this._grave; if (!g) return [];
    const ids = new Set<string>();
    for (const a of this._byId.values()) {
      if (a.dead || a.gone || a.side !== 'home') continue;
      if (Math.hypot(a.x - g.x, a.z - g.z) < 1.4 || (named.includes(a.id) && Math.hypot(a.x - g.x, a.z - g.z) < 3)) ids.add(a.id);
    }
    return [...ids];
  }
  private _shotBoxes(): readonly Box[] {
    if (!this.night || this._quiet) return this._boxes;
    if (this._nightBoxes?.src !== this._boxes) this._nightBoxes = { src: this._boxes, list: this._boxes.filter(b => b.kind !== 'brush') };
    return this._nightBoxes.list;
  }

  /**
   * The establishing shot for the lead-in, the gaps and the tails: from the yard, toward the road (or at `focus`), high enough
   * to read the ground, never against the house.
   */
  establish(time: number, house: V3, roadDir: { x: number; z: number }, ground: Ground, focus?: V3, variant = 0): Shot {
    const px = -roadDir.z, pz = roadDir.x;
    const target = focus ?? { x: house.x + roadDir.x * 12, y: 0, z: house.z + roadDir.z * 12 };
    const ctx: ShotCtx = { boxes: this._shotBoxes(), brush: this._nightBrush(), shells: this._shells, ground, actors: new Map() };
    const mk = (rot: number, k: number, hb: number): Shot => {
      // (each scene's establishing pose takes the other side of the road and another height, so two scenes never open on the same frame)
      const side = variant % 2 ? -1.6 : 1.6, reach = 4.2 + (variant % 3) * 0.8, lift = [0.9, 0.45, 1.3][variant % 3];
      const o = rotate({ x: roadDir.x * reach + px * side, z: roadDir.z * reach + pz * side }, rot, k);
      const ex = house.x + o.x, ez = house.z + o.z;
      return { kind: 'establish', since: time, hold: 99, fov: 54 - (variant % 2) * 6, eye: { x: ex, y: ground(ex, ez) + lift + hb, z: ez }, look: { x: target.x, y: ground(target.x, target.z) + 0.15, z: target.z }, drift: { x: -px * 0.03, y: 0, z: -pz * 0.03 } };
    };
    const s = (focus ? null : this._compoundShot('establish', time, house, roadDir, ground, ctx, variant, 99)) ?? this._search(mk, ctx) ?? mk(0, 1, 2);
    this.shot = s;
    this._recent.push({ eye: s.eye, look: s.look, fov: s.fov });
    if (this._recent.length > 6) this._recent.shift();
    return s;
  }

  /**
   * A shot of the walled compound as a whole (the establishing shot, and the lead-in's wide): first from outside the wall on the approach
   * side, about three wall-widths back and up, so the wall and the gate fill about a third of the picture with the road and the crew in front
   * of it; then from inside, up behind the house, looking out to the gate. The eye clears every tree and building (`shotProblems`), and the gate
   * and two stretches of wall must be in frame and unblocked (`mustSee`). Null when no wall stands near the house or nothing passes.
   */
  private _compoundShot(kind: ShotKind, time: number, house: V3, roadDir: { x: number; z: number }, ground: Ground, ctx: ShotCtx, variant: number, hold: number, subjects?: string[], closer = false): Shot | null {
    const ring = compoundRing(this._boxes, house, roadDir);
    if (!ring) return null;
    const px = -roadDir.z, pz = roadDir.x, { R, gate, c: ctr } = ring;
    const wallH = Math.max(0.3, ...this._boxes.filter(b => b.kind === 'wall' && Math.hypot((b.x0 + b.x1) / 2 - ctr.x, (b.z0 + b.z1) / 2 - ctr.z) < R + 3).map(b => b.h));
    const pt = (a: number, l: number, h: number): V3 => { const x = ctr.x + roadDir.x * a + px * l, z = ctr.z + roadDir.z * a + pz * l; return { x, y: ground(x, z) + h, z }; };
    const mustSee = [pt(gate, 0, wallH * 0.9), pt(gate * 0.9, R * 0.7, wallH * 0.9), pt(gate * 0.9, -R * 0.7, wallH * 0.9)];
    const side = variant % 2 ? -1 : 1;
    let best: Shot | null = null, bestN = Infinity;
    // a passing shot with a tree trunk in the foreground is kept only as the last resort (`treed`)
    let treed: Shot | null = null;
    const mk = (eye: V3, look: V3, fov: number): Shot => ({ kind, since: time, hold, fov, eye, look, drift: { x: -px * 0.03 * side, y: 0, z: -pz * 0.03 * side }, mustSee, ...(subjects?.length ? { subjects, need: 0.6, minPx: Math.max(14, minSubjectPx('wide', this.night)) } : {}) });
    const tryShot = (s: Shot): Shot | null => {
      const n = shotProblems(s, ctx).length;
      if (n === 0 && !this._repeats(s)) {
        if (!trunkInLine(s.eye, s.look, ctx.boxes, ground, s.fov)) return s;
        treed ??= s;
        return null;
      }
      if (n < bestN) { best = s; bestN = n; }
      return null;
    };
    // outside, on the approach side: the wall and gate near the middle of the picture, a third of its width
    // (`closer`: the second picture for a far crew, from just outside the wall and low, so the wall and gate fill the lens instead of sitting small in a field)
    const lookOut = closer ? pt(R * 0.7, 0, 0.3) : pt(R * 0.35, 0, 0.35);
    const dists = closer ? [[1.55, 1.4, 1.7, 1.25], [1.4, 1.55, 1.25, 1.7], [1.7, 1.4, 1.55, 1.25]][variant % 3] : [[2.7, 2.4, 3.0, 2.1], [2.4, 2.7, 2.1, 3.0], [3.0, 2.7, 2.4, 2.1]][variant % 3];
    for (const dist of dists) for (const lift of closer ? [0.12, 0.25, 0.4, 0.6] : [0.35, 0.6, 0.9, 1.3, 0.2]) for (const sd of [0.5, -0.5, 0.15, -0.15, 0.9, -0.9]) {
      const e = pt(R * dist, R * sd * side, 0), eyeY = e.y + Math.max(closer ? 0.3 : 0.6, wallH + R * lift);
      const r = tryShot(mk({ x: e.x, y: eyeY, z: e.z }, lookOut, closer ? 62 : 56));
      if (r) return r;
    }
    if (closer) return treed ?? (bestN === 0 ? best : null);   // (no inside picture: the caller falls back to the usual one)
    // inside, up behind the house
    const look0 = pt(gate + 4, 0, 0.2);
    for (const lift of [0.55, 0.8, 1.1, 0.35, 1.5]) for (const back of [0.55, 0.8, 0.35, 1.05, 0.15]) for (const sd of [0.35, 0, 0.7, -0.35]) {
      const e = pt(-R * back, R * sd * side, 0), eyeY = e.y + Math.max(1.1, wallH + R * lift);
      const r = tryShot(mk({ x: e.x, y: eyeY, z: e.z }, look0, 62 - (variant % 2) * 4));
      if (r) return r;
    }
    return treed ?? (bestN === 0 ? best : null);
  }

  /**
   * The road gate as an establishing shot: from out on the road, to one side, a little over head height, with the gate (and the garage or court built on it) across the
   * middle of the picture. Null when no angle shows it clear.
   */
  private _gateShot(time: number, g: { x: number; z: number; ox: number; oz: number }, hold: number, ctx: ShotCtx): Shot | null {
    const ground = ctx.ground, pt = (out: number, side: number, h: number): V3 => { const x = g.x + g.ox * out - g.oz * side, z = g.z + g.oz * out + g.ox * side; return { x, y: ground(x, z) + h, z }; };
    // (the gate's road face: out from the crossing until the ground is clear of the garage's or the court's own boxes)
    let face = 0.3;
    while (face < 6 && ctx.boxes.some(b => b.kind !== 'brush' && b.kind !== 'tree' && flatDist(pt(face, 0, 0).x, pt(face, 0, 0).z, b) < 0.25)) face += 0.2;
    const mark = pt(face, 0, 0.45), sg = this.variant % 2 ? -1 : 1;
    for (const out of [3.2, 4.2, 5.4, 7]) for (const lift of [0.45, 0.8, 1.3, 1.9]) for (const side of [1.4, -1.4, 2.4, -2.4, 0.6, -0.6]) {
      const eye = pt(face + out, side * sg, lift), look = pt(Math.max(0, face - 1), 0, 0.3);
      const s: Shot = { kind: 'establish', since: time, hold, fov: 52, eye, look, mustSee: [mark], drift: { x: -g.ox * 0.05, y: 0, z: -g.oz * 0.05 } };
      if (!shotProblems(s, ctx).length && !this._repeats(s)) return s;
    }
    return null;
  }

  /** Standing inside a building's walls (not on top of it, not on its porch). */
  private _indoors(a: Actor, _ground: Ground): boolean {
    return this._boxes.some(b => b.kind !== 'tree' && flatDist(a.x, a.z, b) <= 0 && a.y < b.h - 0.4 - 0.17 && b.h > 0.5);
  }

  /** Events of a stretch that has a camera of its own (the fight in the rooms): only what is still true after it counts. The renderer keeps the first few dozen, so the end of a long house fight never came. */
  missed(events: readonly BattleEvent[]): void { for (const e of events) this._note(e); }
  private _note(e: BattleEvent): void {
    if (e.kind === 'end' && (e.result === 'fled' || e.result === 'repelled')) this._over = true;
    if (e.kind === 'say' && e.ctx === 'leaving') this._over = true;   // (a crew that won goes too, with what it took: the men who carry it are the picture, not the yard they left)
    if (e.kind === 'loot') this._loaded.add(e.by);
  }
  /** The crew is on its way out (driven off, or done), and with something on its back. */
  get going(): boolean { return this._over; }
  get loaded(): boolean { return this._loaded.size > 0; }

  /** Pick the shot for `time`. `fresh` are the events applied since the last call. */
  update(time: number, actors: Actor[], fresh: BattleEvent[], house: V3, ground: Ground): Shot {
    // someone inside a building cannot be shown: the camera picks from those out of doors
    const live = actors.filter(a => !a.dead && !a.gone && !this._indoors(a, ground));
    const home = live.filter(a => a.side === 'home'), raiders = live.filter(a => a.side === 'raider');
    const hc = home.length ? centroid(home) : house, rc = raiders.length ? centroid(raiders) : { x: house.x + 20, y: 0, z: house.z }   /* (the road side: sim/layout.ts) */;
    const road = (() => { const d = sub(rc, house); const l = len2(d); return { x: d.x / l, z: d.z / l }; })();
    const byId = new Map(actors.map(a => [a.id, a]));
    // something happened that the camera should see
    let want: { kind: ShotKind; subject?: string; hold: number; force?: boolean; with?: string[]; pair?: boolean; loose?: boolean; seize?: boolean } | null = null;
    this._byId = byId;
    // the crew leaving: the ones who are going away from the house now (not the hurt, nor those with their hands up)
    this._away = raiders.filter(a => { const d = Math.hypot(a.x - house.x, a.z - house.z), was = this._farOut.get(a.id); this._farOut.set(a.id, d); return was !== undefined ? d > was + 1e-4 || (d === was && this._away.some(q => q.id === a.id)) : false; });
    for (const e of fresh) {
      this._note(e);
      if (e.kind === 'grave') this._grave = { x: e.x, z: e.z, until: time + e.secs + (e.stage === 'lower' ? 1.2 : 0.6) };
      if (e.kind === 'beat' && e.unit) {
        // the death scene and the wake (sim/raidDrama.ts): the camera is told where to look, and holds there
        const long = e.role === 'aim' || e.role === 'fall' ? 4.2 : 7.5;
        if (e.role !== 'aim' && e.role !== 'fall') this._quiet = true;
        if (e.role === 'question') { want = { kind: 'shoulder', subject: e.unit, hold: 3.9, force: true, with: e.with }; continue; }
        // while a grave is open (dig, lay in, fill) the picture is the grave and the people at it, never the one the beat names (a hurt digger still crawling in)
        if (e.role === 'vigil' && this._grave && time < this._grave.until) {
          this._with = undefined;
          want = { kind: 'vigil', subject: GRAVE_SUBJECT, hold: Math.max(2.5, this._grave.until - time + 0.4), force: true, with: this._graveFolk(time, [...(e.with ?? []), e.unit]) };
          continue;
        }
        // the wake's opening beat names mourners who are still walking in: the yard shot stays until one of them is beside the fallen (the next beat, once they have come, cuts to them)
        if ((e.role === 'vigil' || e.role === 'tend') && e.with?.length) {
          const f0 = byId.get(e.unit);
          if (f0 && !e.with.some(id => { const m = byId.get(id); return !!m && !m.dead && !m.gone && Math.hypot(m.x - f0.x, m.z - f0.z) < 1.4; })) { this._pend = { unit: e.unit, with: e.with, until: time + 24 }; want = { kind: 'vigil', subject: e.unit, hold: 4, force: true, with: e.with, loose: true }; continue; }
          this._pend = null;
        }
        want = e.role === 'aim' || e.role === 'fall' ? { kind: 'close', subject: e.unit, hold: long, force: true, ...(e.with ? { with: e.with } : {}) } : { kind: 'vigil', subject: e.unit, hold: long, force: true, with: e.with };
        continue;
      }
      if (want?.force) continue;
      if ((e.kind === 'wound' && !e.stopped) || e.kind === 'death' || e.kind === 'aid') { const u = byId.get(e.unit); if (u && (u.side === 'home' || this._r() < 0.5)) want = { kind: 'close', subject: e.unit, hold: 3.6 }; }
      else if (e.kind === 'breach' || e.kind === 'fallback' || e.kind === 'explosion' || e.kind === 'mine') want = { kind: 'wide', hold: 4.2 };
      else if (e.kind === 'gesture' || (e.kind === 'dome_shot' && (e.bounce === 'back' || this._r() < 0.4))) { this._probe = { unit: e.unit, t: time }; want = { kind: 'close', subject: e.unit, hold: 3.6 }; }
      else if (e.kind === 'heavy') { this._probe = { unit: e.unit, t: time }; this._strike = e; want = { kind: 'strike', subject: e.unit, hold: e.weapon === 'tank' ? 5.2 : e.weapon === 'thermite' ? 5 : 3.6, force: true }; }
      else if (e.kind === 'probe') { this._probe = { unit: e.unit, t: time }; if (e.what !== 'rifle' && this._r() < 0.85) want = { kind: 'close', subject: e.unit, hold: 3.8 }; }
      else if (e.kind === 'fire' && !this._fireCut && !this.sealed) { this._fire = { x: e.x, z: e.z }; this._fireCut = true; want = { kind: 'fire', hold: 4.6, force: true }; }
      // a grab: the one taken is the picture (the captor beside him), not whatever the wall was showing
      else if (e.kind === 'taken') { const u = byId.get(e.unit), c = byId.get(e.by);  if (u && !u.dead && !u.gone) { const far = !!c && !c.dead && !c.gone && captorFar(u, c); want = far ? { kind: 'close', subject: e.by, hold: 4.6, force: true, with: [e.unit], pair: true } : { kind: 'close', subject: e.unit, hold: 4.2, force: true, with: [e.by], pair: true }; } }
      // the live player turns a grab into 'hostage' (the captor has walked to the captive: `cutNav`) and sends 'taken' only when the captive reaches the far end of
      // his route, by then out of the picture; so the pair shot is cut on 'hostage', the moment the captor has him
      else if (e.kind === 'hostage') { const u = byId.get(e.unit), c = byId.get(e.by); if (u && c && !u.dead && !u.gone && !c.dead && !c.gone) want = captorFar(u, c) ? { kind: 'close', subject: e.by, hold: 4.4, force: true, with: [e.unit], pair: true } : { kind: 'close', subject: e.unit, hold: 4.4, force: true, with: [e.by], pair: true }; }
      // a parley called under fire (tribute or passage): the crew at the gate with the compound beyond, not the fence from outside with specks on the deck
      // the seconds before it: the one with their hands up in the foreground and the raider coming at them (not when he is at arm's length already: the pair cut is a moment away)
      else if (e.kind === 'freeze' && e.by) { const u = byId.get(e.unit), c = byId.get(e.by); if (u && c && !u.dead && !u.gone && !c.dead && !c.gone && Math.hypot(u.x - c.x, u.z - c.z) > GRAB_NEAR) want = { kind: 'close', subject: e.unit, hold: 3.4, force: true, with: [e.by], seize: true }; }
      else if (e.kind === 'parley' && raiders.length && !this.sealed) want = { kind: 'gate', hold: 5, force: true };
      else if (e.kind === 'flag') want = { kind: 'close', subject: e.unit, hold: 4.2, force: true };
      else if (e.kind === 'alarm' && !this.shot && !this.leadIn && !this.sealed && !this.envoy) want = { kind: 'house', hold: 5 };
      else if (e.kind === 'shot') this._shotAt = time;
      else if (e.kind === 'say' && e.who && !want) {
        // (somebody calls out that there is smoke: the fire is the picture)
        if (this.marks.fires.length && /\b(smoke|fire|burning|lit something|going up)\b/i.test(e.text)) { want = { kind: 'fire', hold: 3.4, force: true }; continue; }
        const u = byId.get(e.who); const lastSaid = this._last.get(e.who) ?? -99;
        // (heard again within a few seconds he is only cut to when he is out of the picture: his words are not said over somebody else's back)
        const c0 = this.shot, inPic = (a: Actor): boolean => { if (!c0) return false; const p = poseAt(c0, time), c = chestOf(a, ground); return inFrame(p.eye, p.look, p.fov, c) && !blockedBetween(p.eye, c, this._shotBoxes(), ground); };
        // talk across the gate, nobody shooting: the two sides are one picture for as long as it goes on (a line every second and a half, a cut every three: his words ran over the back of the one before)
        // (the man beside the one who talks puts in a word: he is part of it, in the picture or a step out of it)
        if (c0?.talk && u && !u.dead && !u.gone && (inPic(u) || (c0.subjects ?? []).some(id => { const m = byId.get(id); return !!m && m.side === u.side && !m.dead && !m.gone && Math.hypot(m.x - u.x, m.z - u.z) < TALK_REACH / 2; }))) { c0.hold = Math.min(TALK_MAX, Math.max(c0.hold, time - c0.since + TALK_MORE)); continue; }
        if (u && live.includes(u) && !this.leadIn && !this.sealed && !this._quiet && time - this._shotAt > TALK_CALM && (!c0 || (time - c0.since >= TALK_CUT && !(c0.pinUntil !== undefined && time < c0.pinUntil)))) {
          const mate = [...(u.side === 'home' ? raiders : home)].sort((a, b) => Math.hypot(a.x - u.x, a.z - u.z) - Math.hypot(b.x - u.x, b.z - u.z))[0];
          if (mate && Math.hypot(mate.x - u.x, mate.z - u.z) < TALK_REACH) {
            const s = this._talkShot(u, mate, { since: time, hold: TALK_HOLD }, { boxes: this._shotBoxes(), brush: this._nightBrush(), shells: this._shells, ground, actors: new Map(live.map(a => [a.id, a])) });
            if (s) { this._t = time; this._said = null; return this._set(s); }
          }
        }
        if (u && !u.dead && !u.gone && this.shot?.subject !== e.who && (time - lastSaid > 9 || (u.side === 'raider' && !inPic(u)))) { want = { kind: 'close', subject: e.who, hold: 3.4 }; this._last.set(e.who, time); }
      }
    }
    const cur = this.shot, leaving = this._over && !this._quiet && !this.sealed && !this.envoy && this._away.length > 0 && !(this.tail && (this.about?.family || this.about?.empty) && home.length > 0);
    // the fight is over and they are walking off: that is the picture, and the lens goes with them (it stood on the field they had left)
    if (leaving && !want?.force && !(cur?.retreat && this._away.some(a => a.id === cur.track))) want = { kind: 'raiders', hold: 6 };
    if (want) this._said = !want.force && want.kind === 'close' && want.subject && cur && time - cur.since < MIN_HOLD && fresh.some(e => e.kind === 'say' && e.who === want!.subject) ? { who: want.subject, until: time + SAID } : null;
    else if (this._said && (time > this._said.until || cur?.subject === this._said.who)) this._said = null;
    else if (this._said && cur && time - cur.since >= MIN_HOLD) {
      const u = byId.get(this._said.who);
      if (u && !u.dead && !u.gone && !(cur.subjects?.includes(u.id))) want = { kind: 'close', subject: u.id, hold: 3.4 };
      this._said = null;
    }
    // the same cut twice running (a second close-up of the same person, a second wide) is no cut at all
    if (want && !want.force && cur && want.kind === cur.kind && want.subject === cur.subject) want = null;
    // a held beat is not cut away from by the next wound or line
    if (want && !want.force && cur?.pinUntil !== undefined && time < cur.pinUntil) want = null;
    // the operator pans after the unit the shot is about (the eye stays where it was cut)
    if (cur?.track) {
      const a = byId.get(cur.track);
      if (a && !a.dead && !a.gone) {
        const c = chestOf(a, ground), k = Math.min(1, Math.max(0, time - this._t) * 3);
        cur.look = { x: cur.look.x + (c.x - cur.look.x) * k, y: cur.look.y + (c.y - cur.look.y) * k, z: cur.look.z + (c.z - cur.look.z) * k };
      }
    }
    // walked off by the arm: the lens goes along at the distance it was cut at (a pair led across the yard was a speck by the end of the hold), as long as the way is open
    if (cur?.follow && cur.track) {
      const a = byId.get(cur.track);
      if (a && !a.dead && !a.gone) {
        const dx = a.x - cur.eye.x, dz = a.z - cur.eye.z, d = Math.hypot(dx, dz), over = d - cur.follow.d;
        if (over > 0) {
          const k = Math.min(1, Math.max(0, time - this._t) * 4), x = cur.eye.x + dx / d * over * k, z = cur.eye.z + dz / d * over * k, p = { x, y: ground(x, z) + cur.follow.h, z };
          if (!this._boxes.some(b => nearBox(p, b, ground, CLEAR))) cur.eye = p;
        }
        // (gone behind a wall or a building: another angle on the same two, not a held picture of the wall)
        if (!want && cur.pinUntil !== undefined && cur.pinUntil - time > 0.8 && time - cur.since > 1.2 && blockedBetween(cur.eye, chestOf(a, ground), this._boxes.filter(b => b.kind !== 'brush'), ground)) want = { kind: 'close', subject: a.id, hold: Math.max(2.2, cur.pinUntil - time), force: true, with: (cur.subjects ?? []).filter(id => id !== a.id), pair: true };
      }
    }
    this._t = time;
    const held = cur ? time - cur.since : 99;
    let due = !cur || (held >= cur.hold && !(leaving && cur.retreat)) || (cur.kind === 'close' && cur.subject !== undefined && (byId.get(cur.subject)?.gone || false));
    // the subject walked behind a wall or out of the picture: cut early
    // (the words have changed to the other side: so does the picture, once this shot has had its moment)
    if (cur && !due && this.tail && this.about && !this._quiet && held >= 2 && !this._showsNamed(cur, home, raiders)) due = true;
    if (cur?.pinUntil !== undefined && time < cur.pinUntil) due = false;
    if (!due && cur && held >= 1.2 && time - this._lastCheck >= 0.5 && !(cur.pinUntil !== undefined && time < cur.pinUntil)) {
      this._lastCheck = time;
      const ctx: ShotCtx = { boxes: this._shotBoxes(), brush: this._nightBrush(), rayBrush: this._rayBrush(), shells: this._shells, ground, live: true, actors: new Map(live.map(a => [a.id, a])) };
      const now: Shot = { ...cur, since: 0, hold: 0, drift: { x: 0, y: 0, z: 0 }, ...poseAt(cur, time), minPx: cur.minPx ? cur.minPx * 0.5 : undefined };
      if (cur.subjects?.length && shotProblems(now, ctx).length) due = true;   // (a subject that fell or left counts: nobody left to show)
      // (somebody has come up to the lens and stands half out of the picture, his face and rifle across a corner of it: another angle)
      else if (!cur.follow && live.some(a => crowdsCorner(now.eye, now.look, cur.fov, chestOf(a, ground)))) due = true;
    }
    if (want && (!cur || want.force || held >= MIN_HOLD || (want.kind === 'wide' && held >= 2))) {
      this._with = want.with; this._pairClose = !!want.pair; this._seize = !!want.seize;
      // (the wake's opening: the fallen at once, with the mourners still on their way, not the assault's last wall shot for the 5 s it had left to run)
      this._loose = !!want.loose;
      let shot: Shot;
      try { shot = this._cut(time, want.kind, want.subject, want.hold, home, raiders, hc, rc, road, house, ground); } finally { this._loose = false; }
      if (want.force) shot.pinUntil = time + want.hold;
      return shot;
    }
    if (due && this._probe && time - this._probe.t < 3.5) {
      // raiders are at a dome's shell right now: that is the picture (not the family's yard behind the glass)
      const u = byId.get(this._probe.unit);
      if (u && !u.dead && !u.gone) return this._cut(time, 'close', u.id, 3.6 + this._r() * 0.8, home, raiders, hc, rc, road, house, ground);
    }
    if (due) {
      // the quiet after (the wake, the questioning, the cleanup): never an empty yard or a house wall with specks in front of it; the picture is the gathered people, low and close
      if (this._quiet && live.length && this._grave && time < this._grave.until) {
        this._with = this._graveFolk(time, []);
        return this._cut(time, 'vigil', GRAVE_SUBJECT, Math.max(2.5, this._grave.until - time + 0.4), home, raiders, hc, rc, road, house, ground);
      }
      if (this._quiet && live.length) {
        const pick = this._quietPick(live, cur);
        if (pick) { this._with = pick.with; return this._cut(time, 'vigil', pick.id, 4.5 + this._r() * 2, home, raiders, hc, rc, road, house, ground); }
        // the wake has opened (the beat is deferred) but nobody has reached the fallen: the fallen and the mourners on their way, from the yard, never the raiders or the house wall
        if (this._pend && time < this._pend.until && byId.get(this._pend.unit)) {
          this._with = this._pend.with; this._loose = true;
          try { return this._cut(time, 'vigil', this._pend.unit, 4, home, raiders, hc, rc, road, house, ground); } finally { this._loose = false; }
        }
      }
      // next in the rotation that has something to show
      const order = this._namedOrder(home, raiders) ?? (this.envoy && raiders.length && !this.sealed ? ENVOY_ORDER : this.sealed && raiders.length ? SEALED_ORDER : this.leadIn && raiders.length ? LEAD_ORDER : ORDER);
      for (let k = 0; k < order.length; k++) {
        const kind = order[(this._cycle + k) % order.length];
        if (kind === cur?.kind && order.length > 1) continue;
        if ((kind === 'wall' && !home.length) || ((kind === 'raiders' || kind === 'gate') && !raiders.length) || (kind === 'house' && !home.length)) continue;
        this._cycle = (this._cycle + k + 1) % order.length;
        return this._cut(time, kind, undefined, this.leadIn ? LEAD_HOLD + this._r() * 0.6 : 5 + this._r() * 4, home, raiders, hc, rc, road, house, ground);
      }
    }
    return cur ?? this._cut(time, this.envoy && raiders.length && !this.sealed ? 'raiders' : 'wide', undefined, 6, home, raiders, hc, rc, road, house, ground);
  }

  /** The rotation for the quiet after the fight: the side its caption names. Null: the usual one (the lead-in is about the crew already). */
  private _namedOrder(home: readonly Actor[], raiders: readonly Actor[]): ShotKind[] | null {
    if (!this.tail || !this.about || this.envoy || this.sealed) return null;
    if (this.about.family && home.length) return ['wall', 'house'];
    if (this.about.crew && raiders.length) return ['raiders', 'wide'];
    if (this.about.empty && home.length) return ['house', 'wall'];
    return null;
  }
  /** Does a shot have somebody of the side the caption names for its subject? */
  private _showsNamed(s: Shot, home: readonly Actor[], raiders: readonly Actor[]): boolean {
    const l = this.about?.family && home.length ? home : this.about?.crew && raiders.length ? raiders : null;
    return !l || !!s.subjects?.some(id => l.some(a => a.id === id));
  }

  /**
   * Try the shot as designed, then the same shot swung around its subject, then pulled back, then raised, and take the first that
   * passes. When nothing does, the least bad is used and `fallbacks` counts it.
   */
  private _search(mk: (rot: number, k: number, hb: number) => Shot, ctx: ShotCtx, strict = false, freshOnly = false, veto?: (s: Shot) => boolean): Shot | null {
    // (a veto drops angles the picture should not use; when every angle is vetoed and strict is off, the search runs again without it)
    if (veto && !strict) { const s = this._search(mk, ctx, true, freshOnly, veto); if (s) return s; return this._search(mk, ctx, strict, freshOnly); }
    let best: Shot | null = null, bestN = Infinity;
    const swing = this.variant % 2 ? SWING.map(a => (a === Math.PI ? a : -a)) : SWING;
    // 1 the whole group in frame, a different frame from the last cuts; 2 the same, repeats allowed; 3 only the one the shot is about
    // (when the crowd cannot all be framed); then the same with the pixel rule at half and at nothing (the crew cannot be drawn that large)
    const P = (relax: boolean, px: number, fresh: boolean, trees = true) => ({ relax, px, fresh, trees });
    const passes = [
      P(false, 1, true), P(false, 1, false), P(true, 1, false), P(false, 0.8, false), P(true, 0.8, false), P(false, 0.55, false), P(true, 0.55, false), P(false, 0, false), P(true, 0, false),
      // a forest lot: when no angle is clear of the trees, the trees stop counting (trunks may stand in the lens, crowns may hide a figure)
      P(false, 1, false, false), P(true, 1, false, false), P(false, 0.55, false, false), P(true, 0.55, false, false), P(false, 0, false, false), P(true, 0, false, false),
    ];
    const bare: ShotCtx = { ...ctx, solid: ctx.boxes, boxes: ctx.boxes.filter(b => b.kind !== 'tree' && b.kind !== 'brush') };
    for (const pass of freshOnly ? passes.slice(0, 1) : passes) {
      const c = pass.trees ? ctx : bare;
      if (!pass.trees && (strict || bare.boxes.length === ctx.boxes.length)) break;   // (no trees to drop: the same passes again; a strict search tries the next candidate subject first)
      for (const hb of [0, 0.3, 0.8, 1.6, 2.6]) for (const k of [1, 1.4, 2, 2.8]) for (const rot of swing) {
        const s = mk(rot, k, hb);
        if (veto?.(s)) continue;
        if (pass.px < 1) { if (!s.minPx) continue; s.minPx = pass.px > 0 ? s.minPx * pass.px : undefined; }
        if (pass.relax) { if ((s.subjects?.length ?? 0) < 2) continue; s.need = 0; }
        if (pass.fresh && this._repeats(s)) continue;
        const n = shotProblems(s, c).length;
        if (n === 0) { if (pass.px < 1 || !pass.trees) this.softened++; return s; }
        if (n < bestN) { best = s; bestN = n; }
      }
    }
    if (strict) return null;
    this.fallbacks++;
    if (best) this.fallbackLog.push(`${best.kind}@${best.since.toFixed(1)}: ${shotProblems(best, ctx).join('; ')}`.slice(0, 300));
    return best;
  }

  /** Is the shot nearly the same frame as one of the last few cuts (the eye within a few metres, looking the same way)? */
  private _repeats(s: Shot): boolean {
    const yaw = (e: V3, l: V3) => Math.atan2(l.x - e.x, l.z - e.z);
    return [...this._recent, ...this._openers].some(r => Math.abs(r.fov - s.fov) < 3 && Math.hypot(r.eye.x - s.eye.x, r.eye.z - s.eye.z) < 1.8 && Math.abs(Math.atan2(Math.sin(yaw(r.eye, r.look) - yaw(s.eye, s.look)), Math.cos(yaw(r.eye, r.look) - yaw(s.eye, s.look)))) < 0.45);
  }

  private _cut(time: number, kind: ShotKind, subject: string | undefined, hold: number, home: Actor[], raiders: Actor[], hc: V3, rc: V3, road: { x: number; z: number }, house: V3, ground: Ground): Shot {
    const px = -road.z, pz = road.x, r = this._r;
    this._g = ground;
    const everyone = [...home, ...raiders];
    const ctx: ShotCtx = { boxes: this._shotBoxes(), brush: this._nightBrush(), rayBrush: this._rayBrush(), shells: this._shells, ground, actors: new Map(everyone.map(a => [a.id, a])) };
    const at = (x: number, z: number, h: number): V3 => ({ x, y: ground(x, z) + h, z });
    const chest = (a: Actor): V3 => chestOf(a, ground);
    const base = { since: time, hold };
    // the words name the truck or the fire: that, and the people by it
    if (this.about && (this.leadIn || this.tail) && !this.envoy && raiders.length && (kind === 'wide' || kind === 'raiders' || kind === 'gate')) {
      const m = this.about.fire && this.marks.fires.length ? this.marks.fires : this.about.truck ? this.marks.trucks : [];
      if (m.length) { const s = markShot(time, hold, raiders, m, house, ctx, { minPx: minSubjectPx('raiders', this.night), reach: 9 }); if (s && !this._repeats(s)) return this._set(s); }
    }
    // the lead-in with a crew still far from a walled compound: every cut keeps the wall and gate in the picture (a close-up of the crew in the
    // branches shows nothing), from outside the wall on the approach side, cleared of the trees; each cut takes another distance and side
    // (words about the crew: no picture of the wall alone)
    if (this.leadIn && !this.about?.crew && !this.envoy && raiders.length && (kind === 'wide' || kind === 'raiders' || kind === 'gate')) {   // (the envoy walks up alone: the picture is the man and his flag, not the far compound with a speck on the plain)
      const ring = compoundRing(this._boxes, house, road), cc = centroid(raiders);
      // a big ring (a fortress round tens of acres) with the crew at its foot: the wall is a dark line behind them and the road gate is nowhere. The lead-in opens on the
      // gate itself, near enough that its garage and court fill the lens, and comes back to it; the cuts between are the crew as before.
      if (ring && this.gate && ring.R >= BIG_RING && this._gateCuts++ % 3 === 0) { const gs = this._gateShot(time, this.gate, hold, ctx); if (gs) return this._set(gs); }
      if (ring && Math.hypot(cc.x - ring.c.x, cc.z - ring.c.z) >= ring.R * 3.6) {
        // a far crew is a speck, so the picture is the compound: every second cut of the lead-in takes it close (the wall and gate fill the lens), the others from further back
        const closer = this._farCuts++ % 2 === 1;
        const cs = (closer ? this._compoundShot(kind, time, house, road, ground, ctx, this.variant + this._cycle, hold, undefined, true) : null) ?? this._compoundShot(kind, time, house, road, ground, ctx, this.variant + this._cycle, hold);
        if (cs) return this._set(cs);
      }
    }
    if (kind === 'vigil' && subject) {
      // the quiet after: the fallen (or the one being tended, or the raider on the drive) with the people who have come to them, low and close, never
      // the wound itself. Only those already near are subjects (the others are still walking in); with nobody near it frames the place alone.
      // (a grave is a place, not a person: the subject is a point at the pit and the shot holds still on it, the diggers around it)
      const gp = subject === GRAVE_SUBJECT ? this._grave : null;
      const gc = gp ? { x: gp.x, z: gp.z } : null;   // (the point is an offset from the ground, like every actor's y: 0 here)
      const f: Actor | undefined = gc ? { id: GRAVE_SUBJECT, side: 'home', x: gc.x, y: 0, z: gc.z, dead: false, gone: false } : this._byId.get(subject);
      if (f) {
        const folk = (this._with ?? []).map(id => this._byId.get(id)).filter((a): a is Actor => !!a && !a.dead && !a.gone && Math.hypot(a.x - f.x, a.z - f.z) < (gp ? 1.6 : this._loose ? 3.2 : 1.4));
        const look = at(f.x, f.z, f.y + 0.08);
        const track = gp ? undefined : !f.dead ? f.id : folk[0]?.id;
        // two at the pit: the lens stands at right angles to the line between them (from the pit's long side), so neither digger stands in front of the other
        const axis = gp && folk.length >= 2 ? (() => { const a = norm3({ x: folk[1].x - folk[0].x, y: 0, z: folk[1].z - folk[0].z }); const n = { x: -a.z, z: a.x }; return n.x * -road.x + n.z * -road.z < 0 ? { x: -n.x, z: -n.z } : n; })() : null;
        const mk = (rot: number, k: number, hb: number): Shot => {
          const o = rotate(axis ? { x: axis.x * 1.7, z: axis.z * 1.7 } : { x: -road.x * 1.0 + px * 1.1, z: -road.z * 1.0 + pz * 1.1 }, rot, k);
          return { ...base, kind: 'vigil', subject, subjects: folk.map(a => a.id), need: folk.length > 1 ? 0.6 : 1, ...(track ? { track } : {}), eye: at(f.x + o.x, f.z + o.z, f.y + 0.4 + hb * 0.7), look, fov: 50, drift: { x: px * 0.015, y: 0, z: pz * 0.015 } };
        };
        // the place itself must be in view: no bush, rock or wall between the eye and the people (the body is not a subject, so it is checked here)
        const focus = at(f.x, f.z, f.y + 0.1);
        // people who stand (or lie) inside a scrub clump's box are in the scrub: that clump cannot block the view of them, so it is left out of the test and the
        // camera goes steeper (up and over the crown) instead of failing every angle and falling back to a far, empty yard
        const inBrush = (b: Box, p: { x: number; z: number }) => b.kind === 'brush' && p.x >= b.x0 && p.x <= b.x1 && p.z >= b.z0 && p.z <= b.z1;
        const people = [f, ...folk];
        const vctx: ShotCtx = ctx.boxes.some(b => people.some(p => inBrush(b, p))) ? { ...ctx, boxes: ctx.boxes.filter(b => !people.some(p => inBrush(b, p))) } : ctx;
        const hbs = vctx === ctx ? VIGIL_HB : [1.8, 2.6, ...VIGIL_HB];
        for (const k of VIGIL_K) for (const hb of hbs) for (const rot of SWING) {
          const s = mk(rot, k, hb);
          if (blockedBetween(s.eye, focus, vctx.boxes, ground) || shotProblems(s, vctx).length) continue;
          // (a wall deck or roof filling a third of the picture is no vigil: the people are the picture)
          if (surfaceCover(s.eye, s.look, s.fov, vctx.boxes, ground) > VIGIL_SURFACE) continue;
          return this._set(s);
        }
        // standing under a wall walk or against a wall: every angle around them is under the deck or full of it. One from the yard side (away from the wall,
        // toward the house), on the ground, beyond the deck's edge, with the people between the lens and the wall: a low picture of the place
        const away = yardSideOf(f, vctx.boxes, house);
        if (away) {
          for (const dist of YARD_SIDE_K) for (const hb of YARD_SIDE_HB) for (const sw of [0, 0.5, -0.5]) {
            const c = Math.cos(sw), sn = Math.sin(sw), dx = away.x * c - away.z * sn, dz = away.x * sn + away.z * c;
            const s = { ...mk(0, 1, 0), eye: at(f.x + dx * dist, f.z + dz * dist, f.y + 0.34 + hb * 0.5) };
            if (blockedBetween(s.eye, focus, vctx.boxes, ground) || shotProblems(s, vctx).length) continue;
            if (surfaceCover(s.eye, s.look, s.fov, vctx.boxes, ground) > VIGIL_SURFACE) continue;
            return this._set(s);
          }
        }
        return this._set(this._search(mk, vctx));
      }
      kind = 'wide';
    }
    if (kind === 'shoulder' && subject) {
      // the questioning (sim/questioningScene.ts): over the shoulder of the first questioner, a little above his head and to one side, onto the face of the man he is asking;
      // both are subjects, so the lens is never blocked by the very person it is looking past, and the search swings it around them when a wall or a tree is in the way
      const f = this._byId.get(subject), q = (this._with ?? []).map(id => this._byId.get(id)).find((a): a is Actor => !!a && !a.dead && !a.gone);
      if (f && q) {
        const d = norm3({ x: q.x - f.x, y: 0, z: q.z - f.z }), side = { x: -d.z, z: d.x };
        const look = at(f.x, f.z, f.y + 0.13);
        const mk = (rot: number, k: number, hb: number): Shot => {
          const o = rotate({ x: d.x * 0.42 + side.x * 0.17, z: d.z * 0.42 + side.z * 0.17 }, rot, k);
          return { ...base, kind: 'shoulder', subject, subjects: [f.id, q.id], need: 1, track: f.id, eye: at(q.x + o.x, q.z + o.z, q.y + 0.24 + hb * 0.5), look, fov: 40, drift: { x: side.x * 0.012, y: 0, z: side.z * 0.012 } };
        };
        // the second questioner (when there are two) is either well in the picture or out of it: never a half-lit shape at the frame's edge
        const q2 = (this._with ?? []).map(id => this._byId.get(id)).filter((a): a is Actor => !!a && !a.dead && !a.gone && a.id !== q.id)[0];
        // (and never from behind him: the lens stays within a 3/4 front of the prisoner, who is turned toward his questioners, so his face and hands show, not his back)
        const behind = (s: Shot) => { const ex = s.eye.x - f.x, ez = s.eye.z - f.z, el = Math.hypot(ex, ez) || 1; return (ex * d.x + ez * d.z) / el < FRONT_COS; };
        return this._set(this._search(mk, ctx, false, false, s => behind(s) || (!!q2 && edgeOfFrame(s.eye, s.look, s.fov, q2))));
      }
      kind = 'close';
    }
    if (kind === 'strike' && this._strike) {
      // a heavy weapon against the sealed shell: from behind and beside the man (and his tank or truck), low, so the weapon and the spot it lands on are both in frame
      // and the shell is seen face-on; for a thermite cut, close on the burn, a little to the side
      const k = this._strike, dist = Math.hypot(k.fx - k.x, k.fz - k.z), tx = -k.oz, tz = k.ox, burn = k.weapon === 'thermite', truck = k.weapon === 'vbied';
      const B = burn ? 1.4 : truck ? dist * 1.4 + 1.4 : Math.max(1.8, dist * 0.6), S = burn ? 1.1 : truck ? 4.2 : Math.max(1.5, dist * 0.5);
      const ax = burn ? k.x : k.fx, az = burn ? k.z : k.fz;
      const f = burn ? 0 : 0.65, lx = ax + (k.x - ax) * f, lz = az + (k.z - az) * f;
      const look = at(lx, lz, burn ? Math.max(0.2, k.y * 0.8) : k.weapon === 'tank' ? 0.8 : 0.5);
      const who = burn || k.weapon === 'tank' || truck ? [] : [k.unit];
      return this._set(this._search((rot, kk, hb) => {
        const o = rotate({ x: k.ox * B + tx * S, z: k.oz * B + tz * S }, rot, kk);
        return { ...base, kind: 'strike', subject: k.unit, subjects: who, mustSee: [at(k.x, k.z, k.y)], need: 0.5, eye: at(ax + o.x, az + o.z, (burn ? 0.5 : truck ? 1.7 : 0.7) + hb), look, fov: burn ? 50 : 58, drift: { x: tx * 0.02, y: 0, z: tz * 0.02 } };
      }, ctx));
    }
    if (kind === 'fire' && !this._fire && this.marks.fires.length) {
      const s = markShot(time, hold, raiders, this.marks.fires, house, ctx, { reach: 5 }) ?? markShot(time, hold, [], this.marks.fires, house, ctx);
      if (s) return this._set(s);
      kind = raiders.length ? 'raiders' : 'house';
    }
    if (kind === 'fire' && this._fire) {
      // the burning building from outside, low, at a standoff scaled to its height, the flames over the roof in frame (the first arson of a scene only; the rest of the fight carries on)
      const F = this._fire, roof = this._boxes.reduce((m, b) => (b.kind === 'building' && F.x >= b.x0 && F.x <= b.x1 && F.z >= b.z0 && F.z <= b.z1 ? Math.max(m, b.h) : m), 0.5);
      const look = at(F.x, F.z, roof * 0.8 + 0.2), B = 1.6 + roof * 2.2, S = 1.2 + roof;
      return this._set(this._search((rot, kk, hb) => {
        const o = rotate({ x: road.x * B + px * S, z: road.z * B + pz * S }, rot, kk);
        return { ...base, kind: 'fire', mustSee: [at(F.x, F.z, roof + 0.25)], eye: at(F.x + o.x, F.z + o.z, 0.45 + hb), look, fov: 54, drift: { x: px * 0.015, y: 0, z: pz * 0.015 } };
      }, ctx));
    }
    if (kind === 'close' && subject) {
      const u = everyone.find(a => a.id === subject);
      if (u) {
        const side = u.side === 'home' ? 1 : -1;
        // the questioning: the man's face is what the shot is about, so the lens sits in front of him, on the side of the people who face him, a little to one side
        const facing = (this._with ?? []).map(id => this._byId.get(id)).filter((a): a is Actor => !!a && !a.dead && !a.gone && a.id !== u.id);
        const fc = facing.length ? centroid(facing) : null, fd = fc ? norm3({ x: fc.x - u.x, y: 0, z: fc.z - u.z }) : null;
        const dir = fd ? norm3({ x: fd.x * 0.8 - fd.z * 0.35, y: 0, z: fd.z * 0.8 + fd.x * 0.35 }) : norm3({ x: -road.x * 0.4 * side + px * 0.42, y: 0, z: -road.z * 0.4 * side + pz * 0.42 });
        const c = chest(u);
        // a grab: the captive and the man who has him, side on, both in the picture (not the captive alone, his captor out of frame)
        const by = facing[0];
        if (this._seize && by) { const sh = this._seizeShot(u, by, base, ctx); if (sh) return this._set(sh); }
        const mate = this._pairClose ? facing.find(a => Math.hypot(a.x - u.x, a.z - u.z) < 3.5) : undefined;
        if (mate) return this._set(this._pairShot(u, mate, road, base, ctx));
        return this._set(this._search((rot, k, hb) => {
          const o = rotate({ x: dir.x * 0.95, z: dir.z * 0.95 }, rot, k);
          return { ...base, kind: 'close', subject, subjects: [subject], track: subject, need: 1, eye: at(u.x + o.x, u.z + o.z, u.y + 0.2 + hb), look: c, fov: 38, drift: { x: road.x * 0.02, y: 0, z: road.z * 0.02 } };
        }, ctx));
      }
      kind = 'wall';
    }
    if (kind === 'wall' && home.length) {
      const posted = home.filter(h => h.post && h.post !== 'open');
      const pool0 = posted.length ? posted : home;
      // (the white-flag scene: a defender with the envoy beyond reach of the frame shows an empty plain, so only a man who has the envoy within reach is a subject)
      const pool = this.envoy ? envoyWallPool(pool0, raiders) : pool0;
      const first = pool.length ? Math.floor(r() * pool.length) : 0;
      // the defender the shot is about: the one drawn, or (when no angle shows that one) the next, and so on
      let shot: Shot | null = null;
      for (let i = 0; i < Math.min(pool.length, 5) && !shot; i++) {
        const u = pool[(first + i) % pool.length];
        shot = this._search(this._wallShot(u, raiders, road, base, at), ctx, true);
      }
      // (defenders huddled against a wall of the house leave no clean over-the-shoulder angle: show the yard from a step back instead of a bad frame)
      if (shot) return this._set(shot);
      kind = this.envoy && raiders.length ? 'raiders' : 'house';
    }
    if (kind === 'house' && home.length) {
      // the yard in front of the door: who falls back, who runs the kids inside
      const lead = home.reduce((a, b) => (Math.hypot(b.x - house.x, b.z - house.z) < Math.hypot(a.x - house.x, a.z - house.z) ? b : a));
      const who = home.filter(a => Math.hypot(a.x - lead.x, a.z - lead.z) < 3).slice(0, 6);
      const c = centroid(who);
      const look = at(c.x, c.z, 0.2);
      const shot = this._search((rot, k, hb) => {
        const o = rotate({ x: road.x * 2.6 + px * 0.9, z: road.z * 2.6 + pz * 0.9 }, rot, k);
        return { ...base, kind: 'house', subjects: who.map(a => a.id), need: 0.7, minPx: minSubjectPx('house', this.night), eye: at(c.x + o.x, c.z + o.z, 0.35 + hb), look, fov: 58, drift: { x: -road.x * 0.025, y: 0, z: -road.z * 0.025 } };
      }, ctx, raiders.length > 0);
      // (no angle shows anybody of the family, they are indoors: the crew coming on, not an empty yard)
      if (shot || !raiders.length) return this._set(shot);
      kind = 'raiders';
    }
    if (kind === 'raiders' && this._over && this._away.length && !this.envoy && !this.sealed) {
      // the crew going back: from behind them on the house's side, a little to one side, the way they go ahead of them; the lens walks along
      const near = (a: Actor) => this._away.filter(b => Math.hypot(a.x - b.x, a.z - b.z) < 3).length, far = (a: Actor) => Math.hypot(a.x - house.x, a.z - house.z);
      const order = [...this._away].sort((a, b) => Number(this._loaded.has(b.id)) - Number(this._loaded.has(a.id)) || near(b) - near(a) || far(a) - far(b) || (a.id < b.id ? -1 : 1));
      for (const u of order.slice(0, 4)) {
        const l = far(u) || 1, ox = (u.x - house.x) / l, oz = (u.z - house.z) / l, who = this._away.filter(b => Math.hypot(u.x - b.x, u.z - b.z) < 3).slice(0, 5);
        const s = this._search((rot, k, hb) => {
          const o = rotate({ x: -ox * 1.7 - oz * 0.8, z: -oz * 1.7 + ox * 0.8 }, rot, k), h = 0.42 + hb;
          return { ...base, kind: 'raiders', subject: u.id, track: u.id, retreat: true, subjects: who.map(a => a.id), need: 0.5, minPx: minSubjectPx('raiders', this.night), eye: at(u.x + o.x, u.z + o.z, h), look: chest(u), fov: 52, drift: { x: 0, y: 0, z: 0 }, follow: { d: Math.hypot(o.x, o.z), h } };
        }, ctx, true);
        if (s) return this._set(s);
      }
    }
    if (kind === 'raiders' && raiders.length) {
      // from the side of the approach, low: the crew coming on with the compound beyond
      const front = raiders.reduce((a, b) => (Math.hypot(b.x - house.x, b.z - house.z) < Math.hypot(a.x - house.x, a.z - house.z) ? b : a));
      const crew = this.envoy ? [front] : raiders.filter(a => Math.hypot(a.x - front.x, a.z - front.z) < 5).slice(0, 6);   // (the envoy scene is about the one man with the flag: he is the subject, not the crew far behind him)
      const look = at(front.x - road.x * 0.8, front.z - road.z * 0.8, front.y + CHEST);
      return this._set(this._search((rot, k, hb) => {
        const o = rotate({ x: road.x * 1.6 + px * 1.5, z: road.z * 1.6 + pz * 1.5 }, rot, k);
        // (a crew that walks away from the lens is not left to become specks: it goes along, a little behind)
        return { ...base, ...(this.envoy ? {} : { follow: { d: Math.hypot(o.x, o.z) * 1.3 + 0.5, h: 0.5 + hb } }), kind: 'raiders', subject: front.id, track: front.id, subjects: crew.map(a => a.id), need: 0.6, ...(this.envoy ? { clearBrush: true } : {}), minPx: minSubjectPx('raiders', this.night), eye: at(front.x + o.x, front.z + o.z, 0.5 + hb), look, fov: 56, drift: { x: -px * 0.03, y: 0, z: -pz * 0.03 } };
      }, ctx));
    }
    if (kind === 'gate' && raiders.length) {
      // low, on the defenders' side of the gate, looking out at the crew against the sky: silhouettes, lanterns, the road beyond
      const front = raiders.reduce((a, b) => (Math.hypot(b.x - house.x, b.z - house.z) < Math.hypot(a.x - house.x, a.z - house.z) ? b : a));
      // (the envoy scene is about the one man at the gate: only he is the subject, so the picture holds him and the gate, not the crew kneeling far back)
      const crew = this.envoy ? [front] : raiders.filter(a => Math.hypot(a.x - front.x, a.z - front.z) < 5).slice(0, 6);
      const cc = centroid(crew);
      const look = at(cc.x, cc.z, cc.y + 0.2);
      return this._set(this._search((rot, k, hb) => {
        const o = rotate({ x: -road.x * 1.7 + px * 0.55, z: -road.z * 1.7 + pz * 0.55 }, rot, k);
        return { ...base, kind: 'gate', subject: front.id, subjects: crew.map(a => a.id), need: 0.5, ...(this.envoy ? { clearBrush: true } : {}), minPx: minSubjectPx('gate', this.night), eye: at(cc.x + o.x, cc.z + o.z, 0.15 + hb * 0.6), look, fov: 46, drift: { x: road.x * 0.03, y: 0, z: road.z * 0.03 } };
      }, ctx));
    }
    // the daylight lead-in, and a fight still far from the house: the crew itself is the picture (a field of specks tells nothing),
    // from beyond them looking back at the compound, from the flank, or from the house side coming on; each scene takes the next style
    // and the other side
    if (kind === 'wide' && raiders.length && (this.leadIn || Math.hypot(rc.x - hc.x, rc.z - hc.z) > 9)) {   // (by night too: the rings and pips carry the crew, and from the house a far crew is a handful of red specks)
      const cc = centroid(raiders);
      const crew = raiders.filter(a => Math.hypot(a.x - cc.x, a.z - cc.z) < 7).slice(0, 8);
      const mkStyle = (style: number, flip: number) => {
        const off = style === 0 ? { x: road.x * 5.5 + px * 3 * flip, z: road.z * 5.5 + pz * 3 * flip }
          : style === 1 ? { x: -road.x * 1 + px * 8.5 * flip, z: -road.z * 1 + pz * 8.5 * flip }
          : { x: -road.x * 9 + px * 2.5 * flip, z: -road.z * 9 + pz * 2.5 * flip };
        const aim = style === 0 ? { x: cc.x - road.x * 9, z: cc.z - road.z * 9 } : style === 1 ? { x: cc.x - road.x * 2, z: cc.z - road.z * 2 } : { x: cc.x + road.x * 0.5, z: cc.z + road.z * 0.5 };
        const look = at(aim.x, aim.z, 0.3);
        return (rot: number, k: number, hb: number): Shot => {
          const o = rotate(off, rot, k);
          return { ...base, kind: 'wide', subjects: crew.map(a => a.id), need: 0.6, minPx: minSubjectPx('wide', this.night), eye: at(cc.x + o.x, cc.z + o.z, 0.5 + hb * 0.7), look, fov: (style === 1 ? 40 : 44) + [0, -4, 3][this.variant % 3], drift: { x: px * 0.04 * flip, y: 0, z: pz * 0.04 * flip } };
        };
      };
      // a walled compound: the wall and gate fill a third of the picture, the road and the crew before it
      if (this.leadIn && Math.hypot(cc.x - house.x, cc.z - house.z) < (compoundRing(this._boxes, house, road)?.R ?? 0) * 3.6) { const cs = this._compoundShot('wide', time, house, road, ground, ctx, this.variant, base.hold, crew.map(a => a.id)); if (cs) return this._set(cs); }
      // this scene's style and side first; when every angle of it repeats an earlier frame, the next style, then the other side
      const side = (i: number) => ((this.variant + Math.floor(i / 3)) % 2 ? -1 : 1);
      for (let i = 0; i < 6; i++) {
        const shot = this._search(mkStyle((this.variant + i) % 3, side(i)), ctx, true, true);
        if (shot) return this._set(shot);
      }
      return this._set(this._search(mkStyle(this.variant % 3, side(0)), ctx));
    }
    // wide: up behind the house, the whole fight in frame
    const mid = { x: (hc.x + rc.x) / 2, z: (hc.z + rc.z) / 2 };
    const span = Math.hypot(rc.x - hc.x, rc.z - hc.z);
    // (in the lead-in the camera sits lower and nearer, so the crew coming on stands against the horizon instead of being a speck on a field seen from above)
    const back = this.leadIn ? 2 + Math.min(6, span * 0.18) : 2.4 + Math.min(10, span * 0.25);
    const height = this.leadIn ? 0.6 + Math.min(1.4, span * 0.04) : 1.0 + Math.min(2.8, span * 0.07);
    const look = at(mid.x, mid.z, 0.3);
    const subjects = everyone.filter(a => Math.hypot(a.x - mid.x, a.z - mid.z) < span / 2 + 6).map(a => a.id);
    return this._set(this._search((rot, k, hb) => {
      const o = rotate({ x: -road.x * back + px * 1.5, z: -road.z * back + pz * 1.5 }, rot, k);
      return { ...base, kind: 'wide', subjects, need: 0.5, eye: at(hc.x + o.x, hc.z + o.z, height + hb), look, fov: 52, drift: { x: px * 0.04, y: 0, z: pz * 0.04 } };
    }, ctx));
  }

  /**
   * A grab: the captive and the man who has him, side on, both in the picture and large (a standing figure 100 px and up), close enough that the scrub of the yard is
   * behind them and not in front. Nearest first; where they stand in a clump, that clump is left out and the lens looks down over its crown. The lens then walks with them.
   */
  private _pairShot(u: Actor, mate: Actor, road: { x: number; z: number }, base: { since: number; hold: number }, ctx: ShotCtx): Shot {
    const g = ctx.ground, c = chestOf(u, g), mc = chestOf(mate, g), mid = { x: (c.x + mc.x) / 2, y: (c.y + mc.y) / 2, z: (c.z + mc.z) / 2 }, sep = Math.hypot(mc.x - c.x, mc.z - c.z);
    const nx = sep > 1e-3 ? -(mc.z - c.z) / sep : -road.z, nz = sep > 1e-3 ? (mc.x - c.x) / sep : road.x, sd = nx * -road.x + nz * -road.z >= 0 ? 1 : -1;
    const mk = (rot: number, k: number, hb: number): Shot => {
      const o = rotate({ x: nx * sd * (1.15 + sep * 0.8), z: nz * sd * (1.15 + sep * 0.8) }, rot, k), ex = mid.x + o.x, ez = mid.z + o.z, h = 0.24 + hb;
      return { ...base, kind: 'close', subject: u.id, subjects: [u.id, mate.id], track: u.id, need: 1, eye: { x: ex, y: g(ex, ez) + h, z: ez }, look: mid, fov: 46, drift: { x: 0, y: 0, z: 0 }, follow: { d: Math.hypot(o.x, o.z), h } };
    };
    const inClump = (b: Box) => b.kind === 'brush' && [u, mate].some(p => p.x >= b.x0 && p.x <= b.x1 && p.z >= b.z0 && p.z <= b.z1);
    const over: ShotCtx = ctx.boxes.some(inClump) ? { ...ctx, boxes: ctx.boxes.filter(b => !inClump(b)) } : ctx;
    for (const k of PAIR_K) for (const hb of PAIR_HB) for (const rot of SWING) {
      const s = mk(rot, k, hb);
      if (!shotProblems(s, hb >= 0.7 ? over : ctx).length) return s;
    }
    return this._search(mk, ctx) ?? mk(0, 1, 0);
  }

  /** Two people talking across a gate or a yard: side on, both of them whole and in the clear, over the wall between them if there is one. Null when no angle shows them both. */
  private _talkShot(u: Actor, mate: Actor, base: { since: number; hold: number }, ctx: ShotCtx): Shot | null {
    const g = ctx.ground, c = chestOf(u, g), m = chestOf(mate, g), sep = Math.hypot(m.x - c.x, m.z - c.z) || 1e-3, nx = -(m.z - c.z) / sep, nz = (m.x - c.x) / sep;
    const mid = { x: (c.x + m.x) / 2, y: (c.y + m.y) / 2, z: (c.z + m.z) / 2 }, fov = 46, d0 = sep / 2 / (Math.tan(fov * Math.PI / 360) * FRAME.aspect * FRAME.h) + 0.7;
    const slabs = ctx.boxes.filter(b => b.kind === 'wall' || b.kind === 'building').map(b => ({ ...b, kind: 'building' as const }));
    for (const k of [1, 1.3, 1.7]) for (const h of [0.34, 0.6, 0.95, 1.4, 1.9]) for (const a of [0, 0.4, -0.4, 0.8, -0.8]) for (const sd of [1, -1]) {
      const o = rotate({ x: nx * sd * d0, z: nz * sd * d0 }, a, k), ex = mid.x + o.x, ez = mid.z + o.z;
      const s: Shot = { ...base, kind: 'close', subject: u.id, subjects: [u.id, mate.id], need: 1, minPx: TALK_PX, talk: true, eye: { x: ex, y: g(ex, ez) + h, z: ez }, look: mid, fov, drift: { x: 0, y: 0, z: 0 } };
      // (nor along the top of a container wall that fills the picture)
      if (!shotProblems(s, ctx).length && wallCover(s.eye, s.look, s.fov, slabs, g) <= TALK_WALL) return s;
    }
    return null;
  }

  /** The moment before: from behind the one with their hands up, over the shoulder at the raider coming at them. Null when no angle shows them both. */
  private _seizeShot(u: Actor, by: Actor, base: { since: number; hold: number }, ctx: ShotCtx): Shot | null {
    const g = ctx.ground, d = norm3({ x: by.x - u.x, y: 0, z: by.z - u.z }), gap = Math.min(5, Math.hypot(by.x - u.x, by.z - u.z));
    for (const k of [1, 1.35, 1.8, 2.4]) for (const h of [0.34, 0.55, 0.85]) for (const a of [0.45, -0.45, 0.8, -0.8, 1.2, -1.2]) {
      const o = rotate({ x: -d.x * 1.1, z: -d.z * 1.1 }, a, k), ex = u.x + o.x, ez = u.z + o.z, lx = u.x + d.x * gap * 0.35, lz = u.z + d.z * gap * 0.35;
      const s: Shot = { ...base, kind: 'close', subject: u.id, subjects: [u.id, by.id], need: 1, eye: { x: ex, y: g(ex, ez) + h, z: ez }, look: { x: lx, y: g(lx, lz) + CHEST, z: lz }, fov: 48, drift: { x: 0, y: 0, z: 0 } };
      if (!shotProblems(s, ctx).length) return s;
    }
    return null;
  }

  /** A wall shot over a defender's shoulder toward the nearest raider, as a candidate maker for `_search`. */
  private _wallShot(u: Actor, raiders: Actor[], road: { x: number; z: number }, base0: { since: number; hold: number }, at: (x: number, z: number, h: number) => V3): (rot: number, k: number, hb: number) => Shot {
    let base = base0;
    const px = -road.z, pz = road.x;
    const near = raiders.length ? raiders.reduce((a, b) => (Math.hypot(b.x - u.x, b.z - u.z) < Math.hypot(a.x - u.x, a.z - u.z) ? b : a)) : null;
    const dx = near ? near.x - u.x : road.x, dz = near ? near.z - u.z : road.z, l = len2({ x: dx, z: dz });
    const tower = u.post === 'tower';
    // (the white-flag scene: the man at the gate must be in the picture, not an empty plain past the defender's shoulder)
    const pair = this.envoy && !!near && Math.hypot(near.x - u.x, near.z - u.z) < ENVOY_PAIR_REACH;
    // the defender in the shoulder of the frame, the threat beyond: a metre behind and a little to the side
    const look = near ? { x: near.x, y: this._g(near.x, near.z) + near.y + (tower ? 0.2 : 0.17), z: near.z } : at(u.x + road.x * 14, u.z + road.z * 14, tower ? 0.2 : 0.17);
    // (nobody within reach to look at: a defender facing an empty fence is a short cut, not an eight-second hold)
    const idle = !near || Math.hypot(near.x - u.x, near.z - u.z) > WALL_IDLE_REACH;
    if (idle) base = { ...base, hold: Math.min(base.hold, WALL_IDLE_HOLD) };
    return (rot, k, hb) => {
      const o = rotate({ x: -dx / l * 1.0 + px * 0.25, z: -dz / l * 1.0 + pz * 0.25 }, rot, k);
      return { ...base, kind: 'wall', subject: u.id, subjects: pair && near ? [u.id, near.id] : [u.id], need: 1, eye: at(u.x + o.x, u.z + o.z, u.y + 0.27 + (tower ? 0.1 : 0) + hb), look, fov: 50, drift: { x: px * 0.03, y: 0, z: pz * 0.03 } };
    };
  }

  private _set(s: Shot | null): Shot {
    if (!s) throw new Error('no shot');
    if (this.shot === null) this._openers.push({ eye: s.eye, look: s.look, fov: s.fov });
    this.shot = s;
    this._recent.push({ eye: s.eye, look: s.look, fov: s.fov });
    if (this._recent.length > 6) this._recent.shift();
    return s;
  }
}

/** A wall shot with no raider this near the defender (units) holds no longer than `WALL_IDLE_HOLD` seconds. */
export const WALL_IDLE_REACH = 26;
export const WALL_IDLE_HOLD = 3.4;
/** How far below the horizon (degrees) a shot about people may look: past this it is a top-down plan of the yard, with a roof eave across the frame. */
export const MAX_PITCH = 48;
/** The steepest look down per kind of shot (degrees): a vigil may go higher than the rest, to clear a scrub clump the people lie in, but never to a plan view. */
export const MAX_VIGIL_PITCH = 62;
const PITCH_KINDS = new Set<ShotKind>(['close', 'shoulder', 'wall', 'raiders', 'gate', 'vigil']);
/** A picture about one or two people may not have a roof or deck across more than this much of it (the wide shots keep `MAX_SURFACE_COVER`). */
export const MAX_TIGHT_SURFACE_COVER = 0.22;
const TIGHT_KINDS = new Set<ShotKind>(['close', 'shoulder', 'vigil']);
/** Degrees the lens looks below the horizon (negative: up). */
export function lookPitch(eye: V3, look: V3): number { return Math.atan2(eye.y - look.y, Math.hypot(look.x - eye.x, look.z - eye.z) || 1e-6) * 180 / Math.PI; }
/** How far the envoy may stand from the defender whose shoulder the frame looks over (the plain beyond is then empty). */
export const ENVOY_PAIR_REACH = 22;
/** The defenders worth an over-the-shoulder shot in the white-flag scene: those with the envoy (the raider nearest each) inside the reach. */
export function envoyWallPool<T extends { x: number; z: number }>(home: readonly T[], raiders: readonly { x: number; z: number }[]): T[] {
  return home.filter(h => raiders.some(r => Math.hypot(r.x - h.x, r.z - h.z) < ENVOY_PAIR_REACH));
}
/** The captor is too far from the one he grabs for both to stand in a close picture (the sim puts him wherever the line broke). */
export const CAPTOR_NEAR = 3.5;
export function captorFar(captive: { x: number; z: number }, captor: { x: number; z: number }): boolean { return Math.hypot(captive.x - captor.x, captive.z - captor.z) > CAPTOR_NEAR; }
/** Where a hostage is set when he is taken (presentation only): at the captor's elbow when the captor stands too far off to share a frame; null when they are already together. */
export function capturePlace(captive: { x: number; z: number }, captor: { x: number; z: number; rot?: number }): { x: number; z: number } | null {
  if (!captorFar(captive, captor)) return null;
  const r = captor.rot ?? 0;
  return { x: captor.x - Math.sin(r) * 0.1, z: captor.z - Math.cos(r) * 0.1 };
}

/** Swings tried around the subject, nearest the designed angle first (radians). */
/** By day the crew must be drawn at least this tall (px on a 720-line picture) in the shots about it: a speck is not a raid. */
const DAY_PX = { raiders: 28, gate: 26, wide: 28, house: 20 };
/** By night the crew is lit by lanterns and carries rings and pips, so the rule is lower, but it is there: a wide of 8 px specks tells nothing. */
const NIGHT_PX = { raiders: 18, gate: 16, wide: 18, house: 14 };
/** The fewest pixels tall (720-line picture) the crew must stand in a shot of `kind`, day or night; the pixel rule that was missing at night. Pure. */
export function minSubjectPx(kind: 'raiders' | 'gate' | 'wide' | 'house', night: boolean): number { return (night ? NIGHT_PX : DAY_PX)[kind]; }

/**
 * The wall ring around a house, read from the wall boxes within 40 of it: its centre `c` (the mean of the boxes), its reach `R` (the farthest box
 * from the centre, 5 to 30) and `gate` (how far from the centre toward the raiders the wall first stands across the road line). Null when
 * fewer than four wall boxes stand near the house.
 */
export function compoundRing(boxes: readonly Box[], house: V3, road: { x: number; z: number }): { c: { x: number; z: number }; R: number; gate: number } | null {
  const w = boxes.filter(b => b.kind === 'wall' && Math.hypot((b.x0 + b.x1) / 2 - house.x, (b.z0 + b.z1) / 2 - house.z) <= 40);
  if (w.length < 4) return null;
  const c = { x: w.reduce((a, b) => a + (b.x0 + b.x1) / 2, 0) / w.length, z: w.reduce((a, b) => a + (b.z0 + b.z1) / 2, 0) / w.length };
  let R = 0, gate = Infinity;
  for (const b of w) {
    const cx = (b.x0 + b.x1) / 2 - c.x, cz = (b.z0 + b.z1) / 2 - c.z, d = Math.hypot(cx, cz);
    R = Math.max(R, d);
    const along = cx * road.x + cz * road.z, lat = Math.abs(-cx * road.z + cz * road.x);
    if (along > 1 && lat < Math.max(3, d * 0.35)) gate = Math.min(gate, along);
  }
  R = Math.max(5, Math.min(30, R));
  return { c, R, gate: Number.isFinite(gate) ? Math.min(gate, R * 1.05) : R * 0.9 };
}
/** The vigil's candidate distances (times the base offset) and extra eye heights: nearest first, so the quiet scenes are framed close; a little height clears a low scrub that stood between the lens and the people. */
/** The most of a vigil's picture a wall deck, roof or wall may fill. */
const VIGIL_SURFACE = 0.3;
/** The yard-side vigil candidates: distances from the people (units) and extra eye heights. */
const YARD_SIDE_K = [1.1, 1.5, 2.0, 2.7];
const YARD_SIDE_HB = [0, 0.3, 0.7];
/**
 * The way out from a wall the person stands against or under: the unit vector from the nearest wall or building box (within 0.9 in plan) to them,
 * or, when they stand inside its footprint (under a wall walk), across its short side toward the house. Null when nothing is near. Pure (tested).
 */
export function yardSideOf(p: { x: number; z: number }, boxes: readonly Box[], house: { x: number; z: number }): { x: number; z: number } | null {
  let best: Box | null = null, bd = 0.9;
  for (const b of boxes) {
    if (b.kind !== 'wall' && b.kind !== 'building') continue;
    const d = flatDist(p.x, p.z, b);
    if (d < bd) { bd = d; best = b; }
  }
  if (!best) return null;
  const cx = (best.x0 + best.x1) / 2, cz = (best.z0 + best.z1) / 2;
  const inside = p.x >= best.x0 && p.x <= best.x1 && p.z >= best.z0 && p.z <= best.z1;
  let vx: number, vz: number;
  if (!inside) { vx = p.x - Math.max(best.x0, Math.min(best.x1, p.x)); vz = p.z - Math.max(best.z0, Math.min(best.z1, p.z)); }
  else if (best.x1 - best.x0 < best.z1 - best.z0) { vx = Math.sign(house.x - cx) || 1; vz = 0; }
  else { vx = 0; vz = Math.sign(house.z - cz) || 1; }
  const m = Math.hypot(vx, vz);
  if (m < 1e-6) return null;
  // (a building's side that faces away from the house is the yard of the next building: the yard side is wherever the person is, out from the box)
  return { x: vx / m, z: vz / m };
}
const VIGIL_K = [0.7, 1, 1.3, 1.7, 2.2, 3];
const VIGIL_HB = [0, 0.3, 0.7, 1.1, 1.8];
/** The grab's candidate distances and eye heights over the first, nearest first. */
const PAIR_K = [1, 1.25, 1.6, 2.1];
const PAIR_HB = [0, 0.25, 0.5, 0.8, 1.2];
/** A captor this near (units) has the captive in a moment: no cut to him coming. */
const GRAB_NEAR = 1.4;
/** From this reach of the wall ring (units, about 280 ft) on, a lead-in opens on the road gate (`_gateShot`). */
export const BIG_RING = 14;
const SWING = [0, 0.45, -0.45, 0.95, -0.95, 1.6, -1.6, 2.3, -2.3, Math.PI];
const rotate = (o: { x: number; z: number }, a: number, k: number): { x: number; z: number } => ({ x: (o.x * Math.cos(a) - o.z * Math.sin(a)) * k, z: (o.x * Math.sin(a) + o.z * Math.cos(a)) * k });

/** The eye and look of a shot `t` seconds in (it drifts slowly). */
export function poseAt(s: Shot, time: number): { eye: V3; look: V3; fov: number } {
  const t = Math.min(time - s.since, spanOf(s));
  return {
    eye: { x: s.eye.x + s.drift.x * t, y: s.eye.y, z: s.eye.z + s.drift.z * t },
    look: { x: s.look.x + s.drift.x * t * 0.5, y: s.look.y, z: s.look.z + s.drift.z * t * 0.5 },
    fov: s.fov,
  };
}
