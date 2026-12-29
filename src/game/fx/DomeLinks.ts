/**
 * What a dome link shows that its run does not (sim/dome/links.ts): the dedicated link airlock on each dome shell (a steel airlock module with a framed
 * door, a lit window and a status lamp), the tunnel's surface vent stack and manhole, and, in the underground view, the airlock sleeve through each
 * footing with a cable tray and a pipe along the line. The body of the link is the run itself (the covered walkway or the underground vault).
 * One merged vertex-colored mesh for the surface, one for the buried parts (shown in U and in the cutaway and x-ray views), one instanced set of lamp
 * heads: three draw calls for the whole place however many links there are. SCALE v2: a person is 0.28 tall, a door 0.37.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { DomeLink, LinkState } from '../../sim/dome/linkGraph';
import { walkTube } from '../perimeter/walkTube';
import { kitMaterial } from '../buildkit/materials';

export interface LinkFixtureInput {
  link: DomeLink;
  state: LinkState;
  /** Where the airlock module stands for each dome end (the shell's door point and the outward direction), else null for a building or yard end. */
  ends: Array<{ x: number; z: number; angle: number } | null>;
}
/** The drawn ground the earth at a tunnel mouth lies on: its height, its woods share and its material (asked for afresh: a tier change makes a new one). */
export interface LinkGround { at(x: number, z: number): number; forest(x: number, z: number): number; material(): THREE.Material | undefined }
export interface LinkFixtures { /** Earth over the ground at a point (0 away from a tunnel mouth), and whether a point is under a portal's walls and floor. */ earthY(x: number, z: number): number; bare(x: number, z: number): boolean; group: THREE.Group; key: string; setUnder(on: boolean): void; setView(v: 'full' | 'cutaway' | 'xray'): void; dispose(): void }

export const linksKey = (ins: readonly LinkFixtureInput[]): string => ins.map(i => `${i.link.id}:${i.state}:${i.link.kind}:${i.link.depthFt ?? 0}`).join('|');

const STEEL = 0x8a929a, DARK = 0x2a2e33, FRAME = 0x4a5058, GLASS = 0x9fc7d4, CONC = 0x9a968c, LAMP_OK = 0x3fe08a, LAMP_WARN = 0xe0b030, LAMP_BAD = 0xe0503a, TRAY = 0x5a5f66, LINING = 0xf2e9d8, PIPE = 0x2f7fb5, CABLE = 0xd9822b;

function box(w: number, h: number, d: number, cx: number, cy: number, cz: number, yaw: number, color: number): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.BoxGeometry(w, h, d);
  g.rotateY(yaw); g.translate(cx, cy, cz);
  g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv');
  const c = new THREE.Color(color), n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
function cyl(r: number, h: number, cx: number, cy: number, cz: number, color: number, tiltZ = 0, yaw = 0): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.CylinderGeometry(r, r, h, 10);
  if (tiltZ) g.rotateZ(tiltZ);
  g.rotateY(yaw); g.translate(cx, cy, cz);
  g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv');
  const c = new THREE.Color(color), n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

const GASKET = 0x1c1f22;
/** A walkway module's cladding by the tube's shell tier (matches the run's panels in perimeterGeometry: glass, twin-wall polycarbonate, armored panels, adobe). */
const CLAD: Record<'earthen' | 'geodesic' | 'glass' | 'arcology', { wall: number; roof: number; rib: number }> = {
  glass: { wall: 0xb4d2dc, roof: 0xa4c4d0, rib: 0x4a5058 }, geodesic: { wall: 0xdde5e8, roof: 0xcfd9dd, rib: 0xaab4ba }, arcology: { wall: 0x4a525a, roof: 0x3a4148, rib: 0x2a2e33 }, earthen: { wall: 0xb89b72, roof: 0x5f6b3a, rib: 0x8a7352 },
};
const PORTAL_LEN = 0.34, PORTAL_H = 0.2;
/**
 * The earth-set mouth of a tunnel (docs/BACKLOG.md dome link portal): a concrete headwall across the far end of the cutting with a dark opening, and a long
 * spoil mound heaped over the buried run beyond it, so the line reads from a high angle as a place where the tunnel goes into the hill and not only as the
 * small airlock sleeve. The mouth is a doorway a person walks through (gfx144: it was 3 ft high, and on the far face, so the airlock looked out on a blank
 * wall). Pure dimensions (world units, 1 u about 20 ft): the mound is as long as two airlock sleeves, about a person's height high
 * at the crown (a person 0.28 tall, the doorway 0.32), wider than the cutting by a berm on each side.
 */
