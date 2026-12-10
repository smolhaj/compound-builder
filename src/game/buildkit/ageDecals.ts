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
    for (let a = -half; a < half; a += 0.085 + r() * 0.05) {
      const w = 0.07 + r() * 0.1;
      if (blocked(face, a, w, 0, 0.1)) continue;
      put(face, a, y0, w, (worn ? 0.045 : 0.03) + r() * 0.025, [0.14, 0.11, 0.08, worn ? 0.6 : 0.4]);
      if (worn && r() < 0.85) put(face, a + (r() - 0.5) * 0.03, y0 + 0.01, w * 0.9, 0.04 + r() * 0.06, [0.18, 0.36, 0.1, 0.85]);
    }
    // a faded, chalky wash on the boards, in broad patches
    const washes = worn ? 5 : 2;
    for (let k = 0; k < washes; k++) {
      const a = (r() * 2 - 1) * half * 0.9, w = 0.14 + r() * 0.2, y = y0 + wallH * (0.25 + r() * 0.55), h = 0.08 + r() * 0.13;
      if (blocked(face, a, w, y - y0, y - y0 + h)) continue;
      put(face, a, y, w, h, [0.93, 0.9, 0.82, worn ? 0.42 : 0.18]);
    }
    if (!worn) continue;
    // rust and rain streaks: down from the eave and below each window sill
    for (let k = 0; k < 5; k++) {
      const a = (r() * 2 - 1) * half, l = 0.08 + r() * 0.12;
      if (blocked(face, a, 0.012, wallH - l, wallH)) continue;
      put(face, a, yE - l, 0.012, l, [0.52, 0.24, 0.09, 0.8]);
    }
    for (const o of face.list ?? []) if (o.kind === 'window') {
      const l = 0.07 + r() * 0.06, sill = o.sill ?? 0.1, w0 = o.w ?? 0.16;
      for (const dx of [-0.35, 0, 0.35]) put(face, o.at + dx * w0 + (r() - 0.5) * 0.02, y0 + sill - l, 0.012, l, [0.45, 0.2, 0.08, 0.7]);
    }
  }
}
