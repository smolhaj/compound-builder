/**
 * The geometry of the arcology's hydroponic bay (plan: domeHydroPlan.ts): a grow hall pad, tiered grow racks with crops at every stage of growth and LED strips under every shelf,
 * a nutrient tank skid with feed and drain pipes, raised planters and a harvest cart. Vertex-colored pieces in the dome's frame, merged by `fx/DomePlant.ts` into the plant's own mesh
 * (no draw call of its own). The LED strips carry the lit-cell flag (`aDec` 2: they glow) while the plant has power, and are plain dull plastic when it is dark. SCALE v2.
 */
import * as THREE from 'three';
import { HYDRO, hydroPoint, type CropKind, type HydroPlan } from './domeHydroPlan';
import { cellRect } from './plantDecals';
import { detailTier } from '../buildkit/buildingDetail';

type Geo = THREE.BufferGeometry;

const paint = (g: Geo, hex: number, jitter = 0, seed = 0): Geo => {
  g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv');
  const c = new THREE.Color(hex), k = 1 + (((Math.sin(seed * 12.9898) * 43758.5453) % 1) - 0.5) * jitter, n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r * k; a[i * 3 + 1] = c.g * k; a[i * 3 + 2] = c.b * k; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
};

/** The pad's top in the world: the highest ground under the block's footprint plus a hair (the bay's pieces and its grow-light pool stand on it). */
export function hydroPadTop(h: HydroPlan, ground: (x: number, z: number) => number): number {
  let m = -Infinity;
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const [px, pz] = hydroPoint(h, h.hx * i / 2, h.hz * j / 2); m = Math.max(m, ground(px, pz)); }
  return m + 0.012;
}

