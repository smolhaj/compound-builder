import { describe, expect, it } from 'vitest';
import { buildFarmstead } from './regionalFarmsteads';
import type { RegionKind } from '../terrain/regionalLandscape';
import type { RegionalProps } from './regionalProps';

type Call = { fn: string; a: number[] };
function stub(): { props: RegionalProps; calls: Call[] } {
  const calls: Call[] = [];
  const props = new Proxy({}, { get: (_t, fn: string) => (...a: unknown[]) => { calls.push({ fn, a: a.filter((v): v is number => typeof v === 'number') }); } }) as unknown as RegionalProps;
  return { props, calls };
}
const KINDS: RegionKind[] = ['desert', 'rust_belt', 'upper_midwest', 'plains', 'sound', 'drumlin', 'mountain'];

describe('farmland 83 field dressing', () => {
  for (const kind of KINDS) {
    it(`${kind}: dressing stays out of the yard and is deterministic`, () => {
      const f = { x: 40, z: -30, rot: 0.6, big: false };
      const run = () => { const s = stub(); const trees: Array<[number, number]> = []; buildFarmstead(f, kind, s.props, () => 0, () => 0, t => trees.push([t.x, t.z])); return { ...s, trees }; };
      const a = run(), b = run();
      expect(a.calls.length).toBe(b.calls.length);
      expect(a.trees).toEqual(b.trees);
      const c = Math.cos(f.rot), sn = Math.sin(f.rot);
      const local = (x: number, z: number) => { const dx = x - f.x, dz = z - f.z; return [dx * c - dz * sn, dx * sn + dz * c]; };
      if (kind === 'desert') {
        const shrubs = a.calls.filter(k => k.fn === 'shrub');
        expect(shrubs.length).toBeGreaterThan(10);
        for (const s of shrubs) { const [lx, lz] = local(s.a[0], s.a[2]); expect(Math.max(Math.abs(lx), Math.abs(lz))).toBeGreaterThan(8.5); }
      }
    });
  }

  it('a blocked spot (county road, creek) takes the paddock fence, bales and hedge out', () => {
    const f = { x: 40, z: -30, rot: 0.6, big: false };
    const count = (blocked?: (x: number, z: number) => boolean) => { const s = stub(); let trees = 0; buildFarmstead(f, 'upper_midwest', s.props, () => 0, () => 0, () => { trees++; }, blocked); return { boxes: s.calls.filter(k => k.fn === 'thin').length, bales: s.calls.filter(k => k.fn === 'bale').length, trees }; };
    const open = count(), shut = count(() => true);
    expect(open.bales).toBeGreaterThan(0);
    expect(shut.bales).toBe(0);
    expect(open.boxes).toBeGreaterThan(100);
    expect(shut.boxes).toBeLessThan(open.boxes - 100);
    expect(shut.trees).toBeLessThan(open.trees);
  });
});
