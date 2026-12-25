/**
 * What a raid left standing (sim/raidDamage.ts), drawn where it happened and kept until the family mends it: a gap in the fence (broken
 * posts, a fallen panel, splintered planks, trampled dirt), a gate wrenched off its hinges (the leaf on the ground against a bent post, a
 * dangling chain), a burned wreck (a charred, blackened patch with fallen beams and a ring of ash). One merged mesh with vertex colors:
 * a single draw call, built only when the list changes, and none at all on a place with no damage. Scale: 1 unit = 6 m.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { RaidDamage } from '../../sim/raidDamage';
import { mulberry32 } from '../../sim/rng';
import { addNightFill } from '../../engine/world/materials/nightFill';
import { VEG_NIGHT } from '../../engine/world/trees/treeGeometry';

type Ground = (x: number, z: number) => number;

function part(geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  // (1.5x: a palisade stands 0.35 tall at this scale, and the wreck has to read from the diorama camera too)
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x * 1.5, y * 1.5, z * 1.5), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1.5, 1.5, 1.5)));
  const c = new THREE.Color(color), n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);

/** Like `part`, but at true size (no 1.5x): for marks on a house wall, whose size is fixed by the wall they sit on. */
function raw(geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)));
  const c = new THREE.Color(color), n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
const hashOf = (id: string): number => { let h = 0; for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };

const BLOCK: Record<string, number[]> = { stone: [0x5f6266, 0x4c5157, 0x72726e, 0x585a58], concrete: [0xa9a8a3, 0x8c8b87, 0xb7b6b0], container: [0x7a3a2a, 0x2f4a6a, 0x5a5d60] };

/** A wall that fell (local frame: +x along the wall, +z outward): the stumps either side, the heap in the gap, blocks thrown out, the dust. */
function collapsePieces(d: Pick<RaidDamage, 'id' | 'mat'>): THREE.BufferGeometry[] {
  const r = mulberry32(hashOf(d.id) + 11), out: THREE.BufferGeometry[] = [], cols = BLOCK[d.mat ?? 'stone'];
  const c = () => cols[Math.floor(r() * cols.length)];
  out.push(groundPatch(r, 0.98, 0x544d42, 0, 0.007, 0.05));                                  // dust and trampled ground
  // the stumps: a stepped, jagged top where the wall broke off
  // (the hole cut in the drawn wall is GAP wide: the stumps reach its edges, or a strip of lawn showed between the wall's clean end and the ruin)
  for (const sx of [-1, 1]) {
    const h = 0.44 - r() * 0.05;
    const steps: Array<[number, number]> = [[0.94, h], [0.72, h * 0.72], [0.54, h * 0.42]];
    if (d.mat === 'concrete' || d.mat === 'container') { for (const [x, y] of steps) out.push(raw(box(x > 0.9 ? 0.34 : 0.22, y, 0.17), c(), sx * x, y / 2, 0)); }
    else for (const [x, y] of steps) {
      // laid stone: courses of blocks, not one flat slab beside a cobbled wall
      const w = x > 0.9 ? 0.34 : 0.2, n = Math.max(3, Math.round(y / 0.075)), ch = y / n;
      for (let k = 0; k < n; k++) for (let i = 0, m = Math.round(w / 0.11); i < m; i++) { const bw = w / m, off = k % 2 ? 0.012 : -0.012; out.push(raw(box(bw - 0.006, ch - 0.005, 0.165 + r() * 0.02), c(), sx * x - w / 2 + bw * (i + 0.5) + off, ch * (k + 0.5), (r() - 0.5) * 0.012)); }
    }
    out.push(raw(box(0.12, 0.09, 0.15), c(), sx * 0.7, h * 0.72 + 0.035, 0.01, 0, r() * 0.3, sx * 0.3));                       // a leaning block on the broken edge
  }
  // the heap in the gap, and blocks thrown to both sides
  for (let i = 0; i < 22; i++) {
    const x = (r() - 0.5) * 1.0, k = 1 - Math.abs(x) / 0.55, s = 0.05 + r() * 0.08;
    out.push(raw(box(s * (1 + r()), s, s * (0.9 + r() * 0.6)), c(), x, s / 2 + Math.max(0, k) * r() * 0.11, (r() - 0.5) * 0.3, (r() - 0.5) * 0.7, r() * 3, (r() - 0.5) * 0.7));
  }
  for (let i = 0; i < 8; i++) { const s = 0.04 + r() * 0.06; out.push(raw(box(s * 1.4, s, s), c(), (r() - 0.5) * 1.3, s / 2, (r() > 0.5 ? 1 : -1) * (0.2 + r() * 0.3), 0, r() * 3, 0)); }
  if (d.mat === 'concrete') for (let i = 0; i < 4; i++) out.push(raw(box(0.008, 0.2 + r() * 0.12, 0.008), 0x6a4a35, (r() - 0.5) * 0.5, 0.14, (r() - 0.5) * 0.18, (r() - 0.5) * 0.9, 0, (r() - 0.5) * 0.9));   // bent rebar
  if (d.mat === 'container') out.push(raw(box(0.5, 0.23, 0.23), cols[0], 0.05, 0.1, 0.22, 0.3, 0.5, 0.25));                    // a box that came down off the stack
  return out;
}

