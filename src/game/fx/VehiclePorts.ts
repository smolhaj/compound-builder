/**
 * What a dome's entrance complex shows outside and in (sim/dome/vehiclePort.ts): a smooth poured-concrete apron and inside lane with straight curbed edges (a planar ramp graded to the
 * dome floor, skirted down to the ground, never a draped polygon), painted stripes, stop lines, a drain grate, bollards, a steel-clad gatehouse with a window and a hazard sign, an
 * intercom and keypad post, a camera mast, floodlights, red and green state lamps over the gates, and a landing with a canopy, sign and bollards at every person airlock (the arcology's
 * second entrance too). The gates and the sealed chamber are the dome's own geometry (buildkit/domeBuildings `airlock`). One merged vertex-colored mesh and two instanced lamp sets for every
 * entrance on the place. SCALE v2: 1 unit = 20 ft, a person 0.28, a door 0.37, a truck about 0.75 long.
 */
import { portTextures, portUV, signAtlas, signQuad } from './portTextures';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { APRON_LEN, apronSpan, apronTop, barrierBollards, type InsideLane, type PortFrame } from '../../sim/dome/vehiclePort';
import type { DomeTier } from '../../sim/dome/tiers';
import { vestibuleOf } from '../../sim/dome/vestibule';
import { detailTier } from '../buildkit/buildingDetail';
import { compactGeometry } from '../../engine/world/geometry/compactGeometry';
import { buildLeaves, type LeafSink, type LeafSpec } from './gateRig';

/** The stem wall's height under each dome (buildkit/domeBuildings LOOK): the doors' sill height over the dome's pad. */
const STEM: Record<DomeTier, number> = { earthen: 0.04, geodesic: 0.06, glass: 0.08, arcology: 0.14 };

export interface PortInput {
  id: string; tier: DomeTier; frame: PortFrame; lane: InsideLane | null; guarded: boolean;
  /** Every person airlock of the dome: where its door stands (on the shell) and its axis angle (the main one beside the port, and the arcology's second). */
  persons: Array<{ angle: number; x: number; z: number; off?: number }>;
  /** The height of the dome's group (its pad level): the doors' sill and the state panels are measured from it. */
  baseY: number;
  /** The road's own surface height at a point near its end (the planned road, sim/dome/portRoad), or null away from it: the apron's top meets it exactly, so the road drives straight on. */
  roadY?: (x: number, z: number) => number | null;
  /** What the gates say: sealed (red), open (green: the outer gate stands open, the inner one shut). */
  state: 'open' | 'sealed';
}
export type PortState = 'open' | 'cycling' | 'sealed';
export interface PortFixtures { group: THREE.Group; key: string; /** Recolor the state lamps: green open, amber cycling, red sealed (cheap: instance colors only). */ setState(s: PortState): void; dispose(): void }
const STATE_COLOR: Record<PortState, number> = { open: 0x30ff80, cycling: 0xffb020, sealed: 0xff3a2a };

export const portsKey = (ins: readonly PortInput[]): string => ins.map(i => `${i.id}:${i.tier}:${i.frame.angle.toFixed(3)}:${i.frame.cx.toFixed(2)},${i.frame.cz.toFixed(2)}:${i.frame.r.toFixed(2)}:${i.lane ? 1 : 0}:${i.guarded ? 1 : 0}:${i.persons.length}:${i.state}`).join('|');

/** How far the drawn gravel ribbon lies over the ground (game/region/roadWorks buildRoadWorks: 0.024). */
const ROAD_LIFT = 0.024;
const POUR = 0x8a9097, CURB = 0x6b7078, PAINT = 0xeae7da, YELLOW = 0xe3b92a, STEEL = 0x8a929a, DARK = 0x262a2f, GLASS = 0x6fa5b8;
const CLAD: Record<DomeTier, number> = { earthen: 0x7a6f5d, geodesic: 0x9aa3ab, glass: 0x56606a, arcology: 0x3a4550 };
const ACCENT: Record<DomeTier, number> = { earthen: 0xffd070, geodesic: 0xffe9b0, glass: 0xdff3ff, arcology: 0x40e0ff };

