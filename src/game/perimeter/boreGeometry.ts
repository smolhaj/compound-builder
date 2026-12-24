/**
 * The rock tunnel (sim/perimeter 'rock_tunnel', sim/terrain.ts `BORE`): a vehicle bore driven through a rock face or spur. Most of it is under the hill and is not
 * drawn; what the eye sees is
 *   - two stone portals (a face of fieldstone with the arch cut from it, a ring of voussoirs, wing walls stepping back along the cut, a steel blast door in the
 *     arch, a lamp, a hazard band),
 *   - where the hill does not yet close over the crown (the ends may lie in an earth-sheltered cutting), a mound of earth banked over the tube with its sides
 *     sloped down to the ground, so the lining is never seen standing out of the ground,
 *   - the dark inside of the arch and its road, seen through the open portals.
 * Pure geometry: returns world-space parts keyed by kit material, plus the dark tube, for `buildRun` to merge. The deck runs straight from the ground at one
 * end to the ground at the other (the grade the sim priced), the arch 4.4 m wide with its crown 4.8 m over the deck.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { KitMaterialId } from '../buildkit/materials';
import { BORE } from '../../sim/terrain';
import type { Pt } from '../../sim/perimeter';

type Ground = (x: number, z: number) => number;

/** The arch inside: half width, the height of its straight walls and its crown (units: 4.4 m wide, 4.8 m high). */
export const ARCH = { hw: 0.366, wall: BORE.CROWN - 0.366, crown: BORE.CROWN } as const;
/** Earth banked over the crown where the hill has not closed over it (1.8 m), the half width of the mound's top, and its side slope (horizontal per vertical). */
/** The retaining walls along a cutting: their step along it and their distance from its axis (just outside the bench). */
export const CUT_WALL_STEP = 0.25, CUT_WALL_LAT = 0.7;
export const MOUND = { over: 0.3, halfTop: 0.62, slope: 1.5 } as const;


/** How far behind the face (into the hill) the ground is read for the headwall's outline (units). */
export const HEAD_PROBE = 0.35;
/** The widest a headwall spreads to either side (units, 18 m) and the tallest it stands over the deck (units, 15 m). */
export const HEAD_MAX = { half: 3, high: 2.5 } as const;

/**
 * The outline of a portal's headwall: a block over the arch, `pw` wide and `ph` tall, that goes on to follow the hill's surface at each side down to the
 * deck, so the face meets the ground on both sides and never stands clear of it. `rise(lat)` is the ground behind the face over the deck, `lat` across
 * (right positive). Returns the top edge, left to right, as [lat, height over the deck]. Pure (tested).
 */
export function headwallProfile(pw: number, ph: number, rise: (lat: number) => number, step = 0.1): Array<[number, number]> {
  const top = (l: number): number => {
    const block = ph * Math.max(0, Math.min(1, (pw / 2 + 0.3 - Math.abs(l)) / 0.3));
    return Math.min(HEAD_MAX.high, Math.max(block, rise(l) - 0.08));   // (a hair under the ground it climbs, so no strip stands clear of the hill)
  };
  const edge = (sg: 1 | -1): number => {
    let l = pw / 2;
    while (l < HEAD_MAX.half && top(sg * l) > 0.1) l += step;
    return sg * l;
  };
  const a = edge(-1), b = edge(1), out: Array<[number, number]> = [];
  for (let l = a; l < b - 1e-9; l += step) out.push([l, l === a ? Math.max(0, top(l)) : top(l)]);
  out.push([b, Math.max(0, top(b))]);
  return out;
}

/** A portal's blast door, apart from the merged parts so it can slide up into the lintel when it opens (game/perimeter/CorridorDoors): world-space geometry, drawn when closed. */
export interface BoreDoor { end: 0 | 1; /** Where the door stands in plan (the headwall, which stands `len` into the hill where the mouth is in a cutting). */ at: Pt; parts: Array<[KitMaterialId, THREE.BufferGeometry]>; /** How far it lifts when open (units). */ lift: number }

export interface BoreParts {
  parts: Array<[KitMaterialId, THREE.BufferGeometry]>;
  /** The blast door of each portal. */
  doors: BoreDoor[];
  /** The dark inside of the arch (seen from inside: give it a BackSide material), or null before it is built. */
  tube: THREE.BufferGeometry | null;
}

