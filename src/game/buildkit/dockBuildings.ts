/**
 * The dock and the marina (sim/waterfront.ts) and the boats that lie at them. Procedural, layered for construction, merged per layer x
 * material. SCALE v2 (1 unit = 6 m, M = 1 m). The pier runs along the local z axis with the deck 0.5 m above the water; the world turns it so
 * its water end is at -z (HomesteadWorld `_waterside`), and stands it on the water level, not on a graded pad.
 *
 * Boats are groups in `userData.boats` (not meshes, so showStage leaves them): one per slip, `kind` jon_boat or skiff; the world shows as
 * many of each as the stockpile holds (`boatsAtDock`).
 */
import * as THREE from 'three';
import { CELL, type KitPieceDef } from './kit';
import { M, pipe } from './interior';
import { box, Parts, type BuildOpts } from './shell';
import { kitMaterial } from './materials';

const cylY = (r: number, h: number, x: number, y: number, z: number, seg = 8) => new THREE.CylinderGeometry(r, r, h, seg).translate(x, y + h / 2, z);
const DECK = 0.5 * M;

/** Painted hull colors (and the weathered-wood one): a marina is never one white shade. */
const HULLS = [0x3d8a62, 0x3a74b8, 0xb23a2e, 0xa68c62];
const INSIDE = [0x5e4d38, 0x5e4d38, 0x5e4d38, 0x4a3b2a];
const RAIL = [0xcfc7b0, 0xcfc7b0, 0xd9d0b8, 0x4a3a28];

/**
 * A boat group: kind 'jon_boat' (3.7 m, oars or a kicker) or 'skiff' (4.9 m, outboard on the transom). Local origin at the waterline, bow at +x.
 * One mesh per boat (vertex colors on the `boat_paint` material): a painted hull with a darker bottom, a dark inside, a light gunwale line and the thwarts, motor or oars.
 * `variant` picks the paint (green, blue, red, weathered wood).
 */
