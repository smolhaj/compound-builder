/**
 * Geometry of the kit variants (variants.ts): dormers, a barn cupola, gable vents, eave tails and brackets, a door hood, porch posts
 * and railings, window muntins / shutters / heads / flower boxes, and the chimney's body and cap. Everything merges into the
 * building's existing layer x material meshes (trim, roof, openings, chimney) so a variant adds triangles but at most a mesh or
 * two. Nothing here is built on the Low tier (buildingDetail.detailGeometryOn). Scale: 1 unit = 6 m, a person 0.28.
 */
import * as THREE from 'three';
import type { GabledSpec, Parts } from './shell';
import type { ShellFrame } from './detailTrim';
import { detailGeometryOn } from './buildingDetail';
import type { KitLook } from './variants';
import type { KitMaterialId } from './materials';

const bx = (w: number, h: number, d: number, x: number, y: number, z: number): THREE.BoxGeometry => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);

/** The top surface of the roof slab at |x| (the slab's underside runs through the ridge point). */
function roofTop(s: GabledSpec, f: ShellFrame, u: number): number {
  const tanP = s.rise / f.hw;
  return f.yE + s.rise + 0.012 + f.roofT / Math.cos(f.pitch) - u * tanP;
}

/** Dormers on the long slopes: one or two a side, gabled or shed. Cheeks, front and glass in `openings`, the little roofs in `roof`. */
export function addDormers(parts: Parts, s: GabledSpec, f: ShellFrame, l: KitLook): void {
  if (!detailGeometryOn() || l.dormer === 'none') return;
  const { hw } = f, tanP = s.rise / hw;
  const shed = l.dormer === 'shed';
  const ww = shed ? 0.36 : 0.15, hf = 0.115, xf = hw * 0.6, rh = shed ? 0 : 0.045, tq = shed ? 0.16 : 0;
  const yTopF = roofTop(s, f, xf) + hf;
  const uMeet = xf - (hf + rh) / Math.max(0.05, tanP - tq);
  if (uMeet < hw * 0.12 || hw < 0.45) return;
  const zs = s.D > 1.7 && !shed ? [-s.D * 0.2, s.D * 0.2] : [s.D * 0.04];
  for (const sx of [-1, 1]) for (const z of zs) {
    // the front wall (trim), its window, and the cheeks that close the sides down onto the roof
    const wx = sx * xf;
    parts.add(s.trim, bx(0.01, hf + 0.012, ww, wx, roofTop(s, f, xf) - 0.012, z), 'openings');
    const gw = ww - 0.07, gh = hf - 0.04;
    parts.add('glass', bx(0.006, gh, gw, wx + sx * 0.007, roofTop(s, f, xf) + 0.02, z), 'openings');
    parts.add(s.trim, bx(0.008, 0.008, gw + 0.02, wx + sx * 0.009, roofTop(s, f, xf) + 0.02 + gh, z), 'openings');
    parts.add(s.trim, bx(0.008, 0.008, gw + 0.02, wx + sx * 0.009, roofTop(s, f, xf) + 0.012, z), 'openings');
    if (shed) parts.add(s.trim, bx(0.008, gh, 0.007, wx + sx * 0.009, roofTop(s, f, xf) + 0.02, z), 'openings');
    const uC = uMeet;
    const yC = shed ? yTopF + (xf - uC) * tq : yTopF;
    for (const e of [-1, 1]) {
      const sh = new THREE.Shape();
      sh.moveTo(sx * xf, roofTop(s, f, xf) - 0.012);
      sh.lineTo(sx * xf, yTopF);
      sh.lineTo(sx * uC, yC);
      sh.lineTo(sx * uC, roofTop(s, f, uC) - 0.012);
      const g = new THREE.ExtrudeGeometry(sh, { depth: 0.008, bevelEnabled: false });
      g.translate(0, 0, z + e * (ww / 2 - 0.004) - 0.004);
      parts.add(s.trim, g, 'openings');
    }
    // the dormer's roof
    if (shed) {
      const len = (xf - uC) / Math.cos(Math.atan(tq)) + 0.03;
      const g = new THREE.BoxGeometry(len, 0.012, ww + 0.04).translate(0, 0.006, 0).rotateZ(-sx * Math.atan(tq));
      g.translate(sx * ((xf + uC) / 2 + 0.012), yTopF + (xf - (xf + uC) / 2) * tq + 0.004, z);
      parts.add(s.roof, g, 'roof');
    } else {
      // two slabs over the gable, ridge along the slope's run
      const half = ww / 2 + 0.02, slope = Math.hypot(half, rh);
      const ang = Math.atan2(rh, half);
      for (const e of [-1, 1]) {
        const len = xf - uC + 0.03;
        const g = new THREE.BoxGeometry(len, 0.01, slope).translate(0, 0.005, e * slope / 2).rotateX(e * ang);
        g.translate(sx * ((xf + uC) / 2 + 0.012), yTopF + rh + 0.004, z);
        parts.add(s.roof, g, 'roof');
      }
      // the gable's own triangle over the window, in trim
      const tri = new THREE.Shape();
      tri.moveTo(-ww / 2, 0); tri.lineTo(ww / 2, 0); tri.lineTo(0, rh);
      const gg = new THREE.ExtrudeGeometry(tri, { depth: 0.008, bevelEnabled: false }).rotateY(sx * Math.PI / 2);
      gg.translate(wx - sx * 0.004 + sx * 0.0, yTopF, z);
      parts.add(s.trim, gg, 'openings');
    }
  }
}

