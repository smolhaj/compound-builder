import { describe, expect, it } from 'vitest';
import { sightColor } from './SightOverlay';

describe('sightline overlay colors', () => {
  it('road and ridge: hidden ground is a light green wash (visible, not blue, not a flood), exposed ground is red and strong', () => {
    for (const m of ['road', 'ridge'] as const) {
      const [r, g, b, a] = sightColor(m, 0, 0);
      expect(a).toBeGreaterThan(0.08); expect(a).toBeLessThan(0.2); expect(b).toBeLessThan(g);
      const hot = sightColor(m, 1, 0);
      expect(hot[0]).toBeGreaterThan(0.9); expect(hot[1]).toBeLessThan(0.5); expect(hot[3]).toBeGreaterThan(0.5);
      expect(r).toBeLessThan(hot[0]);
    }
  });
  it('opacity rises with exposure', () => {
    let last = 0;
    for (const v of [0.05, 0.2, 0.4, 0.7, 1]) { const a = sightColor('road', v, 0)[3]; expect(a).toBeGreaterThan(last); last = a; }
  });
  it('night: the whole parcel is veiled (visible against the plain night frame), lit pools are warm, hidden pools cyan', () => {
    const veil = sightColor('night', 0, 0), warm = sightColor('night', 1, 0), cyan = sightColor('night', 0, 1);
    expect(veil[3]).toBeGreaterThanOrEqual(0.25);
    expect(warm[0]).toBeGreaterThan(0.8); expect(warm[3]).toBeGreaterThan(veil[3]);
    expect(cyan[1]).toBeGreaterThan(veil[1] + 0.4); expect(cyan[0]).toBeLessThan(0.3);
  });
  it('night: the hidden-lamp pool is a lighter wash than the exposed one, so a yard full of lamps does not paint one solid sheet', () => {
    expect(sightColor('night', 0, 1)[3]).toBeLessThan(sightColor('night', 1, 0)[3]);
    expect(sightColor('night', 0, 1)[3]).toBeLessThan(0.55);
  });
  it('viewshed: unseen ground is clear', () => { expect(sightColor('viewshed', 0, 0)[3]).toBeLessThan(0.1); });
});
