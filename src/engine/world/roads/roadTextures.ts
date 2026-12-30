/**
 * Road textures (u across the road, v along it), procedural canvas with a
 * Sobel normal map:
 *   gravel   crushed-rock speckle, two worn wheel tracks, a grassy crown and verges;
 *   asphalt  a narrow rural blacktop (chip seal): dark aggregate, lighter
 *            polished wheel paths, a double yellow center line, crumbling edges;
 *   caliche  a desert road of packed pale caliche and sand, ruts, no crown grass.
 */
export type RoadSurface = 'gravel' | 'asphalt' | 'caliche';
import * as THREE from 'three';
import { generateNormalMap } from '../materials/normalMapGen';
import { addNightFill, ROAD_NIGHT_FILL, ROAD_NIGHT_TINT, TRACK_NIGHT_FILL, TRACK_NIGHT_TINT } from '../materials/nightFill';
import { VEG_NIGHT } from '../trees/treeGeometry';

const _mats = new Map<RoadSurface, THREE.MeshStandardMaterial>();

function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

/** Tileable value noise (wraps in both axes), 0..1: a lattice of `fu` x `fv` cells over the unit square. */
export function tileNoise(seed: number, fu: number, fv: number): (u: number, v: number) => number {
  const r = lcg(seed), lat = new Float32Array(fu * fv);
  for (let i = 0; i < lat.length; i++) lat[i] = r();
  const at = (i: number, j: number): number => lat[(((j % fv) + fv) % fv) * fu + (((i % fu) + fu) % fu)];
  return (u, v) => {
    const x = u * fu, y = v * fv, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j;
    const sa = a * a * (3 - 2 * a), sb = b * b * (3 - 2 * b);
    return (at(i, j) * (1 - sa) + at(i + 1, j) * sa) * (1 - sb) + (at(i, j + 1) * (1 - sa) + at(i + 1, j + 1) * sa) * sb;
  };
}

/** Gravel road material; `lengthRepeat` = world units per texture repeat along the road. */
export function gravelMaterial(lengthRepeat = 2): THREE.MeshStandardMaterial {
  return roadMaterial('gravel', lengthRepeat);
}