function paint(g: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g; ng.deleteAttribute('uv');
  const c = new THREE.Color(color), n = ng.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  ng.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return ng;
}
function box(w: number, h: number, d: number, x: number, y: number, z: number, yaw: number, color: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d); g.rotateY(yaw); g.translate(x, y, z); return paint(g, color);
}
function cyl(r: number, h: number, x: number, y: number, z: number, color: number, sides = 10): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, h, sides); g.translate(x, y, z); return paint(g, color);
}
/** A bollard: a collar, a round body, a white reflective band and a yellow cap (`y` is the ground's height under it, `r` the body's radius). */
function bollardGeos(x: number, y: number, z: number, r: number, h: number, body: number, cap: number): THREE.BufferGeometry[] {
  if (detailTier() !== 'high') return [cyl(r, h, x, y + h / 2, z, body, 8), cyl(r * 1.1, 0.026, x, y + h - 0.013, z, cap, 8)];
  return [cyl(r, h, x, y + h / 2, z, body, 8), cyl(r * 1.1, 0.026, x, y + h - 0.013, z, cap, 8)];
}
/** Paving seams and wear on a slab: expansion joints every 0.8 across, two pairs of tire tracks and a few oil patches (flat quads just over the top). */
function paveWear(f: Fr, rho0: number, rho1: number, lamA: number, lamB: number, top: (rho: number) => number, seed: number): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [], rnd = (k: number): number => { const h = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453; return h - Math.floor(h); };
  for (let r = rho0 + 0.8; r < rho1 - 0.1; r += 0.8) out.push(mark(f, r, r + 0.008, lamA + 0.04, lamB - 0.04, top, 0x4c5056, 0.002));
  for (const l of detailTier() === 'high' ? [-0.07, 0.07, 0.19, -0.19] : [-0.07, 0.07]) out.push(mark(f, rho0 + 0.1, rho1 - 0.1, l - 0.018, l + 0.018, top, 0x5a5e63, 0.0024));
  for (let k = 0; k < (detailTier() === 'high' ? 6 : 3); k++) { const r = rho0 + 0.3 + rnd(k) * (rho1 - rho0 - 0.6), l = lamA + 0.12 + rnd(k + 9) * (lamB - lamA - 0.24), w = 0.03 + rnd(k + 3) * 0.05; out.push(mark(f, r, r + w * 1.3, l, l + w, top, 0x3d4044, 0.0028)); }
  return out;
}

/** Triangles from quads, flat normals computed from the winding the caller keeps facing up (and the double-sided material covers a wrong turn). */
function tris(pos: number[], color: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return paint(g, color);
}

type Fr = { cx: number; cz: number; u: [number, number] };
const P = (f: Fr, rho: number, lam: number): [number, number] => [f.cx + f.u[0] * rho + f.u[1] * lam, f.cz + f.u[1] * rho - f.u[0] * lam];

/**
 * A straight-edged slab in the entrance's frame: `rho0..rho1` along the axis and `lam0..lam1` across it, its top a plane (`top(rho)`, linear in rho), skirted down to the ground (`floor`) on
 * every side so no gap shows, however the land lies under it.
 */
function slab(f: Fr, rho0: number, rho1: number, lam0: number, lam1: number, top: (rho: number) => number, floor: (x: number, z: number) => number, color: number): THREE.BufferGeometry {
  const pos: number[] = [], n = Math.max(1, Math.ceil((rho1 - rho0) / 0.3));
  const V = (rho: number, lam: number, y: number): [number, number, number] => { const [x, z] = P(f, rho, lam); return [x, y, z]; };
  const B = (rho: number, lam: number): number => { const [x, z] = P(f, rho, lam); return Math.min(floor(x, z) - 0.01, top(rho) - 0.03); };
  const quad = (a: number[], b: number[], c: number[], d: number[]): void => { pos.push(...a, ...b, ...c, ...a, ...c, ...d); };
  // the sides and the toe slope away (about 1 in 1.2) instead of dropping straight down: a low camera sees a banked edge, not a cliff
  const K = 0.6, dr = (rho: number, lam: number): number => Math.max(0, top(rho) - B(rho, lam)) * K;
  const VB = (rho: number, lam: number, side: -1 | 1 | 0, end: 0 | 1 | -1 = 0): [number, number, number] => { const d = end ? 0 : dr(rho, lam); const [x, z] = P(f, rho + end * d, lam + side * d); return [x, B(rho, lam), z]; };   // (the toe drops straight down: a slanted toe read as a steel wall across the road)
  for (let i = 0; i < n; i++) {
    const r0 = rho0 + (rho1 - rho0) * i / n, r1 = rho0 + (rho1 - rho0) * (i + 1) / n;
    quad(V(r0, lam0, top(r0)), V(r1, lam0, top(r1)), V(r1, lam1, top(r1)), V(r0, lam1, top(r0)));                                   // the top
    quad(VB(r0, lam0, -1), VB(r1, lam0, -1), V(r1, lam0, top(r1)), V(r0, lam0, top(r0)));                                           // the banked sides
    quad(V(r0, lam1, top(r0)), V(r1, lam1, top(r1)), VB(r1, lam1, 1), VB(r0, lam1, 1));
  }
  quad(V(rho1, lam1, top(rho1)), V(rho1, lam0, top(rho1)), VB(rho1, lam0, -1, 1), VB(rho1, lam1, 1, 1));                              // the toe
  return tris(pos, color);
}
/** Paint on a slab: a flat quad just above its top. */
function mark(f: Fr, rho0: number, rho1: number, lam0: number, lam1: number, top: (rho: number) => number, color: number, lift = 0.004): THREE.BufferGeometry {
  const pos: number[] = [], n = Math.max(1, Math.ceil((rho1 - rho0) / 0.3));
  const V = (rho: number, lam: number): [number, number, number] => { const [x, z] = P(f, rho, lam); return [x, top(rho) + lift, z]; };
  for (let i = 0; i < n; i++) {
    const r0 = rho0 + (rho1 - rho0) * i / n, r1 = rho0 + (rho1 - rho0) * (i + 1) / n;
    pos.push(...V(r0, lam0), ...V(r1, lam0), ...V(r1, lam1), ...V(r0, lam0), ...V(r1, lam1), ...V(r0, lam1));
  }
  return tris(pos, color);
}

