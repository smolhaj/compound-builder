/**
 * Age on the walls (docs/buildkit/room-kits.md): thin vertex-colored patches on the outer faces, all in ONE kit material
 * (`age_wear`, one extra mesh in the walls layer): moss and splash grime at the foot, a faded wash on the upper boards, rust
 * streaks under the eaves and window sills. Lived-in (tier 1) has the grime and a faint fade; worn (tier 2) has all of it, stronger.
 * Pure placement, seeded from the shell's size, so a house always ages the same way. The shader weathering (atmosphere/weathering.ts)
 * is separate and untouched.
 */
import * as THREE from 'three';
import type { GabledSpec, Parts, WallOpening } from './shell';
import { rng } from './clutter';
import { northness } from './sunSide';

type Face = { nx: number; nz: number; list: readonly WallOpening[] | undefined };

/** A soft blob (an octagon fading to nothing at its rim), so a patch reads as a stain and not a floating square. */
function patch(w: number, h: number, turn: number, rgba: [number, number, number, number]): THREE.BufferGeometry {
  const g = new THREE.CircleGeometry(0.5, 6).scale(w, h, 1).rotateY(turn);
  const n = g.getAttribute('position').count, c = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) c.set([rgba[0], rgba[1], rgba[2], i === 0 ? rgba[3] : 0], i * 4);
  g.setAttribute('color', new THREE.BufferAttribute(c, 4));
  return g;
}

export function addAgeDecals(parts: Parts, s: GabledSpec, f: { hw: number; hd: number; y0: number; yE: number }, tier: 1 | 2): void {
  const r = rng(Math.round(s.W * 997 + s.D * 131) + 7), worn = tier >= 2;
  const { hw, hd, y0, yE } = f, wallH = yE - y0;
  const faces: Face[] = [
    { nx: 0, nz: 1, list: s.front }, { nx: 0, nz: -1, list: s.back }, { nx: -1, nz: 0, list: s.left }, { nx: 1, nz: 0, list: s.right },
  ];
  const put = (face: Face, along: number, y: number, w: number, h: number, rgba: [number, number, number, number]): void => {
    const g = patch(w, h, face.nx ? face.nx * Math.PI / 2 : face.nz > 0 ? 0 : Math.PI, rgba);
    g.translate(face.nx ? face.nx * (hw + 0.002) : along, y + h / 2, face.nz ? face.nz * (hd + 0.002) : along);
    parts.add('age_wear', g, 'walls');
  };
  const blocked = (face: Face, a: number, w: number, yLo: number, yHi: number): boolean =>
    (face.list ?? []).some(o => {
      const ow = o.w ?? (o.kind === 'bay' ? 0.5 : o.kind === 'window' ? 0.16 : 0.16), sill = o.kind === 'window' ? o.sill ?? 0.1 : 0, top = sill + (o.h ?? 0.2);
      return Math.abs(a - o.at) < (ow + w) / 2 + 0.01 && yHi + y0 > y0 + sill - 0.01 && yLo + y0 < y0 + top + 0.01;
    });
  for (const face of faces) {
    const len = face.nx ? s.D : s.W, half = len / 2 - 0.03;
    // splash grime along the foot, and moss in clumps climbing it (worn)
    for (let a = -half; a < half; a += 0.07 + r() * 0.05) {
      const w = 0.07 + r() * 0.1;
      if (blocked(face, a, w, 0, 0.1)) continue;
      put(face, a, y0, w, (worn ? 0.06 : 0.035) + r() * 0.03, [0.14, 0.11, 0.08, worn ? 0.6 : 0.4]);
      if (worn && r() < 0.85) put(face, a + (r() - 0.5) * 0.03, y0 + 0.01, w * 1.1, 0.06 + r() * 0.08, [0.18, 0.36, 0.1, 0.85]);
    }
    // a faded, chalky wash on the boards, in broad patches
    const washes = worn ? 9 : 3;
    for (let k = 0; k < washes; k++) {
      const a = (r() * 2 - 1) * half * 0.9, w = 0.2 + r() * 0.3, y = y0 + wallH * (0.15 + r() * 0.6), h = 0.12 + r() * 0.2;
      if (blocked(face, a, w, y - y0, y - y0 + h)) continue;
      put(face, a, y, w, h, [0.9, 0.86, 0.78, worn ? 0.55 : 0.22]);
    }
    if (!worn) continue;
    // rust and rain streaks: down from the eave and below each window sill
    for (let k = 0; k < 9; k++) {
      const a = (r() * 2 - 1) * half, l = 0.12 + r() * 0.2;
      if (blocked(face, a, 0.02, wallH - l, wallH)) continue;
      put(face, a, yE - l, 0.02, l, k % 2 ? [0.25, 0.17, 0.12, 0.7] : [0.52, 0.24, 0.09, 0.85]);
    }
    for (const o of face.list ?? []) if (o.kind === 'window') {
      const l = 0.07 + r() * 0.06, sill = o.sill ?? 0.1, w0 = o.w ?? 0.16;
      for (const dx of [-0.35, 0, 0.35]) put(face, o.at + dx * w0 + (r() - 0.5) * 0.02, y0 + sill - l, 0.012, l, [0.45, 0.2, 0.08, 0.7]);
    }
  }
}

