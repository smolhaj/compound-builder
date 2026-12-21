import { describe, expect, it } from 'vitest';
import { FIRE_LIGHT_DECAY, FIRE_LIGHT_LIFT, fireLightIntensity, fireLightReach } from './FireFx';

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

describe('fire light reach', () => {
  it('lights a yard, not just the wall it burns on: at least 20 units, wider for a wider fire, with a softer-than-square falloff', () => {
    expect(fireLightReach(0)).toBeGreaterThanOrEqual(20);
    expect(fireLightReach(3)).toBeGreaterThan(fireLightReach(1));
    expect(fireLightReach(30)).toBe(fireLightReach(3));
    expect(FIRE_LIGHT_DECAY).toBeLessThan(2);
  });
  it('stays a bounded light: the strongest fire at night is under 300 candela', () => {
    expect(fireLightIntensity(1, 1)).toBeLessThanOrEqual(300);
  });
});

describe('fire light near field', () => {
  it('sits high enough that the ground under it is not blown out: the peak on the ground stays under 50 (candela over distance^1.5)', () => {
    expect(fireLightIntensity(1, 1) / Math.pow(FIRE_LIGHT_LIFT, FIRE_LIGHT_DECAY)).toBeLessThan(50);
  });
});
