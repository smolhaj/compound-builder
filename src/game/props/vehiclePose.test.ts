import { describe, expect, it } from 'vitest';
import { fitVehiclePose, wheelBase } from './vehiclePose';
import { VEHICLE_SIZE } from './vehicleGeometry';

describe('fitVehiclePose', () => {
  it('stands level on flat ground', () => {
    const p = fitVehiclePose(() => 2, 5, 5, 0.7, 0.15, 0.3);
    expect(p).toMatchObject({ y: 2, pitch: 0, roll: 0, hover: 0 });
  });
  it('leans with a plane slope: no wheel in the ground, none hovering', () => {
    for (const rot of [0, 0.9, 2.4, -1.3]) {
      const g = (x: number, z: number) => 0.08 * x - 0.05 * z;       // 8 and 5 percent
      const { hx, hz } = wheelBase(VEHICLE_SIZE.pickup.w, VEHICLE_SIZE.pickup.l);
      const p = fitVehiclePose(g, 3, 4, rot, hx, hz);
      expect(p.hover).toBeLessThan(0.004);
      const c = Math.cos(rot), s = Math.sin(rot);
      for (const [lx, lz] of [[hx, hz], [-hx, hz], [hx, -hz], [-hx, -hz]]) {
        const wy = p.y + Math.tan(p.roll) * lx - Math.tan(p.pitch) * lz;
        expect(wy - g(3 + c * lx + s * lz, 4 - s * lx + c * lz)).toBeGreaterThan(-1e-6);
      }
    }
  });
  it('lifts above a bump so no wheel is below the ground, and caps the tilt', () => {
    const bump = (x: number) => (x > 0.1 ? 0.05 : 0);
    const p = fitVehiclePose((x) => bump(x), 0, 0, 0, 0.15, 0.3);
    expect(p.y + Math.tan(p.roll) * 0.15).toBeGreaterThanOrEqual(0.05 - 1e-9);   // the raised wheel is on the bump
    const cliff = fitVehiclePose((_x, z) => 5 * z, 0, 0, 0, 0.15, 0.3);
    expect(Math.abs(cliff.pitch)).toBeLessThanOrEqual(0.28 + 1e-9);
  });
});
