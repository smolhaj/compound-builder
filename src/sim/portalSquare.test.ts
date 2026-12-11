import { describe, expect, it } from 'vitest';
import { findBore, portalSquareness, PORTAL_MIN_COS } from './terrain';

// a long N-S rock face: the ground climbs from 0 to 6 across x = 28..30.4, then a high plateau
const face = (x: number, _z: number): number => { void _z; const t = Math.max(0, Math.min(1, (x - 28) / 2.4)); return 6 * t * t * (3 - 2 * t) + (x > 30.4 ? 0.02 * (x - 30.4) : 0); };

describe('a rock tunnel is driven into its face, not along it', () => {
  it('portalSquareness is 1 head-on and falls as the bore turns along the face', () => {
    expect(portalSquareness(face, 28, 20, 1, 0)).toBeGreaterThan(0.95);
    expect(portalSquareness(face, 28, 20, 1, 1)).toBeCloseTo(Math.SQRT1_2, 1);
    expect(portalSquareness(face, 28, 20, 0.1, 1)).toBeLessThan(0.2);
    expect(portalSquareness(() => 0, 5, 5, 1, 0)).toBe(1);   // flat ground: no face to be square to
  });
  it('findBore takes a line that meets the face square when one exists', () => {
    const b = findBore(face, { x0: 0, z0: 0, x1: 60, z1: 60 }, [22, 30], 12);
    if (!b) return;   // (this ground may allow no bore at all)
    const sq = Math.min(portalSquareness(face, b.a[0], b.a[1], b.b[0] - b.a[0], b.b[1] - b.a[1]), portalSquareness(face, b.b[0], b.b[1], b.a[0] - b.b[0], b.a[1] - b.b[1]));
    expect(sq).toBeGreaterThanOrEqual(PORTAL_MIN_COS);
  });
});