/** The arch's outline in a frame whose x is across, y is up: floor edge, straight wall, round crown, straight wall, floor edge. */
function archShape(scale = 1): THREE.Shape {
  const hw = ARCH.hw * scale, wall = ARCH.wall;
  const s = new THREE.Shape();
  s.moveTo(-hw, 0); s.lineTo(-hw, wall);
  s.absarc(0, wall, hw, Math.PI, 0, true);
  s.lineTo(hw, 0); s.lineTo(-hw, 0);
  return s;
}
function archHole(): THREE.Path {
  const hw = ARCH.hw, p = new THREE.Path();
  p.moveTo(-hw, 0); p.lineTo(-hw, ARCH.wall);
  p.absarc(0, ARCH.wall, hw, Math.PI, 0, true);
  p.lineTo(hw, 0); p.lineTo(-hw, 0);
  return p;
}

/**
 * Mouths opened in a cutting (game/terrain/portalCuts.ts): how far into the hill each end's headwall stands (units; 0 = at the end), the ground before the cutting
 * (the headwall follows the hill the cutting was dug into, not the bench), and how deep those headwalls are (the ramp where the bench fades out is buried in them).
 */
export interface BoreCut { a: number; b: number; natural: Ground; depth: number }

/** A frame at point (x, y, z): z along `fwd` (a unit vector, may rise), x across (to its right), y up: so a shape's x is across and its extrusion runs forward. */
function frame(x: number, y: number, z: number, fwd: THREE.Vector3): THREE.Matrix4 {
  const ez = fwd.clone().normalize();
  const ex = new THREE.Vector3(ez.z, 0, -ez.x).normalize();
  const ey = new THREE.Vector3().crossVectors(ez, ex).normalize();
  return new THREE.Matrix4().makeBasis(ex, ey, ez).setPosition(x, y, z);
}

/**
 * `mound`: bank earth over the tube where the hill has not closed over it (a road bore's faces stand in a cutting where it has: none needed).
 * `faceDepth`: how thick the headwall block is (a face on a rock cliff is 0.3 u; where the road comes in by a cutting the face stands out in it and is a deep block, so the step
 * where the cut ends is buried in the stone).
 * `built`: how much of the tunnel is built, 0 to 1 (a portal stands from 5 %, the second, the mound and the tube when it is finished).
 * `lit`: the lamps are on. `pts`: the run (its first and last points are the two portals).
 */
