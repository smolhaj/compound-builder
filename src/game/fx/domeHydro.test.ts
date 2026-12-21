import { afterEach, describe, expect, it } from 'vitest';
import { interiorPlan, type Obstacle } from './domeInteriorPlan';
import { hydroFootprint, hydroPlan, hydroPoint, HYDRO } from './domeHydroPlan';
import { hydroPieces } from './domeHydro';
import { interiorPieces } from './DomeInterior';
import { setDetailTier } from '../buildkit/buildingDetail';

const R = 8.97, angles = [0.4, 2.5, 4.4];

describe('arcology hydroponic bay', () => {
  afterEach(() => setDetailTier('high'));
  it('an arcology floor gets a bay; glass and geodesic domes do not', () => {
    expect(interiorPlan('arcology', R, angles, []).hydro).toBeTruthy();
    expect(interiorPlan('glass', 6, angles, []).hydro).toBeUndefined();
    expect(interiorPlan('geodesic', 4.5, angles, []).hydro).toBeUndefined();
  });
  it('is deterministic and keeps clear of buildings, inside the shell', () => {
    const obs: Obstacle[] = [{ x: 3, z: 3, hx: 1, hz: 0.8, home: true }, { x: -4, z: 2, hx: 1.2, hz: 1 }, { x: 0, z: -5, hx: 0.8, hz: 0.8 }];
    const a = interiorPlan('arcology', R, angles, obs, 3).hydro!, b = interiorPlan('arcology', R, angles, obs, 3).hydro!;
    expect(a).toEqual(b);
    for (const [x, z] of hydroFootprint(a, 0.1, 0)) {
      expect(Math.hypot(x, z)).toBeLessThan(R * 0.9);
      for (const o of obs) expect(Math.abs(x - o.x) < o.hx && Math.abs(z - o.z) < o.hz).toBe(false);
    }
  });
  it('shrinks to fewer rows when room is tight and gives up when there is none', () => {
    const strip = (_x: number, z: number): boolean => Math.abs(z + 5) < 0.75;      // (only a thin band of floor is free: room for two rows at most)
    const h = hydroPlan(R, strip, 1);
    if (h) expect(h.racks.length).toBe(2);
    expect(hydroPlan(R, () => false, 1)).toBeNull();
  });
  it('is a bay: racks four trays high, two tanks, planters, a cart, and a tinted pool', () => {
    const h = interiorPlan('arcology', R, angles, []).hydro!;
    expect(h.racks.length).toBeGreaterThanOrEqual(2); expect(HYDRO.TIERS).toBe(4); expect(h.tanks.length).toBe(2);
    expect(h.planters.length).toBe(h.racks.length); expect(h.glows[0].tint).toBe('grow');
    // a person (0.28) fits the aisle between racks
    expect(HYDRO.PITCH - HYDRO.DEPTH).toBeGreaterThan(0.2);
    const [x, z] = hydroPoint(h, 0, 0); expect(Math.hypot(x - h.x, z - h.z)).toBeCloseTo(0, 6);
  });
  it('geometry stays on its pad, below the roof and in budget; LED strips glow only while lit', () => {
    for (const tier of ['high', 'medium', 'low'] as const) {
      setDetailTier(tier);
      const h = interiorPlan('arcology', R, angles, []).hydro!;
      const lit = hydroPieces(h, () => 1.5, true), dark = hydroPieces(h, () => 1.5, false);
      expect(lit.length).toBe(dark.length);
      let verts = 0, glow = 0, maxY = -1e9, minY = 1e9;
      for (const g of lit) { verts += g.attributes.position.count; const a = g.getAttribute('aDec'); if (a && a.getX(0) === 2) glow++; g.computeBoundingBox(); maxY = Math.max(maxY, g.boundingBox!.max.y); minY = Math.min(minY, g.boundingBox!.min.y); }
      expect(glow).toBeGreaterThanOrEqual(h.racks.length * 4);
      expect(dark.some(g => g.getAttribute('aDec'))).toBe(false);
      expect(maxY - 1.5).toBeLessThan(0.6); expect(minY).toBeGreaterThan(1.5 - 0.1);
      expect(verts).toBeLessThan(tier === 'high' ? 60000 : 40000);
    }
    setDetailTier('high');
  });
  it('crops are plants: leaf blades that face up, a foot across at most and under a tray clearance', () => {
    setDetailTier('high');
    const h = interiorPlan('arcology', R, angles, []).hydro!, pieces = hydroPieces(h, () => 0, true);
    const blades = pieces.filter(g => g.attributes.position.count === 6 && g.getAttribute('aDec')?.getX(0) === 3);
    expect(blades.length).toBeGreaterThan(h.racks.length * 4 * 20);
    for (const g of blades.slice(0, 400)) {
      const n = g.getAttribute('normal'); expect(n.getY(0)).toBeGreaterThan(-0.05);
      g.computeBoundingBox(); const b = g.boundingBox!; expect(Math.hypot(b.max.x - b.min.x, b.max.z - b.min.z)).toBeLessThan(0.075);
    }
    // the grow light lies in the aisles, not over the whole pad
    expect(h.glows.length).toBeGreaterThanOrEqual(1); for (const o of h.glows) expect(o.r).toBeLessThan(0.6);
  });
  it('the floor dressing carries the bay', () => {
    const h = interiorPlan('arcology', R, angles, []);
    expect(interiorPieces(h, () => 0).length).toBeGreaterThan(interiorPieces({ ...h, hydro: undefined }, () => 0).length + 50);
  });
});
