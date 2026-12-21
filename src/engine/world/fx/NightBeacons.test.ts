import { describe, expect, it } from 'vitest';
import { beaconStrength, MAX_BEACONS, NightBeacons } from './NightBeacons';

describe('NightBeacons', () => {
  it('draws nothing at eye level or by day and is full from a high night camera', () => {
    expect(beaconStrength(0)).toBe(0);
    expect(beaconStrength(0.03)).toBe(0);
    expect(beaconStrength(0.4)).toBe(1);
    expect(beaconStrength(1)).toBe(1);
    let prev = 0;
    for (let l = 0; l <= 1; l += 0.05) { const v = beaconStrength(l); expect(v).toBeGreaterThanOrEqual(prev); prev = v; }
  });
  it('hides itself with no lift and caps the count', () => {
    const b = new NightBeacons();
    const spots = Array.from({ length: MAX_BEACONS + 20 }, (_, i) => ({ x: i, y: 0.3, z: 1 }));
    b.set(spots, 0.3);
    expect(b.points.visible).toBe(true);
    expect(b.count).toBe(MAX_BEACONS);
    b.set(spots, 0);
    expect(b.points.visible).toBe(false);
    expect(b.count).toBe(0);
    b.dispose();
  });
  it('dims a standby spot with its own k (one draw, a per-spot color)', () => {
    const b = new NightBeacons();
    b.set([{ x: 0, y: 1, z: 0 }, { x: 1, y: 1, z: 0, k: 0.4 }], 0.4);
    const col = b.points.geometry.getAttribute('color');
    expect(col.getX(0)).toBe(1);
    expect(col.getX(1)).toBeCloseTo(0.4);
    expect(b.count).toBe(2);
    b.dispose();
  });
});