/** A heap where something blew up: a crater, lumps of earth and broken masonry, splintered boards, a few bricks. */
export function rubblePieces(d: Pick<RaidDamage, 'id'>): THREE.BufferGeometry[] {
  const r = mulberry32(hashOf(d.id) + 5), out: THREE.BufferGeometry[] = [];
  const grey = [0x7b776e, 0x5f5b54, 0x8b857a, 0x4a4540, 0x6a5a48];
  for (const [k, col, y] of [[0.52, 0x3d3428, 0.006], [0.4, 0x2a241e, 0.009], [0.22, 0x18140f, 0.012]] as const) out.push(groundPatch(r, k, col, 0, y, 0));   // earth thrown out, the scorched ring, the crater
  for (let i = 0; i < 11; i++) { const s = 0.035 + r() * 0.07, a = r() * Math.PI * 2, rr = 0.06 + r() * 0.3; out.push(raw(new THREE.IcosahedronGeometry(1, 0), grey[i % grey.length], Math.cos(a) * rr, s * 0.35 + (rr < 0.15 ? 0.04 : 0), Math.sin(a) * rr, r() * 3, r() * 3, 0, s * 1.2, s * 0.7, s)); }
  for (let i = 0; i < 5; i++) out.push(raw(box(0.2 + r() * 0.16, 0.012, 0.035), i % 2 ? 0x6b5a45 : 0x8a7355, (r() - 0.5) * 0.5, 0.03 + r() * 0.05, (r() - 0.5) * 0.5, (r() - 0.5) * 0.5, r() * 3, (r() - 0.5) * 0.5));
  for (let i = 0; i < 5; i++) out.push(raw(box(0.045, 0.02, 0.022), 0x8a4a3a, (r() - 0.5) * 0.7, 0.012, (r() - 0.5) * 0.7, 0, r() * 3, 0));
  return out;
}

/** A ragged flat patch of burnt or trampled ground (a disc's clean many-sided rim read as a mat laid on the lawn). */
function groundPatch(r: () => number, rad: number, color: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.CircleGeometry(1, 26), p = g.attributes.position;
  let k = 1;
  for (let i = 1; i < p.count - 1; i++) { k = Math.max(0.72, Math.min(1.14, k + (r() - 0.5) * 0.3)); p.setXY(i, p.getX(i) * k, p.getY(i) * k); }
  p.setXY(p.count - 1, p.getX(1), p.getY(1));
  return raw(g, color, x, y, z, -Math.PI / 2, 0, r() * 6, rad, rad, 1);
}