/** Bare dirt worn in front of the door and the steps (laid flat on the ground), a stronger patch when worn. */
export function addStepDirt(parts: Parts, s: GabledSpec, f: { hd: number }, tier: 1 | 2): void {
  const door = (s.front ?? []).find(o => o.kind === 'door' || o.kind === 'arch');
  if (!door) return;
  const z = f.hd + Math.max(0, s.porch) + 0.13, rgba: [number, number, number, number] = tier >= 2 ? [0.36, 0.27, 0.17, 0.92] : [0.4, 0.32, 0.22, 0.45];
  for (const [dx, dz, w, d] of [[0, 0, 0.3, 0.2], [-0.06, 0.1, 0.2, 0.12], [0.07, 0.15, 0.16, 0.1]] as const) {
    const g = new THREE.CircleGeometry(0.5, 8).scale(w, d, 1).rotateX(-Math.PI / 2).translate(door.at + dx, 0.004, z + dz);
    const n = g.getAttribute('position').count, c = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) c.set([rgba[0], rgba[1], rgba[2], i === 0 ? rgba[3] : rgba[3] * 0.25], i * 4);
    g.setAttribute('color', new THREE.BufferAttribute(c, 4));
    parts.add('age_wear', g, 'walls');
  }
}

/** The roof: whole replaced sheets in a lighter metal, rust-dark and mossy blotches, and pale chalky streaks, all on the slope (worn only). */
export function addRoofDecals(parts: Parts, s: GabledSpec, f: { yE: number; pitch: number; slopeLen: number; z0: number; z1: number; roofT: number }): void {
  const r = rng(Math.round(s.W * 811 + s.D * 53) + 3), ridgeY = f.yE + s.rise + 0.012;
  const place = (g: THREE.BufferGeometry, side: number, along: number, zc: number, rgba: [number, number, number, number], fade: boolean): void => {
    const n = g.getAttribute('position').count, c = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) c.set([rgba[0], rgba[1], rgba[2], fade && i === 0 ? rgba[3] : fade ? 0 : rgba[3]], i * 4);
    g.setAttribute('color', new THREE.BufferAttribute(c, 4));
    g.translate(side * along, f.roofT + 0.003, zc).rotateZ(side * -f.pitch).translate(0, ridgeY, 0);
    parts.add('age_wear', g, 'roof');
  };
  const len = f.z1 - f.z0;
  /** Share of the blotches that are moss: half on the slope that faces north, a few on the sunny one. */
  const mossy = (side: number): number => 0.325 + 0.175 * northness(parts.opts.south, side, 0);
  for (const side of [-1, 1]) {
    // blotches: rust-dark and moss (more on the slope that faces north), pale chalk streaks
    for (let k = 0; k < 5; k++) {
      const along = 0.05 + r() * (f.slopeLen - 0.1), zc = f.z0 + r() * len, w = 0.08 + r() * 0.16, d = 0.06 + r() * 0.12;
      const col: [number, number, number, number] = r() < mossy(side) ? [0.2, 0.34, 0.1, 0.85] : r() < 0.5 ? [0.27, 0.19, 0.15, 0.38] : [0.62, 0.58, 0.55, 0.5]; // (rust is a muted brown stain, not paint: low alpha and little saturation, so a blotch from the yard camera never reads orange)
      place(new THREE.CircleGeometry(0.5, 5).scale(w, d, 1).rotateX(-Math.PI / 2), side, along, zc, col, true);
    }
    // a couple of replaced sheets: a full strip of lighter metal, from eave to ridge
    for (let k = 0; k < 2; k++) {
      const zc = f.z0 + (0.15 + r() * 0.7) * len, w = 0.1;
      place(new THREE.PlaneGeometry(f.slopeLen - 0.02, w).rotateX(-Math.PI / 2), side, f.slopeLen / 2, zc, [0.6, 0.63, 0.66, 1], false);
    }
  }
}
