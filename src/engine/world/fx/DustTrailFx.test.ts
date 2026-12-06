import { describe, expect, it } from 'vitest';
import { dustAlpha, dustRate } from './DustTrailFx';

describe('dust trail rules', () => {
  it('a parked or crawling vehicle raises none; a fast one raises most', () => {
    expect(dustRate(0, 0)).toBe(0);
    expect(dustRate(0.1, 0)).toBe(0);
    expect(dustRate(0.9, 0)).toBeGreaterThan(8);
    expect(dustRate(0.4, 0)).toBeGreaterThan(dustRate(0.2, 0));
  });
  it('rain, mud and snow settle it', () => {
    expect(dustRate(0.9, 1)).toBe(0);
    expect(dustRate(0.9, 0.5)).toBeCloseTo(dustRate(0.9, 0) / 2, 5);
  });
  it('a puff rises quickly and thins slowly, and is gone at both ends', () => {
    expect(dustAlpha(0)).toBe(0);
    expect(dustAlpha(1)).toBe(0);
    expect(dustAlpha(0.12)).toBeGreaterThan(dustAlpha(0.6));
    expect(dustAlpha(0.6)).toBeGreaterThan(dustAlpha(0.9));
    expect(dustAlpha(0.05)).toBeLessThan(dustAlpha(0.12));
  });
});