export function boatGroup(kind: 'jon_boat' | 'skiff', variant = 0): THREE.Group {
  const g = new THREE.Group();
  const L = (kind === 'skiff' ? 5.2 : 4.0) * M, B = (kind === 'skiff' ? 1.9 : 1.3) * M, D = 0.45 * M;
  const v = ((variant % HULLS.length) + HULLS.length) % HULLS.length;
  const hull = new THREE.Color(HULLS[v]), bottom = hull.clone().multiplyScalar(0.5), floorC = new THREE.Color(INSIDE[v]), inside = hull.clone().multiplyScalar(0.62), rail = new THREE.Color(RAIL[v]);
  const wood = new THREE.Color(0x7a5a38), dark = new THREE.Color(0x24272b), steel = new THREE.Color(0x4a5056), glass = new THREE.Color(0x7f98a6);
  const pos: number[] = [], col: number[] = [];
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, k: THREE.Color, hint: THREE.Vector3) => {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    if (n.dot(hint) < 0) { const t = b; b = c; c = t; }
    for (const q of [a, b, c]) { pos.push(q.x, q.y, q.z); col.push(k.r, k.g, k.b); }
  };
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, k: THREE.Color, hint: THREE.Vector3) => { tri(a, b, c, k, hint); tri(a, c, d, k, hint); };
  const yTop = D - 0.1 * M, yKeel = -0.1 * M, wall = 0.05 * M, floorY = yKeel + 0.11 * M;
  // stations from the transom (-1) to the bow stem (+1): x as a share of half-length, beam as a share of B/2, and the sheer's rise at the bow
  const ST: Array<[number, number, number]> = [[-1, 0.85, 0], [-0.6, 0.95, 0], [-0.1, 1, 0], [0.35, 0.95, 0.01], [0.65, 0.7, 0.03], [0.85, 0.4, 0.05], [1, 0.02, 0.07]];
  const hl = L / 2, hb = B / 2;
  type Sec = { gt: THREE.Vector3[]; ch: THREE.Vector3[]; kl: THREE.Vector3; gi: THREE.Vector3[]; fl: THREE.Vector3[]; fc: THREE.Vector3; x: number };
  const secs: Sec[] = ST.map(([sx, bf, rise]) => {
    const x = sx * hl, w = hb * bf, top = yTop + rise * M;
    const V = (px: number, py: number, pz: number) => new THREE.Vector3(px, py, pz);
    return {
      x,
      gt: [V(x, top, -w), V(x, top, w)], ch: [V(x, yKeel + 0.14 * M, -w * 0.72), V(x, yKeel + 0.14 * M, w * 0.72)], kl: V(x, yKeel, 0),
      gi: [V(x, top, -(w - wall)), V(x, top, w - wall)], fl: [V(x, floorY + 0.03 * M, -w * 0.6), V(x, floorY + 0.03 * M, w * 0.6)], fc: V(x, floorY, 0),
    };
  });
  for (let i = 0; i < secs.length - 1; i++) {
    const A = secs[i], C = secs[i + 1], up = new THREE.Vector3(0, 1, 0);
    for (const s of [0, 1]) {
      const out = new THREE.Vector3(0, 0, s ? 1 : -1), outLow = new THREE.Vector3(0, -0.8, s ? 1 : -1);
      quad(A.gt[s], C.gt[s], C.ch[s], A.ch[s], hull, out);                       // topsides
      quad(A.ch[s], C.ch[s], C.kl, A.kl, bottom, outLow);                       // bottom paint
      const inw = new THREE.Vector3(0, 0.3, s ? -1 : 1);
      quad(A.gi[s], C.gi[s], C.fl[s], A.fl[s], inside, inw);                   // the inside of the side
      quad(A.fl[s], C.fl[s], C.fc, A.fc, floorC, up);                           // the floor
      quad(A.gt[s], C.gt[s], C.gi[s], A.gi[s], rail, up);                       // the gunwale cap, a light line
    }
  }
  const T = secs[0], back = new THREE.Vector3(-1, 0, 0);
  quad(T.gt[0], T.gt[1], T.ch[1], T.ch[0], hull, back); tri(T.ch[0], T.ch[1], T.kl, bottom, back);   // the transom
  const T2 = secs[0]; quad(T2.gi[0], T2.gi[1], new THREE.Vector3(T2.x, floorY + 0.03 * M, T2.fl[1].z), new THREE.Vector3(T2.x, floorY + 0.03 * M, T2.fl[0].z), inside, new THREE.Vector3(1, 0, 0));
  const box = (w: number, h: number, d: number, cx: number, cy: number, cz: number, k: THREE.Color, rotZ = 0) => {
    const bg = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    if (rotZ) bg.rotateZ(rotZ);
    bg.translate(cx, cy, cz);
    const p = bg.getAttribute('position');
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); col.push(k.r, k.g, k.b); }
    bg.dispose();
  };
  const seatY = yTop - 0.1 * M;
  for (const x of kind === 'skiff' ? [-0.3, 0.9] : [-0.1, 0.8]) box(0.2 * M, 0.04 * M, B * 0.84, x * M, seatY, 0, wood);   // thwarts
  if (kind === 'skiff') {
    box(0.3 * M, 0.34 * M, 0.34 * M, -hl - 0.05 * M, yTop - 0.05 * M, 0, dark);                  // the 25 hp outboard on the transom: cowling
    box(0.14 * M, 0.5 * M, 0.12 * M, -hl - 0.05 * M, yKeel - 0.1 * M, 0, steel);                  // and the leg
    box(0.4 * M, 0.04 * M, 0.5 * M, -hl + 0.7 * M, yTop + 0.18 * M, 0, glass);                    // a small windscreen
    box(0.04 * M, 0.2 * M, 0.5 * M, -hl + 0.7 * M, yTop + 0.06 * M, 0, steel);
  } else if (variant % 2 === 0) {
    for (const sz of [-1, 1]) {                                                                    // oars shipped along the floor, blades aft
      box(1.9 * M, 0.025 * M, 0.025 * M, 0.2 * M, floorY + 0.09 * M, sz * B * 0.3, wood);
      box(0.4 * M, 0.02 * M, 0.09 * M, -0.95 * M - 0.2 * M, floorY + 0.09 * M, sz * B * 0.3, wood);
    }
  } else {
    box(0.2 * M, 0.26 * M, 0.2 * M, -hl - 0.03 * M, yTop - 0.02 * M, 0, dark);                    // a little kicker motor on the transom
    box(0.08 * M, 0.4 * M, 0.08 * M, -hl - 0.03 * M, yKeel - 0.06 * M, 0, steel);
  }
  // a pale foam collar at the waterline and a short wake aft: opaque vertex color in the same mesh (no extra draw call or shadow caster), so a hull reads from the air as a bright shape on the water, not a dark speck
  const foam = new THREE.Color(0xdde8e8), foamFar = new THREE.Color(0x8aa4ac), fy = 0.025 * M, up0 = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < secs.length - 1; i++) {
    const a = ST[i], c = ST[i + 1], xa = a[0] * hl, xc = c[0] * hl, ia = hb * a[1], ic = hb * c[1], oa = ia + 0.2 * M, oc = ic + 0.14 * M;
    for (const s of [-1, 1]) quad(new THREE.Vector3(xa, fy, s * ia * 0.9), new THREE.Vector3(xc, fy, s * ic * 0.9), new THREE.Vector3(xc, fy, s * oc), new THREE.Vector3(xa, fy, s * oa), foam, up0);
  }
  const wl = L * 0.55, w0 = hb * 0.6;
  for (const s of [-1, 1]) {
    quad(new THREE.Vector3(-hl, fy, s * w0 * 0.4), new THREE.Vector3(-hl - wl, fy, s * (w0 + 0.22 * M)), new THREE.Vector3(-hl - wl, fy, s * (w0 + 0.1 * M)), new THREE.Vector3(-hl, fy, s * w0 * 0.25), foamFar, up0);
  }
  quad(new THREE.Vector3(-hl, fy, -w0 * 0.4), new THREE.Vector3(-hl, fy, w0 * 0.4), new THREE.Vector3(-hl - wl * 0.5, fy, w0 * 0.45), new THREE.Vector3(-hl - wl * 0.5, fy, -w0 * 0.45), foamFar, up0);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const mat = kitMaterial('boat_paint');
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true; mesh.receiveShadow = true;
  g.add(mesh);
  g.userData.kind = kind;
  return g;
}

