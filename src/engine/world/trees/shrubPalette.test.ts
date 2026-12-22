import { describe, expect, it } from 'vitest';
import { SAGE, WILLOW } from './ShrubField';
import { FOREST_MESQUITE, FOREST_PALOVERDE } from './ForestRenderer';

const lum = (c: number) => (0.2126 * ((c >> 16) & 255) + 0.7152 * ((c >> 8) & 255) + 0.0722 * (c & 255)) / 255;

describe('shrub palettes (regions 112)', () => {
  it('creek willow clumps stay dark enough to sit with the tree crowns, not glow lime', () => {
    for (const c of WILLOW) expect(lum(c)).toBeLessThan(0.5);
  });
  it('willow stays green (green channel leads red and blue)', () => {
    for (const c of WILLOW) { expect((c >> 8) & 255).toBeGreaterThan((c >> 16) & 255); expect((c >> 8) & 255).toBeGreaterThan(c & 255); }
  });
  it('sage palette is still exported', () => { expect(SAGE.length).toBeGreaterThan(0); });
  it('desert mesquite and palo verde stay muted (sun-bleached, not lawn green)', () => {
    const sat = (c: number) => { const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b); return (mx - mn) / mx; };
    for (const [c] of FOREST_MESQUITE) { expect(lum(c)).toBeLessThan(0.46); expect(sat(c)).toBeLessThan(0.4); }
    for (const [c] of FOREST_PALOVERDE) expect(lum(c)).toBeLessThan(0.58);
  });
});
