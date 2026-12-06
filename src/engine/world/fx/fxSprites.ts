/**
 * fxSprites — the procedural point-sprite textures the particle layers share (no assets). Each is a lazily built canvas texture:
 *   puffSprite()  a soft, lumpy cloud puff (overlapping seeded blobs, feathered edge): smoke, dust, steam, breath
 *   flameSprite() a flame tongue: wide at the base, a licking tip, a hot core in the alpha so it reads white-yellow in the middle
 *   sparkSprite() a small hard-cored glint (embers, sparks, muzzle flash)
 * Pure canvas drawing; the pixel recipe (`lumpyPuff`) is a plain function so a test can check it is soft-edged and not a disc.
 */
import * as THREE from 'three';

/** A tiny seeded PRNG (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Alpha (0-255, row-major size x size) of a lumpy cloud puff: `blobs` soft circles scattered inside the disc, feathered at the rim. */
export function lumpyPuff(size: number, seed = 11, blobs = 9): Uint8ClampedArray {
  const r = rng(seed), acc = new Float32Array(size * size), c = size / 2;
  for (let b = 0; b < blobs; b++) {
    const ang = r() * Math.PI * 2, d = (b === 0 ? 0 : (0.12 + 0.3 * r()) * c), rad = c * (b === 0 ? 0.62 : 0.28 + 0.2 * r());
    const bx = c + Math.cos(ang) * d, by = c + Math.sin(ang) * d, w = 0.55 + 0.45 * r();
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const k = Math.hypot(x - bx, y - by) / rad;
      if (k < 1) { const s = 1 - k * k; acc[y * size + x] += s * s * w; }
    }
  }
  const out = new Uint8ClampedArray(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const rim = Math.max(0, 1 - Math.hypot(x - c, y - c) / c);   // feather to nothing at the square's edge (no hard cut)
    out[y * size + x] = Math.min(255, acc[y * size + x] * 150 * Math.min(1, rim * 2.6));
  }
  return out;
}

/** Alpha of a flame tongue (x across, y down the image: the tip at the top): a teardrop, hottest in the lower middle. */
export function flameShape(size: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + 0.5) / size * 2 - 1, v = 1 - (y + 0.5) / size;   // v: 0 base .. 1 tip
    const half = Math.pow(Math.max(0, 1 - v), 0.85) * 0.62 * Math.sin(Math.min(1, v * 6 + 0.35) * Math.PI * 0.5);   // width: full near the base, to a point at the tip
    const edge = half > 0 ? Math.max(0, 1 - Math.abs(u) / half) : 0;
    out[y * size + x] = Math.min(255, Math.pow(edge, 0.9) * 255 * Math.min(1, v * 8 + 0.15));
  }
  return out;
}

function fromAlpha(a: Uint8ClampedArray, size: number): THREE.Texture {
  if (typeof document === 'undefined') {   // (a test or a worker with no DOM: the same pixels as a plain data texture)
    const px = new Uint8Array(size * size * 4).fill(255);
    for (let i = 0; i < size * size; i++) px[i * 4 + 3] = a[i];
    const d = new THREE.DataTexture(px, size, size);
    d.needsUpdate = true;
    return d;
  }
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!, img = g.createImageData(size, size);
  for (let i = 0; i < size * size; i++) { img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 255; img.data[i * 4 + 3] = a[i]; }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

let _puff: THREE.Texture | null = null, _flame: THREE.Texture | null = null, _spark: THREE.Texture | null = null;
export const puffSprite = (): THREE.Texture => (_puff ??= fromAlpha(lumpyPuff(64), 64));
export const flameSprite = (): THREE.Texture => (_flame ??= fromAlpha(flameShape(48), 48));
export function sparkSprite(): THREE.Texture {
  if (_spark) return _spark;
  const s = 32, a = new Uint8ClampedArray(s * s);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { const d = Math.hypot(x + 0.5 - s / 2, y + 0.5 - s / 2) / (s / 2); a[y * s + x] = d >= 1 ? 0 : 255 * (Math.pow(1 - d, 3) * 0.75 + (d < 0.25 ? 0.25 : 0)); }
  return (_spark = fromAlpha(a, s));
}