/** Soot on a house wall (local: origin at the wall's foot, +z outward): a fan of black blots rising from the ground, streaks above, and a scorched patch on the ground. */
export function scorchPieces(d: Pick<RaidDamage, 'id' | 'w'>): THREE.BufferGeometry[] {
  const r = mulberry32(hashOf(d.id) + 3), out: THREE.BufferGeometry[] = [], span = Math.min(0.6, (d.w ?? 1.2) / 3);
  const cx = (r() - 0.5) * span, sooty = [0x17130f, 0x2a211b, 0x3a2c25];
  for (const [k, col, y] of [[1, 0x2b241c, 0.006], [0.7, 0x1c1713, 0.009]] as const) out.push(groundPatch(r, 0.38 * k, col, cx, y, 0.42));   // scorched ground at its foot
  // the fan, widest low and narrowing up: overlapping ragged blots with tongues, not clean discs (which read as a brown door painted on the wall)
  const blot = (x: number, y: number, rx: number, ry: number, z: number, col: number): void => {
    const g = new THREE.CircleGeometry(1, 14), p = g.attributes.position;
    for (let i = 1; i < p.count - 1; i++) { const k = 0.72 + r() * 0.5 + (p.getY(i) > 0.4 ? r() * 0.35 : 0); p.setXY(i, p.getX(i) * k, p.getY(i) * k); }
    p.setXY(p.count - 1, p.getX(1), p.getY(1));
    out.push(raw(g, col, x, Math.max(y, ry * 1.25 + 0.005), z, 0, 0, 0, rx, ry, 1));
  };
  blot(cx, 0.1, 0.27, 0.09, 0.0036, sooty[2]); blot(cx, 0.24, 0.14, 0.1, 0.0037, sooty[2]);   // (browned paint round the edge, then the soot)
  blot(cx, 0.08, 0.2, 0.06, 0.004, sooty[0]);
  for (let i = 0; i < 7; i++) { const u = i / 6; blot(cx + (r() - 0.5) * 0.26 * (1 - u * 0.6), 0.09 + u * 0.2, 0.13 - u * 0.05 + r() * 0.03, 0.06 + r() * 0.03, 0.0042 + i * 0.0002, sooty[i % 3]); }
  for (let i = 0; i < 4; i++) blot(cx + (r() - 0.5) * 0.24, 0.24 + r() * 0.06, 0.018 + r() * 0.012, 0.07 + r() * 0.03, 0.0056, sooty[i % 2]);   // tongues licking up
  for (let i = 0; i < 3; i++) out.push(raw(box(0.06, 0.008, 0.05), 0x2b2520, cx + (r() - 0.5) * 0.5, 0.01, 0.12 + r() * 0.2, 0, r() * 3, 0));                // charred scraps on the ground
  return out;
}

/** Bullet holes in a wall (local as above): a spray of dark pits with pale chips around them, a few long gouges, and splinters on the ground below. */
function pocksPieces(d: Pick<RaidDamage, 'id' | 'w'>): THREE.BufferGeometry[] {
  const r = mulberry32(hashOf(d.id) + 9), out: THREE.BufferGeometry[] = [], span = Math.max(0.3, Math.min(0.7, (d.w ?? 1.2) / 2 - 0.1));
  const ax = (r() - 0.5) * 0.4;
  for (let i = 0; i < 34; i++) {
    const x = ax + (r() + r() - 1) * span, y = 0.07 + (r() + r()) * 0.15, s = 0.005 + r() * 0.004;
    out.push(raw(new THREE.CircleGeometry(s * 1.7, 9), r() > 0.25 ? 0x7a5c40 : 0x94826a, x, y, 0.0035, 0, 0, r() * 3));            // the chipped halo (bare wood, some plaster; small: wide pale rings read as washers stuck on the wall)
    out.push(raw(new THREE.CircleGeometry(s * 1.2, 7), 0x120e0b, x, y, 0.0045));                                                          // the hole
  }
  for (let i = 0; i < 3; i++) { const x = ax + (r() - 0.5) * span * 1.6, y = 0.1 + r() * 0.2; out.push(raw(box(0.1 + r() * 0.1, 0.008, 0.002), 0x2a231d, x, y, 0.005, 0, 0, (r() - 0.5) * 0.9)); }   // gouges where a round skipped
  for (let i = 0; i < 7; i++) out.push(raw(box(0.03 + r() * 0.03, 0.004, 0.008), 0xb89a6a, ax + (r() - 0.5) * span * 1.6, 0.003, 0.03 + r() * 0.1, 0, r() * 3, 0));   // splinters and plaster on the ground
  return out;
}

