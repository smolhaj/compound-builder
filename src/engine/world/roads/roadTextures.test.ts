import { describe, expect, it } from 'vitest';
import { tileNoise } from './roadTextures';

describe('tileNoise (the gravel road texture repeats along the road without a seam)', () => {
  const n = tileNoise(11, 3, 6);
  it('wraps: the top edge meets the bottom edge and the left meets the right', () => {
    for (let k = 0; k < 20; k++) {
      const t = k / 20;
      expect(n(t, 0)).toBeCloseTo(n(t, 1), 6);
      expect(n(0, t)).toBeCloseTo(n(1, t), 6);
    }
  });
  it('stays in 0..1 and varies', () => {
    let lo = 1, hi = 0;
    for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) { const v = n(i / 40, j / 40); lo = Math.min(lo, v); hi = Math.max(hi, v); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
    expect(hi - lo).toBeGreaterThan(0.3);
  });
  it('is seeded', () => {
    expect(tileNoise(5, 4, 4)(0.31, 0.62)).toBe(tileNoise(5, 4, 4)(0.31, 0.62));
    expect(tileNoise(5, 4, 4)(0.31, 0.62)).not.toBe(tileNoise(6, 4, 4)(0.31, 0.62));
  });
});