/** A cupola on the barn ridge: a louvered box, a small pyramid roof and a vane. */
export function addCupola(parts: Parts, s: GabledSpec, f: ShellFrame): void {
  if (!detailGeometryOn()) return;
  // (about 5 ft square: a barn's cupola reads at the ridge from the yard; 0.12 looked like a chimney)
  const zc = (f.z0 + f.z1) / 2, tanP = s.rise / f.hw, yR = roofTop(s, f, 0), w = 0.22, h = 0.15;
  const yb = yR - (w / 2) * tanP - 0.01, top = yR + h;
  parts.add(s.trim, bx(w, top - yb, w, 0, yb, zc), 'openings');
  for (const sx of [-1, 1]) for (let k = 0; k < 4; k++) parts.add(s.trim, bx(0.012, 0.014, w * 0.7, sx * (w / 2 + 0.003), yR + 0.025 + k * 0.026, zc), 'openings');
  for (const sz of [-1, 1]) for (let k = 0; k < 4; k++) parts.add(s.trim, bx(w * 0.7, 0.014, 0.012, 0, yR + 0.025 + k * 0.026, zc + sz * (w / 2 + 0.003)), 'openings');
  const cone = new THREE.ConeGeometry(w * 0.82, 0.1, 4).rotateY(Math.PI / 4).translate(0, top + 0.05, zc);
  parts.add('chimney_cap', cone, 'roof');
  parts.add('chimney_cap', bx(0.006, 0.1, 0.006, 0, top + 0.09, zc), 'roof');
  parts.add('chimney_cap', bx(0.08, 0.006, 0.006, 0, top + 0.17, zc), 'roof');
}

/** A louver or round vent high in a plain gable end. */
export function addGableVent(parts: Parts, s: GabledSpec, f: ShellFrame, l: KitLook): void {
  if (!detailGeometryOn() || l.gableVent === 'none') return;
  const { hw, hd, yE } = f;
  const y = yE + s.rise * 0.42;
  if (hw * (1 - 0.42) < 0.12) return;
  for (const sz of [-1, 1]) {
    const gwin = sz > 0 ? s.gableWindow?.front : s.gableWindow?.back;
    if (gwin) continue;
    if (sz > 0 && s.porch > 0 && s.porch > 0.05) continue;   // under the porch roof run-out
    const z = sz * (hd + 0.004);
    if (l.gableVent === 'louver') {
      parts.add(s.trim, bx(0.09, 0.07, 0.008, 0, y, z), 'openings');
      for (let k = 0; k < 4; k++) parts.add(s.trim, bx(0.074, 0.008, 0.01, 0, y + 0.01 + k * 0.015, z + sz * 0.002), 'openings');
    } else {
      parts.add(s.trim, new THREE.CylinderGeometry(0.04, 0.04, 0.008, 12).rotateX(Math.PI / 2).translate(0, y + 0.035, z), 'openings');
      parts.add(s.trim, new THREE.CylinderGeometry(0.03, 0.03, 0.01, 12).rotateX(Math.PI / 2).translate(0, y + 0.035, z + sz * 0.002), 'openings');
    }
  }
}

