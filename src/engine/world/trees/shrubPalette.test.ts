import { describe, expect, it } from 'vitest';
import { SAGE, WILLOW } from './ShrubField';

const lum = (c: number) => (0.2126 * ((c >> 16) & 255) + 0.7152 * ((c >> 8) & 255) + 0.0722 * (c & 255)) / 255;

describe('shrub palettes (regions 112)', () => {
  it('creek willow clumps stay dark enough to sit with the tree crowns, not glow lime', () => {
    for (const c of WILLOW) expect(lum(c)).toBeLessThan(0.5);
  });
  it('willow stays green (green channel leads red and blue)', () => {
    for (const c of WILLOW) { expect((c >> 8) & 255).toBeGreaterThan((c >> 16) & 255); expect((c >> 8) & 255).toBeGreaterThan(c & 255); }
  });
  it('sage palette is still exported', () => { expect(SAGE.length).toBeGreaterThan(0); });
});