export function boreParts(pts: readonly Pt[], ground0: Ground, built: number, finished: boolean, lit: boolean, collapsed = false, faceDepth0 = 0.3, mound = true, cut: BoreCut | null = null): BoreParts {
  const ground = ground0, out: BoreParts = { parts: [], doors: [], tube: null };
  if (pts.length < 2 || built <= 0.05) return out;
  const add = (m: KitMaterialId, g: THREE.BufferGeometry) => out.parts.push([m, g]);
  const a = pts[0], b = pts[pts.length - 1];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (L < 1e-6) return out;
  const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, ya = ground(a[0], a[1]), yb = ground(b[0], b[1]);
  const deckAt = (s: number) => ya + (yb - ya) * (s / L);
  const at = (s: number): Pt => [a[0] + dx * s, a[1] + dz * s];

  // the dark inside, straight along the sloping axis (hidden under the hill; seen through the portals)
  const ca = cut?.a ?? 0, cb = cut?.b ?? 0;
  if (finished) {
    const g = new THREE.ExtrudeGeometry(archShape(), { depth: L - ca - cb, bevelEnabled: false, curveSegments: 10 });
    g.applyMatrix4(frame(a[0] + dx * ca, deckAt(ca), a[1] + dz * ca, new THREE.Vector3(dx * L, yb - ya, dz * L)));
    out.tube = g;
    // the road in it
    const floor = new THREE.BoxGeometry(ARCH.hw * 1.8, 0.012, L).translate(0, 0.008, L / 2);
    floor.applyMatrix4(frame(a[0], ya, a[1], new THREE.Vector3(dx * L, yb - ya, dz * L)));
    add('wet_concrete', floor);
  }

  // earth banked over the tube where the hill has not closed over it: a mound with its sides sloped down to the ground
  if (finished && mound) {
    const N = Math.max(2, Math.ceil(L / 0.5)), top = (s: number) => deckAt(s) + ARCH.crown + MOUND.over;
    const ground = cut ? cut.natural : ground0;   // (past a cutting the hill is the natural one: the bench's ramp must not read as ground that needs earth banked over it)
    // each cross-section is a rounded shoulder (smoothstep from the crown's edge down to the ground), so the mound melts into the hill instead of standing as a wedge
    const S = 2, rows: Array<THREE.Vector3[] | null> = [];
    for (let i = 0; i <= N; i++) {
      const s = L * i / N, [x, z] = at(s), t = top(s), nx = dz, nz = -dx;
      if (s < ca || s > L - cb) { rows.push(null); continue; }   // (in a cutting the road is open to the sky: no earth over it)
      if (ground(x, z) >= t - 0.02 && ground(x + nx * MOUND.halfTop, z + nz * MOUND.halfTop) >= t - 0.02 && ground(x - nx * MOUND.halfTop, z - nz * MOUND.halfTop) >= t - 0.02) { rows.push(null); continue; }
      // where each side slope meets the ground (a few passes: the ground there is not the ground at the centre)
      const foot = (sg: number): number => {
        let f = MOUND.halfTop + MOUND.slope * Math.max(0, t - ground(x + sg * nx * MOUND.halfTop, z + sg * nz * MOUND.halfTop));
        for (let k = 0; k < 3; k++) f = MOUND.halfTop + MOUND.slope * Math.max(0, t - ground(x + sg * nx * f, z + sg * nz * f));
        return f * 1.25;   // (a longer, gentler skirt)
      };
      const side = (sg: number): THREE.Vector3[] => {
        const f = foot(sg), pts: THREE.Vector3[] = [];
        const gy = ground(x + sg * nx * f, z + sg * nz * f) - 0.04;
        for (let k = 0; k <= S; k++) {
          const u = k / S, lat = MOUND.halfTop + (f - MOUND.halfTop) * u, px = x + sg * nx * lat, pz = z + sg * nz * lat;
          const prof = gy + (t - gy) * (1 - u * u * (3 - 2 * u));
          pts.push(new THREE.Vector3(px, k === S ? gy : Math.max(prof, ground(px, pz) - 0.04), pz));
        }
        return pts;
      };
      const l = side(-1), r = side(1);
      rows.push([...l.reverse(), ...r]);   // foot left ... crown left, crown right ... foot right
    }
    const per = 2 * (S + 1), pos: number[] = [], idx: number[] = [];
    let base = 0, prev: number | null = null;
    for (let i = 0; i <= N; i++) {
      const row = rows[i];
      if (!row) { prev = null; continue; }
      for (const v of row) pos.push(v.x, v.y, v.z);
      if (prev !== null) for (let k = 0; k < per - 1; k++) { const a0 = prev + k, b0 = base + k; idx.push(a0, b0, b0 + 1, a0, b0 + 1, a0 + 1); }
      prev = base; base += per;
    }
    if (idx.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      g.userData.smooth = true;
      add('earth', g);
    }
  }

  const plugs: THREE.BufferGeometry[] = [];
  // a portal at one end: its face outward, the arch, the voussoirs, wing walls, the door and the lamp. `into` points into the hill.
  const portal = (s: number, into: 1 | -1, withDoor: boolean, end: 0 | 1) => {
    const [x, z] = at(s), y = deckAt(s), fx = dx * into, fz = dz * into, cutHere = (end === 0 ? ca : cb) > 0, faceDepth = cutHere ? cut!.depth : faceDepth0;
    const gHead: Ground = cutHere ? cut!.natural : ground;   // (the headwall's outline follows the hill, not the bench cut into it)
    const fwd = new THREE.Vector3(fx, 0, fz), m = frame(x, y, z, fwd);
    const place = (g: THREE.BufferGeometry, ox = 0, oy = 0, oz = 0) => { g.translate(ox, oy, oz); g.applyMatrix4(m); return g; };
    // the face: a block of fieldstone with the arch cut out, extruded 0.3 into the hill
    const PW = 2 * (MOUND.halfTop + 0.18), PH = ARCH.crown + 0.5;
    const shape = new THREE.Shape();
    const prof = headwallProfile(PW, PH, (lat: number) => Math.min(gHead(x + fx * HEAD_PROBE + fz * lat, z + fz * HEAD_PROBE - fx * lat), gHead(x + fz * lat, z - fx * lat)) - y);   // (the lower of the ground at the face's own plane and just behind it: the top never stands clear of the hill)   // (lat runs along the frame's own x: (fz, -fx))
    shape.moveTo(prof[0][0], -0.5); shape.lineTo(prof[prof.length - 1][0], -0.5);
    for (let k = prof.length - 1; k >= 0; k--) shape.lineTo(prof[k][0], prof[k][1]);
    shape.holes.push(archHole());
    add('fieldstone', place(new THREE.ExtrudeGeometry(shape, { depth: faceDepth, bevelEnabled: false, curveSegments: 10 })));
    // a dark plug filling the arch just behind the face, facing into the hill (seen from outside by the tube's inside-out material): wherever the ground's own ramp
    // lies across the opening (a mesh cell cannot make a vertical step) the eye finds the dark of a tunnel, never grass; a vehicle goes into it and is gone
    if (finished) { const pg = new THREE.ShapeGeometry(archShape(0.985)).toNonIndexed(); plugs.push(place(pg, 0, 0.004, cutHere ? faceDepth - 0.03 : Math.min(0.06, faceDepth - 0.02))); }
    // a concrete cap over it
    const capD = Math.max(0.38, faceDepth + 0.08);
    add('concrete', place(new THREE.BoxGeometry(PW + 0.08, 0.05, capD), 0, PH + 0.025, capD / 2 - 0.04));
    // voussoirs: rough stones around the arch, proud of the face
    for (let k = 0; k <= 12; k++) {
      const t = Math.PI * k / 12, lat = Math.cos(t) * (ARCH.hw + 0.05), up = ARCH.wall + Math.sin(t) * (ARCH.hw + 0.05);
      add('fieldstone', place(new THREE.BoxGeometry(0.09, 0.1, 0.08).rotateZ(t - Math.PI / 2), lat, up, -0.03 - ((k * 37) % 5) * 0.004));
    }
    // wing walls stepping back along the cut, lower as they go, splayed outward; each one stands on the ground where it is (down to it, never hanging over a drop)
    for (const sg of [-1, 1]) for (let k = 1; k <= 3; k++) {
      const h = 1.05 - 0.28 * k, lat = PW / 2 + 0.18 * k, back = 0.1 + 0.3 * k;
      const wx = x + fx * back + fz * sg * lat, wz = z + fz * back - fx * sg * lat, gy = ground(wx, wz) - y;
      if (gy < -0.6) continue;
      const bottom = Math.min(-0.05, gy - 0.05), top = Math.max(bottom + 0.12, Math.min(h - 0.05, gy + 0.02));   // (a wing is never taller than the ground it stands in)
      add('fieldstone', place(new THREE.BoxGeometry(0.14, top - bottom, 0.46).rotateY(sg * 0.5), sg * lat, (top + bottom) / 2, back));
    }
    if (withDoor) {
      // the steel blast door in the arch, set back, with its hazard band and seam: its own leaf (it lifts into the lintel when it opens); a lamp over it stays on the face
      out.doors.push({
        end, at: [x, z], lift: ARCH.crown * 0.97, parts: [
          ['steel', place(new THREE.ExtrudeGeometry(archShape(0.97), { depth: 0.05, bevelEnabled: false, curveSegments: 8 }), 0, 0.005, 0.2)],
          ['paint_yellow', place(new THREE.BoxGeometry(ARCH.hw * 1.9, 0.05, 0.02), 0, 0.28, 0.18)],
          ['iron', place(new THREE.BoxGeometry(0.012, ARCH.crown * 0.92, 0.02), 0, ARCH.crown * 0.46, 0.18)],
        ],
      });
      add(lit ? 'bulb' : 'enamel', place(new THREE.SphereGeometry(0.035, 8, 6), 0, ARCH.crown + 0.14, -0.05));
    }
    // a portal brought down by a charge (sim/corridors `collapseCorridor`): a heap of broken rock and concrete choking the arch, spilling out over the road
    if (collapsed) for (const [m, g] of rubbleHeap(end === 0 ? 17 : 91)) add(m, place(g));
  };
  portal(ca, 1, true, 0);
  if (finished) portal(L - cb, -1, true, 1);
  // a cutting's sides are held by fieldstone retaining walls along the bench, as high as the hill they hold back (down to nothing where the cut runs out at the mouth)
  if (cut && finished) for (const [len, s0, into] of [[ca, 0, 1], [cb, L, -1]] as const) {
    if (len <= 0) continue;
    const yaw = Math.atan2(dx * into, dz * into);
    for (let s = 0; s < len - 0.01; s += CUT_WALL_STEP) {
      const sm = s + CUT_WALL_STEP / 2, sa = s0 + into * sm, [x, z] = at(sa), y = deckAt(sa);
      for (const sg of [-1, 1]) {
        const wx = x + dz * into * sg * CUT_WALL_LAT, wz = z - dx * into * sg * CUT_WALL_LAT;
        const top = Math.min(HEAD_MAX.high, cut.natural(wx + dz * into * sg * 0.2, wz - dx * into * sg * 0.2) - y - 0.06);
        if (top < 0.15) continue;
        add('fieldstone', new THREE.BoxGeometry(0.12, top + 0.08, CUT_WALL_STEP + 0.01).rotateY(yaw).translate(wx, y + (top - 0.08) / 2, wz));
      }
    }
  }
  if (out.tube && plugs.length) {
    const strip = (g: THREE.BufferGeometry): THREE.BufferGeometry => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal') n.deleteAttribute(k); return n; };
    out.tube = mergeGeometries([strip(out.tube), ...plugs.map(strip)]) ?? out.tube;
  }
  return out;
}