/** Rafter tails or small knee brackets under the long eaves. */
export function addEaveStyle(parts: Parts, s: GabledSpec, f: ShellFrame, l: KitLook): void {
  if (!detailGeometryOn() || l.eaveStyle === 'plain' || s.eave < 0.045) return;
  const { hw, yE, z0, z1, pitch } = f;
  const tanP = s.rise / hw, yB = (u: number): number => yE + s.rise + 0.012 - u * tanP;
  if (l.eaveStyle === 'tails') {
    const len = s.eave + 0.012;
    for (const sx of [-1, 1]) for (let z = z0 + 0.06; z <= z1 - 0.05; z += 0.11) {
      const um = hw + len / 2 - 0.006;
      const g = new THREE.BoxGeometry(len, 0.024, 0.012).translate(0, -0.012, 0).rotateZ(sx * -pitch).translate(sx * um, yB(um), z);
      parts.add(s.trim, g, 'openings');
    }
  } else {
    // a knee brace from the wall, a little below the eave, up to the soffit near the eave's end (the roof slopes down going out, so the
    // brace ends under the roof plane: an earlier 45 degree bar rose through the roof and showed as white sticks on top of it)
    const ax = hw + 0.004, ay = yE - Math.min(0.1, s.eave * 0.9), bx2 = hw + s.eave * 0.85, by = yB(bx2) - 0.016;
    const dx = bx2 - ax, dy = by - ay, L = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
    for (const sx of [-1, 1]) for (let z = z0 + 0.12; z <= z1 - 0.1; z += 0.34) {
      const g = new THREE.BoxGeometry(L, 0.012, 0.014).rotateZ(sx * ang).translate(sx * (ax + dx / 2), (ay + by) / 2, z);
      parts.add(s.trim, g, 'openings');
    }
  }
}

/** A small hood over a front door that has no porch. */
export function addDoorHood(parts: Parts, s: GabledSpec, f: ShellFrame): void {
  if (!detailGeometryOn() || s.porch > 0) return;
  const d = (s.front ?? []).find(o => o.kind === 'door');
  if (!d) return;
  const w = (d.w ?? 0.16) + 0.1, h = d.h ?? 0.36, y = f.y0 + h + 0.035, z = f.hd + 0.05;
  if (y + 0.03 > f.yE) return;
  const slab = new THREE.BoxGeometry(w, 0.01, 0.1).rotateX(0.38).translate(d.at, y + 0.02, z);
  parts.add(s.trim, slab, 'openings');
  for (const e of [-1, 1]) parts.add(s.trim, new THREE.BoxGeometry(0.01, 0.012, 0.075).rotateX(-0.9).translate(d.at + e * (w / 2 - 0.012), y - 0.004, f.hd + 0.04), 'openings');
}

/** A porch post: replaces the plain square one (null: the square post stays). `h` the post's height from the deck. */
export function porchPost(l: KitLook, trim: KitMaterialId, x: number, z: number, y0: number, h: number): { mat: KitMaterialId; parts: THREE.BufferGeometry[] } | null {
  if (!detailGeometryOn()) return null;
  if (l.porchPost === 'square') return null;
  if (l.porchPost === 'chamfer') return { mat: trim, parts: [new THREE.CylinderGeometry(0.0235, 0.0235, h, 8).rotateY(Math.PI / 8).translate(x, y0 + h / 2, z)] };
  if (l.porchPost === 'log') return { mat: trim, parts: [new THREE.CylinderGeometry(0.022, 0.026, h, 7).translate(x, y0 + h / 2, z)] };
  // turned: a shaft with two swells and a collar at each end
  const g: THREE.BufferGeometry[] = [
    new THREE.CylinderGeometry(0.0225, 0.0225, h, 10).translate(x, y0 + h / 2, z),
    new THREE.CylinderGeometry(0.027, 0.027, 0.014, 10).translate(x, y0 + h * 0.2, z),
    new THREE.CylinderGeometry(0.027, 0.027, 0.014, 10).translate(x, y0 + h * 0.8, z),
    new THREE.CylinderGeometry(0.03, 0.03, 0.012, 10).translate(x, y0 + h * 0.5, z),
  ];
  return { mat: trim, parts: g };
}

