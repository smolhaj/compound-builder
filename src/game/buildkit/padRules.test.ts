import { describe, expect, it } from 'vitest';
import { KIT, footprint, snapCenter, placementProblem, type Placed, type SiteQuery } from './kit';
import { siteProblem } from './underground';
import { LEVEL_APART, padClash, padOf, padSnap, clashText } from './padRules';

/** A hillside that rises 0.5 u for every unit going +x. */
const hill = (x: number, _z: number): number => 0.5 * x;
const flat = (): number => 0;
const at = (id: string, kind: string, x: number, z: number): Placed => ({ id, kind, x, z, rot: 0 });

describe('pad-aware placement', () => {
  it('two houses side by side on a slope would grade overlapping pads at different levels', () => {
    const cabin = KIT.timber_cabin;
    const a = at('a', 'timber_cabin', 0, 0);
    const c = padClash(cabin, 1.8, 0, 0, hill, [a]);
    expect(c).not.toBeNull();
    expect(Math.abs(c!.dy)).toBeGreaterThanOrEqual(LEVEL_APART);
    expect(c!.dy).toBeLessThan(0);   // the new one stands uphill, so the other pad is lower than ours
  });

  it('there is no clash on level ground, far apart on a slope, or when the pads end up at one level', () => {
    const cabin = KIT.timber_cabin;
    expect(padClash(cabin, 1.8, 0, 0, flat, [at('a', 'timber_cabin', 0, 0)])).toBeNull();
    expect(padClash(cabin, 30, 0, 0, hill, [at('a', 'timber_cabin', 0, 0)])).toBeNull();
    // along the contour (same height) the pads can touch freely
    expect(padClash(cabin, 0, 3.6, 0, hill, [at('a', 'timber_cabin', 0, 0)])).toBeNull();
    // ...but not run over the end of the other's retaining wall (its 3.9 m cut would stand in the new floor), even at one level
    const over = padClash(cabin, 0, 3, 0, hill, [at('a', 'timber_cabin', 0, 0)]);
    expect(over?.wall).toBe(true);
    expect(clashText(over!, null)).toMatch(/retaining wall/);
  });

  it('pieces with no pad of their own are never in a clash: bunker rooms, ring walls, the watchtower', () => {
    const a = at('a', 'timber_cabin', 0, 0);
    expect(padOf(KIT.watchtower_wood, 1.8, 0, 0, hill)).toBeNull();
    expect(padClash(KIT.watchtower_wood, 1.8, 0, 0, hill, [a])).toBeNull();
    expect(padClash(KIT.timber_cabin, 1.8, 0, 0, hill, [at('t', 'watchtower_wood', 0, 0)])).toBeNull();
  });

  it('suggests the nearest clear spot, which is really clear and snapped to the build grid', () => {
    const cabin = KIT.timber_cabin, placed = [at('a', 'timber_cabin', 0, 0)];
    const snap = (px: number, pz: number) => snapCenter(cabin, px, pz, 0);
    const spot = padSnap(cabin, 1.8, 0, 0, hill, placed, snap, () => true);
    expect(spot).not.toBeNull();
    expect(padClash(cabin, spot![0], spot![1], 0, hill, placed)).toBeNull();
    expect(snap(spot![0], spot![1])).toEqual(spot);
    // and the sentence names the neighbour, the height difference and the way to snap
    const c = padClash(cabin, 1.8, 0, 0, hill, placed)!;
    expect(clashText(c, 4)).toMatch(/Press S/);
    expect(clashText(c, 4)).toMatch(/timber cabin|cabin/i);
    expect(clashText(c, null)).toMatch(/Move it clear/);
  });

  it('a spot the other rules refuse is not suggested', () => {
    const cabin = KIT.timber_cabin, placed = [at('a', 'timber_cabin', 0, 0)];
    const snap = (px: number, pz: number) => snapCenter(cabin, px, pz, 0);
    expect(padSnap(cabin, 1.8, 0, 0, hill, placed, snap, () => false, 3)).toBeNull();
  });

  it('the plain placement rules are untouched', () => {
    const site: SiteQuery = { height: hill, owned: () => true, water: () => false };
    expect(placementProblem(KIT.timber_cabin, 0, 0, 0, site, [])).not.toBe('overlaps');
  });
});

describe('place106: a pad keeps off fences, the water and roads', () => {
  const gentle = (x: number, _z: number): number => 0.35 * x;
  const base = (over: Partial<SiteQuery>): SiteQuery => ({ height: gentle, owned: () => true, water: () => false, lot: true, ...over });
  const spot = (def: typeof KIT[string]): [number, number] => snapCenter(def, 0, 0, 0);
  it('a walled pad is refused across a standing fence line, and fine without one', () => {
    const def = KIT.timber_cabin, [x, z] = spot(def);
    expect(siteProblem(def, x, z, 0, base({}), [])).toBeNull();
    const fp = footprint(def, x, z, 0), fence = fp.z1 + 0.5;
    expect(siteProblem(def, x, z, 0, base({ fenced: (_x, pz) => Math.abs(pz - fence) < 0.15 }), [])).toBe('pad_over_fence');
  });
  it('the apron and its wall may not run into water', () => {
    const def = KIT.timber_cabin, [x, z] = spot(def), fp = footprint(def, x, z, 0);
    expect(siteProblem(def, x, z, 0, base({ water: (_x, pz) => pz > fp.z1 + 0.3 }), [])).not.toBeNull();
  });
  it('a dome covers buildings and the camp but never a road', () => {
    const dome = Object.values(KIT).find(d => d.level === 'cover');
    expect(dome).toBeTruthy();
    const [x, z] = spot(dome!);
    expect(placementProblem(dome!, x, z, 0, base({ height: flat, roadway: () => true }), [])).toBe('pad_over_road');
    expect(placementProblem(dome!, x, z, 0, base({ height: flat, roadway: () => false }), [])).toBeNull();
  });
  it('a pad raised or cut at its edge keeps further from the road bank than a pad that meets the ground', () => {
    const def = KIT.timber_cabin, fp = footprint(def, 0, 0, 0), edge = fp.x1;
    // the keep-clear starts 0.6 u beyond the footprint: a level pad stands clear (0.1 u margin), a pad on the hill (cut and fill at its edge) reaches it
    const wall = (px: number) => px > edge + 0.6;
    expect(padClash(def, 0, 0, 0, flat, [], wall, false)).toBeNull();
    expect(padClash(def, 0, 0, 0, hill, [], wall, false)?.road).toBe(true);
  });
  it('an earthen dome is an ordinary building on its own pad; a covering shell grades its own embankment', () => {
    const earthen = Object.values(KIT).find(d => /^dome_earthen/.test(d.id)), shell = Object.values(KIT).find(d => d.level === 'cover');
    expect(earthen && padOf(earthen, 0, 0, 0, gentle0)).toBeTruthy();
    expect(shell && padOf(shell, 0, 0, 0, gentle0)).toBeNull();
  });
});
const gentle0 = (x: number, _z: number): number => 0.35 * x;
