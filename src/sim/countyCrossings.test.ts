import { describe, expect, it } from 'vitest';
import { APPROACH_GRADE, closing, deckY, findCountyGaps, keepAtGrade, onGap, type CountyGap } from './countyCrossings';
import { countyProfile } from './countyBed';

const flat = () => 1;
describe('county road gaps', () => {
  it('flat ground has none', () => expect(findCountyGaps(flat, () => false, 0, 100)).toEqual([]));
  it('a gorge across the road is one gap, rim to rim, level with the rims', () => {
    const h = (z: number) => (Math.abs(z - 50) < 6 ? 1 - 4 * (1 - Math.abs(z - 50) / 6) : 1);   // a V, 4 units deep
    const g = findCountyGaps(h, () => false, 0, 100, { maxDryM: 200 });
    expect(g).toHaveLength(1);
    expect(g[0].z0).toBeLessThanOrEqual(46); expect(g[0].z1).toBeGreaterThanOrEqual(54);
    expect(g[0].depth).toBeGreaterThan(3.5);
    expect(deckY(g[0], 50)).toBeCloseTo(1, 1);
    expect(onGap(g, 50)).toBe(g[0]); expect(onGap(g, 10)).toBeNull();
  });
  it('a creek on flat ground is a gap by wetness; a shallow dip is not', () => {
    expect(findCountyGaps(flat, z => Math.abs(z - 50) < 1, 0, 100)).toHaveLength(1);
    expect(findCountyGaps(z => (Math.abs(z - 50) < 3 ? 0.5 : 1), () => false, 0, 100)).toEqual([]);
  });
  it('two cuts a few units apart merge; far apart stay two', () => {
    const cut = (c: number) => (z: number) => (Math.abs(z - c) < 1.5 ? -2 : 0);
    expect(findCountyGaps(z => Math.min(cut(60)(z), cut(63)(z)), () => false, 0, 120)).toHaveLength(1);
    expect(findCountyGaps(z => Math.min(cut(30)(z), cut(90)(z)), () => false, 0, 120)).toHaveLength(2);
  });
  it('the deck is lifted clear of the water', () => {
    const g = findCountyGaps(flat, z => Math.abs(z - 50) < 1, 0, 100)[0];
    expect(deckY(g, 50, 1.4)).toBe(1.4);
  });
  it('a dry valley wider than a bridge is worth is left to the road to grade through; water is always bridged', () => {
    const h = (z: number) => (Math.abs(z - 100) < 20 ? -3 : 0);
    expect(findCountyGaps(h, () => false, 0, 200)).toEqual([]);
    expect(findCountyGaps(h, z => Math.abs(z - 100) < 1, 0, 200)).toHaveLength(1);
  });
  it('a wall wider than the window is not bridged (the road runs down it)', () => {
    const cl = closing(Array.from({ length: 200 }, (_, i) => (i > 40 && i < 160 ? -3 : 0)), 5);
    expect(cl[100]).toBe(-3);
  });
});

describe('a bridge past somebody\'s front keeps to the water', () => {
  const run = (h: (z: number) => number, wet: (z: number) => boolean, water = -9): { long: CountyGap; short: CountyGap | null; profile(d: CountyGap | null): ArrayLike<number> } => {
    const long = findCountyGaps(h, wet, -60, 160)[0], prof = (d: CountyGap | null, z0: number, z1: number) => countyProfile(h, z => (d && onGap([d], z) ? deckY(d, z, d.wet ? water + 0.35 : -Infinity) : null), z0, z1).y;
    return { long, short: keepAtGrade(long, { h, wet, profile: prof }), profile: d => prof(d, 0, 100) };
  };
  const steepest = (y: ArrayLike<number>): number => { let m = 0; for (let i = 1; i < y.length; i++) m = Math.max(m, Math.abs(y[i] - y[i - 1])); return m; };
  // a hollow: a floor 14 units across and sides at 15 percent up to 1.2, the creek 3 across at one side of the floor
  const hollow = (z: number) => Math.min(1.2, Math.max(0, Math.abs(z - 50) - 7) * 0.15) - (Math.abs(z - 45) < 1.5 ? 0.25 : 0);
  it('in a wide shallow hollow the deck spans the creek, not the valley, and the road comes down to it at a road grade', () => {
    const { long, short, profile } = run(hollow, z => Math.abs(z - 45) < 1.5, -0.1);
    expect(long.z1 - long.z0).toBeGreaterThan(22);
    expect(short!.z1 - short!.z0).toBeLessThan(9);
    expect(short!.z0).toBeLessThanOrEqual(43.5); expect(short!.z1).toBeGreaterThanOrEqual(46.5);
    expect(steepest(profile(short))).toBeLessThanOrEqual(APPROACH_GRADE + 0.01);
  });
  it('over a steep gorge it keeps the length it needs', () => {
    const { long, short } = run(z => -4 * Math.max(0, 1 - Math.abs(z - 50) / 6), z => Math.abs(z - 50) < 1, -4);
    expect(short!.z1 - short!.z0).toBeGreaterThan(8);
    expect(short!.z0).toBeGreaterThanOrEqual(long.z0); expect(short!.z1).toBeLessThanOrEqual(long.z1);
  });
  it('a dry dip the road can run through needs none', () => {
    const dip = (z: number) => -1.1 * (0.5 + 0.5 * Math.cos(Math.max(-1, Math.min(1, (z - 50) / 8)) * Math.PI));
    const g: CountyGap = { z0: 42, z1: 58, y0: 0, y1: 0, depth: 1.1, wet: false, lengthM: 96 };
    expect(keepAtGrade(g, { h: dip, wet: () => false, profile: (d, z0, z1) => countyProfile(dip, z => (d && onGap([d], z) ? deckY(d, z) : null), z0, z1).y })).toBeNull();
  });
});