/** A railing run's infill (the top and bottom rails are the caller's): 'picket' is the plain balusters (null), 'cross' X-braces, 'rail' a middle rail. */
export function railInfill(l: KitLook, L: number, y0: number, rh: number, place: (g: THREE.BufferGeometry) => THREE.BufferGeometry): THREE.BufferGeometry[] | null {
  if (l.rail === 'picket') return null;
  const out: THREE.BufferGeometry[] = [];
  const hh = rh - 0.04;
  if (l.rail === 'rail') {
    out.push(place(bx(L, 0.008, 0.012, 0, y0 + 0.03 + hh * 0.5, 0)));
    const n = Math.max(1, Math.round(L / 0.15));
    for (let i = 0; i <= n; i++) out.push(place(bx(0.008, hh, 0.008, -L / 2 + L * i / n, y0 + 0.038, 0)));
    return out;
  }
  const n = Math.max(1, Math.round(L / 0.12)), bay = L / n, ang = Math.atan2(hh, bay);
  for (let i = 0; i < n; i++) for (const e of [-1, 1]) {
    out.push(place(new THREE.BoxGeometry(Math.hypot(hh, bay), 0.007, 0.01).rotateZ(e * ang).translate(-L / 2 + bay * (i + 0.5), y0 + 0.038 + hh / 2, 0)));
  }
  return out;
}

/** Window extras in the window's frame: muntin pattern, a pediment head, shutters, a flower box. `room` is the clear width each side. */
export function windowLook(add: (m: KitMaterialId, g: THREE.BufferGeometry) => void, mk: (a: number, hh: number, depth: number, oa: number, oy: number, oo: number) => THREE.BufferGeometry, trim: KitMaterialId, l: KitLook, w: number, h: number, y: number, c: number, out: number, t: number, room: { l: number; r: number }): void {
  if (!detailGeometryOn()) return;
  if (l.head === 'pediment' && w >= 0.1) {
    for (const e of [-1, 1]) add(trim, mk(w * 0.3, 0.008, 0.026, e * w * 0.22, y + h + t + 0.012, c + out + 0.004).rotateZ(0));
    add(trim, mk(0.03, 0.02, 0.026, 0, y + h + t + 0.012, c + out + 0.004));
  }
  if (l.shutters && w >= 0.1 && w < 0.3) {
    const sw = 0.034;
    for (const e of [-1, 1]) {
      const r = e < 0 ? room.l : room.r;
      if (r < sw + 0.03) continue;
      const a = e * (w / 2 + t + 0.003 + sw / 2);
      add(trim, mk(sw, h + 0.012, 0.01, a, y - 0.006, c + out - 0.002));
      for (let k = 1; k < 4; k++) add(trim, mk(sw - 0.008, 0.004, 0.014, a, y - 0.006 + (h + 0.012) * k / 4, c + out - 0.002));
    }
  }
  if (l.windowBox && w >= 0.1 && w < 0.3 && y < 0.35) {
    add(trim, mk(w + 0.02, 0.036, 0.05, 0, y - 0.07, c + out + 0.02));
  }
}

