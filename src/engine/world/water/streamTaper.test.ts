import { describe, expect, it } from 'vitest';
import { taperedDepth } from './StreamRenderer';

describe('a creek that runs into a marsh', () => {
  const taper = { from: 80, to: 120 };
  it('keeps its depth up to the taper and has none left at its end', () => {
    expect(taperedDepth(0.3, 60, taper)).toBe(0.3);
    expect(taperedDepth(0.3, 80, taper)).toBe(0.3);
    expect(taperedDepth(0.3, 120, taper)).toBeLessThan(0);
    expect(taperedDepth(0.9, 140, taper)).toBeLessThan(0);
    expect(taperedDepth(0.3, 100, undefined)).toBe(0.3);
    // dry ground stays as it is: no damp rectangle where the course ends
    expect(taperedDepth(-1, 118, taper)).toBe(-1);
    expect(taperedDepth(-0.2, 100, taper)).toBe(-0.2);
  });
  it('thins steadily, so the shoreline closes in over the taper instead of stopping square', () => {
    let prev = 0.3;
    for (let x = 82; x <= 118; x += 4) { const d = taperedDepth(0.3, x, taper); expect(d).toBeLessThan(prev); prev = d; }
    // the bank (depth 0.02 at the edge of a 0.3-deep channel) closes in toward the middle
    expect(taperedDepth(0.02, 90, taper)).toBeLessThan(0.02);
  });
});