/**
 * A burned wreck (a shed, a coop, a house that burned down): the ground scorched in an irregular, soft-edged patch (overlapping brown-black blots under a faint
 * halo, not one hard disc), drifts of gray ash, the fallen frame (beams piled across each other and leaning on a stub, split ends), a few standing black posts,
 * the stones of the footing left in a corner and a few dull embers. Vertex colors only; 1.5x like `part`.
 */
export function burnPieces(id: string, r: () => number): THREE.BufferGeometry[] {
  void id;
  const out: THREE.BufferGeometry[] = [];
  const q = (geo: THREE.BufferGeometry, c: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => out.push(raw(geo, c, x * 1.5, y * 1.5, z * 1.5, rx, ry, rz, sx * 1.5, sy * 1.5, sz * 1.5));
  // (a wreck from the air is pale ash with dark timber lying on it, inside a ragged ring of char: black timber on black soot was one dark blob, and the nine-sided discs read as a pit)
  const patch = (rad: number, c: number, x: number, y: number, z: number, kz = 1) => out.push(groundPatch(r, rad * 1.5, c, x * 1.5, y * 1.5, z * 1.5).scale(1, 1, kz));
  const soot = [0x2b2620, 0x352e27, 0x241f1a, 0x3b332b], ashC = [0x8b867c, 0x76716a, 0x9a958a, 0x676259, 0x827a6e], stone = [0x8d8676, 0x777062, 0x9c9483], beamC = [0x241f1b, 0x2f2924, 0x1c1815, 0x3a322b];
  patch(0.6, 0x5a4f3c, 0, 0.003, 0, 0.9);                                                                                  // where the heat browned the grass
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2 + r() * 0.5, d = 0.22 + r() * 0.22; patch(0.13 + r() * 0.12, soot[i % soot.length], Math.cos(a) * d, 0.0045 + i * 0.0006, Math.sin(a) * d * 0.9); }
  for (let i = 0; i < 7; i++) patch(0.1 + r() * 0.11, ashC[i % ashC.length], (r() - 0.5) * 0.52, 0.0115 + i * 0.0007, (r() - 0.5) * 0.4, 0.8);   // drifts of ash over the floor
  // the fallen frame: beams lying every way, three leaning on a stub, split and charred
  for (let i = 0; i < 8; i++) {
    const len = 0.32 + r() * 0.34, th = 0.026 + r() * 0.016, lean = i < 3, tilt = lean ? 0.35 + r() * 0.35 : (r() - 0.5) * 0.18;
    q(new THREE.BoxGeometry(len, th, th * (0.9 + r() * 0.4)), beamC[i % beamC.length], (r() - 0.5) * 0.46, th + Math.abs(Math.sin(tilt)) * len / 2 + (lean ? 0 : (i % 3) * 0.024), (r() - 0.5) * 0.4, lean ? 0 : (r() - 0.5) * 0.08, r() * Math.PI, tilt);
  }
  for (let i = 0; i < 3; i++) { const h = 0.16 + r() * 0.18, px = (r() - 0.5) * 0.7, pz = (r() - 0.5) * 0.55; q(new THREE.BoxGeometry(0.03, h, 0.03), beamC[i], px, h / 2 + 0.012, pz, 0.05, r(), 0.1 * (r() - 0.5)); }   // standing posts, snapped and blackened
  for (let i = 0; i < 5; i++) q(new THREE.BoxGeometry(0.07 + r() * 0.04, 0.036 + r() * 0.025, 0.06 + r() * 0.03), stone[i % 3], -0.3 + i * 0.06, 0.035, 0.34 + (i % 2) * 0.03, 0, r() * 0.5, 0);   // footing stones, still in line
  // what stands of the house: three walls burned down to a ragged line, laid up course by course so the break runs down in steps of one timber (slabs of one height each read as gray
  // boxes set in a row). Charred timber, a little ash-gray on the burned top course, no two neighbors one tone.
  const CH = 0.052, wallC = [0x4a4038, 0x3a322c, 0x574b40, 0x433931], topC = [0x857c70, 0x6f665b];
  for (const [wx, wz, len, ry, hs] of [[-0.02, 0.3, 0.7, 0, [0.12, 0.2, 0.3, 0.16, 0.1]], [-0.02, -0.3, 0.7, 0, [0.28, 0.14, 0.08, 0.22, 0.18]], [-0.38, 0.0, 0.5, Math.PI / 2, [0.34, 0.26, 0.18, 0.3, 0.12]]] as Array<[number, number, number, number, number[]]>) {
    const seg = len / hs.length;
    for (let k = 0; k * CH < 0.34; k++) for (let i = 0; i < hs.length;) {
      if (hs[i] < (k + 0.6) * CH) { i++; continue; }
      let j = i; while (j + 1 < hs.length && hs[j + 1] >= (k + 0.6) * CH) j++;
      // (a run of the course: from where it is still standing to where it burned through, its ends broken off unevenly)
      const a = -len / 2 + i * seg - (i ? r() * 0.05 : 0), b = -len / 2 + (j + 1) * seg + (j < hs.length - 1 ? r() * 0.05 : 0), o = (a + b) / 2, open = Math.max(...hs.slice(i, j + 1)) < (k + 1.6) * CH;
      q(new THREE.BoxGeometry(b - a, CH * 0.9, 0.042 + r() * 0.008), open ? topC[k % 2] : wallC[(k * 3 + i) % 4], wx + Math.cos(ry) * o, CH * (k + 0.5) + 0.006, wz - Math.sin(ry) * o, (r() - 0.5) * 0.06, ry, open ? (r() - 0.5) * 0.05 : 0);
      i = j + 1;
    }
  }
  q(new THREE.BoxGeometry(0.115, 0.17, 0.115), 0x7d5747, 0.34, 0.085, -0.22, 0, 0.2, 0);                              // the brick chimney, still up, sooty toward the top
  q(new THREE.BoxGeometry(0.105, 0.14, 0.105), 0x5a433a, 0.34, 0.235, -0.22, 0, 0.2, 0.02);
  q(new THREE.BoxGeometry(0.13, 0.03, 0.13), 0x8a8074, 0.34, 0.318, -0.22, 0, 0.2, 0.02);
  // the roof, fallen in and lying against the front wall: three buckled strips of scorched sheet on its rafters, not one flat slab
  for (let i = 0; i < 3; i++) q(new THREE.BoxGeometry(0.72 - i * 0.09, 0.012, 0.125), [0x6d5243, 0x554a42, 0x7a5f4c][i], 0.12 - i * 0.03, 0.172 + (i % 2) * 0.01, 0.0 + i * 0.128, 0.05 + (i - 1) * 0.09, 0.1, 0.2);
  for (let i = 0; i < 2; i++) q(new THREE.BoxGeometry(0.76, 0.026, 0.026), beamC[i % 4], 0.12, 0.148 + (i % 2) * 0.01, 0.02 + i * 0.2, 0.05, 0.1, 0.2);   // its rafters, charred ribs
  // embers: saturated red-orange vertex colors that `emberGlow` lets glow (the lit shader adds them as emissive), scattered in the ash and along the fallen beams
  for (let i = 0; i < 14; i++) q(new THREE.BoxGeometry(0.016 + r() * 0.012, 0.01, 0.016 + r() * 0.012), i % 3 ? 0xff4a10 : 0xff7418, (r() - 0.5) * 0.7, 0.03 + r() * 0.06, (r() - 0.5) * 0.55, r(), r(), r());
  return out;
}

