import { describe, expect, it } from 'vitest';
import { fireLightIntensity } from './FireFx';

describe('fire flicker light', () => {
  it('is nothing in full daylight and strongest in the dark', () => {
    expect(fireLightIntensity(1, 0)).toBe(0);
    expect(fireLightIntensity(1, 1)).toBeGreaterThan(fireLightIntensity(1, 0.5));
    expect(fireLightIntensity(1, 0.5)).toBeGreaterThan(fireLightIntensity(1, 0.1));
  });
  it('follows how hard the fire burns and clamps its inputs', () => {
    expect(fireLightIntensity(0.3, 1)).toBeLessThan(fireLightIntensity(0.9, 1));
    expect(fireLightIntensity(5, 5)).toBe(fireLightIntensity(1, 1));
    expect(fireLightIntensity(-1, 1)).toBe(0);
  });
});

describe('fire geometry helpers', () => {
  it('recovers a building height from the flame height fireSources sets (h * 0.85 + 0.25)', async () => {
    const { buildingHeightOf } = await import('./FireFx');
    expect(buildingHeightOf(0.6 * 0.85 + 0.25)).toBeCloseTo(0.6);
    expect(buildingHeightOf(0)).toBeGreaterThan(0);
  });
});
