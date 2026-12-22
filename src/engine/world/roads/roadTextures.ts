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
import { addNightFill, ROAD_NIGHT_FILL, ROAD_NIGHT_TINT } from '../materials/nightFill';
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