export function makeVehiclePorts(ins: readonly PortInput[], ground: (x: number, z: number) => number, rig?: LeafSink): PortFixtures {
  const group = new THREE.Group(); group.name = 'vehicle_ports';
  const geos: THREE.BufferGeometry[] = [];
  const lamps: Array<{ x: number; y: number; z: number; w: number; h: number; d: number; yaw: number; color: number; state?: boolean }> = [];
  const signs: Array<{ x: number; y: number; z: number; w: number; h: number; yaw: number; cell: number }> = [];
  const signPost = (x: number, z: number, yaw: number, k: number, cells: number[]): void => { const gy = ground(x, z); geos.push(cyl(0.008 * k, (0.14 + 0.1 * cells.length) * k, x, gy + (0.14 + 0.1 * cells.length) * k / 2, z, STEEL)); cells.forEach((c, i) => signs.push({ x, y: gy + (0.1 + 0.1 * (cells.length - i)) * k, z, w: 0.34 * k, h: 0.085 * k, yaw, cell: c })); };
  for (const { frame: f, lane, tier, persons, state, baseY, roadY } of ins) {
    const { u, v } = f, yaw = f.angle, R = f.r, F: Fr = { cx: f.cx, cz: f.cz, u };
    const clad = CLAD[tier], accent = ACCENT[tier];
    const at = (rho: number, lam: number): [number, number] => P(F, rho, lam);
    const lamOf = (pt: [number, number]): number => (pt[0] - f.cx) * u[1] - (pt[1] - f.cz) * u[0];
    const offP = f.person ? lamOf(f.person.outer) : 0;
    const pad = ground(...f.inner), yPad = pad + 0.012;
    // ── the apron: a planar ramp from the sill (at the dome floor's level) out to the road's level, with curbs, stripes and a stop line ──
    const { lamA, lamB } = apronSpan(f);
    // the top follows the highest ground under each cross-section (never buried, never stretched over a dip), eased so the ramp stays gentle; the skirts close the sides
    const nS = 8, hs: number[] = [];
    for (let k = 0; k <= nS; k++) { const r = R + APRON_LEN * k / nS; let m = -Infinity; for (const l of [lamA, 0, lamB]) m = Math.max(m, ground(...at(r, l))); hs.push(Math.max(m + 0.012, k === 0 ? yPad : -Infinity)); }
    // where the planned road runs on to the apron it sets the height: the apron's top is the road's own surface along the axis (a straight ramp from the sill to the road at the toe, never a
    // step, never a wall in front of the road); with no planned road (a QA scene) the ground decides, eased to at most 5 percent a step
    const rY = (k: number): number | null => { const v = roadY?.(...at(R + APRON_LEN * k / nS, 0)); return v === null || v === undefined || !Number.isFinite(v) ? null : v + ROAD_LIFT + 0.008; };   // (the road's drawn surface: the plan's height plus the gravel's lift over the ground; the slab sits 0.008 (2 inches) over it, so the gravel under it never shows through)
    const toeY = rY(nS);
    // (each step takes the road's own height there, so the slab is always a hair over the gravel under it, never under: the road's profile is within 6 percent, the apron's too)
    if (toeY !== null) for (let k = 0; k <= nS; k++) { const ry = rY(k); hs[k] = k === 0 ? Math.max(hs[0], ry ?? -Infinity) : ry ?? apronTop(hs[0], toeY, k, nS); }
    else for (let k = 1; k <= nS; k++) hs[k] = Math.max(hs[k - 1] - 0.05 * APRON_LEN / nS, Math.min(hs[k - 1] + 0.05 * APRON_LEN / nS, hs[k]));   // (at most 5 percent a step)
    const topA = (rho: number): number => { const t = Math.max(0, Math.min(1, (rho - R) / APRON_LEN)) * nS, k = Math.min(nS - 1, Math.floor(t)); return hs[k] + (hs[k + 1] - hs[k]) * (t - k); };
    geos.push(slab(F, R - 0.02, R + APRON_LEN, lamA, lamB, topA, ground, POUR));
    for (const [l0, l1] of [[lamA, lamA + 0.035], [lamB - 0.035, lamB]] as const) geos.push(slab(F, R - 0.02, R + APRON_LEN, l0, l1, r => topA(r) + 0.022, ground, CURB));   // the straight curbs
    // (no curb across the toe: the road drives on over it, flush)
    geos.push(mark(F, R + 0.05, R + APRON_LEN - 0.12, -0.012, 0.012, topA, YELLOW));                                                    // the center line to the gate
    geos.push(...paveWear(F, R + 0.05, R + APRON_LEN - 0.1, lamA, lamB, topA, 3 + yaw));
    { const k = tier === 'arcology' ? 1.6 : 1, [sx0, sz0] = at(R + 1.1, lamA + 0.12 * k); signPost(sx0, sz0, yaw, k, [0, 1, 2]); }                          // the port's sign: SALLY PORT, VEHICLES ONLY, LOCK CYCLE
    geos.push(mark(F, R + 0.45, R + 0.5, -v.dw / 2, v.dw / 2, topA, PAINT));                                                           // the stop line before the gate
    for (let k = 0; k < 3; k++) geos.push(mark(F, R + 0.12 + k * 0.1, R + 0.2 + k * 0.1, lamA + 0.05, lamA + 0.09, topA, YELLOW, 0.005));   // hazard chevrons along the curb
    // ── bollards across the apron's mouth, clear of the lanes into the doors ──
    for (const [bx, bz] of f.bollards) {
      const lam = lamOf([bx, bz]);
      if (Math.abs(lam) < v.dw * 0.5 + 0.05 || (f.person && Math.abs(lam - offP) < 0.42)) continue;
      const y = topA(R + APRON_LEN - 0.12);
      geos.push(...bollardGeos(bx, y, bz, 0.02, 0.13, STEEL, YELLOW));
    }
    // ── the vehicle barrier at the road's end (anti-ram): a second bollard line across the road beyond the apron's toe, a crash-rated boom-gate arm lowered across the lane on two
    //    armored posts (striped red and white), and a second camera mast on the far side so two cameras and two floodlights cover the apron ──
    { const re = R + APRON_LEN + 0.16, ye = topA(R + APRON_LEN - 0.02);
      for (const lam of barrierBollards({ lamA, lamB })) { const [bx, bz] = at(re + 0.12, lam); geos.push(...bollardGeos(bx, ye, bz, 0.024, 0.2, STEEL, YELLOW)); }       // the ram-rated bollard line
      for (const lam of [lamA + 0.02, lamB - 0.02]) { const [px, pz] = at(re, lam); geos.push(box(0.07, 0.2, 0.07, px, ye + 0.1, pz, yaw, DARK), box(0.08, 0.02, 0.08, px, ye + 0.21, pz, yaw, STEEL), box(0.075, 0.016, 0.075, px, ye + 0.012, pz, yaw, CURB), box(0.05, 0.05, 0.012, px, ye + 0.15, pz - u[0] * 0.0 + 0.0, yaw, 0xc23a2e)); }   // the armored gate posts, a footing and a red housing plate
      { const [px, pz] = at(re, lamA + 0.02); geos.push(box(0.05, 0.05, 0.05, px, ye + 0.15, pz, yaw, 0x30343a), cyl(0.014, 0.04, px, ye + 0.15, pz, 0x6b7078)); }   // the arm's pivot housing
      const nA = 6, wA = (lamB - lamA - 0.12) / nA;
      if (rig) {
        // a raid is playing: the boom arm is its own pivot on the housing, standing up while the port is open and lowered across the lane when it is shut
        const [hx, hz] = at(re, lamA + 0.02), pieces: LeafSpec['pieces'] = [];
        for (let i = 0; i < nA; i++) pieces.push([i % 2 ? 'enamel' : 'paint_red', new THREE.BoxGeometry(wA, 0.03, 0.025).translate(0.04 + wA * (i + 0.5), 0, 0)]);
        rig.add({ gate: `port:${yaw.toFixed(3)}`, kind: 'arm', yaw: Math.atan2(u[0], u[1]), at: [hx, ye + 0.15, hz], open: 1.4, closed: 0, from: 0, to: 0.7, shadow: true, pieces });
      } else for (let i = 0; i < nA; i++) { const [ax, az] = at(re, lamA + 0.06 + wA * (i + 0.5)); geos.push(box(wA, 0.03, 0.025, ax, ye + 0.15, az, yaw, i % 2 ? 0xe8e8e8 : 0xc23a2e)); }
      { const [ax, az] = at(re, lamB - 0.02 - 0.03); geos.push(box(0.03, 0.04, 0.03, ax, ye + 0.15, az, yaw, 0x30343a)); }     // the arm's end cap on its rest post        // the boom arm, striped
      const [cx2, cz2] = at(R + 0.35, lamB + 0.12); geos.push(cyl(0.012, 0.5, cx2, ground(cx2, cz2) + 0.25, cz2, DARK), box(0.05, 0.035, 0.08, cx2, ground(cx2, cz2) + 0.52, cz2, yaw + 0.5, DARK), cyl(0.008, 0.03, cx2, ground(cx2, cz2) + 0.56, cz2, STEEL));   // the second camera mast
      lamps.push({ x: cx2, y: ground(cx2, cz2) + 0.5, z: cz2, w: 0.018, h: 0.012, d: 0.012, yaw, color: 0xff4a3a });                                                                                           // its red recording lamp
    }
    // ── the gatehouse: a steel-clad cabin with a window on the gate and a hazard sign, beside the apron ──
    { const [gx, gz] = at(R + 0.62, lamA - 0.3), y = ground(gx, gz);
      geos.push(box(0.3, 0.012, 0.26, gx, y + 0.006, gz, yaw, CURB), box(0.26, 0.32, 0.22, gx, y + 0.17, gz, yaw, clad), box(0.3, 0.02, 0.27, gx, y + 0.34, gz, yaw, DARK));   // slab, cabin, flat roof
      const [wx, wz] = at(R + 0.62 - 0.115, lamA - 0.3 + 0.0); geos.push(box(0.17, 0.1, 0.012, wx, y + 0.21, wz, yaw, DARK), box(0.15, 0.08, 0.014, wx, y + 0.21, wz - u[1] * 0.0, yaw, GLASS));   // the window toward the gate
      const [sx, sz] = at(R + 0.62 - 0.12, lamA - 0.3 + 0.1); geos.push(box(0.07, 0.07, 0.012, sx, y + 0.1, sz, yaw, YELLOW), box(0.014, 0.07, 0.014, sx, y + 0.1, sz, yaw, DARK));   // the hazard sign
      const [dx, dz] = at(R + 0.62, lamA - 0.3 - 0.115); geos.push(box(0.012, 0.2, 0.09, dx, y + 0.12, dz, yaw, DARK));                                                                 // the door
      { const [fx2, fz2] = at(R + 0.62 - 0.113, lamA - 0.3); geos.push(box(0.185, 0.012, 0.014, fx2, y + 0.262, fz2, yaw, STEEL), box(0.185, 0.012, 0.014, fx2, y + 0.158, fz2, yaw, STEEL), box(0.012, 0.11, 0.014, fx2 - 0.09 * u[1] * 0, y + 0.21, fz2, yaw, STEEL)); }   // the window's sill and head
      { const [hx, hz] = at(R + 0.62, lamA - 0.3 - 0.119); geos.push(box(0.012, 0.012, 0.014, hx, y + 0.12, hz + 0.0, yaw, STEEL), box(0.03, 0.01, 0.07, hx, y + 0.008, hz, yaw, CURB)); }   // the door handle and its step
      if (detailTier() === 'high') { const [ax, az] = at(R + 0.62 + 0.04, lamA - 0.3 + 0.06); geos.push(box(0.07, 0.04, 0.06, ax, y + 0.375, az, yaw, STEEL), cyl(0.014, 0.012, ax, y + 0.4, az, DARK, 10)); }   // a roof air-conditioning unit
      geos.push(cyl(0.006, 0.12, gx + 0.05, y + 0.4, gz, DARK));                                                                                                                         // the antenna
      lamps.push({ x: gx, y: y + 0.36, z: gz, w: 0.05, h: 0.02, d: 0.05, yaw, color: accent });
    }
    // ── the intercom and keypad post and the camera mast, at the driver's window; floodlights at the apron corners ──
    { const [x, z] = at(R + APRON_LEN - 0.55, lamA + 0.12), y = topA(R + APRON_LEN - 0.55);
      geos.push(cyl(0.008, 0.2, x, y + 0.1, z, STEEL), box(0.045, 0.07, 0.03, x, y + 0.205, z, yaw, DARK)); lamps.push({ x, y: y + 0.225, z, w: 0.02, h: 0.012, d: 0.012, yaw, color: 0x40ff90 }); lamps.push({ x, y: y + 0.195, z, w: 0.026, h: 0.02, d: 0.012, yaw, color: 0x9fd8ff }); }   // post, panel, status LED, screen
    { const [x, z] = at(R + 0.4, lamA + 0.1), y = topA(R + 0.4); geos.push(cyl(0.01, 0.36, x, y + 0.18, z, DARK), box(0.075, 0.035, 0.05, x, y + 0.37, z, yaw, DARK), box(0.02, 0.02, 0.03, x, y + 0.37, z + u[1] * 0.03, yaw, STEEL)); }
    for (const lam of [lamA + 0.04, lamB - 0.04]) { const [x, z] = at(R + APRON_LEN - 0.2, lam), y = topA(R + APRON_LEN - 0.2); geos.push(cyl(0.011, 0.48, x, y + 0.24, z, STEEL, 8), box(0.12, 0.02, 0.05, x, y + 0.49, z, yaw, DARK)); if (detailTier() === 'high') geos.push(cyl(0.02, 0.02, x, y + 0.01, z, DARK, 10), box(0.13, 0.008, 0.06, x, y + 0.505, z, yaw, STEEL)); lamps.push({ x, y: y + 0.475, z, w: 0.1, h: 0.012, d: 0.04, yaw, color: 0xfff4d8 }); }
    // ── state lamps: the lit window of each door's state panel (red sealed, amber cycling, green open), over the outer face of the port and of every person door ──
    const slot = state === 'open' ? 2 : 0, lampColor = state === 'open' ? 0x30ff80 : 0xff3a2a, bigK = tier === 'arcology' ? 1.6 : 1;
    const panelLamp = (cxp: number, czp: number, pu: [number, number], vv: { dh: number; t: number }, ang: number, lam = 0): void => {
      const lat: [number, number] = [pu[1], -pu[0]], rho = R + vv.t / 2 + 0.034, x = cxp + pu[0] * rho + lat[0] * (lam + (slot - 1) * 0.04 * bigK), z = czp + pu[1] * rho + lat[1] * (lam + (slot - 1) * 0.04 * bigK);
      lamps.push({ x, y: baseY + STEM[tier] + vv.dh + 0.047 * bigK, z, w: 0.026 * bigK, h: 0.026 * bigK, d: 0.012, yaw: ang, color: lampColor, state: true });
    };
    panelLamp(f.cx, f.cz, u, v, yaw);
    for (const p of persons) panelLamp(f.cx, f.cz, [Math.sin(p.angle), Math.cos(p.angle)], vestibuleOf(tier, R), p.angle, p.off ?? 0);
    // ── inside: the poured lane from the inner gate to the pad, level with the dome floor, curbed, striped, with a drain grate ──
    if (lane) {
      const rI = R - v.len, rP = R - v.len - Math.hypot(lane.pad[0] - f.inner[0], lane.pad[1] - f.inner[1]), top = (): number => yPad + 0.004;
      geos.push(slab(F, rP - lane.half, rI + 0.02, -lane.w / 2, lane.w / 2, top, ground, POUR));
      geos.push(slab(F, rP - lane.half, rP + lane.half, -lane.half, lane.half, top, ground, POUR));                                                                                 // the turning pad
      for (const s of [-1, 1] as const) geos.push(slab(F, rP, rI, s * lane.w / 2 - 0.018, s * lane.w / 2 + 0.018, () => top() + 0.022, ground, CURB));                                  // the straight curbs
      for (const s of [-1, 1] as const) geos.push(mark(F, rP, rI, s * (lane.w / 2 - 0.05) - 0.008, s * (lane.w / 2 - 0.05) + 0.008, top, YELLOW));                                       // edge lines
      geos.push(...paveWear(F, rP, rI, -lane.w / 2, lane.w / 2, top, 7 + yaw));
      const nD = Math.max(2, Math.floor((rI - rP) / 0.16)); for (let k = 0; k < nD; k++) geos.push(mark(F, rP + 0.04 + k * (rI - rP) / nD, rP + 0.04 + k * (rI - rP) / nD + 0.07, -0.01, 0.01, top, PAINT));   // dashed center
      geos.push(mark(F, rI - 0.2, rI - 0.16, -lane.w / 2 + 0.05, lane.w / 2 - 0.05, top, PAINT));                                                                                    // the stop line at the inner gate
      const rg = (rI + rP) / 2; geos.push(mark(F, rg - 0.05, rg + 0.05, -lane.w / 2 + 0.05, lane.w / 2 - 0.05, top, DARK, 0.005));                                                       // the drain grate
      for (let k = 0; k < 3; k++) geos.push(mark(F, rg - 0.045 + k * 0.036, rg - 0.038 + k * 0.018, -lane.w / 2 + 0.05, lane.w / 2 - 0.05, top, STEEL, 0.007));
      for (const s of [-1, 1] as const) { const [x, z] = at(rI - 0.25, s * (lane.w / 2 + 0.06)); geos.push(cyl(0.011, 0.06, x, yPad + 0.03, z, DARK, 8), cyl(0.016, 0.008, x, yPad + 0.078, z, DARK, 8)); lamps.push({ x, y: yPad + 0.066, z, w: 0.022, h: 0.012, d: 0.022, yaw, color: accent }); }  // lane marker lights (a post, a collar and a hood)
    }
    // ── a landing, canopy, sign and bollards at every person airlock (the main one is on the apron; the arcology's second stands alone) ──
    persons.forEach((p, i) => {
      const a = p.angle, pu: [number, number] = [Math.sin(a), Math.cos(a)], PF: Fr = { cx: f.cx, cz: f.cz, u: pu };
      const w = tier === 'arcology' ? 1.3 : 0.3, dp = tier === 'arcology' ? 2.6 : 0.7;
      const yl = ground(...(([f.cx + pu[0] * (R - 1), f.cz + pu[1] * (R - 1)]) as [number, number])) + 0.012;
      if (!(i === 0 && f.person)) {   // (the main person door's landing is the apron)
        const yEnd = Math.min(yl + 0.06, Math.max(yl - 0.06, ground(f.cx + pu[0] * (R + dp), f.cz + pu[1] * (R + dp)) + 0.02));
        const top = (rho: number): number => yl + (yEnd - yl) * Math.max(0, Math.min(1, (rho - R) / dp));
        geos.push(slab(PF, R - 0.02, R + dp, -w, w, top, ground, POUR));
        for (const [l0, l1] of [[-w, -w + 0.03], [w - 0.03, w]] as const) geos.push(slab(PF, R - 0.02, R + dp, l0, l1, r => top(r) + 0.02, ground, CURB));
        geos.push(mark(PF, R + 0.05, R + dp - 0.1, -0.01, 0.01, top, YELLOW));
        for (const s of [-1, 1] as const) { const [bx, bz] = P(PF, R + dp - 0.1, s * (w - 0.06)); geos.push(cyl(0.018, 0.12, bx, top(R + dp - 0.1) + 0.06, bz, STEEL), cyl(0.021, 0.03, bx, top(R + dp - 0.1) + 0.095, bz, YELLOW)); }
      }
      // the canopy over the door: two posts and a steel roof plate with a lit sign strip, so the door reads from the road
      const cw = (tier === 'arcology' ? 2.6 : 0.5), ch = (tier === 'arcology' ? 1.5 : 0.5), cd = 0.38 * (tier === 'arcology' ? 3.2 : 1);
      for (const s of [-1, 1] as const) { const [qx, qz] = P(PF, R + cd - 0.03, s * (cw / 2 - 0.02)); geos.push(cyl(0.012 * (tier === 'arcology' ? 1.6 : 1), ch, qx, ground(qx, qz) + ch / 2, qz, STEEL)); }
      const [rx, rz] = P(PF, R + cd / 2, 0); geos.push(box(cw, 0.022, cd, rx, ground(rx, rz) + ch, rz, a, clad));
      { const k = tier === 'arcology' ? 1.6 : 1, [px0, pz0] = P(PF, R + 0.3 * k, -(w + 0.12 * k)); signPost(px0, pz0, a, k, [4, 5]); }                         // ENTRANCE, PERSONNEL AIRLOCK
      const [sx, sz] = P(PF, R + cd - 0.005, 0); lamps.push({ x: sx, y: ground(sx, sz) + ch - 0.012, z: sz, w: cw * 0.8, h: 0.012, d: 0.012, yaw: a, color: accent });
      if (tier === 'arcology') {
        // an entrance sign tower beside the door: a tall dark pylon with a lit sign face and a big state lamp, readable from 150 ft
        const [tx, tz] = P(PF, R + 0.15, w + 0.25), gy = ground(tx, tz);
        geos.push(box(0.5, 2.6, 0.3, tx, gy + 1.3, tz, a, DARK), box(0.62, 0.1, 0.4, tx, gy + 2.65, tz, a, STEEL));
        const [fx, fz] = P(PF, R + 0.15 + 0.17, w + 0.25);
        lamps.push({ x: fx, y: gy + 2.1, z: fz, w: 0.4, h: 0.5, d: 0.03, yaw: a, color: accent });
        lamps.push({ x: fx, y: gy + 1.45, z: fz, w: 0.26, h: 0.26, d: 0.03, yaw: a, color: lampColor, state: true });
      }
      if (tier === 'arcology') for (const sg of [-1, 1] as const) { const [mx, mz] = P(PF, R + dp - 0.2, sg * (w - 0.05)); geos.push(cyl(0.02, 1.9, mx, ground(mx, mz) + 0.95, mz, STEEL), box(0.3, 0.05, 0.12, mx, ground(mx, mz) + 1.92, mz, a, DARK)); lamps.push({ x: mx, y: ground(mx, mz) + 1.88, z: mz, w: 0.26, h: 0.02, d: 0.08, yaw: a, color: 0xfff4d8 }); }   // tall floodlight masts
      const [cx2, cz2] = P(PF, R + 0.2, w - 0.02); geos.push(cyl(0.008, 0.32, cx2, ground(cx2, cz2) + 0.16, cz2, DARK), box(0.06, 0.03, 0.045, cx2, ground(cx2, cz2) + 0.33, cz2, a, DARK));   // a camera
      const [kx, kz] = P(PF, R + 0.16, -(w - 0.02)); geos.push(cyl(0.007, 0.16, kx, ground(kx, kz) + 0.08, kz, STEEL), box(0.04, 0.05, 0.03, kx, ground(kx, kz) + 0.17, kz, a, DARK)); lamps.push({ x: kx, y: ground(kx, kz) + 0.18, z: kz, w: 0.016, h: 0.012, d: 0.012, yaw: a, color: 0x40ff90 });   // keypad
    });
  }
  const owned: Array<{ dispose(): void }> = [];
  let heads: THREE.InstancedMesh | null = null;
  if (geos.length) {
    const merged = mergeGeometries(geos, false); geos.forEach(g => g.dispose()); geos.length = 0;   // (heap: `signPost` holds the list as long as the port stands)
    if (!merged.attributes.normal) merged.computeVertexNormals();
    portUV(merged);
    const tx = typeof document !== 'undefined' ? portTextures() : null;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, ...(tx ? { map: tx.map, normalMap: tx.normalMap, normalScale: new THREE.Vector2(0.9, 0.9) } : {}), roughness: 0.82, metalness: 0.1, flatShading: true, side: THREE.DoubleSide });
    const m = new THREE.Mesh(compactGeometry(merged), mat); m.name = 'vehicle_port_fixtures'; m.matrixAutoUpdate = false; m.updateMatrix(); m.castShadow = false; m.receiveShadow = true;
    group.add(m); owned.push(merged, mat);
  }
  if (lamps.length) {
    // (indicator and flood lamps: one instanced box set, unlit so a red lamp stays red; sizes and turns ride in each instance's matrix)
    const geo = new THREE.BoxGeometry(1, 1, 1), mat = new THREE.MeshBasicMaterial({ toneMapped: false }), hm = new THREE.InstancedMesh(geo, mat, lamps.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    lamps.forEach((l, i) => { q.setFromEuler(e.set(0, l.yaw, 0)); hm.setMatrixAt(i, m4.compose(new THREE.Vector3(l.x, l.y, l.z), q, new THREE.Vector3(l.w, l.h, l.d))); hm.setColorAt(i, new THREE.Color(l.color)); });
    hm.instanceMatrix.needsUpdate = true; if (hm.instanceColor) hm.instanceColor.needsUpdate = true; hm.frustumCulled = false; hm.castShadow = false;
    heads = hm; group.add(hm); owned.push(geo, mat);
  }
  if (signs.length && typeof document !== 'undefined' && detailTier() !== 'low') {      // (the sign plates are a draw call of their own: the Low tier leaves the plates off, the posts stay)
    const sg = signs.map(q => { const g = signQuad(q.cell, q.w, q.h); g.rotateY(q.yaw); g.translate(q.x, q.y, q.z); return g; });
    const merged = mergeGeometries(sg, false); sg.forEach(g => g.dispose());
    const mat = new THREE.MeshStandardMaterial({ map: signAtlas(), roughness: 0.6, metalness: 0.1, side: THREE.DoubleSide, emissive: new THREE.Color(0x1a1a1a), emissiveMap: signAtlas() });
    const m = new THREE.Mesh(merged, mat); m.name = 'vehicle_port_signs'; m.matrixAutoUpdate = false; m.updateMatrix(); m.castShadow = false; m.receiveShadow = false;
    group.add(m); owned.push(merged, mat);
  }
  if (rig) { const lg = buildLeaves(rig); if (lg) group.add(lg); }
  const setState = (st: PortState): void => { if (!heads) return; lamps.forEach((l, i) => { if (l.state) heads!.setColorAt(i, new THREE.Color(STATE_COLOR[st])); }); if (heads.instanceColor) heads.instanceColor.needsUpdate = true; };
  return { group, key: portsKey(ins), setState, dispose: () => { for (const o of owned) o.dispose(); group.traverse(o => { if (o.userData.leaf) (o as THREE.Group).children.forEach(c => (c as THREE.Mesh).geometry?.dispose()); }); } };
}
