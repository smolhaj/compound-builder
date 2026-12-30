/**
 * camp183: the shapes of the felt layer's roadside set at true size (1 u is 20 ft; a person is 0.28 tall): ridge tents and a dome tent, sandbag
 * walls, jersey barriers, concertina wire, cloth flags with invented emblems, lettered signs, stakes and tape, cones, wreckage and a camp's hearth.
 * Every part is built in the prop's own frame, front to +z, its foot at y = 0, up +y, and made only when a mark asks for it (`RoadsideProps`
 * merges them into one mesh). No textures: letters and emblems are cut into the geometry.
 */
import * as THREE from 'three';
import type { Prop } from './markPlacement';

/** A piece of a prop: geometry in the prop's frame, one color, and for cloth the sway of each vertex (0 at the pole, 1 at the free edge). */
export interface Part { geo: THREE.BufferGeometry; color: number; sway?: Float32Array; /** No darkening toward the ground (an emblem, a letter, a roof sheet). */ plain?: boolean; /** Cloth, tape and wire: seen from both sides (its triangles are laid twice; the material draws front faces only). */ thin?: boolean }

const C = { concrete: 0xb4b0a4, bag: 0xb09a6c, steel: 0x8d9398, wood: 0x7d6446, stake: 0xa98f66, dark: 0x23211d, orange: 0xe5651c, white: 0xece8dc, rope: 0xc9b98f, red: 0xb5302a, yellow: 0xe0b030 };

const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: number, rx = 0, ry = 0, rz = 0): Part => ({ geo: new THREE.BoxGeometry(w, h, d).rotateX(rx).rotateZ(rz).rotateY(ry).translate(x, y, z), color });
/** A round bar between two points. */
function bar(a: readonly [number, number, number], b: readonly [number, number, number], r: number, color: number, seg = 5, r1 = r): Part {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = d.length();
  const g = new THREE.CylinderGeometry(r1, r, l, seg, 1, seg < 4);   // (a line has no ends to see)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  return { geo: g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), color };
}
/** Flat-shaded triangles from a list of points, three at a time. */
function tris(pts: ReadonlyArray<readonly [number, number, number]>, color: number, plain = false): Part {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat() as number[], 3));
  g.computeVertexNormals();
  return { geo: g, color, plain };
}
const thin = (p: Part): Part => ({ ...p, thin: true });
type P3 = [number, number, number];
const quad = (a: P3, b: P3, c: P3, d: P3): P3[] => [a, b, c, a, c, d];
/** A cross-section (x, y; clockwise as (z, y)) run along x: the shape's own x is the prop's z. */
function prism(shape: ReadonlyArray<readonly [number, number]>, len: number, color: number): Part {
  const out: P3[] = [], h = len / 2, n = shape.length;
  for (let i = 0; i < n; i++) {
    const [z0, y0] = shape[i], [z1, y1] = shape[(i + 1) % n];
    out.push(...quad([h, y0, z0], [-h, y0, z0], [-h, y1, z1], [h, y1, z1]));
    if (i > 0 && i < n - 1) { out.push([-h, shape[0][1], shape[0][0]], [-h, y1, z1], [-h, y0, z0]); out.push([h, shape[0][1], shape[0][0]], [h, y0, z0], [h, y1, z1]); }
  }
  return tris(out, color);
}

// ── tents ────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** A ridge tent of tarp or canvas: 9 by 12 ft, 6 ft to the ridge. */
export const RIDGE_TENT = { half: 0.225, len: 0.6, ridge: 0.3 } as const;