/**
 * A fall of rock choking an arch (local frame: x across, y up, z into the hill; the face is at z = 0, outside is negative z): a dust-coloured fill that
 * reaches the crown and spills a person's length onto the road, covered in broken blocks and slabs, with a few timbers from the door frame leaning out
 * of it. Several times a person's height (arch crown 4.8 m, a person 0.28). Deterministic from `seed`. Pure geometry, merged by material like the rest
 * of the portal, so it adds no draw calls.
 */
export function rubbleHeap(seed: number): Array<[KitMaterialId, THREE.BufferGeometry]> {
  let h = seed >>> 0;
  const rnd = () => { h = (Math.imul(h, 1664525) + 1013904223) >>> 0; return h / 4294967296; };
  const out: Array<[KitMaterialId, THREE.BufferGeometry]> = [];
  const W = ARCH.hw * 1.35, D = 1.1, H = ARCH.crown * 0.78;
  /** The heap's surface height at (lat, depth): a ridge on the axis, highest against the face, falling away outward and sideways. */
  const surf = (lat: number, depth: number): number => H * Math.max(0, 1 - (lat / W) ** 2) * Math.max(0, 1 - (Math.max(0, -depth) / D) ** 1.4);
  // the fill: dust-grey cones packed into the mouth, so the arch is plainly shut
  for (const [lx, dz, r, hh] of [[0, -0.12, 0.72, H], [-0.25, -0.4, 0.55, H * 0.75], [0.27, -0.45, 0.55, H * 0.68], [0, -0.8, 0.45, H * 0.4]] as const) {
    out.push(['concrete', new THREE.ConeGeometry(r, hh, 7).translate(lx, hh / 2 - 0.03, dz)]);
  }
  // broken blocks over its surface, big ones low and on the slope, small ones scattered out on the road
  for (let i = 0; i < 80; i++) {
    const depth = -D * 1.15 * Math.pow(rnd(), 0.8) + 0.12, lat = (rnd() * 2 - 1) * W * 1.1;
    const y = surf(lat, depth) * (0.35 + rnd() * 0.6);
    const size = 0.07 + rnd() * 0.17 * (0.35 + y / H);
    const g = new THREE.BoxGeometry(size * (0.9 + rnd() * 0.9), size * (0.6 + rnd() * 0.7), size * (0.9 + rnd() * 0.9));
    g.rotateY(rnd() * Math.PI).rotateZ((rnd() - 0.5) * 0.9).rotateX((rnd() - 0.5) * 0.9).translate(lat, Math.max(size * 0.35, y), depth);
    out.push([rnd() < 0.3 ? 'concrete' : 'fieldstone', g]);
  }
  // slabs of the facing and the lintel, tilted
  for (let i = 0; i < 6; i++) {
    const lat = (rnd() * 2 - 1) * W * 0.8, depth = -rnd() * D * 0.7;
    out.push(['concrete', new THREE.BoxGeometry(0.28, 0.07, 0.2).rotateY(rnd() * 3).rotateZ((rnd() - 0.5) * 0.8).translate(lat, surf(lat, depth) * 0.8 + 0.04, depth)]);
  }
  // timbers from the door frame, leaning out of the fall
  for (let i = 0; i < 4; i++) {
    const lat = (rnd() * 2 - 1) * W * 0.6, depth = -0.2 - rnd() * 0.5, len = 0.45 + rnd() * 0.3;
    out.push(['wood_dark', new THREE.BoxGeometry(0.035, len, 0.035).rotateZ((rnd() - 0.5) * 0.7).rotateX(0.5 + rnd() * 0.5).translate(lat, surf(lat, depth) * 0.75 + len * 0.3, depth)]);
  }
  return out;
}
