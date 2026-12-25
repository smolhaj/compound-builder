import { describe, expect, it } from 'vitest';
import { NIGHT_EYE_LIFT, LIFT_FULL, LIFT_START, beaconFromAbove, heightLift, moonDarkScale, nightAerialGains } from './nightAerial';

describe('the eye-level night floor', () => {
  it('is a modest lift, so lamps still carry the night', () => {
    expect(NIGHT_EYE_LIFT).toBeGreaterThan(0.1);
    expect(NIGHT_EYE_LIFT).toBeLessThan(0.5);   // (0.25 left a moonless midnight at p50 of 9/255; 0.4 plus the vegetation moon fill reads dark but legible)
    const g = nightAerialGains(NIGHT_EYE_LIFT, 1);
    expect(g.hemi).toBeLessThan(2);
    expect(g.fill).toBeLessThan(3);
  });
});

describe('night aerial lift', () => {
  it('leaves eye level and low walk views untouched', () => {
    expect(heightLift(0.3)).toBe(0);
    expect(heightLift(3)).toBe(0);
    expect(heightLift(LIFT_START)).toBe(0);
    const g = nightAerialGains(heightLift(2), 1);
    expect(g.hemi).toBe(1); expect(g.fill).toBe(1); expect(g.sun).toBe(1); expect(g.env).toBe(0);
    expect(g.floor).toEqual([0, 0, 0]);
  });
  it('rises smoothly and monotonically to full', () => {
    let prev = -1;
    for (let h = 0; h <= 80; h += 0.5) { const v = heightLift(h); expect(v).toBeGreaterThanOrEqual(prev); prev = v; }
    expect(heightLift(LIFT_FULL)).toBe(1);
    expect(heightLift(200)).toBe(1);
    expect(heightLift(24)).toBeGreaterThan(0.3);
  });
  it('a bright risen moon trims the lift, a set moon does not', () => {
    expect(moonDarkScale(1, 1)).toBeCloseTo(0.6);
    expect(moonDarkScale(1, 0)).toBe(1);
    expect(moonDarkScale(0, 1)).toBe(1);
  });
  it('the floor stays cool (blue over red) and small', () => {
    const g = nightAerialGains(1, 1);
    expect(g.floor[2]).toBeGreaterThan(g.floor[1]);
    expect(g.floor[1]).toBeGreaterThan(g.floor[0]);
    expect(g.floor[2]).toBeLessThan(0.03);
    expect(g.hemi).toBeGreaterThan(1); expect(g.hemi).toBeLessThan(8);
  });
  it('roofs get a faint warm-neutral sheen (never blue-led: it printed roofs mauve) only from above', () => {
    expect(nightAerialGains(0, 1).roof).toEqual([0, 0, 0]);
    const r = nightAerialGains(1, 1).roof;
    expect(r[0]).toBeGreaterThan(r[1]); expect(r[1]).toBeGreaterThan(r[2]); expect(r[0]).toBeLessThan(0.2);
  });
  it('the deep blue shift rises three times as fast as the lift, is nothing by day and never passes 1', () => {
    expect(nightAerialGains(0, 1).deep).toBe(0);
    expect(nightAerialGains(0.2, 1).deep).toBeCloseTo(0.6);
    expect(nightAerialGains(0.5, 1).deep).toBe(1);
    expect(nightAerialGains(1, 1, 3).deep).toBe(1);
  });
  it('gain scales it and never goes negative', () => {
    expect(nightAerialGains(1, 1, 0).k).toBe(0);
    expect(nightAerialGains(-1, 1).k).toBe(0);
  });
});

describe('farGlowBoost', () => {
  it('is 1 at eye level and by day, and stronger from a high night camera', async () => {
    const { farGlowBoost } = await import('./nightAerial');
    expect(farGlowBoost(0)).toBe(1);
    expect(farGlowBoost(1)).toBeGreaterThan(2);
    expect(farGlowBoost(-3)).toBe(1);
    expect(farGlowBoost(9)).toBe(farGlowBoost(1));
  });
});

describe('the halo over a lit house', () => {
  it('is for a camera that looks down on the roof, never for one that sees the windows', () => {
    expect(beaconFromAbove(-0.2)).toBe(0);
    expect(beaconFromAbove(0.2)).toBe(0);
    expect(beaconFromAbove(0.4)).toBeGreaterThan(0.3);
    expect(beaconFromAbove(0.65)).toBe(1);
  });
});