function ridgeTent(color: number): Part[] {
  const { half: w, len, ridge: H } = RIDGE_TENT, z0 = -len / 2, z1 = len / 2, hem = 0.012, N = 4;
  const sag = (k: number): number => H - 0.02 * Math.sin(Math.PI * k / N);   // the ridge line hangs a little between its poles
  const cloth: P3[] = [], dim: P3[] = [];
  for (const s of [-1, 1] as const) for (let k = 0; k < N; k++) {
    const a = z0 + len * k / N, b = z0 + len * (k + 1) / N, ha = sag(k), hb = sag(k + 1);
    // each side bows in under the cloth's own weight: an upper and a lower panel meet at a crease
    const mx = w * 0.47, ma = ha * 0.5 - 0.004, mb = hb * 0.5 - 0.004;
    const up: P3[] = quad([0, ha, a], [0, hb, b], [s * mx, mb, b], [s * mx, ma, a]), lo: P3[] = quad([s * mx, ma, a], [s * mx, mb, b], [s * w, hem, b], [s * w, hem, a]);
    cloth.push(...(s > 0 ? up : [...up].reverse()), ...(s > 0 ? lo : [...lo].reverse()));
  }
  // the back wall, and the two halves of the front tied back beside the opening
  cloth.push([0, H, z0], [w, hem, z0], [-w, hem, z0]);
  for (const s of [-1, 1] as const) dim.push([0, H - 0.004, z1], [s * w, hem, z1], [s * w * 0.62, hem + 0.02, z1 + 0.035]);
  const parts: Part[] = [
    thin(tris(cloth, color)), thin(tris(dim, shade(color, 0.86))),
    box(w * 1.84, 0.008, len * 0.96, 0, 0.006, 0, shade(color, 0.42)),                                    // ground sheet
    box(0.1, 0.022, 0.34, -0.09, 0.02, -0.07, 0x6b5a48), box(0.09, 0.03, 0.05, -0.09, 0.03, -0.25, 0xb8ab94),   // a bedroll and what serves for a pillow
    bar([0, 0, z1 - 0.004], [0, H + 0.02, z1 - 0.004], 0.0065, C.wood), bar([0, 0, z0 + 0.004], [0, H + 0.02, z0 + 0.004], 0.0065, C.wood),
    bar([0, H + 0.002, z0], [0, H + 0.002, z1], 0.005, C.wood),
  ];
  // guy lines: one from each end of the ridge, two down each side, each to a peg
  const guy = (a: P3, b: P3): void => { parts.push(bar(a, b, 0.0022, C.rope, 3), box(0.008, 0.035, 0.008, b[0], 0.014, b[2], C.stake, 0.3 * Math.sign(b[2]), 0, -0.3 * Math.sign(b[0]))); };
  guy([0, H, z1], [0.05, 0.01, z1 + 0.17]); guy([0, H, z0], [0, 0.01, z0 - 0.15]);
  for (const s of [-1, 1] as const) for (const z of [z0 + 0.03, z1 - 0.03]) guy([s * w * 0.47, H * 0.5, z], [s * (w + 0.09), 0.01, z]);
  return parts;
}

/** A nylon dome (the yard's own four-person tent, props/TentsRenderer, 8 ft across): a fly, an open door, two crossed poles. */
function domeTent(color: number): Part[] {
  const R = 0.2, H = 0.225, parts: Part[] = [];
  const fly = new THREE.SphereGeometry(0.5, 12, 5, Math.PI / 2 + 0.5, Math.PI * 2 - 1, 0, Math.PI / 2).scale(R * 2, H * 2, R * 2);   // open at the front (+z)
  parts.push(thin({ geo: fly, color }));
  // the door, rolled to one side
  parts.push(thin(tris([[0.1, 0.2 * 0.9, 0.09], [0.1, 0.008, 0.185], [0.055, 0.02, 0.215]], shade(color, 0.7))));
  parts.push({ geo: new THREE.CylinderGeometry(R * 1.02, R * 1.02, 0.006, 12).translate(0, 0.006, 0), color: shade(color, 0.4) });
  parts.push(box(0.1, 0.024, 0.28, -0.05, 0.02, -0.02, 0x4a5a72));
  for (const ry of [Math.PI / 4, -Math.PI / 4]) parts.push({ geo: new THREE.TorusGeometry(R * 1.01, 0.0035, 3, 14, Math.PI).scale(1, H / R * 1.01, 1).rotateY(ry), color: C.steel, plain: true });
  for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) parts.push(bar([x * R * 0.55, H * 0.62, z * R * 0.55], [x * 0.25, 0.008, z * 0.25], 0.002, C.rope, 3), box(0.008, 0.03, 0.008, x * 0.25, 0.012, z * 0.25, C.stake));
  return parts;
}