/** The muntin bars of a window under this look (replaces the plain four-light cross). */
export function muntinBars(mk: (a: number, hh: number, depth: number, oa: number, oy: number, oo: number) => THREE.BufferGeometry, l: KitLook, w: number, h: number, y: number, c: number, out: number): THREE.BufferGeometry[] {
  const g: THREE.BufferGeometry[] = [];
  if (l.muntins === 'plain') return g;
  const vert = (k: number): void => { g.push(mk(0.006, h, 0.01, k, y, c + out)); };
  const horiz = (yy: number): void => { g.push(mk(w, 0.006, 0.01, 0, yy, c + out)); };
  if (l.muntins === 'four') { vert(0); horiz(y + h / 2); }
  else if (l.muntins === 'six') { vert(-w / 6); vert(w / 6); horiz(y + h / 2); }
  else { horiz(y + h * 0.62); }
  return g;
}

/** The stone chimney on the back gable under this look. Returns the top. */
export function buildChimney(parts: Parts, s: GabledSpec, l: KitLook, cx: number, hd: number, yE: number): number {
  const chTop = yE + s.rise + 0.16;
  const mat = l.chimneyMat;
  const width = l.chimneyBody === 'slim' ? 0.115 : 0.14;
  const zOf = (w: number): number => -hd - w / 2 + 0.01;
  const seg = (w: number, y0: number, y1: number): void => { parts.add(mat, bx(w, y1 - y0, w, cx, y0, zOf(w))); };
  if (l.chimneyBody === 'shouldered') {
    const yS = Math.min(yE + 0.06, chTop - 0.2);
    seg(0.19, -0.03, yS * 0.55);
    seg(0.165, yS * 0.55, yS);
    seg(0.13, yS, chTop - 0.03);
  } else seg(width, -0.03, chTop - 0.03);
  const w = l.chimneyBody === 'shouldered' ? 0.13 : width;
  parts.add('chimney_cap', bx(w + 0.02, 0.02, w + 0.02, cx, chTop - 0.03, zOf(w)));
  const z = zOf(w);
  if (detailGeometryOn()) {
    if (l.chimneyCap === 'crown') {
      parts.add('chimney_cap', bx(w + 0.036, 0.008, w + 0.036, cx, chTop - 0.012, z));
      parts.add('chimney_cap', bx(0.058, 0.032, 0.058, cx, chTop - 0.004, z));
      parts.add('chimney_cap', bx(0.068, 0.006, 0.068, cx, chTop + 0.028, z));
    } else if (l.chimneyCap === 'hood') {
      parts.add('chimney_cap', bx(w + 0.03, 0.008, w + 0.03, cx, chTop - 0.012, z));
      for (const sz of [-1, 1]) parts.add('chimney_cap', new THREE.BoxGeometry(w + 0.03, 0.006, w * 0.62).rotateX(sz * 0.5).translate(cx, chTop + 0.045, z + sz * w * 0.26));
      for (const sx of [-1, 1]) parts.add('chimney_cap', bx(0.008, 0.04, 0.008, cx + sx * (w / 2 - 0.004), chTop - 0.006, z));
    } else {
      parts.add('chimney_cap', bx(w + 0.03, 0.01, w + 0.03, cx, chTop - 0.012, z));
      for (const sx of [-1, 1]) parts.add('chimney_cap', new THREE.CylinderGeometry(0.02, 0.023, 0.05, 8).translate(cx + sx * w * 0.22, chTop + 0.03, z));
    }
  }
  return chTop;
}

/** The stovepipe's cap under this look (replaces the plain cone). */
export function pipeCapGeo(parts: Parts, l: KitLook, x: number, z: number, roofY: number): boolean {
  if (l.pipeCap === 'cone') return false;
  if (l.pipeCap === 'hat') {
    parts.add('iron', new THREE.CylinderGeometry(0.03, 0.03, 0.006, 12).translate(x, roofY + 0.152, z));
    for (const e of [0, 1, 2]) parts.add('iron', new THREE.CylinderGeometry(0.002, 0.002, 0.016, 5).translate(x + Math.cos(e * 2.09) * 0.012, roofY + 0.142, z + Math.sin(e * 2.09) * 0.012));
  } else {
    parts.add('iron', new THREE.CylinderGeometry(0.02, 0.016, 0.03, 10).translate(x, roofY + 0.15, z));
    parts.add('iron', new THREE.ConeGeometry(0.022, 0.016, 10).translate(x, roofY + 0.172, z));
  }
  return true;
}