/**
 * Let saturated red-orange vertex colors (embers: red near 1, green under 0.2) glow: the lit shader adds them as emissive, so a wreck keeps a few
 * live sparks at night (and the bloom takes them) without a light, a shadow or a second draw. Brown timber and soot never reach the threshold.
 */
export function emberGlow(mat: THREE.MeshStandardMaterial, strength = 0.9): void {
  mat.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      #ifdef USE_COLOR
      // (the material's own faint glow is for charred timber and stone at night; soot stays black, or a scorch is lighter than the siding it is on)
      totalEmissiveRadiance *= smoothstep(0.012, 0.035, max(vColor.r, max(vColor.g, vColor.b)));
      totalEmissiveRadiance *= min(vec3(1.4), vColor.rgb * 9.0);   // (by its own tone: one flat glow over every piece turned a wreck at night into gray boxes)
      totalEmissiveRadiance += vColor.rgb * step(0.8, vColor.r) * step(vColor.g, 0.2) * ${strength.toFixed(2)};
      #endif`);
  };
  mat.customProgramCacheKey = () => 'emberGlow3' + strength;
}

/** The pieces of one damage, in its own frame (origin on the ground, +x along the wall). */
export function damagePieces(d: Pick<RaidDamage, 'kind' | 'id'> & Partial<Pick<RaidDamage, 'mat' | 'w'>>): THREE.BufferGeometry[] {
  let h = 0; for (const ch of d.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const r = mulberry32(h + 7), out: THREE.BufferGeometry[] = [];
  const wood = [0x6b5a45, 0x5a4a38, 0x7a6a52], char = [0x1a1713, 0x241f1a, 0x15120f];
  if (d.kind === 'breach') {
    out.push(part(new THREE.CylinderGeometry(0.28, 0.34, 0.012, 9), 0x3a2f24, 0, 0.007, 0));                       // trampled dirt
    out.push(part(box(0.025, 0.28, 0.025), wood[0], -0.22, 0.12, 0.02, 0.1, 0, 0.45));                            // broken posts, leaning out
    out.push(part(box(0.025, 0.2, 0.025), wood[1], 0.2, 0.08, -0.03, -0.12, 0, -0.6));
    out.push(part(box(0.42, 0.22, 0.012), 0x8a8478, -0.02, 0.012, 0.1, -Math.PI / 2 + 0.05, 0.2, 0));              // the fallen panel
    for (let i = 0; i < 4; i++) out.push(part(box(0.2, 0.012, 0.03), wood[i % 3], (r() - 0.5) * 0.5, 0.01 + i * 0.004, (r() - 0.5) * 0.35, 0, r() * 3, 0));   // splintered planks
    out.push(part(box(0.3, 0.004, 0.004), 0x55585c, 0.05, 0.016, -0.12, 0, 0.7, 0));                               // snapped wire
  } else if (d.kind === 'gate') {
    out.push(part(new THREE.CylinderGeometry(0.3, 0.36, 0.012, 9), 0x3a2f24, 0, 0.007, 0));
    out.push(part(box(0.03, 0.34, 0.03), 0x44474b, -0.24, 0.14, 0, 0, 0, 0.35));                                    // the hinge post, bent
    out.push(part(box(0.42, 0.28, 0.018), 0x6a6e72, 0.04, 0.13, 0.09, 0.2, 0.25, 0.95));                            // the leaf, lying against it
    out.push(part(box(0.38, 0.014, 0.014), 0x55585c, 0.0, 0.2, 0.13, 0.2, 0.25, 0.95));
    out.push(part(box(0.2, 0.004, 0.004), 0x77797c, 0.18, 0.012, -0.1, 0, 0.9, 0));                                 // the chain on the ground
    out.push(part(box(0.05, 0.03, 0.03), 0x2a2c2e, 0.3, 0.015, 0.05));                                              // the padlock
  } else if (d.kind === 'panel') {
    // a hole cut or blown in a dome's shell at its foot (the shell is near vertical there): the dark opening, bent struts across it, panes on the ground on both sides
    const pane = [0xcfe0e8, 0xaec6d2, 0xdcebf0], frame = [0x8d949a, 0x6f767c];
    out.push(part(box(0.016, 0.3, 0.38), 0x1f282e, 0, 0.17, 0));                                                    // the opening (the dome's inside is dark)
    out.push(part(box(0.03, 0.34, 0.03), frame[0], 0, 0.17, -0.2, 0, 0, 0.1));                                       // the frame either side, bent
    out.push(part(box(0.03, 0.34, 0.03), frame[1], 0, 0.17, 0.2, 0, 0, -0.08));
    out.push(part(box(0.03, 0.03, 0.42), frame[0], 0, 0.33, 0.01, 0.06, 0, 0));
    out.push(part(box(0.022, 0.22, 0.022), frame[1], 0.02, 0.2, 0.05, 0.9, 0, 0.3));                                 // a strut hanging across it
    for (let i = 0; i < 7; i++) out.push(part(box(0.1 + r() * 0.1, 0.004, 0.06 + r() * 0.08), pane[i % 3], (i % 2 ? 1 : -1) * (0.06 + r() * 0.2), 0.006 + i * 0.001, (r() - 0.5) * 0.7, 0, r() * 3, 0));   // panes on the ground, both sides
    out.push(part(new THREE.CylinderGeometry(0.3, 0.36, 0.01, 9), 0x3a2f24, 0, 0.005, 0));                          // trampled ground
  } else if (d.kind === 'collapse') {
    return collapsePieces(d);
  } else if (d.kind === 'rubble') {
    return rubblePieces(d);
  } else if (d.kind === 'scorch') {
    return scorchPieces(d);
  } else if (d.kind === 'pocks') {
    return pocksPieces(d);
  } else if (d.kind === 'plant') {
    // a unit of a dome's plant that was wrecked or scorched: a small scorched patch and a few fallen pieces (the unit itself is drawn burned by game/fx/DomePlant.ts)
    out.push(part(new THREE.CylinderGeometry(0.22, 0.26, 0.008, 9), char[0], 0, 0.005, 0));
    for (let i = 0; i < 3; i++) out.push(part(box(0.22 + r() * 0.1, 0.03, 0.03), char[i % 3], (r() - 0.5) * 0.25, 0.02 + i * 0.02, (r() - 0.5) * 0.25, (r() - 0.5) * 0.3, r() * Math.PI, 0));
  } else {
    // (a burned-down cabin at true size, about 34 ft long with stubs up to 12 ft: at 2.2x it stood 20 ft over a person beside it)
    return burnPieces(d.id, r).map(g => g.scale(1.6, 1.2, 1.6));
  }
  return out;
}

/** A house with broken windows: glass on the ground along two sides, a few dark broken sashes lying where they fell. `box` is its footprint on the ground. */
export interface GlassHome { id: string; x0: number; z0: number; x1: number; z1: number }
export function glassPieces(h: GlassHome, ground: Ground): THREE.BufferGeometry[] {
  // (positions are world coordinates: `part` scales its offsets 1.5x, so they are divided here)
  const wpart = (g: THREE.BufferGeometry, c: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => part(g, c, x / 1.5, y / 1.5, z / 1.5, rx, ry, rz);
  let seed = 0; for (const ch of h.id) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const r = mulberry32(seed + 3), out: THREE.BufferGeometry[] = [];
  const along = (t: number, side: number): [number, number] => side === 0 ? [h.x0 + (h.x1 - h.x0) * t, h.z1 + 0.04 + r() * 0.22] : [h.x1 + 0.04 + r() * 0.22, h.z0 + (h.z1 - h.z0) * t];
  for (let i = 0; i < 40; i++) {
    const [x, z] = along(r(), i % 2), w = 0.012 + r() * 0.024;
    out.push(wpart(new THREE.BoxGeometry(w, 0.004, w * (0.4 + r() * 0.6)), i % 3 ? 0x74868f : 0x8b9ea8, x, ground(x, z) + 0.004 + r() * 0.002, z, 0, r() * 3.14, 0));
  }
  for (let i = 0; i < 2; i++) { const [x, z] = along(0.25 + i * 0.45, 0); out.push(wpart(new THREE.BoxGeometry(0.16, 0.012, 0.1), 0x2a2a28, x, ground(x, z) + 0.01, z + 0.1, 0, r() * 1.2, 0)); }
  return out;
}

/** Local frame to world: rotate by the wall's heading (0 for a burn). */
function placed(list: THREE.BufferGeometry[], x: number, y: number, z: number, ry: number): THREE.BufferGeometry[] {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(1, 1, 1));
  return list.map(g => g.applyMatrix4(m));
}

/** On a slope the heap follows the ground: every vertex is moved by how far the ground under it lies above or below the ground at the middle (a wreck eight units wide hung out over a bank as a flat plate). Marks on a house wall stay upright and square. */
function drape(d: Pick<RaidDamage, 'kind' | 'x' | 'z'>, ground: Ground, list: THREE.BufferGeometry[]): THREE.BufferGeometry[] {
  if (d.kind === 'scorch' || d.kind === 'pocks' || d.kind === 'panel' || d.kind === 'plant') return list;
  const g0 = ground(d.x, d.z);
  for (const g of list) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + ground(p.getX(i), p.getZ(i)) - g0); }
  return list;
}