/** Hull paint of the harbor boat: deep red, navy and bottle green, all against a white house so it reads from the air on blue-green water. */
const HARBOR_HULLS = [0xa83228, 0x1f3f78, 0x1f5a45];

/**
 * The harbor boat: a 32 ft cabin cruiser (9.8 m long, 3.4 m beam), the one big hull at a marina. Local origin at the waterline, bow at +x. One vertex-colored
 * mesh on `boat_paint` (hull with a white stripe and dark bottom paint, teak deck, white house with dark windows and a hardtop, mast with a radar bar,
 * swim platform, fenders, a pale foam collar and wake lying at the waterline), so it is one draw call and one shadow caster like any other boat. Presentation only.
 */
export function harborBoatGroup(variant = 0): THREE.Group {
  const g = new THREE.Group();
  const L = 9.8 * M, B = 3.4 * M, hl = L / 2, hb = B / 2;
  const v = ((variant % HARBOR_HULLS.length) + HARBOR_HULLS.length) % HARBOR_HULLS.length;
  const hull = new THREE.Color(HARBOR_HULLS[v]), bottom = hull.clone().multiplyScalar(0.42), stripe = new THREE.Color(0xf1efe6), deck = new THREE.Color(0xc9b48a);
  const house = new THREE.Color(0xf4f2ea), roofC = new THREE.Color(0xdfe3e0), glass = new THREE.Color(0x24394a), steel = new THREE.Color(0x6b7378), seat = new THREE.Color(0x9a8660), fender = new THREE.Color(0xfafafa);
  const pos: number[] = [], col: number[] = [];
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, k: THREE.Color, hint: THREE.Vector3) => {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    if (n.dot(hint) < 0) { const t = b; b = c; c = t; }
    for (const q of [a, b, c]) { pos.push(q.x, q.y, q.z); col.push(k.r, k.g, k.b); }
  };
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, k: THREE.Color, hint: THREE.Vector3) => { tri(a, b, c, k, hint); tri(a, c, d, k, hint); };
  const bx = (w: number, h: number, d: number, cx: number, cy: number, cz: number, k: THREE.Color) => {
    const bg = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    bg.translate(cx, cy, cz);
    const p = bg.getAttribute('position');
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); col.push(k.r, k.g, k.b); }
    bg.dispose();
  };
  const yTop = 1.0 * M, yChine = -0.3 * M, yKeel = -0.65 * M, yStripe = 0.18 * M;
  // stations from the transom (-1) to the stem (+1): x share of the half length, beam share, the sheer's rise toward the bow
  const ST: Array<[number, number, number]> = [[-1, 0.88, 0], [-0.55, 0.98, 0.02], [-0.05, 1, 0.08], [0.4, 0.92, 0.2], [0.7, 0.66, 0.36], [0.9, 0.34, 0.5], [1, 0.03, 0.58]];
  const wlK = (top: number) => 1 - 0.3 * (top / (top - yChine));   // hull half beam at the waterline, as a share of the sheer's (the side is a straight line gunwale to chine)
  type Sec = { x: number; w: number; top: number; gt: THREE.Vector3[]; gs: THREE.Vector3[]; wl: THREE.Vector3[]; ch: THREE.Vector3[]; kl: THREE.Vector3 };
  const secs: Sec[] = ST.map(([sx, bf, rise]) => {
    const x = sx * hl, w = hb * bf, top = yTop + rise * M, ts = (top - yStripe) / (top - yChine), tw = top / (top - yChine);
    const at = (t: number, s: number) => V(x, top + (yChine - top) * t, s * w * (1 - 0.3 * t));
    return { x, w, top, gt: [at(0, -1), at(0, 1)], gs: [at(ts, -1), at(ts, 1)], wl: [at(tw, -1), at(tw, 1)], ch: [at(1, -1), at(1, 1)], kl: V(x, yKeel, 0) };
  });
  for (let i = 0; i < secs.length - 1; i++) {
    const A = secs[i], C = secs[i + 1];
    for (const s of [0, 1]) {
      const out = V(0, 0, s ? 1 : -1), outLow = V(0, -0.8, s ? 1 : -1);
      quad(A.gt[s], C.gt[s], C.gs[s], A.gs[s], stripe, out);        // the white cove stripe under the rail
      quad(A.gs[s], C.gs[s], C.wl[s], A.wl[s], hull, out);          // topsides
      quad(A.wl[s], C.wl[s], C.ch[s], A.ch[s], bottom, outLow);     // bottom paint, above the chine
      quad(A.ch[s], C.ch[s], C.kl, A.kl, bottom, outLow);
    }
    quad(A.gt[0], C.gt[0], C.gt[1], A.gt[1], deck, V(0, 1, 0));     // the deck, closed from rail to rail
  }
  const T = secs[0], back = V(-1, 0, 0);
  quad(T.gt[0], T.gt[1], T.gs[1], T.gs[0], stripe, back); quad(T.gs[0], T.gs[1], T.wl[1], T.wl[0], hull, back);
  quad(T.wl[0], T.wl[1], T.ch[1], T.ch[0], bottom, back); tri(T.ch[0], T.ch[1], T.kl, bottom, back);   // the transom
  const yd = yTop, cabX0 = -0.3 * hl, cabX1 = 0.38 * hl, cabW = B * 0.66, cabH = 1.55 * M;
  // the house: white walls, a band of dark windows on each side and across the front, a hardtop that runs aft over the cockpit on four posts
  bx(cabX1 - cabX0, cabH, cabW, (cabX0 + cabX1) / 2, yd + cabH / 2, 0, house);
  for (const s of [-1, 1]) bx((cabX1 - cabX0) * 0.8, 0.5 * M, 0.04 * M, (cabX0 + cabX1) / 2 - 0.05 * M, yd + 1.0 * M, s * (cabW / 2 + 0.015 * M), glass);
  bx(0.04 * M, 0.5 * M, cabW * 0.86, cabX1 + 0.015 * M, yd + 1.0 * M, 0, glass);
  const roofX0 = -0.62 * hl, roofX1 = cabX1 + 0.25 * M, roofW = B * 0.8;
  bx(roofX1 - roofX0, 0.1 * M, roofW, (roofX0 + roofX1) / 2, yd + cabH + 0.05 * M, 0, roofC);
  for (const s of [-1, 1]) bx(0.08 * M, cabH, 0.08 * M, roofX0 + 0.12 * M, yd + cabH / 2, s * (roofW / 2 - 0.1 * M), house);
  bx(0.06 * M, 2.4 * M, 0.06 * M, 0.0, yd + cabH + 0.1 * M + 1.2 * M, 0, steel);                 // mast
  bx(0.06 * M, 0.06 * M, 1.1 * M, 0.0, yd + cabH + 0.1 * M + 1.8 * M, 0, steel);                 // radar bar
  bx(1.3 * M, 0.34 * M, 2.1 * M, -hl + 1.0 * M + 0.35 * M, yd + 0.17 * M, 0, seat);              // the cockpit's bench across the transom
  bx(0.9 * M, 0.06 * M, B * 0.8, -hl - 0.45 * M, 0.02 * M, 0, deck);                              // swim platform, just above the water
  for (const s of [-1, 1]) for (const fx of [-0.5, 0.0, 0.5]) bx(0.16 * M, 0.5 * M, 0.16 * M, fx * hl, yd - 0.15 * M, s * (secs[2].w * 0.83 + 0.16 * M), fender);   // fenders on both flanks
  bx(0.05 * M, 0.5 * M, 0.05 * M, 0.78 * hl, yd + 0.25 * M, 0, steel);                            // bow pulpit post
  // a pale foam collar at the waterline and a long wake aft, opaque vertex color in the same mesh (no extra draw call or shadow caster)
  const foam = new THREE.Color(0xe4eeee), foamFar = new THREE.Color(0x93aab2), fy = 0.03 * M, up0 = V(0, 1, 0);
  for (let i = 0; i < ST.length - 1; i++) {
    const a = secs[i], c = secs[i + 1], ia = a.w * wlK(a.top), ic = c.w * wlK(c.top);
    for (const s of [-1, 1]) quad(V(a.x, fy, s * ia * 0.95), V(c.x, fy, s * ic * 0.95), V(c.x, fy, s * (ic + 0.3 * M)), V(a.x, fy, s * (ia + 0.35 * M)), foam, up0);
  }
  const wl = L * 0.6, w0 = hb * 0.7;
  for (const s of [-1, 1]) quad(V(-hl, fy, s * w0 * 0.5), V(-hl - wl, fy, s * (w0 + 0.9 * M)), V(-hl - wl, fy, s * (w0 + 0.45 * M)), V(-hl, fy, s * w0 * 0.2), foamFar, up0);
  quad(V(-hl - 0.9 * M, fy, -w0 * 0.55), V(-hl - 0.9 * M, fy, w0 * 0.55), V(-hl - wl * 0.55, fy, w0 * 0.5), V(-hl - wl * 0.55, fy, -w0 * 0.5), foamFar, up0);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, kitMaterial('boat_paint'));
  mesh.castShadow = true; mesh.receiveShadow = true;
  g.add(mesh);
  g.userData.kind = 'harbor_boat';
  return g;
}

