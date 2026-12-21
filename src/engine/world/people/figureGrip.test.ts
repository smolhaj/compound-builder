import { describe, expect, it } from 'vitest';
import { PL_HC, PL_K, PL_LIMB0, GRIP_DX, GRIP_DZ, P, SH_X } from './figureDims';
import { buildFigure } from './figureGeometry';

/** The grip pose rebuilds each hand vertex in the vertex shader from a code in aPL above PL_HC: (kind, ring, side index). */
function codes(lod: 'near' | 'mid'): Map<number, number> {
  const pl = buildFigure(lod).geometry.attributes.aPL as import('three').BufferAttribute, n = new Map<number, number>();
  for (let i = 0; i < pl.count; i++) { const c = Math.floor(pl.getX(i) / PL_HC); if (c > 0) n.set(c, (n.get(c) ?? 0) + 1); }
  return n;
}

describe('figure geometry: the hand grip codes', () => {
  it('every near hand vertex carries a code, with kinds 1..6 (palm, thumb, four fingers) on both hands', () => {
    const c = codes('near'), kinds = new Set<number>();
    for (const code of c.keys()) { const x = code - 1; kinds.add(x % 16); expect(Math.floor(x / 16) % 4).toBeLessThan(4); expect(Math.floor(x / 64)).toBeLessThanOrEqual(7); }
    expect([...kinds].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6]);
  });
  it('mid hands carry the mitten kinds 7 and 8', () => {
    const kinds = new Set([...codes('mid').keys()].map(k => (k - 1) % 16));
    expect([...kinds].sort((a, b) => a - b)).toEqual([7, 8]);
  });
  it('the codes do not disturb the part and limb decode (aPL modulo PL_HC)', () => {
    const pl = buildFigure('near').geometry.attributes.aPL as import('three').BufferAttribute;
    for (let i = 0; i < pl.count; i += 7) { const v = pl.getX(i) % PL_HC, r = v >= 1024 ? v - 1024 : v; expect(Math.floor(r / PL_K) - PL_LIMB0).toBeGreaterThanOrEqual(-4); expect(r - Math.floor(r / PL_K) * PL_K).toBeLessThanOrEqual(P.HORSE); }
  });
  it('the held handle sits inside the reach of the fist (inward of the wrist line, forward of it)', () => {
    expect(GRIP_DX).toBeLessThan(0); expect(GRIP_DX).toBeGreaterThan(-0.02);
    expect(GRIP_DZ).toBeGreaterThan(0.02); expect(GRIP_DZ).toBeLessThan(0.05);
    expect(SH_X + GRIP_DX).toBeGreaterThan(0.04);
  });
});