/** Build the merged geometry for a list of damage (null: none). `heading` is the wall direction at a damage, in radians. */
export function buildDamageGeometry(items: readonly RaidDamage[], ground: Ground, heading: (d: RaidDamage) => number, glass: readonly GlassHome[] = []): THREE.BufferGeometry | null {
  const all: THREE.BufferGeometry[] = [];
  for (const h of glass) all.push(...glassPieces(h, ground).map(g => g));
  for (const d of items) if (d.done < d.hours) all.push(...drape(d, ground, placed(damagePieces(d), d.x, ground(d.x, d.z) + (d.kind === 'plant' ? 0.07 : 0), d.z, d.kind === 'burn' || d.kind === 'plant' || d.kind === 'rubble' ? 0 : d.kind === 'scorch' || d.kind === 'pocks' ? d.face ?? 0 : heading(d))));   // (a plant unit's scorch lies on the yard slab or the pad, above it)
  return all.length ? mergeGeometries(all) : null;
}

/** The nearest spot to `p` with nothing standing within a heap's reach (rings out to 2 units); `p` itself when there is none. Pure (tested). */
export function clearSpot(p: { x: number; z: number }, solid: (x: number, z: number, r: number) => boolean, r = 0.42): { x: number; z: number } {
  if (!solid(p.x, p.z, r)) return { x: p.x, z: p.z };
  for (let k = 1; k <= 10; k++) for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, x = p.x + Math.cos(a) * k * 0.2, z = p.z + Math.sin(a) * k * 0.2; if (!solid(x, z, r)) return { x, z }; }
  return { x: p.x, z: p.z };
}