/** A road surface material (one shared per surface). */
export function roadMaterial(surface: RoadSurface, lengthRepeat = 2): THREE.MeshStandardMaterial {
  const have = _mats.get(surface);
  if (have) return have;
  // gravel is drawn long (128 across x 512 along, four repeat-lengths per tile) so the wear, the grass patches and the damp spots do not repeat every few yards
  const long = surface === 'gravel';
  const NW = long ? 128 : 256, NH = long ? 512 : 256;
  const c = document.createElement('canvas');
  c.width = NW; c.height = NH;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const img = g.createImageData(NW, NH);
  const r = lcg(77);
  const nLo = tileNoise(11, 3, 6), nMid = tileNoise(23, 8, 24), nGr = tileNoise(37, 6, 20), nFine = tileNoise(51, 48, 160);
  for (let y = 0; y < NH; y++) for (let x = 0; x < NW; x++) {
    const u = x / NW, vv = y / NH;
    // tracks at ¼ and ¾; crown and verges grassier / looser
    const track = Math.exp(-(((u - 0.27) / 0.07) ** 2)) + Math.exp(-(((u - 0.73) / 0.07) ** 2));
    const verge = Math.max(0, 1 - Math.min(u, 1 - u) / 0.1);
    const crown = Math.exp(-(((u - 0.5) / 0.06) ** 2));
    const n = r();
    let cr: number, cg: number, cb: number;
    if (surface === 'asphalt') {
      cr = 70 + n * 30; cg = 70 + n * 29; cb = 68 + n * 27;
      if (r() < 0.08) { const d = 1.25 + r() * 0.3; cr *= d; cg *= d; cb *= d; }       // light chips
      const t = Math.min(1, track);
      cr += 16 * t; cg += 16 * t; cb += 15 * t;                                        // polished wheel paths
      // double yellow center line (two 10 cm lines, 10 cm apart: ~1 % of the width each)
      const dl = Math.min(Math.abs(u - 0.488), Math.abs(u - 0.512));
      if (dl < 0.007 && r() > 0.12) { cr = 196; cg = 160; cb = 52; }
      // the edges break up into the shoulder gravel and grass
      const edge = Math.max(0, 1 - Math.min(u, 1 - u) / 0.07) * (0.5 + 0.5 * r());
      cr = cr * (1 - edge) + 120 * edge; cg = cg * (1 - edge) + 118 * edge; cb = cb * (1 - edge) + 86 * edge;
    } else if (surface === 'caliche') {
      // (Place 106: the pale caliche read pure white in full sun in the aerial and eye frames, a blown-out ribbon; 0.68 of the old albedo keeps it the lightest road and not a flare)
      cr = (196 + n * 40) * 0.68; cg = (182 + n * 38) * 0.68; cb = (156 + n * 34) * 0.68;
      if (r() < 0.1) { const d = 0.75 + r() * 0.2; cr *= d; cg *= d; cb *= d; }
      const t = Math.min(1, track * 0.9);
      cr -= 26 * t; cg -= 26 * t; cb -= 24 * t;                                        // ruts
      const v = Math.max(0, 1 - Math.min(u, 1 - u) / 0.08) * (0.4 + 0.6 * r());
      cr = cr * (1 - v) + 168 * v; cg = cg * (1 - v) + 146 * v; cb = cb * (1 - v) + 112 * v;
    } else {
      // crushed rock in two tones (warm tan fines, gray-brown stone), drifting patch to patch along the road; compacted darker wheel tracks; grass on the crown and verges in clumps, never a stripe
      const lo = nLo(u, vv), mid = nMid(u, vv), fine = nFine(u, vv);
      const tone = 0.82 + 0.34 * mid + 0.16 * (lo - 0.5);
      const mixT = Math.min(1, Math.max(0, (fine - 0.35) * 1.8));
      cr = (124 + 40 * mixT + n * 34) * tone; cg = (112 + 34 * mixT + n * 30) * tone; cb = (90 + 26 * mixT + n * 26) * tone;
      if (r() < 0.1) { const d = 0.55 + r() * 0.3; cr *= d; cg *= d; cb *= d; }        // dark stones
      else if (r() < 0.03) { cr += 38; cg += 36; cb += 32; }                            // bright chips
      const t = Math.min(1, track * (0.75 + 0.35 * mid));
      cr = cr * (1 - t * 0.38) + 84 * t * 0.38; cg = cg * (1 - t * 0.38) + 74 * t * 0.38; cb = cb * (1 - t * 0.38) + 58 * t * 0.38;
      const damp = Math.max(0, nGr(u * 0.7 + 0.1, vv) - 0.62) * 2.2 * (0.4 + 0.6 * track);   // low spots hold water: darker, muddy
      cr *= 1 - 0.35 * Math.min(1, damp); cg *= 1 - 0.33 * Math.min(1, damp); cb *= 1 - 0.28 * Math.min(1, damp);
      const patch = Math.min(1, Math.max(0, (nGr(u, vv) - 0.46) * 3.2));
      const gr = Math.min(1, (verge * 1.15 + crown * 0.55) * (0.25 + 1.1 * patch) * (0.65 + 0.35 * r()) + Math.max(0, 1 - Math.min(u, 1 - u) / 0.035) * 0.55 * (0.4 + 0.6 * patch));
      const gv = 0.8 + 0.4 * nMid(u + 0.37, vv + 0.21);
      cr = cr * (1 - gr) + 84 * gv * gr; cg = cg * (1 - gr) + 98 * gv * gr; cb = cb * (1 - gr) + 52 * gv * gr;
    }
    const k = (y * NW + x) * 4;
    img.data[k] = cr; img.data[k + 1] = cg; img.data[k + 2] = cb; img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.ClampToEdgeWrapping; map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1, 1 / (lengthRepeat * (long ? 2 : 1)));
  map.anisotropy = 8;
  const nm = generateNormalMap(c, 2.5);
  nm.wrapS = THREE.ClampToEdgeWrapping; nm.wrapT = THREE.RepeatWrapping;
  nm.repeat.copy(map.repeat);
  const mat = new THREE.MeshStandardMaterial({
    map, normalMap: nm, normalScale: new THREE.Vector2(surface === 'asphalt' ? 0.4 : 0.8, surface === 'asphalt' ? 0.4 : 0.8), roughness: surface === 'asphalt' ? 0.88 : 0.95,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  addNightFill(mat, VEG_NIGHT, ROAD_NIGHT_FILL, ROAD_NIGHT_TINT);   // (the drive printed pure black beside the moon-lit ground at night: its dark gravel has no floor of its own)
  _mats.set(surface, mat);
  return mat;
}

/** Clump noise for a surface's worn edge. */
const EDGE_NOISE = /* glsl */`
        float vgH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vgN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(vgH(i), vgH(i + vec2(1.0, 0.0)), f.x), mix(vgH(i + vec2(0.0, 1.0)), vgH(i + vec2(1.0, 1.0)), f.x), f.y); }`;

/** How much wider than its lane a built drive is laid: its edge wears out into the grass over the difference and the first foot of the lane. */
export const DRIVE_WORN = 1.14;
const _drives = new Map<THREE.MeshStandardMaterial, THREE.MeshStandardMaterial>();
/**
 * A built drive's own copy of a surface (textures shared): across the ribbon it is whole in the middle and thins out at a ragged line at each side.
 * (ground190: it was cut off along a ruled line, gravel and then lawn, and from beside it that read as a sheet laid on the grass.)
 */
export function driveMaterial(src: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const have = _drives.get(src);
  if (have) return have;
  const m = src.clone();
  m.transparent = true;
  addNightFill(m, VEG_NIGHT, ROAD_NIGHT_FILL, ROAD_NIGHT_TINT);
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>${EDGE_NOISE}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        { float de = min(vMapUv.x, 1.0 - vMapUv.x) / 0.13; vec2 dp = vec2(vMapUv.x * 9.0, vMapUv.y * 30.0);
          float dn = vgN(dp) * 0.5 + vgN(dp * 2.7 + 5.0) * 0.3 + vgN(dp * 7.1 + 9.0) * 0.2;
          diffuseColor.a *= smoothstep(0.32, 0.62, de + (dn - 0.5) * 0.95) * smoothstep(0.0, 0.18, de); }`);
  };
  m.customProgramCacheKey = () => 'drive-nfu';
  _drives.set(src, m);
  return m;
}

const _verges = new Map<THREE.MeshStandardMaterial, THREE.MeshStandardMaterial>();
/**
 * The county road's own copy of a surface (textures shared): vertex colors tint its shoulder toward the grass, and the shoulder's vertex alpha, broken up by
 * clump noise, lets the grass in, so the road ends in a worn verge. (It was cut off where the shoulder went under the ground: a pale slab with a saw-toothed edge.)
 * `Material.clone` leaves shader patches behind, so the night floor is put on again: without it the road printed as black and white stripes under the moon.
 * At night the grain's relief is eased too: a low moon lit one side of every stone and left the other black.
 */
export function vergeMaterial(src: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const have = _verges.get(src);
  if (have) return have;
  const m = src.clone();
  m.vertexColors = true; m.transparent = true;
  addNightFill(m, VEG_NIGHT, ROAD_NIGHT_FILL, ROAD_NIGHT_TINT);
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
${EDGE_NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        #ifdef USE_COLOR_ALPHA
        { float va = vColor.a, vn = vgN(vec2(vMapUv.y * 46.0, va * 3.0)) * 0.6 + vgN(vec2(vMapUv.y * 131.0, va * 7.0 + 5.0)) * 0.4;
          diffuseColor.a = va > 0.995 ? 1.0 : smoothstep(0.08, 0.62, va + (vn - 0.5) * 0.8 * smoothstep(1.0, 0.7, va)) * smoothstep(0.0, 0.2, va); }
        #endif`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(mix(normal, nonPerturbedNormal, 0.75 * smoothstep(0.3, 0.85, uVegNight)));`);
  };
  m.customProgramCacheKey = () => 'verge-nfu';
  _verges.set(src, m);
  return m;
}

const _tracks = new Map<string, THREE.MeshStandardMaterial>();
/** The two-track's look across its width at (u across, v along, both 0..1), pure: `rut` 0..1 how deep in a wheel rut, `a` the bare earth's opacity (the lawn itself shows on the crown and at the ragged edge). */
export function trackSample(u: number, edge: number, patch: number): { rut: number; a: number } {
  const rut = Math.min(1, Math.exp(-(((u - 0.27) / 0.085) ** 2)) + Math.exp(-(((u - 0.73) / 0.085) ** 2)));
  const d = Math.min(u, 1 - u) - 0.09 * edge, s = Math.max(0, Math.min(1, d / 0.13)), side = s * s * (3 - 2 * s);
  const crown = Math.exp(-(((u - 0.5) / 0.1) ** 2)) * Math.max(0, Math.min(1, (patch - 0.25) * 2.2));   // grass comes back between the wheels, in clumps
  return { rut, a: side * (1 - 0.85 * crown * (1 - rut)) };
}

/**
 * The unbuilt drive: two wheel ruts of bare, trodden dirt with the lawn between them and a ragged edge that fades into the grass. (gfx155: it was the
 * gravel road's texture tinted dark brown and squeezed to a third of its width, so its stones and wear drew out into long fibers like bark.)
 * `pale` for the desert's caliche. One shared material per tone, fade included: never dispose it with the road.
 */
export function trackMaterial(pale: boolean, lengthRepeat = 1.2): THREE.MeshStandardMaterial {
  const key = String(pale), have = _tracks.get(key);
  if (have) return have;
  const NW = 128, NH = 512;
  const c = document.createElement('canvas'), hc = document.createElement('canvas');
  c.width = hc.width = NW; c.height = hc.height = NH;
  const g = c.getContext('2d')!, hg = hc.getContext('2d')!;
  const img = g.createImageData(NW, NH), hi = hg.createImageData(NW, NH), r = lcg(155);
  // (the tile is 1 across by 4 along in the world: every noise has 4 times the cells along, so a clod is round, never a streak)
  const nClod = tileNoise(61, 9, 36), nLump = tileNoise(67, 4, 16), nEdge = tileNoise(71, 6, 30), nPatch = tileNoise(73, 3, 12), nFine = tileNoise(79, 34, 136);
  const [R, G, B] = pale ? [178, 154, 118] : [122, 97, 68];
  for (let y = 0; y < NH; y++) for (let x = 0; x < NW; x++) {
    const u = (x + 0.5) / NW, v = y / NH, clod = nClod(u, v), lump = nLump(u, v), fine = nFine(u, v), n = r();
    const { rut, a } = trackSample(u, nEdge(u, v) * 1.4 - 0.2 + (fine - 0.5) * 0.5, nPatch(u, v));
    // loose crumbs are lighter; the rut is pressed smooth, a little darker, damp where it lies low
    let t = 0.8 + 0.2 * clod * (1 - 0.6 * rut) + 0.16 * lump + (fine - 0.5) * 0.24 * (1 - 0.5 * rut) + (n - 0.5) * 0.12;
    t *= 1 - 0.2 * rut - 0.16 * rut * Math.max(0, lump - 0.5) * 2;
    if (r() < 0.012) t *= 1.25;   // a pebble
    const k = (y * NW + x) * 4;
    img.data[k] = R * t; img.data[k + 1] = G * t; img.data[k + 2] = B * t * (1 - 0.05 * rut); img.data[k + 3] = a * 255;
    const h = 150 - 95 * rut + 40 * (clod - 0.5) * (1 - 0.6 * rut) + 26 * (fine - 0.5);
    hi.data[k] = hi.data[k + 1] = hi.data[k + 2] = h; hi.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0); hg.putImageData(hi, 0, 0);
  const map = new THREE.CanvasTexture(c), nm = generateNormalMap(hc, 2);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  for (const t of [map, nm]) { t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 1 / lengthRepeat); }
  const mat = new THREE.MeshStandardMaterial({ map, normalMap: nm, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.97, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
  mat.name = 'two_track';
  mat.defines = { ...mat.defines, SEA_MUD: '', SEA_MUD_UV: '' };   // (mud season: soft, and the ruts hold water)
  addNightFill(mat, VEG_NIGHT, TRACK_NIGHT_FILL, TRACK_NIGHT_TINT);
  _tracks.set(key, mat);
  return mat;
}


const _yards = new Map<string, THREE.MeshStandardMaterial>();
/**
 * The turnaround at the end of a built drive (RoadRibbon `buildTurnaround`): the drive's own gravel or caliche with no wheel tracks, tiled square so a stone is round, and faded
 * by the mesh's vertex alpha. One shared material per surface: never dispose it with the road.
 */
export function yardGravelMaterial(caliche: boolean): THREE.MeshStandardMaterial {
  const key = String(caliche), have = _yards.get(key);
  if (have) return have;
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d', { willReadFrequently: true })!, img = g.createImageData(N, N), r = lcg(159);
  const nMid = tileNoise(23, 7, 7), nFine = tileNoise(51, 90, 90), nLump = tileNoise(67, 20, 20);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, mid = nMid(u, v), fine = nFine(u, v), n = r(), k = (y * N + x) * 4;
    let t = 0.8 + 0.24 * mid + 0.14 * (nLump(u, v) - 0.5), [cr, cg, cb] = caliche ? [(196 + n * 40) * 0.68, (182 + n * 38) * 0.68, (156 + n * 34) * 0.68] : [116 + 40 * fine + n * 30, 104 + 34 * fine + n * 27, 82 + 26 * fine + n * 23];
    const chip = r(); if (chip < 0.08) t *= 0.55 + r() * 0.3; else if (chip < 0.1) t *= 1.2;
    cr *= t; cg *= t; cb *= t;
    img.data[k] = cr; img.data[k + 1] = cg; img.data[k + 2] = cb; img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const map = new THREE.CanvasTexture(c), nm = generateNormalMap(c, 2.5);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  for (const t of [map, nm]) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  const mat = new THREE.MeshStandardMaterial({ map, normalMap: nm, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.95, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -4 });
  mat.name = 'yard_gravel';
  addNightFill(mat, VEG_NIGHT, ROAD_NIGHT_FILL, ROAD_NIGHT_TINT);
  _yards.set(key, mat);
  return mat;
}
