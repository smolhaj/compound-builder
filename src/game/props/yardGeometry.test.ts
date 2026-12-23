import { describe, expect, it } from 'vitest';
import { YARD, YARD_BOXES, YARD_CORDS, yardBlockedLocal, yardCordDistance, yardSolidLocal } from './yardGeometry';

describe('yard props', () => {
  it('keeps the camera / walker out of the picnic table, woodpile and grill', () => {
    expect(yardSolidLocal(YARD.picnic.x, 0.05, YARD.picnic.z)).toBe(true);
    expect(yardBlockedLocal(YARD.woodpile.x, YARD.woodpile.z, 0.1)).toBe(true);
    expect(yardBlockedLocal(YARD.grill.x, YARD.grill.z, 0)).toBe(true);
  });
  it('lets an eye above a table, or well clear of every prop, through', () => {
    expect(yardSolidLocal(YARD.picnic.x, 0.45, YARD.picnic.z, 0.04)).toBe(false);
    expect(yardBlockedLocal(0.1, -0.2, 0.1)).toBe(false);
  });
  it('has boxes with sane extents', () => {
    for (const b of YARD_BOXES) { expect(b.x1).toBeGreaterThan(b.x0); expect(b.z1).toBeGreaterThan(b.z0); expect(b.top).toBeGreaterThan(0); }
  });
});

describe('the yard cords are solid for the camera', () => {
  it('a point a hand from the clothesline is inside the keep-out and a point well off it is not', () => {
    const mx = (YARD.line.x0 + YARD.line.x1) / 2, y = YARD.line.h - 0.005;
    expect(yardSolidLocal(mx, y, YARD.line.z, 0.04)).toBe(true);
    expect(yardSolidLocal(mx, y + 0.03, YARD.line.z + 0.03, 0.04)).toBe(true);
    expect(yardSolidLocal(mx, y, YARD.line.z + 0.3, 0.04)).toBe(false);
    expect(yardSolidLocal(mx, 0.6, YARD.line.z, 0.04)).toBe(false);
  });
  it('the string lights sag between their poles and have segments', () => {
    expect(YARD_CORDS.length).toBe(2 + 3 * 14);
    expect(yardCordDistance(YARD.poles[0].x, 0.3 - 0.008, YARD.poles[0].z)).toBeLessThan(0.005);
  });
});

describe('the washing line (gfx116)', () => {
  it('closes its strip to bodies: nobody stands or walks through the washing hung at head height', () => {
    const mid = (YARD.line.x0 + YARD.line.x1) / 2;
    expect(yardBlockedLocal(mid, YARD.line.z, 0.03)).toBe(true);
    expect(yardBlockedLocal(mid, YARD.line.z + 0.09, 0.0)).toBe(false);
    expect(yardBlockedLocal(YARD.line.x0 - 0.2, YARD.line.z, 0.03)).toBe(false);
  });
});
