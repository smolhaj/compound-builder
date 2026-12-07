import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs module shared with the Playwright script
import { analyze } from './visualGateCore.mjs';

type Fn = (x: number, y: number, w: number, h: number) => [number, number, number];
function img(w: number, h: number, f: Fn): Uint8ClampedArray {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, g, b] = f(x, y, w, h); const o = (y * w + x) * 4; d[o] = r * 255; d[o + 1] = g * 255; d[o + 2] = b * 255; d[o + 3] = 255; }
  return d;
}
const noise = (x: number, y: number) => ((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1 + 1) % 1;
/** A believable noon landscape: blue sky over a horizon, textured green ground with a few buildings. */
const scene: Fn = (x, y, w, h) => {
  if (y < h * 0.45) { const t = y / (h * 0.45); return [0.35 + 0.25 * t, 0.55 + 0.2 * t, 0.9 - 0.05 * t]; }
  const n = noise(Math.floor(x / 3), Math.floor(y / 3)) * 0.18;
  if (x > w * 0.4 && x < w * 0.6 && y > h * 0.5 && y < h * 0.75) return [0.62 + n, 0.55 + n, 0.45 + n];
  return [0.22 + n, 0.42 + n, 0.16 + n];
};
const W = 256, H = 160;
const eyeNoon = { hour: 12, weather: 'clear', season: 'summer', eye: true };

describe('visual gate pixel checks', () => {
  it('a normal noon landscape passes', () => {
    const r = analyze(img(W, H, scene), W, H, eyeNoon);
    expect(r.failures).toEqual([]);
  });
  it('an all-black and an all-white frame fail', () => {
    expect(analyze(img(W, H, () => [0, 0, 0]), W, H, eyeNoon).pass).toBe(false);
    expect(analyze(img(W, H, () => [1, 1, 1]), W, H, eyeNoon).pass).toBe(false);
  });
  it('one flat color fails', () => { expect(analyze(img(W, H, () => [0.4, 0.5, 0.3]), W, H, eyeNoon).failures.join()).toMatch(/flat color/); });
  it('a lavender noon sky fails (the old haze bug), a blue one passes', () => {
    const lav: Fn = (x, y, w, h) => (y < h * 0.45 ? [0.72, 0.6, 0.8] : scene(x, y, w, h));
    expect(analyze(img(W, H, lav), W, H, eyeNoon).failures.join()).toMatch(/lavender|not blue/);
  });
  it('a gray clear-noon sky fails, but an overcast one is allowed to be gray', () => {
    const gray: Fn = (x, y, w, h) => (y < h * 0.45 ? [0.7, 0.7, 0.72] : scene(x, y, w, h));
    expect(analyze(img(W, H, gray), W, H, eyeNoon).failures.join()).toMatch(/not blue/);
    expect(analyze(img(W, H, gray), W, H, { ...eyeNoon, weather: 'overcast' }).failures.join()).not.toMatch(/not blue/);
  });
  it('a magenta placeholder region fails', () => {
    const m: Fn = (x, y, w, h) => (x > w * 0.1 && x < w * 0.3 && y > h * 0.6 ? [1, 0, 1] : scene(x, y, w, h));
    expect(analyze(img(W, H, m), W, H, eyeNoon).failures.join()).toMatch(/magenta/);
  });
  it('a giant uniform blob (a dark puddle across the meadow) fails', () => {
    const blob: Fn = (x, y, w, h) => (y > h * 0.4 ? [0.08, 0.1, 0.09] : scene(x, y, w, h));
    expect(analyze(img(W, H, blob), W, H, eyeNoon).failures.join()).toMatch(/single flat color|crushed/);
  });
  it('a dark mass filling a third of a daytime frame fails (camera inside a crown)', () => {
    const crown: Fn = (x, y, w, h) => (x > w * 0.55 ? [0.04 + noise(x, y) * 0.04, 0.07, 0.04] : scene(x, y, w, h));
    expect(analyze(img(W, H, crown), W, H, eyeNoon).failures.join()).toMatch(/near-black/);
  });
  it('no horizon fails', () => {
    const noHorizon: Fn = (x, y) => { const n = noise(x, y) * 0.1; return [0.4 + n, 0.55 + n, 0.7 + n]; };
    expect(analyze(img(W, H, noHorizon), W, H, eyeNoon).failures.join()).toMatch(/no horizon/);
  });
  it('a dim moonlit night frame passes, a pitch black one fails', () => {
    const nightScene: Fn = (x, y, w, h) => { const [r, g, b] = scene(x, y, w, h); return [r * 0.08, g * 0.1, b * 0.16]; };
    const meta = { hour: 23, weather: 'clear', season: 'summer', eye: true };
    expect(analyze(img(W, H, nightScene), W, H, meta).failures).toEqual([]);
    expect(analyze(img(W, H, () => [0, 0, 0]), W, H, meta).pass).toBe(false);
  });
  it('noise fails the edge-density check', () => {
    const wn: Fn = (x, y) => [noise(x, y), noise(y, x), noise(x + 5, y + 9)];
    expect(analyze(img(W, H, wn), W, H, eyeNoon).failures.join()).toMatch(/noise/);
  });
});