export class RaidDamageRenderer {
  private _mesh: THREE.Mesh | null = null;
  private _key = '';
  private _live: readonly RaidDamage[] = [];
  private _liveKey = '';
  private _items: readonly RaidDamage[] | undefined;
  private _glass: readonly GlassHome[] = [];
  private readonly _mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0.05, emissive: 0x3a2e24 })   // (a faint charcoal glow of its own: at night the moon left every stub a flat black cut-out);
  private readonly _scene: THREE.Scene;
  private readonly _ground: Ground;
  private readonly _heading: (d: RaidDamage) => number;
  /** Is there something standing within `r` of the spot? A heap of rubble or a wreck is drawn at the nearest clear ground (a blast beside a tent must not leave boulders through its canvas). */
  solid: (x: number, z: number, r: number) => boolean = () => false;
  constructor(scene: THREE.Scene, ground: Ground, heading: (d: RaidDamage) => number) { emberGlow(this._mat); addNightFill(this._mat, VEG_NIGHT, 1); this._scene = scene; this._ground = ground; this._heading = heading; }

  /** The holes a cutscene cuts in a dome's shell while it plays (never saved): drawn with the rest, dropped when the list empties. */
  setLive(list: readonly RaidDamage[]): void {
    const key = list.map(d => d.id).join();
    if (key === this._liveKey) return;
    this._liveKey = key; this._live = list; this._key = '';
    this.sync(this._items, this._glass);
  }

  sync(items: readonly RaidDamage[] | undefined, glass: readonly GlassHome[] = []): void {
    this._items = items; this._glass = glass;
    const open = [...(items ?? []).filter(d => d.done < d.hours), ...this._live];
    const key = open.map(d => d.id).join() + '|' + glass.map(h => h.id).join();
    if (key === this._key) return;
    this._key = key;
    if (this._mesh) { this._scene.remove(this._mesh); this._mesh.geometry.dispose(); this._mesh = null; }
    const geo = buildDamageGeometry(open.map(d => (d.kind === 'rubble' ? { ...d, ...clearSpot(d, this.solid) } : d)), this._ground, this._heading, glass);
    if (!geo) return;
    this._mesh = new THREE.Mesh(geo, this._mat);
    this._mesh.name = 'raid-damage';
    this._mesh.userData = { noSSAO: true };
    this._mesh.castShadow = false;
    this._scene.add(this._mesh);
  }

  /** QA: how many draw calls the damage costs (0 or 1). */
  get drawCalls(): number { return this._mesh ? 1 : 0; }
  dispose(): void { this.sync([]); this._mat.dispose(); }
}