// ── a checkpoint's works ──────────────────────────────────────────────────────────────────────────────────────────────

/** One filled bag: a pillow 26 in long. */
const bag = (x: number, y: number, z: number, ry: number, k: number, color: number): Part => ({ geo: new THREE.SphereGeometry(0.5, 6, 3).scale(0.118 * k, 0.045, 0.074).rotateY(ry).translate(x, y, z), color });
/** A breast-high wall of sandbags, courses staggered like brick, stepped in at the ends. */
export const SANDBAG_WALL = { len: 0.56, courses: 5 } as const;
function sandbagWall(color: number): Part[] {
  const out: Part[] = [];
  for (let r = 0; r < SANDBAG_WALL.courses; r++) {
    const n = 5 - (r > 2 ? r - 2 : 0), x0 = -(n - 1) / 2 * 0.108;
    for (let i = 0; i < n; i++) {
      const j = ((i * 7 + r * 13) % 5) / 5 - 0.4;   // no two lie quite the same
      out.push(bag(x0 + i * 0.108, 0.018 + r * 0.033, j * 0.012, j * 0.22, 1, shade(color, 0.86 + 0.22 * ((i * 3 + r * 5) % 4) / 3)));
      if (r === 0) out.push(bag(x0 + i * 0.108 + 0.012, 0.018, -0.062, -j * 0.2, 0.95, shade(color, 0.84)));   // a second row at the foot
    }
  }
  return out;
}

/** A jersey barrier: 10 ft long, 32 in high, its own sloped foot, two lifting slots and a reflector. */
function jersey(color: number, seed: number): Part[] {
  const S: Array<[number, number]> = [[-0.05, 0], [0.05, 0], [0.05, 0.013], [0.028, 0.044], [0.014, 0.134], [-0.014, 0.134], [-0.028, 0.044], [-0.05, 0.013]];
  const p: Part[] = [prism(S.map(([a, b]) => [-a, b] as [number, number]), 0.49, shade(color, 0.92 + 0.12 * (seed % 3) / 2))];
  for (const x of [-0.13, 0.13]) p.push(box(0.05, 0.012, 0.102, x, 0.0065, 0, C.dark));
  for (const s of [-1, 1]) p.push(box(0.03, 0.018, 0.003, 0.19 * s, 0.1, 0.022 * s, C.orange, -0.155 * s), box(0.03, 0.018, 0.003, -0.19 * s, 0.1, 0.022 * s, C.orange, -0.155 * s));
  return p;
}

/** Concertina wire: two coils wound against each other, 3 ft across, on two pickets. */
function concertina(): Part[] {
  const L = 0.8, R = 0.072, turns = 11, seg = 12, out: P3[] = [];
  for (const dir of [1, -1]) for (let i = 0; i < turns * seg; i++) {
    const at = (k: number, w: number): P3 => { const a = k / seg * Math.PI * 2; return [-L / 2 + L * k / (turns * seg) + w, R * 0.96 + Math.sin(a) * R, Math.cos(a) * R * dir]; };
    out.push(...quad(at(i, 0), at(i, 0.0045), at(i + 1, 0.0045), at(i + 1, 0)));
  }
  return [thin(tris(out, 0x9aa1a6, true)), ...[-1, 1].map(s => bar([s * L / 2, 0, 0], [s * L / 2, 0.2, 0], 0.005, 0x4a4238, 4))];
}

// ── flags: cloth in upright strips, each strip cut where the emblem's edge crosses it, so an emblem is dyed in and never lies over the cloth ──────────