/** All pieces of the bay, in the dome's frame, standing on a level pad whose top is the highest ground under the block (plus a hair). */
export function hydroPieces(h: HydroPlan, ground: (x: number, z: number) => number, lit = true): Geo[] {
  const tier = detailTier(), hi = tier === 'high', low = tier === 'low', out: Geo[] = [], local: Geo[] = [];
  // the level pad: its top is the highest ground under the footprint, its body reaches down to the lowest so no edge floats on a slope
  let gMin = Infinity;
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const [px, pz] = hydroPoint(h, h.hx * i / 2, h.hz * j / 2); gMin = Math.min(gMin, ground(px, pz)); }
  const yTop = hydroPadTop(h, ground), yBot = gMin - 0.03;
  /** A box in the block frame (u across the rows' length, v across them), y0 above the pad top. `drop`: faces nobody sees (0 +x, 1 -x, 2 +y, 3 -y, 4 +z, 5 -z). */
  const B = (du: number, dh: number, dv: number, u: number, y0: number, v: number, hex: number, jitter = 0, seed = 0, drop: readonly number[] = [3], rotY = 0): Geo => {
    const g = new THREE.BoxGeometry(du, dh, dv); g.translate(0, dh / 2, 0);
    if (drop.length) { const idx = g.index!.array as Uint16Array, keep: number[] = []; for (let f = 0; f < 6; f++) if (!drop.includes(f)) for (let k = 0; k < 6; k++) keep.push(idx[f * 6 + k]); g.setIndex(keep); }
    if (rotY) g.rotateY(rotY);
    g.translate(u, y0, v); return paint(g, hex, jitter, seed);
  };
  /** A cylinder standing (axis y) or lying along u (`along` 'u') or v (`along` 'v'). Centre (u, y, v). */
  const C = (r: number, len: number, u: number, y: number, v: number, hex: number, along: 'y' | 'u' | 'v' = 'y', sides = 8, r2 = r): Geo => {
    const g = new THREE.CylinderGeometry(r2, r, len, sides);
    if (along === 'u') g.rotateZ(Math.PI / 2); else if (along === 'v') g.rotateX(Math.PI / 2);
    g.translate(u, y, v); return paint(g, hex, 0.04, u * 31 + v * 17);
  };
  /** A rounded leaf cluster or fruit: a squashed low-poly ball. */
  const S = (r: number, u: number, y: number, v: number, hex: number, seed: number, sy = 0.78): Geo => {
    const g = new THREE.IcosahedronGeometry(r, 0); g.scale(1, sy, 1); g.rotateY(seed * 1.7); g.translate(u, y, v); return paint(g, hex, 0.3, seed);
  };
  const led = (len: number, u: number, y0: number, v: number): Geo => {
    const g = new THREE.BoxGeometry(len, 0.011, 0.024); g.translate(u, y0 + 0.0055, v);
    if (lit) {
      const [u0, v0, u1, v1] = cellRect('light'), uv = g.getAttribute('uv') as THREE.BufferAttribute, dec = new Uint8Array(uv.count).fill(2);
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (u0 + u1) / 2, (v0 + v1) / 2);
      g.setAttribute('aDec', new THREE.BufferAttribute(dec, 1));
      const c = new THREE.Color(0.58, 0.3, 0.92), ng = g.toNonIndexed();      // (keeps the flag and the cell uv of every vertex)
      const na = new Float32Array(ng.attributes.position.count * 3); for (let i = 0; i < na.length; i += 3) { na[i] = c.r; na[i + 1] = c.g; na[i + 2] = c.b; }
      ng.setAttribute('color', new THREE.BufferAttribute(na, 3));
      return ng;
    }
    return paint(g, 0x8a8490);
  };

  // pad: a pale epoxy floor with a low curb and a painted safety line
  const padLocal = new THREE.BoxGeometry(2 * h.hx, yTop - yBot, 2 * h.hz).translate(0, -(yTop - yBot) / 2, 0);      // (local y = 0 is the pad's top)
  local.push(paint(padLocal, 0x7f8c88, 0.05, 3));
  for (const sv of [-1, 1]) local.push(B(2 * h.hx + 0.03, 0.018, 0.022, 0, 0, sv * (h.hz + 0.005), 0x5a5d62, 0.1, 5, [3]));
  for (const su of [-1, 1]) local.push(B(0.022, 0.018, 2 * h.hz, su * (h.hx + 0.005), 0, 0, 0x5a5d62, 0.1, 7, [3]));
  for (const sv of [-1, 1]) local.push(B(2 * h.hx - 0.14, 0.0015, 0.012, 0, 0.0005, sv * (h.hz - 0.05), 0xd8b72a, 0.1, 9, [0, 1, 3, 4, 5]));
  for (const su of [-1, 1]) local.push(B(0.012, 0.0015, 2 * h.hz - 0.1, su * (h.hx - 0.07), 0.0005, 0, 0xd8b72a, 0.1, 11, [0, 1, 3, 4, 5]));

  const T = HYDRO.TIERS, shelfY = (k: number): number => HYDRO.SHELF0 + k * HYDRO.SHELF_PITCH;
  // ── racks ──
  h.racks.forEach((rk, ri) => {
    const L = rk.len, D = HYDRO.DEPTH, u0 = rk.u, v0 = rk.v;
    // uprights (four along each side) and top rails
    const nPost = low ? 3 : 4;
    for (const sv of [-1, 1]) for (let k = 0; k < nPost; k++) local.push(B(0.012, HYDRO.HEIGHT, 0.012, u0 - L / 2 + 0.008 + k * (L - 0.016) / (nPost - 1), 0, v0 + sv * (D / 2 - 0.006), 0x8f969c, 0.08, ri * 9 + k, [3]));
    for (let k = 0; k <= T; k++) {
      const y = shelfY(k);
      if (k < T) local.push(B(L, 0.008, D, u0, y, v0, 0xaab2b8, 0.06, ri * 13 + k, [3]));      // shelf
      else for (const tu of [-0.46, -0.15, 0.15, 0.46]) local.push(B(0.012, 0.008, D, u0 + tu * L, y, v0, 0x8f969c, 0.05, ri * 29 + 5, [3]));   // the top has no plate (the crops show from above): cross ties carry the last light bar
      if (k < T) {
        // trough with a dark planting lid, and the crops on it
        local.push(B(L - 0.03, 0.014, D * 0.78, u0, y + 0.008, v0, 0xe6e9ea, 0.05, ri * 17 + k, [3]));
        local.push(B(L - 0.04, 0.002, D * 0.5, u0, y + 0.022, v0, 0x2c3a35, 0.1, ri * 19 + k, [0, 1, 3, 4, 5]));
        const nC = hi ? 16 : low ? 9 : 14, rowsC = hi ? 2 : 1, base = y + 0.024;
        for (let q = 0; q < rowsC; q++) for (let c = 0; c < nC; c++) {
          const t = c / (nC - 1), grow = (t + 0.27 * k + 0.13 * ri + 0.5 * q) % 1, r = 0.012 + 0.017 * grow, cu = u0 - L / 2 + 0.07 + t * (L - 0.14), cv = v0 + (rowsC === 2 ? (q - 0.5) * 0.042 : ((c % 2) - 0.5) * 0.02), sd = ri * 1000 + k * 200 + q * 100 + c;
          cropAt(rk.kind, r, grow, cu, base, cv, sd, hi, local, lit);
        }
      }
      if (k >= 1) local.push(led(L - 0.05, u0, y - 0.011, v0));                                  // an LED strip under every shelf, lighting the tray below
    }
    // the top rails along the length tie the uprights, and the vertical feed riser at the rack's head end with a stub at every tray
    for (const sv of [-1, 1]) local.push(B(L, 0.01, 0.012, u0, HYDRO.HEIGHT - 0.002, v0 + sv * (D / 2 - 0.006), 0x8f969c, 0.05, ri + 70, [3]));
    const ru = u0 + L / 2 + 0.04;
    local.push(C(0.006, 0.38, ru, 0.19, v0, 0x2fa6a0, 'y', 6));
    for (let k = 0; k < T; k++) local.push(B(0.05, 0.008, 0.008, u0 + L / 2 + 0.015, shelfY(k) + 0.016, v0, 0x2fa6a0, 0, 0, [3]));
    // the row pipe lies on the floor under the lowest shelf, from the header to the rack's far end
    const pl = HYDRO.FEED_U - (u0 - L / 2 + 0.03);
    local.push(C(0.008, pl, (HYDRO.FEED_U + (u0 - L / 2 + 0.03)) / 2, 0.008, v0, 0x2fa6a0, 'u', 6));
  });

  // ── nutrient tank skid, pump, headers ──
  const sk = h.skid;
  local.push(B(sk.hu * 2, 0.02, sk.hv * 2, sk.u, 0, 0, 0x5d656b, 0.06, 21, [3]));
  h.tanks.forEach((t, i) => {
    local.push(C(0.07, 0.22, t.u, 0.02 + 0.11, t.v, 0xb5cfdc, 'y', hi ? 14 : 10));
    local.push(C(0.072, 0.012, t.u, 0.02 + 0.226, t.v, 0x4a5560, 'y', hi ? 14 : 10));
    for (const by of [0.06, 0.12, 0.18]) local.push(C(0.0735, 0.008, t.u, 0.02 + by, t.v, 0x6f8794, 'y', hi ? 14 : 10));
    local.push(C(0.014, 0.05, t.u, 0.02 + 0.26, t.v, 0x7d838a, 'y', 6));
    local.push(B(0.014, 0.17, 0.014, t.u - 0.075, 0.03, t.v, 0x30343a, 0, 0, [3]));                                // level gauge: frame with a blue column
    local.push(B(0.008, 0.12 - 0.02 * i, 0.016, t.u - 0.082, 0.04, t.v, 0x2f7fb5, 0, 0, [3]));
  });
  [[0x2f7fb5, -0.07], [0xc2552a, 0], [0x4aa060, 0.07]].forEach(([hex, dv], i) => local.push(B(0.04, 0.06, 0.04, sk.u + 0.0, 0.02, (dv as number) * 0.9 + (i - 1) * 0.0, hex as number, 0.1, 30 + i, [3])));   // dosing jugs between the tanks
  local.push(B(0.1, 0.06, 0.08, sk.u + 0.1, 0.02, 0, 0x2b3036, 0.05, 33, [3]));                                                  // pump
  local.push(B(0.06, 0.14, 0.04, sk.u + 0.08, 0.02, -sk.hv + 0.05, 0xdfe3e6, 0.04, 34, [3]));                                      // controller cabinet
  local.push(B(0.014, 0.014, 0.006, sk.u + 0.08, 0.1, -sk.hv + 0.073, 0x4fa04f, 0, 0, [3]));
  const hd = h.header;
  local.push(C(0.011, hd.v1 - hd.v0, hd.feedU, 0.011, (hd.v0 + hd.v1) / 2, 0x2fa6a0, 'v', 8));                                      // feed header (teal), lying on the floor
  local.push(C(0.013, hd.v1 - hd.v0, hd.drainU, 0.013, (hd.v0 + hd.v1) / 2, 0x8d99a1, 'v', 8));                                     // drain header (gray)
  for (const t of h.tanks) {
    const fl = t.u - 0.07 - hd.feedU;
    local.push(C(0.011, fl, hd.feedU + fl / 2, 0.011, t.v, 0x2fa6a0, 'u', 8));
  }
  local.push(S(0.015, hd.feedU, 0.011, hd.v0, 0x2fa6a0, 41, 1), S(0.015, hd.feedU, 0.011, hd.v1, 0x2fa6a0, 42, 1), S(0.017, hd.drainU, 0.013, hd.v0, 0x8d99a1, 43, 1), S(0.017, hd.drainU, 0.013, hd.v1, 0x8d99a1, 44, 1));
  for (let q = 0; q <= 4; q++) { const v = hd.v0 + (hd.v1 - hd.v0) * q / 4; local.push(B(0.05, 0.004, 0.012, (hd.feedU + hd.drainU) / 2, 0, v, 0x30343a, 0, 0, [3])); }   // saddles

  // ── raised planters at the head of the rows ──
  h.planters.forEach((p, i) => {
    local.push(B(0.08, 0.07, 0.22, p.u, 0, p.v, 0x8a5a3a, 0.14, 50 + i, [3]));
    local.push(B(0.066, 0.004, 0.2, p.u, 0.07, p.v, 0x3a2f24, 0.2, 55 + i, [0, 1, 3, 4, 5]));
    const fruit = p.kind === 'tomato' ? 0xc8372a : p.kind === 'pepper' ? 0xe8a020 : 0x4f9a3a;
    for (let k = 0; k < 3; k++) {
      const v = p.v + (k - 1) * 0.07, sd = 200 + i * 7 + k;
      local.push(C(0.004, 0.23, p.u, 0.07 + 0.115, v, 0x8a6a3c, 'y', 5));
      for (const [y, rr] of [[0.1, 0.026], [0.15, 0.024], [0.2, 0.02]] as const) local.push(S(rr, p.u + (y > 0.12 ? 0.006 : -0.004), y + 0.04, v, 0x3f7a35, sd + y * 10, 0.9));
      if (hi && p.kind !== 'cucumber') for (const [y, du] of [[0.12, 0.02], [0.17, -0.02]] as const) local.push(S(0.009, p.u + du, y + 0.04, v + 0.004, fruit, sd + y * 20, 1));
    }
  });

  // ── the harvest cart in the first aisle ──
  {
    const c = h.cart, cu = c.u, cv = c.v, sn = Math.sin(c.rot), cs = Math.cos(c.rot);
    const P = (du: number, dv: number): [number, number] => [cu + du * cs + dv * sn, cv - du * sn + dv * cs];
    const R = (g: Geo): Geo => g;
    const bed = B(0.16, 0.024, 0.07, 0, 0.03, 0, 0x4a6a8a, 0.06, 60, [3], c.rot); bed.translate(cu, 0, cv); local.push(R(bed));
    for (const [du, dv] of [[-0.055, -0.044], [0.055, -0.044], [-0.055, 0.044], [0.055, 0.044]] as const) { const [wu, wv] = P(du, dv); const g = new THREE.CylinderGeometry(0.022, 0.022, 0.012, 10); g.rotateX(Math.PI / 2); g.rotateY(c.rot); g.translate(wu, 0.022, wv); local.push(paint(g, 0x23262a, 0.05, du * 9 + dv)); }
    for (const [du, k] of [[-0.035, 0], [0.04, 1]] as const) {
      const [qu, qv] = P(du, 0), cr = B(0.06, 0.036, 0.056, 0, 0.054, 0, 0xd9c36a, 0.1, 62 + k, [3], c.rot); cr.translate(qu, 0, qv); local.push(cr);
      local.push(S(0.03, qu, 0.054 + 0.036 + 0.008, qv, k ? 0x7fbf56 : 0x5fae4a, 66 + k, 0.7), S(0.02, qu + 0.012, 0.054 + 0.036 + 0.016, qv + 0.006, 0x8fcf62, 68 + k, 0.8));
    }
    for (const sv of [-1, 1]) { const [hu, hv] = P(-0.075, sv * 0.03); local.push(C(0.004, 0.14, hu, 0.054 + 0.07, hv, 0x30343a, 'y', 5)); }
    { const [hu, hv] = P(-0.075, 0); const g = new THREE.CylinderGeometry(0.004, 0.004, 0.066, 5); g.rotateX(Math.PI / 2); g.rotateY(c.rot); g.translate(hu, 0.054 + 0.14, hv); local.push(paint(g, 0x30343a)); }
  }

  // into the dome's frame: turn by the block's rotation and stand it on the pad
  for (const g of local) { g.rotateY(h.rot); g.translate(h.x, yTop, h.z); out.push(g); }
  return out;
}

