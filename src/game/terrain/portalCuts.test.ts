import { describe, expect, it } from 'vitest';
import { CUT, CUT_HALF, CUT_MAX, cutFaces, cutOffsets, portalBoxes, portalCuttings } from './portalCuts';
import { cuttingApply } from '../parcel/parcelTerrain';
import { ARCH } from '../perimeter/boreGeometry';
import type { CliffSeg } from './cliffFaces';

/** A face running along x = 20 (the hill rises to the east, 3 u over 1.5 u), the bore driven in at a slant from the foot. */
const hill = (x: number, _z: number) => Math.max(0, Math.min(3, (x - 20) * 2));
const run = (pts: Array<[number, number]>, finishedAt: number | null = 0) => ({ id: 'r', kind: 'rock_tunnel', pts, finishedAt });

describe('portal cuttings (a mouth opened in a hillside it meets at an angle)', () => {
  it('a square bore into the face needs only a short cutting; an oblique one needs a longer one, both ending where the hill closes over the crown', () => {
    const square = portalCuttings([run([[16, 10], [40, 10]])], hill);
    const slant = portalCuttings([run([[19, 0], [40, 20]])], hill);
    const lenOf = (cs: ReturnType<typeof portalCuttings>) => cs.find(c => c.end === 0)?.len ?? 0;
    expect(lenOf(slant)).toBeGreaterThan(lenOf(square));
    for (const c of [...square, ...slant]) {
      expect(c.len).toBeGreaterThanOrEqual(0.5);
      expect(c.len).toBeLessThanOrEqual(CUT_MAX);
      expect(c.half).toBe(CUT_HALF);
      expect(Math.hypot(c.dx, c.dz)).toBeCloseTo(1, 6);
    }
  });
  it('a bore still under way has none, and a bore on flat ground has none', () => {
    expect(portalCuttings([run([[16, 10], [40, 10]], null)], hill)).toEqual([]);
    expect(portalCuttings([run([[0, 0], [20, 0]])], () => 0)).toEqual([]);
  });
  it('the headwall box grows by the cutting and the face strip is left out of all of it', () => {
    const cuts = portalCuttings([run([[19, 0], [40, 20]])], hill);
    const plain = portalBoxes([run([[19, 0], [40, 20]])], CUT), cut = portalBoxes([run([[19, 0], [40, 20]])], CUT, cuts);
    expect(cut[0].inn).toBeGreaterThan(plain[0].inn);
    const c = cutOffsets(cuts, 'r');
    const seg = (x: number, z: number): CliffSeg => ({ ax: x, az: z, bx: x + 0.3, bz: z, ya: 0, yb: 0, tax: x, taz: z, tbx: x, tbz: z, yta: 3, ytb: 3, nx: 0, nz: -1, nax: 0, naz: -1, nbx: 0, nbz: -1 });
    const mid = { x: 19 + (21 / Math.hypot(21, 20)) * (c.a * 0.8), z: (20 / Math.hypot(21, 20)) * (c.a * 0.8) };
    expect(cutFaces([seg(mid.x, mid.z)], cut)).toHaveLength(0);
  });
});

describe('the ground in a cutting', () => {
  const c = { x: 0, z: 0, dx: 1, dz: 0, len: 3, y0: 1, y1: 1.3, half: 0.67 };
  it('is a level bench on the axis at the deck, battered up to the natural ground at the sides, and untouched past the headwall', () => {
    expect(cuttingApply(c, 1.5, 0, 3).h).toBeCloseTo(1.15 - 0.01, 2);
    expect(cuttingApply(c, 1.5, 0.67 + 0.01, 3).h).toBeLessThan(1.3);
    expect(cuttingApply(c, 1.5, 6, 3).h).toBe(3);
    expect(cuttingApply(c, 3 + 1, 0, 3).h).toBe(3);
    // a gentler bank at the side than the cut is deep: the skirt widens with the cut
    const near = cuttingApply(c, 1.5, 1.0, 3).h, far = cuttingApply(c, 1.5, 2.2, 3).h;
    expect(far).toBeGreaterThan(near);
  });
  it('never lowers the ground below the bench and the bench is the road, arch wide', () => {
    expect(c.half).toBeGreaterThan(ARCH.hw);
    for (let s = 0; s <= 3; s += 0.25) expect(cuttingApply(c, s, 0, 5).h).toBeGreaterThanOrEqual(0.98);
  });
});