/** One flag: its field and, for a place `u` along the cloth (0 hoist, 1 fly), the painted spans [from, to, color] up it (0 foot, 1 head), in order. */
interface Emblem { field: number; spans(u: number): Array<[number, number, number]> }
const OCHRE = 0xc99b3f, CREAM = 0xe2d8bc;
const diamond = (u: number, r: number): number => r * Math.max(0, 1 - Math.abs(u - 0.5) / (r * 0.63));
/** Invented on purpose: none is a nation's, a state's or a party's. */
export const EMBLEMS: Record<string, Emblem> = {
  /** The invaders: an ochre lozenge ring over a bar at the foot, on slate green. */
  invader: { field: 0x35483f, spans: u => { const o = diamond(u, 0.4), i = diamond(u, 0.2), f: Array<[number, number, number]> = [[0, 0.09, OCHRE]]; if (o > 0) { if (i > 0) f.push([0.54 - o, 0.54 - i, OCHRE], [0.54 + i, 0.54 + o, OCHRE]); else f.push([0.54 - o, 0.54 + o, OCHRE]); } return f; } },
  /** One side of a civil war: a ridge line of three peaks in cream on blue. */
  ridge: { field: 0x3a5674, spans: u => { const w = (u * 3) % 1, h = 0.14 + 0.3 * (1 - Math.abs(w - 0.5) * 2) * (u > 0.33 && u < 0.67 ? 1.5 : 1); return [[0.12, 0.12 + h, CREAM]]; } },
  /** The other: three tally bars in cream on rust. */
  tally: { field: 0x86402c, spans: u => ([0.3, 0.5, 0.7].some(c => Math.abs(u - c) < 0.051) ? [[0.22, 0.78, CREAM]] : []) },
  /** A raider's rag: one slash of white paint. */
  slash: { field: 0x2b2a2c, spans: u => (u > 0.18 && u < 0.86 ? [[0.12 + (u - 0.18) * 0.8, 0.32 + (u - 0.18) * 0.8, 0xc9c4b8]] : []) },
  /** The Order: half a brown sun on a line. */
  order: { field: 0xd8cba6, spans: u => { const d = Math.abs(u - 0.5) / 0.26, h = d < 1 ? 0.46 * Math.sqrt(1 - d * d) : 0; const f: Array<[number, number, number]> = u > 0.1 && u < 0.9 ? [[0.24, 0.3, 0x6a3f2a]] : []; if (h > 0) f.push([0.36, 0.36 + h, 0x6a3f2a]); return f; } },
  /** A health cordon: yellow with a black bar. */
  cordon: { field: 0xd9ae34, spans: () => [[0.4, 0.6, 0x24221e]] },
};
/** The cloth of a flag, and its pole: 4 by 6 ft of cloth on 19 ft of pole. */
export const FLAG = { w: 0.3, h: 0.2, pole: 0.95 } as const;