/** The crops on one tray position: a leafy rosette is a squashed eight-sided ball, a herb a taller one (some purple basil), a berry plant a low rosette with red fruit on the ripe ones. Under grow light they glow faintly. */
function cropAt(kind: CropKind, r: number, grow: number, u: number, y: number, v: number, sd: number, hi: boolean, into: Geo[], lit: boolean): void {
  const leaf = (rr: number, hex: number, sy: number, yy: number, uu = u, vv = v, glow = lit): void => {
    const g = new THREE.OctahedronGeometry(rr, 0); g.scale(1.4, sy, 1.4); g.rotateY(sd * 1.3); g.translate(uu, yy, vv);
    const p = paint(g, hex, 0.35, sd + yy * 100);
    if (glow) p.setAttribute('aDec', new THREE.BufferAttribute(new Uint8Array(p.attributes.position.count).fill(3), 1));
    into.push(p);
  };
  if (kind === 'leaf') leaf(r, [0x5fae4a, 0x3f8a3a, 0x8cc85a][sd % 3], 0.5, y + r * 0.4);
  else if (kind === 'herb') leaf(r * 0.85, sd % 4 === 0 ? 0x6b3a7a : 0x2f7a3e, 0.95, y + r * 0.62);
  else {
    leaf(r * 0.9, 0x3f8a3a, 0.5, y + r * 0.36);
    if (hi && grow > 0.55) { const f = new THREE.IcosahedronGeometry(0.0065, 0); f.translate(u + 0.004, y + r * 0.9 + 0.004, v + r * 0.4); into.push(paint(f, 0xd0302a, 0.2, sd)); }
  }
}