export function portalMound(w: number): { headW: number; headH: number; headT: number; openW: number; openH: number; mx: number; mLen: number; mHalfW: number; mH: number } {
  return { headW: w + 0.16, headH: 0.37, headT: 0.05, openW: w * 0.62, openH: 0.32, mx: PORTAL_LEN + 0.04 + 0.6, mLen: 0.6, mHalfW: w / 2 + 0.3, mH: 0.25 };
}
const sm = (t: number): number => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };
/** Across the toe of the banked earth: from its shoulder down to the ground, a third longer than its height so the turf stays on it. */
const BANK = 0.56;
/**
 * Height of the earth over the ground at a tunnel mouth, in the portal's own frame (a across, d outward from the airlock's outer face): a bank that rises
 * along the outside of each wing wall, wraps the ends of the headwall and runs into one long mound over the buried run. It falls to nothing at the toe with no
 * edge, and is nothing inside the cutting. Pure. (gfx155: it was three separate half-ellipsoids, brown and flat green, that met the ground at a hard rim.)
 */
export function earthProfile(a: number, d: number, w: number): number {
  const m = portalMound(w), wall = PORTAL_LEN + 0.05, half = w / 2, aa = Math.abs(a);
  if (d < wall && aa < half - 0.001) return 0;
  const across = 1 - sm((aa - half) / BANK);
  const run = m.mx + m.mLen;   // where the mound has run out
  const h = d < wall ? 0.17 * sm((d + 0.3) / 0.5) : (0.17 + (m.mH - 0.17) * sm((d - wall) / 0.3)) * (1 - sm((d - wall - 0.25) / (run - wall - 0.25)));
  const lump = 1 + 0.1 * Math.sin(a * 9.1 + d * 3.7) * Math.sin(d * 7.3 - a * 2.9);
  return h * across * lump;
}
/** The banked earth of one portal as an indexed, smooth-shaded sheet on the drawn ground `at`, with the terrain material's own attributes (it is drawn as ground: same grass, same season, same snow). */
export function portalEarth(x: number, z: number, angle: number, w: number, at: (x: number, z: number) => number, forest: (x: number, z: number) => number = () => 0): THREE.BufferGeometry {
  const s = Math.sin(angle), c = Math.cos(angle), m = portalMound(w), wall = PORTAL_LEN + 0.05, half = w / 2, out = half + BANK, run = m.mx + m.mLen;
  const as: number[] = []; for (let k = 0; k <= 7; k++) as.push(-out + BANK * k / 7); for (let k = 1; k < 4; k++) as.push(-half + w * k / 4); for (let k = 0; k <= 7; k++) as.push(half + BANK * k / 7);
  const ds: number[] = []; for (let k = 0; k <= 7; k++) ds.push(-0.3 + (wall + 0.3) * k / 7); for (let k = 1; k <= 14; k++) ds.push(wall + (run - wall) * k / 14);
  const na = as.length, pos: number[] = [], nrm: number[] = [], fo: number[] = [], idx: number[] = [];
  const Y = (a: number, d: number): number => { const px = x + s * d + c * a, pz = z + c * d - s * a; return at(px, pz) + earthProfile(Math.abs(a) < half && d < wall ? half * Math.sign(a || 1) : a, d, w); };
  for (const d of ds) for (const a of as) {
    const px = x + s * d + c * a, pz = z + c * d - s * a, edge = Math.abs(a) > out - 1e-6 || d === ds[0] || d === ds[ds.length - 1];
    pos.push(px, Y(a, d) - (edge ? 0.012 : -0.002), pz);
    const e = 0.04, ga = (Y(a + e, d) - Y(a - e, d)) / (2 * e), gd = (Y(a, d + e) - Y(a, d - e)) / (2 * e), k = 0.72;   // (a touch flatter than the true slope: the ground shader turns a steep face to rock, and this is a mown bank)
    const nx = -(ga * c + gd * s) * k, nz = -(-ga * s + gd * c) * k, l = Math.hypot(nx, 1, nz); nrm.push(nx / l, 1 / l, nz / l);
    fo.push(forest(px, pz));
  }
  for (let j = 0; j < ds.length - 1; j++) for (let i = 0; i < na - 1; i++) {
    if (ds[j + 1] <= wall + 1e-6 && as[i] >= -half - 1e-6 && as[i + 1] <= half + 1e-6) continue;   // the cutting is open
    const p = j * na + i, q = p + 1, r = p + na, t = r + 1;
    idx.push(p, r, q, q, r, t);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('aForest', new THREE.Float32BufferAttribute(fo, 1)); g.setAttribute('aField', new THREE.Float32BufferAttribute(new Array(fo.length).fill(0), 1));
  g.setIndex(idx);
  return g;
}

/** A tunnel portal from the airlock's outer face (x, z) outward along `angle`: wing walls, a ramp floor, the headwall and its opening (the earth banked round them is `portalEarth`). Exported for tests. */
export function portal(out: THREE.BufferGeometry[], x: number, z: number, angle: number, w: number, ground: (x: number, z: number) => number): void {
  const s = Math.sin(angle), c = Math.cos(angle), mx = x + s * PORTAL_LEN / 2, mz = z + c * PORTAL_LEN / 2;
  const at = (a: number, d: number): [number, number] => [x + s * d + c * a, z + c * d - s * a];
  const lo = Math.min(...[0, PORTAL_LEN].flatMap(d => [-w / 2, 0, w / 2].map(a => ground(...at(a, d)))));
  out.push(box(w - 0.07, 0.014, PORTAL_LEN, mx, lo + 0.007, mz, angle, DARK));
  for (const sg of [-1, 1]) {
    const [wx, wz] = at(sg * (w / 2 - 0.0175), PORTAL_LEN / 2);
    out.push(box(0.035, PORTAL_H, PORTAL_LEN, wx, lo + PORTAL_H / 2, wz, angle, CONC));
  }
  // the headwall across the cutting's far end (a dark opening in its face)
  const m = portalMound(w), [hx, hz] = at(0, PORTAL_LEN + 0.025);
  out.push(box(m.headW, m.headH, m.headT, hx, lo + m.headH / 2 - 0.01, hz, angle, CONC));
  const [ox, oz] = at(0, PORTAL_LEN - 0.004);   // (on the cutting's side: the way in from the airlock)
  out.push(box(m.openW, m.openH, 0.012, ox, lo + m.openH / 2, oz, angle, 0x0c0d0f));
}

/** The link airlock module's length from the shell's door point (u), and how far its outer door stands in from its far face. */
export const LINK_MODULE_LEN = 0.46, LINK_MODULE_DOOR_IN = 0.05;
/** How far past a dome's footprint edge a link run is drawn: to the module's outer door, so the run and the module meet with no gap (a wall or drain stops 0.6 u clear instead). */
export const LINK_RUN_PAD = LINK_MODULE_LEN - LINK_MODULE_DOOR_IN - 0.03;

/** Is (x, z) in the stretch a link run leaves undrawn: inside any dome's shell and the airlock module's length? `r` is the shell's own radius (a geodesic dome's footprint is wider than its shell, so the footprint is the wrong edge). */
export const linkRunInside = (domes: ReadonlyArray<{ x: number; z: number; r: number }>) => (x: number, z: number): boolean => domes.some(d => Math.hypot(x - d.x, z - d.z) < d.r + LINK_RUN_PAD);

/** World coordinates of the group are the sim's; `ground(x, z)` is the terrain height. */
export function makeLinkFixtures(ins: readonly LinkFixtureInput[], ground: (x: number, z: number) => number, land?: LinkGround): LinkFixtures {
  const group = new THREE.Group(); group.name = 'dome_links';
  const owned: Array<{ dispose(): void }> = [];
  const mouths: Array<{ x: number; z: number; s: number; c: number; w: number }> = [], earth: THREE.BufferGeometry[] = [];
  const surface: THREE.BufferGeometry[] = [], buried: THREE.BufferGeometry[] = [], lamps: Array<{ x: number; y: number; z: number; color: number }> = [];
  for (const { link, state, ends } of ins) {
    const lampColor = state === 'open' ? LAMP_OK : state === 'down' ? LAMP_BAD : LAMP_WARN;
    ends.forEach((e, i) => {
      if (!e) return;
      // the airlock module: from the shell's door a short way out. The run's own end (covered walkway or tunnel mouth) meets its far face.
      const s = Math.sin(e.angle), c = Math.cos(e.angle);
      // a walkway's module is the tube's own cross-section in the tube's cladding (the same shell tier), so the run mates to it flush; a tunnel's stays the small steel sleeve
      const tube = link.kind === 'walkway' && link.shell ? walkTube(link.shell) : null, look = tube ? CLAD[link.shell!] : null;
      const len = LINK_MODULE_LEN, w = tube ? tube.outerW : 0.34, h = tube ? tube.outerH - 0.03 : 0.42, mx = e.x + s * (len / 2 - 0.04), mz = e.z + c * (len / 2 - 0.04), gy = ground(mx, mz);
      const y = (dy: number): number => gy + dy;
      // a hollow chamber (a person walks through it): two side walls, a roof cap and a deck, a framed door at each end (the shell door and the outer door), a lit window in each side wall
      const side = (dx: number): [number, number] => [mx + c * dx, mz - s * dx];
      for (const sg of [-1, 1]) { const [sx, sz] = side(sg * (w / 2 - 0.01)); surface.push(box(0.02, h, len, sx, y(h / 2), sz, e.angle, look ? look.wall : STEEL)); const [wx, wz] = side(sg * (w / 2 + 0.002)); surface.push(box(0.008, 0.1, 0.16, wx, y(h * 0.62), wz, e.angle, GLASS)); }
      // painted lining on the inside of both walls, above and below the window band (the bare inner faces printed as black slabs, day and night: dome159)
      for (const sg of [-1, 1]) { const [lx, lz] = side(sg * (w / 2 - 0.024)), y0 = h * 0.62 - 0.05, y1 = h * 0.62 + 0.05; surface.push(box(0.006, y0, len - 0.03, lx, y(y0 / 2), lz, e.angle, LINING), box(0.006, h - y1, len - 0.03, lx, y((h + y1) / 2), lz, e.angle, LINING)); }
      surface.push(box(w, 0.02, len, mx, y(h + 0.01), mz, e.angle, look ? look.roof : FRAME));
      surface.push(box(w - 0.05, 0.006, len - 0.02, mx, y(h - 0.004), mz, e.angle, LINING));   // a painted ceiling (the bare steel cap's underside printed black)
      surface.push(box(w - 0.05, 0.01, len, mx, y(0.012), mz, e.angle, DARK));
      if (tube) {
        // a footing under and round the module, a rib at each end and mid-length (the tube's bays), and a gasket ring where the module meets the shell and where the run meets it
        surface.push(box(w + 0.08, 0.05, len + 0.06, mx, y(0.0), mz, e.angle, CONC));
        for (const off of [-0.03, len / 2 - 0.04, len - 0.07]) { const [rx, rz] = [e.x + s * (off + 0.03), e.z + c * (off + 0.03)];
          for (const sg of [-1, 1]) surface.push(box(0.03, h + 0.02, 0.03, rx + c * sg * (w / 2), y(h / 2), rz - s * sg * (w / 2), e.angle, look!.rib));
          surface.push(box(w + 0.03, 0.03, 0.03, rx, y(h + 0.02), rz, e.angle, look!.rib)); }
        for (const off of [0.0, len - 0.03]) { const rx = e.x + s * off, rz = e.z + c * off;
          for (const sg of [-1, 1]) surface.push(box(0.025, h + 0.05, 0.045, rx + c * sg * (w / 2 + 0.01), y((h + 0.05) / 2), rz - s * sg * (w / 2 + 0.01), e.angle, GASKET));
          surface.push(box(w + 0.05, 0.03, 0.045, rx, y(h + 0.04), rz, e.angle, GASKET)); }
      }
      const door = (cx: number, cz: number): void => {   // jambs and a lintel: an open doorway with its frame
        for (const sg of [-1, 1]) { const [jx, jz] = [cx + c * sg * (w / 2 - 0.045), cz - s * sg * (w / 2 - 0.045)]; surface.push(box(0.035, h, 0.035, jx, y(h / 2), jz, e.angle, FRAME)); }
        surface.push(box(w - 0.04, 0.04, 0.035, cx, y(h - 0.02), cz, e.angle, FRAME));
      };
      door(e.x + s * 0.02, e.z + c * 0.02);
      const ox = e.x + s * (len - LINK_MODULE_DOOR_IN), oz = e.z + c * (len - LINK_MODULE_DOOR_IN);
      door(ox, oz);
      lamps.push({ x: ox + c * (w * 0.32), y: y(h * 0.9), z: oz - s * (w * 0.32), color: lampColor });
      // a tunnel leaves the shell through a portal: an open concrete cutting beyond the airlock's outer door (two wing walls, a dark ramp floor between them) with earth
      // banked round it and over the run beyond, so the mouth is readable from above. The walls are merged into the airlock mesh; the earth is one mesh in the ground's own material.
      if (link.kind === 'tunnel') {
        const px = e.x + s * (len - 0.03), pz = e.z + c * (len - 0.03);
        portal(surface, px, pz, e.angle, w, ground);
        mouths.push({ x: px, z: pz, s, c, w });
        if (land) earth.push(portalEarth(px, pz, e.angle, w, land.at, land.forest));
      }
      // buried: the sleeve through the footing (a fat concrete tube), a cable tray and a pipe along the line
      const depth = Math.max(4, link.depthFt ?? 8) / 20, sx = e.x + s * 0.0, sz = e.z + c * 0.0;
      const other = ends[1 - i] ?? null, ex = other ? other.x : link.ends[1 - i].x, ez = other ? other.z : link.ends[1 - i].z;
      if (link.kind === 'tunnel') {
        buried.push(cyl(0.2, 0.7, sx - s * 0.1, ground(sx, sz) - depth * 0.6, sz - c * 0.1, CONC, Math.PI / 2, -e.angle + Math.PI / 2));
        if (i === 0) {
          const L = Math.hypot(ex - sx, ez - sz), n = Math.max(1, Math.floor(L / 1.2));
          for (let k = 0; k < n; k++) {
            const u0 = k / n, u1 = (k + 1) / n, ax = sx + (ex - sx) * u0, az = sz + (ez - sz) * u0, bx = sx + (ex - sx) * u1, bz = sz + (ez - sz) * u1;
            const mxx = (ax + bx) / 2, mzz = (az + bz) / 2, ang = Math.atan2(bx - ax, bz - az), seg = Math.hypot(bx - ax, bz - az), dy = ground(mxx, mzz) - depth * 0.6;
            buried.push(box(0.06, 0.012, seg, mxx + Math.cos(ang) * 0.1, dy + 0.12, mzz - Math.sin(ang) * 0.1, ang, TRAY));
            buried.push(cyl(0.016, seg, mxx - Math.cos(ang) * 0.1, dy + 0.14, mzz + Math.sin(ang) * 0.1, PIPE, Math.PI / 2, ang - Math.PI / 2));
            buried.push(cyl(0.008, seg, mxx + Math.cos(ang) * 0.1, dy + 0.14, mzz - Math.sin(ang) * 0.1, CABLE, Math.PI / 2, ang - Math.PI / 2));
          }
        }
      }
    });
    if (link.kind === 'tunnel' && state !== 'building') {
      // at the surface nothing but a vent stack and a manhole, halfway along (and set off the line a little)
      const a = link.ends[0], b = link.ends[1], x = (a.x + b.x) / 2 + 0.12, z = (a.z + b.z) / 2 + 0.12, gy = ground(x, z);
      surface.push(cyl(0.035, 0.2, x, gy + 0.1, z, DARK), cyl(0.05, 0.02, x, gy + 0.21, z, FRAME), cyl(0.07, 0.012, x + 0.16, gy + 0.006, z, TRAY));
    }
  }
  const mk = (geos: THREE.BufferGeometry[], name: string, opts: { transparent?: boolean } = {}): THREE.Mesh | null => {
    if (!geos.length) return null;
    const merged = mergeGeometries(geos, false); geos.forEach(g => g.dispose());
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0.35, flatShading: true, ...opts });
    const m = new THREE.Mesh(merged, mat); m.name = name; m.matrixAutoUpdate = false; m.updateMatrix(); m.castShadow = true; m.receiveShadow = false;
    group.add(m); owned.push(merged, mat);
    return m;
  };
  const surf = mk(surface, 'link_airlocks'), bur = mk(buried, 'link_buried', { transparent: true });
  const land0 = land?.material();
  if (earth.length && land0) {
    const merged = mergeGeometries(earth, false), m = new THREE.Mesh(merged, land0); earth.forEach(g => g.dispose());   // (the ground's material is the terrain's: never disposed here)
    m.name = 'link_earth'; m.matrixAutoUpdate = false; m.receiveShadow = true; m.castShadow = false;
    group.add(m); owned.push(merged);
  }
  if (bur) { bur.visible = false; bur.castShadow = false; }
  if (lamps.length) {
    const geo = new THREE.SphereGeometry(0.022, 8, 6), heads = new THREE.InstancedMesh(geo, kitMaterial('lamp'), lamps.length), m4 = new THREE.Matrix4();
    lamps.forEach((l, i) => { heads.setMatrixAt(i, m4.makeTranslation(l.x, l.y, l.z)); heads.setColorAt(i, new THREE.Color(l.color)); });
    heads.instanceMatrix.needsUpdate = true; if (heads.instanceColor) heads.instanceColor.needsUpdate = true; heads.frustumCulled = false; heads.castShadow = false;
    group.add(heads); owned.push(geo);
  }
  let under = false, view: 'full' | 'cutaway' | 'xray' = 'full';
  const apply = (): void => { if (bur) bur.visible = under || view !== 'full'; if (surf) { const m = surf.material as THREE.MeshStandardMaterial; m.transparent = under; m.opacity = under ? 0.45 : 1; m.needsUpdate = true; } };
  /** The mouth a point is at, in that portal's frame. */
  const near = (x: number, z: number): { a: number; d: number; w: number } | null => {
    for (const m of mouths) { const dx = x - m.x, dz = z - m.z; if (dx * dx + dz * dz > 4) continue; const d = dx * m.s + dz * m.c, a = dx * m.c - dz * m.s; if (d > -0.5 && d < 1.7 && Math.abs(a) < m.w / 2 + BANK) return { a, d, w: m.w }; }
    return null;
  };
  const earthY = (x: number, z: number): number => { const n = near(x, z); return n ? earthProfile(n.a, n.d, n.w) : 0; };
  const bare = (x: number, z: number): boolean => { const n = near(x, z); return !!n && n.d < PORTAL_LEN + 0.12 && Math.abs(n.a) < n.w / 2 + (n.d > PORTAL_LEN - 0.08 ? 0.14 : 0.06); };
  return { group, earthY, bare, key: linksKey(ins), setUnder: on => { under = on; apply(); }, setView: v => { view = v; apply(); }, dispose: () => { for (const o of owned) o.dispose(); } };
}