function flag(look: string): Part[] {
  const E = EMBLEMS[look] ?? EMBLEMS.cordon, { w, h, pole } = FLAG, N = 20;
  // hung from the head of the pole, the free edge drooping and folded; the wave itself is the material's
  const at = (u: number, v: number): P3 => [0.01 + w * u * (1 - 0.05 * u), pole - 0.025 - h * (1 - v) - 0.055 * u * u, (Math.sin(u * 9 + v * 1.6) * 0.016 + Math.sin(u * 4.2) * 0.014) * u];
  const by = new Map<number, { p: P3[]; s: number[] }>();
  const strip = (u0: number, u1: number, v0: [number, number], v1: [number, number], color: number): void => {
    if (v0[1] - v0[0] < 0.002 && v1[1] - v1[0] < 0.002) return;
    let b = by.get(color); if (!b) by.set(color, b = { p: [], s: [] });
    b.p.push(...quad(at(u0, v0[0]), at(u1, v1[0]), at(u1, v1[1]), at(u0, v0[1])));
    b.s.push(u0, u1, u1, u0, u1, u0);
  };
  for (let k = 0; k < N; k++) {
    const u0 = k / N, u1 = (k + 1) / N, mid = E.spans((u0 + u1) / 2), a = E.spans(u0 + 1e-6), b = E.spans(u1 - 1e-6), same = a.length === mid.length && b.length === mid.length;
    let f0 = 0, f1 = 0;
    mid.forEach((m, i) => {
      const s0 = same ? a[i] : m, s1 = same ? b[i] : m;
      strip(u0, u1, [f0, s0[0]], [f1, s1[0]], E.field); strip(u0, u1, [s0[0], s0[1]], [s1[0], s1[1]], m[2]);
      f0 = s0[1]; f1 = s1[1];
    });
    strip(u0, u1, [f0, 1], [f1, 1], E.field);
  }
  const parts: Part[] = [bar([0, 0, 0], [0, pole, 0], 0.0085, 0x9a9da0, 6, 0.006), { geo: new THREE.SphereGeometry(0.012, 6, 4).translate(0, pole + 0.006, 0), color: OCHRE }];
  // (stones heaped round the foot, where a pole is only stood in a hole)
  for (let i = 0; i < 5; i++) parts.push({ geo: new THREE.DodecahedronGeometry(0.024 + 0.006 * (i % 3), 0).scale(1, 0.7, 1).translate(Math.cos(i * 1.257) * 0.034, 0.01, Math.sin(i * 1.257) * 0.034), color: shade(0x8d897f, 0.85 + 0.08 * (i % 3)) });
  for (const [color, b] of by) { const p = thin(tris(b.p, color, true)); smoothCloth(p.geo); p.sway = new Float32Array(b.s); parts.push(p); }
  return parts;
}
/** The folds of a cloth shade softly: a normal from the cloth's own shape, not from each strip. */
function smoothCloth(g: THREE.BufferGeometry): void {
  const pos = g.attributes.position, nor = g.attributes.normal as THREE.BufferAttribute, seen = new Map<string, [number, number, number]>();
  const key = (i: number): string => pos.getX(i).toFixed(4);
  for (let i = 0; i < pos.count; i++) { const s = seen.get(key(i)) ?? [0, 0, 0]; s[0] += nor.getX(i); s[1] += nor.getY(i); s[2] += nor.getZ(i); seen.set(key(i), s); }
  for (let i = 0; i < pos.count; i++) { const s = seen.get(key(i))!, l = Math.hypot(...s) || 1; nor.setXYZ(i, s[0] / l, s[1] / l, s[2] / l); }
}

// ── signs ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Letters as brush strokes on a 2 by 4 grid (x 0 to 2, y 0 to 4), hand painted: capitals only. */
const LETTERS: Record<string, string> = {
  A: '00 13 24 20|02 22', B: '00 04 14 23 12 02|12 21 10 00', C: '24 04 00 20', D: '00 04 14 23 21 10 00', E: '24 04 00 20|02 12', F: '24 04 00|02 12', G: '24 04 00 20 22 12', H: '00 04|20 24|02 22', I: '10 14',
  K: '00 04|24 02 20', L: '04 00 20', M: '00 04 12 24 20', N: '00 04 20 24', O: '00 04 24 20 00', P: '00 04 24 22 02', R: '00 04 24 22 02 20', S: '24 04 02 22 20 00', T: '04 24|14 10', U: '04 00 20 24', V: '04 10 24', W: '04 00 12 20 24', Y: '04 12 24|12 10',
};
/** Words painted on a board of half size (w, h) centered at (0, y), a hair in front of it. */
function words(text: string, w: number, h: number, y: number, z: number, color: number): Part {
  const lines = text.split('/'), lh = 2 * h / lines.length, out: P3[] = [];
  lines.forEach((line, li) => {
    const n = line.length, cell = Math.min(2 * w * 0.9 / (n * 3 - 1), lh * 0.62 / 4 * 1.05), v = lh * 0.62 / 4, x0 = -(n * 3 - 1) * cell / 2, y0 = y + h - lh * li - lh * 0.81, t = Math.min(0.0055, v * 0.42);
    [...line].forEach((ch, i) => (LETTERS[ch] ?? '').split('|').forEach(run => {
      const q = run.split(' ').filter(Boolean).map(k => [x0 + (i * 3 + +k[0]) * cell, y0 + +k[1] * v] as const);
      for (let k = 0; k + 1 < q.length; k++) {
        const [ax, ay] = q[k], [bx, by] = q[k + 1], l = Math.hypot(bx - ax, by - ay) || 1, ex = (bx - ax) / l * t * 0.5, ey = (by - ay) / l * t * 0.5, nx = -ey, ny = ex;
        out.push(...quad([ax - ex - nx, ay - ey - ny, z], [bx + ex - nx, by + ey - ny, z], [bx + ex + nx, by + ey + ny, z], [ax - ex + nx, ay - ey + ny, z]));
      }
    }));
  });
  return tris(out, color, true);
}
function sign(look: string, color: number): Part[] {
  if (look === 'STOP') {   // a red octagon on a steel post, as high as a road sign put up in a hurry
    const o = (r: number, z: number, d: number, c: number): Part => ({ geo: new THREE.CylinderGeometry(r, r, d, 8).rotateY(Math.PI / 8).rotateX(Math.PI / 2).translate(0, 0.33, z), color: c, plain: true });
    return [bar([0, 0, 0], [0, 0.4, 0], 0.006, 0x7f8488, 4), o(0.068, 0.009, 0.004, C.white), o(0.062, 0.0115, 0.004, C.red), words('STOP', 0.05, 0.03, 0.33, 0.0145, C.white)];
  }
  const hh = look.includes('/') ? 0.075 : 0.05, y = 0.135 + hh;   // a sheet of plywood on two stakes, painted by hand on both sides
  const back = words(look, 0.062, hh, y, 0.0025, 0x8f2a1c);   // (between the stakes)
  return [bar([-0.075, 0, -0.008], [-0.075, y + hh + 0.02, -0.008], 0.007, C.stake, 4), bar([0.075, 0, -0.008], [0.075, y + hh + 0.012, -0.008], 0.007, C.stake, 4),
    box(0.23, hh * 2, 0.008, 0, y, 0.003, color), words(look, 0.105, hh, y, 0.0085, 0x8f2a1c), { ...back, geo: back.geo.rotateY(Math.PI) }];
}

