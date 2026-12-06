import { describe, expect, it } from 'vitest';
import { hazeTarget } from './skyHaze';

const FOG: [number, number, number] = [0.29, 0.43, 0.67];

describe('hazeTarget', () => {
  it('a thin haze keeps the sky blue (blue still well above red), not a lavender gray', () => {
    const t = hazeTarget(FOG, 0.24);
    expect(t[2] / t[0]).toBeGreaterThan(2);
    expect(t[1]).toBeGreaterThan(t[0]);
  });
  it('a heavy fog is a near-neutral gray-white', () => {
    const t = hazeTarget(FOG, 1);
    expect(t[2] / t[0]).toBeLessThan(1.1);
    expect(t[0]).toBeGreaterThan(FOG[2]);
  });
  it('goes from tinted to neutral steadily', () => {
    let prev = Infinity;
    for (const a of [0.1, 0.3, 0.5, 0.7, 0.9]) { const t = hazeTarget(FOG, a); const r = t[2] / t[0]; expect(r).toBeLessThanOrEqual(prev + 1e-9); prev = r; }
  });
});
