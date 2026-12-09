import { describe, it, expect } from 'vitest';
import { aerialGlowLevel } from './AerialGlow';

describe('aerialGlowLevel', () => {
  it('is zero at eye level and by day, full high up at night', () => {
    expect(aerialGlowLevel(0.4, 1)).toBe(0);
    expect(aerialGlowLevel(60, 0)).toBe(0);
    expect(aerialGlowLevel(60, 1)).toBeCloseTo(1, 5);
  });
  it('rises with height', () => {
    expect(aerialGlowLevel(25, 1)).toBeGreaterThan(aerialGlowLevel(12, 1));
  });
});