/** Caution tape or a rope from one stake to the next (`p.to`, relative to the prop): sagging, the tape in yellow and black. */
function line(to: readonly [number, number, number], rope: boolean): Part[] {
  const N = 10, y0 = 0.17, a: P3[] = [], b: P3[] = [], hw = rope ? 0.0035 : 0.011;
  const at = (k: number, s: number): P3 => { const t = k / N; return [to[0] * t, y0 + to[1] * t - 0.035 * 4 * t * (1 - t) + s * hw, to[2] * t]; };
  for (let k = 0; k < N; k++) (k % 2 && !rope ? b : a).push(...quad(at(k, -1), at(k + 1, -1), at(k + 1, 1), at(k, 1)));
  return (rope ? [tris(a, C.rope, true)] : [tris(a, C.yellow, true), tris(b, 0x24221e, true)]).map(thin);
}

/** The parts of one prop in its own frame. */
export function partsOf(p: Prop): Part[] {
  const c = p.color, seed = Math.abs(Math.round((p.x * 31 + p.z * 17) * 10)), k = p.scale;
  switch (p.type) {
    case 'tent': return p.look === 'dome' ? domeTent(c) : ridgeTent(c);
    case 'sandbags': return sandbagWall(C.bag);
    case 'barrier': return jersey(C.concrete, seed);
    case 'wire': return concertina();
    case 'flag': return flag(p.look ?? 'cordon');
    case 'sign': return sign(p.look ?? 'KEEP/OUT', c);
    case 'post': return [bar([0, -0.01, 0], [0, 0.19, 0], 0.009, C.stake, 4, 0.0075), box(0.017, 0.028, 0.017, 0, 0.176, 0, C.orange, 0, Math.PI / 4)];
    case 'tape': return p.to ? line(p.to, p.look === 'rope') : [];
    case 'cone': return [box(0.062, 0.006, 0.062, 0, 0.003, 0, 0x2b2a28), bar([0, 0.005, 0], [0, 0.118, 0], 0.024, C.orange, 8, 0.006), bar([0, 0.06, 0], [0, 0.084, 0], 0.0162, C.white, 8, 0.0124)];
    case 'tag': return [bar([0, -0.01, -0.005], [0, 0.2, -0.005], 0.006, C.stake, 4), box(0.07, 0.085, 0.004, 0, 0.17, 0.002, C.red), box(0.056, 0.006, 0.002, 0, 0.193, 0.005, C.white), box(0.056, 0.006, 0.002, 0, 0.179, 0.005, C.white), words('UNSAFE', 0.034, 0.011, 0.155, 0.0055, C.white)];
    // wreckage: a limb torn off with its bark on, or a few boards off somebody's shed with one end still nailed to a stud
    case 'log': { const L = 0.3 * k, r = 0.026 * k; return [bar([-L, r, 0], [L * 0.9, r * 0.8, 0.02], r, c, 7, r * 0.66), bar([-L * 0.2, r, 0], [L * 0.15, r * 3.4, -0.1 * k], r * 0.5, shade(c, 0.9), 5, r * 0.2), bar([L * 0.35, r, 0], [L * 0.8, r * 1.5, 0.13 * k], r * 0.42, shade(c, 1.1), 5, r * 0.16), { geo: new THREE.CylinderGeometry(r * 0.94, r * 0.94, 0.004, 7).rotateZ(Math.PI / 2).translate(-L - 0.001, r, 0), color: 0xc9a877 }]; }
    case 'plank': return [box(0.44 * k, 0.009, 0.034, 0, 0.0045, 0, c), box(0.36 * k, 0.009, 0.034, 0.03, 0.0145, 0.03, shade(c, 0.8), 0, 0.5), box(0.4 * k, 0.009, 0.034, -0.04, 0.03, -0.01, shade(c, 1.15), 0, -0.35, 0.09), box(0.02, 0.022, 0.2, 0.13 * k, 0.011, 0.07, shade(c, 0.65), 0, 0.2)];
    case 'bundle': return [box(0.12, 0.075, 0.045, -0.05, 0.0375, 0, 0x6e4a33, 0, 0.3), box(0.03, 0.008, 0.012, -0.05, 0.079, 0, C.dark, 0, 0.3), { geo: new THREE.SphereGeometry(0.5, 7, 5).scale(0.1, 0.085, 0.09).translate(0.05, 0.038, 0.02), color: c }, bar([0.04, 0, -0.07], [0.04, 0.062, -0.07], 0.024, 0x4f86b8, 7), box(0.1, 0.028, 0.06, 0.045, 0.09, 0.02, shade(c, 0.75), 0, -0.2)];
    case 'hearth': {
      const out: Part[] = [{ geo: new THREE.CylinderGeometry(0.062, 0.062, 0.006, 9).translate(0, 0.004, 0), color: 0x26231f, plain: true }];
      for (let i = 0; i < 9; i++) out.push({ geo: new THREE.DodecahedronGeometry(0.02 + 0.004 * (i % 3), 0).scale(1, 0.75, 1).rotateY(i).translate(Math.cos(i * 0.698) * 0.075, 0.01, Math.sin(i * 0.698) * 0.075), color: shade(0x8d897f, 0.8 + 0.1 * (i % 3)) });
      for (let i = 0; i < 3; i++) out.push(bar([Math.cos(i * 2.1) * 0.055, 0.008, Math.sin(i * 2.1) * 0.055], [-Math.cos(i * 2.1) * 0.012, 0.045, -Math.sin(i * 2.1) * 0.012], 0.007, 0x3a2f26, 4));
      // a kettle on a bent iron over it
      out.push(bar([0.1, 0, 0], [0.1, 0.13, 0], 0.004, C.dark, 3), bar([0.1, 0.13, 0], [0, 0.125, 0], 0.004, C.dark, 3), { geo: new THREE.CylinderGeometry(0.02, 0.024, 0.036, 8).translate(0, 0.085, 0), color: 0x3b3e42 }, bar([0, 0.1, 0], [0, 0.125, 0], 0.0025, C.dark, 3));
      return out;
    }
    case 'tarp': return p.sheet ? [{ geo: new THREE.BoxGeometry(p.sheet.w, 0.01, p.sheet.l).translate(0, 0.005, 0).rotateX(p.sheet.pitch), color: c, plain: true }] : [];
    case 'figure': return [];   // (people/roadFolk.ts)
  }
}

const tmpC = new THREE.Color();
function shade(c: number, k: number): number { return tmpC.setHex(c).multiplyScalar(k).getHex(); }