/**
 * The pier's foundation and its way on to the land: `opts.ground` is the bed or bank under the pier (height against the water level the pier stands on, local x across, z along).
 * Piles run to it, the deck rides up with the bank as a gentle boardwalk where the ground is above the deck (so it never sinks into the sand), and where there is no ground
 * function (the kit audits) the old fixed-length piles stay.
 */
function pier(def: KitPieceDef, seed: number, marina: boolean, opts?: BuildOpts): THREE.Group {
  const p = new Parts(seed);
  const W = (marina ? 4.5 : 3) * M, D = def.cellsZ * CELL, hw = W / 2, hd = D / 2;
  const gnd = (lx: number, lz: number): number => { const v = opts?.ground?.(lx, lz); return v !== undefined && Number.isFinite(v) ? v : -1.65 * M; };
  /** The deck's top at z: the standard height, or the bank's (plus a board) where the ground is higher. */
  const top = (lz: number): number => Math.max(DECK, gnd(-hw, lz) + 0.03, gnd(0, lz) + 0.03, gnd(hw, lz) + 0.03);
  /** A timber along z from z0 to z1 whose top follows `top` (tilted), `h` thick, its top `drop` under the deck. */
  const rail = (w: number, h: number, x: number, z0: number, z1: number, drop: number): THREE.BufferGeometry => {
    const t0 = top(z0), t1 = top(z1), len = Math.hypot(z1 - z0, t1 - t0);
    return new THREE.BoxGeometry(w, h, len).rotateX(-Math.atan2(t1 - t0, z1 - z0)).translate(x, (t0 + t1) / 2 - drop - h / 2, (z0 + z1) / 2);
  };
  const pile = (x: number, z: number, topY: number): THREE.BufferGeometry | null => {
    const bot = Math.min(gnd(x, z), topY - 0.5 * M) - 0.15 * M;
    if (bot < -0.1 * M) wetPiles.push([x, z]);
    return topY - bot > 0.2 * M ? cylY(0.14 * M, topY - bot, x, bot, z, 8) : null;
  };
  const wetPiles: Array<[number, number]> = [];
  p.layer = 'stakes';
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.add('trim', box(0.012, 0.09, 0.012, sx * (def.cellsX * CELL / 2 - 0.03), -0.02, sz * (hd - 0.03)));
  // foundation: the piles, in pairs every 2.5 m, driven to the bed
  p.layer = 'foundation';
  const rows = Math.floor(D / (2.5 * M));
  for (let i = 0; i <= rows; i++) { const z = -hd + 0.25 * M + i * (D - 0.5 * M) / rows; for (const sx of [-1, 1]) { const g = pile(sx * (hw - 0.2 * M), z, top(z) + 0.1 * M); if (g) p.add('wood_dark', g); } }
  // frame: the stringers and cross beams under the deck
  p.layer = 'frame';
  for (const sx of [-1, 0, 1]) for (let i = 0; i < rows; i++) { const za = -hd + 0.1 * M + i * (D - 0.2 * M) / rows, zb = -hd + 0.1 * M + (i + 1) * (D - 0.2 * M) / rows; p.add('wood_mid', rail(0.15 * M, 0.25 * M, sx * (hw - 0.25 * M), za, zb, 0.05 * M)); }
  for (let i = 0; i <= rows; i++) { const z = -hd + 0.25 * M + i * (D - 0.5 * M) / rows; p.add('wood_mid', box(W, 0.15 * M, 0.15 * M, 0, top(z) - 0.36 * M, z)); }
  // deck: boards across, a hand's width apart
  p.layer = 'deck';
  const n = Math.floor(D / (0.28 * M));
  for (let i = 0; i < n; i++) { const z = -hd + 0.14 * M + i * 0.28 * M; p.add('deck', box(W, 0.06 * M, 0.2 * M, 0, top(z) - 0.08 * M, z)); }
  // the marina's T-head at the water end (-z): a cross pier 9 m wide
  if (marina) {
    const tw = 9 * M, td = 3 * M, z0 = -hd + td / 2;
    for (let i = 0; i < Math.floor(tw / (0.28 * M)); i++) p.add('deck', box(0.2 * M, 0.06 * M, td, -tw / 2 + 0.14 * M + i * 0.28 * M, DECK - 0.08 * M, z0));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const g = pile(sx * (tw / 2 - 0.2 * M), z0 + sz * (td / 2 - 0.2 * M), DECK + 0.1 * M); if (g) p.add('wood_dark', g); }
    p.add('wood_mid', box(tw, 0.25 * M, 0.15 * M, 0, DECK - 0.3 * M, z0));
  }
  // roof: the marina's boat shed on the shore end, open on the water side (a gabled roof on posts, boats haul out under it)
  p.layer = 'roof';
  if (marina) {
    const sz = hd - 3.2 * M, L = 6 * M;
    for (const sx of [-1, 1]) for (const k of [0, 1, 2]) p.add('wood_dark', cylY(0.1 * M, 2.8 * M, sx * (hw - 0.1 * M), DECK, sz - L / 2 + k * L / 2, 6));
    p.add('metal_roof', box(W + 0.6 * M, 0.06 * M, L + 0.6 * M, 0, 0, 0).rotateX(0.0).translate(0, DECK + 2.9 * M, sz));
    p.add('board_batten', box(W, 1.9 * M, 0.08 * M, 0, DECK + 0.8 * M, sz + L / 2));
  }
  // openings: cleats, rubber bumpers, the ladder, the lamp, the fuel pump
  p.layer = 'openings';
  for (let i = 0; i < Math.floor(D / (1.6 * M)); i++) { const z = -hd + 0.5 * M + i * 1.6 * M; for (const sx of [-1, 1]) { p.add('iron', box(0.18 * M, 0.06 * M, 0.05 * M, sx * (hw - 0.12 * M), DECK, z)); p.add('rubber', box(0.08 * M, 0.3 * M, 0.35 * M, sx * (hw + 0.02 * M), DECK - 0.3 * M, z)); } }
  const ladderZ = -hd + 0.4 * M;
  for (const sx of [-0.18, 0.18]) p.add('steel', pipe([sx * M + hw - 0.5 * M, DECK, ladderZ], [sx * M + hw - 0.5 * M, -0.7 * M, ladderZ - 0.05 * M], 0.02 * M, 5));
  for (let k = 0; k < 4; k++) p.add('steel', box(0.36 * M, 0.025 * M, 0.025 * M, hw - 0.5 * M, DECK - 0.15 * M - k * 0.3 * M, ladderZ - 0.02 * M));
  p.add('wood_dark', cylY(0.06 * M, 2.4 * M, -hw + 0.2 * M, DECK, hd - 0.3 * M, 6));
  p.add('lamp', box(0.25 * M, 0.08 * M, 0.25 * M, -hw + 0.2 * M, DECK + 2.35 * M, hd - 0.3 * M));
  if (marina) {
    p.add('paint_red', box(0.45 * M, 1.3 * M, 0.35 * M, hw - 0.3 * M, DECK, hd - 5.5 * M));   // the fuel pump
    p.add('steel', pipe([hw - 0.3 * M, DECK + 1.1 * M, hd - 5.5 * M], [hw + 0.2 * M, DECK + 0.6 * M, hd - 5.2 * M], 0.025 * M, 5));
    p.add('rubber', pipe([-hw + 0.3 * M, DECK - 0.5 * M, hd - 6 * M], [-hw + 0.3 * M, -1.0 * M, -hd + 4 * M], 0.025 * M, 5));       // the bubbler's air line down to the diffusers
  }
  p.layer = 'interior';
  p.add('rubber', box(0.3 * M, 0.3 * M, 0.3 * M, -hw + 0.4 * M, DECK, hd - 1.2 * M));   // a coil of dock line by the lamp post
  p.collide({ x0: -hw, z0: -hd, x1: -hw + 0.04, z1: hd }, { x0: hw - 0.04, z0: -hd, x1: hw, z1: hd }, { x0: -hw, z0: hd - 0.04, x1: hw, z1: hd }, { x0: -hw, z0: -hd, x1: hw, z1: -hd + 0.04 });
  const g = p.finish();
  g.userData.chimneyTop = null;
  g.userData.keep = ['frame', 'foundation', 'deck'];
  // boats: one per slip, alongside the deck on both sides near the water end (the marina's along the finger berths; its harbor boat lies along the T-head)
  const boats: Array<{ g: THREE.Group; kind: 'jon_boat' | 'skiff'; wet: boolean }> = [];
  const slips = marina ? 6 : 2;
  for (let i = 0; i < slips; i++) {
    const side = i % 2 === 0 ? -1 : 1, kind = i < slips / 2 ? 'skiff' : 'jon_boat';
    const b = boatGroup(kind, i + Math.floor(seed));
    const z = -hd + (marina ? 6 * M : 2.2 * M) + Math.floor(i / 2) * 5 * M;   // (the marina's first berths clear the T-head: a skiff is 4.9 m long and the T-head is 3 m deep)
    b.position.set(side * (hw + (kind === 'skiff' ? 1.1 : 0.85) * M), -0.15 * M, z);
    b.rotation.y = Math.PI / 2;
    b.visible = false;
    g.add(b);
    // a berth whose water is too shallow to float the hull (the bed under it is within a hand of the surface) is dry: its boat is in the shed, not drawn on the sand
    const L = (kind === 'skiff' ? 5.2 : 4.0) * M, bx = b.position.x;
    const wet = [-0.5, 0, 0.5].every(k => gnd(bx, z + k * L) < -0.3 * M);
    boats.push({ g: b, kind, wet });
  }
  g.userData.boats = boats;
  // the marina's harbor boat: a 32 ft cruiser moored along the T-head's water face (parallel to it, a fender's width off the deck edge); the world shows it when the harbor is busy
  if (marina) {
    const hb = harborBoatGroup(Math.floor(seed)), bz = -hd - 2.15 * M, hbL = 9.8 * M;
    hb.position.set(0, -0.02 * M, bz);
    hb.visible = false;
    g.add(hb);
    const wet = [-0.5, 0, 0.5].every(k => [-1.5 * M, 0, 1.5 * M].every(dz => gnd(k * hbL, bz + dz) < -0.9 * M));
    g.userData.harbor = { g: hb, wet };
  }
  g.userData.wetPiles = wetPiles;   // (pier-local x, z of every pile standing in water: the water shader rings them)
  return g;
}

export const DOCK_BUILDERS: Record<string, (def: KitPieceDef, seed?: number, opts?: BuildOpts) => THREE.Group> = {
  boat_dock: (def, seed = 1, opts) => pier(def, seed, false, opts),
  marina: (def, seed = 1, opts) => pier(def, seed, true, opts),
};
