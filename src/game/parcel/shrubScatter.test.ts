import { describe, expect, it } from 'vitest';
import { sageDensity, sageSatellites, sageScale } from './shrubScatter';

const site = (stand: number, slope = 0, moist = 0.5) => ({ stand, slope, moist });
describe('shrubScatter', () => {
  it('leaves bare gaps and thick stands', () => {
    expect(sageDensity(site(1))).toBeGreaterThan(8 * sageDensity(site(0)));
  });
  it('thins on steep ground and favors damp ground', () => {
    expect(sageDensity(site(0.7, 0.3))).toBeLessThan(0.3 * sageDensity(site(0.7, 0)));
    expect(sageDensity(site(0.7, 0, 1))).toBeGreaterThan(1.5 * sageDensity(site(0.7, 0, 0)));
  });
  it('varies size widely with a tail of big plants and stays in bounds', () => {
    const sizes: number[] = [];
    for (let i = 0; i < 200; i++) sizes.push(sageScale(i / 199, site(0.8, 0, 0.6)));
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(0.55);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(2.1);
    expect(Math.max(...sizes) / Math.min(...sizes)).toBeGreaterThan(2.5);
    expect(sizes.filter(s => s < 1).length).toBeGreaterThan(sizes.filter(s => s > 1.6).length);
  });
  it('crowds satellites only round big old shrubs', () => {
    let k = 0.3; const rnd = () => (k = (k * 9301 + 49297) % 233280 / 233280);
    expect(sageSatellites(0.9, rnd)).toEqual([]);
    const sats = sageSatellites(1.9, rnd);
    for (const t of sats) { expect(t.s).toBeLessThan(1.9); expect(Math.hypot(t.dx, t.dz)).toBeGreaterThan(0.5); }
  });
});
