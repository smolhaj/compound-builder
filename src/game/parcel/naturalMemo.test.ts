import { describe, expect, it } from 'vitest';
import { PARCEL_SIZE, ParcelTerrain } from './parcelTerrain';
import type { LotKind } from '../../sim/lots';

/** The `natural` memo must return exactly what the raw computation does, before and after a hit, and across a change of the camp clearing. */
describe('ParcelTerrain.natural memo', () => {
  const make = (kind: LotKind | null) => new ParcelTerrain(5, kind ? { region: 'pnw', home: { x0: 0, z0: 0, x1: PARCEL_SIZE, z1: PARCEL_SIZE }, lot: { kind, seed: 4, relief: 8, outlier: false, elevM: 600, flip: 1, creek: kind === 'hillside' } } : {});
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < 400; i++) pts.push([-20 + ((i * 37) % 107) * 1.013 + (i % 7) * 0.0137, -20 + ((i * 59) % 109) * 0.991 + (i % 5) * 0.0071]);
  for (const kind of [null, 'hillside' as LotKind]) {
    it(`matches the raw field on a ${kind ?? 'classic'} parcel (first call, repeat, and after the clearing moves)`, () => {
      const memo = make(kind), raw = make(kind);
      const rawAt = (p: ParcelTerrain, x: number, z: number) => (p as unknown as { naturalRaw(x: number, z: number): unknown }).naturalRaw(x, z);
      for (let pass = 0; pass < 3; pass++) for (const [x, z] of pts) expect(memo.natural(x, z)).toEqual(rawAt(raw, x, z));
      memo.sparseCover = raw.sparseCover = true;
      for (const [x, z] of pts) expect(memo.natural(x, z)).toEqual(rawAt(raw, x, z));
      memo.sparseCover = raw.sparseCover = false; memo.campClear = raw.campClear = [30, 30];
      for (let pass = 0; pass < 2; pass++) for (const [x, z] of pts) expect(memo.natural(x, z)).toEqual(rawAt(raw, x, z));
    });
  }
  it('hands out a fresh object each call (sample mutates it)', () => {
    const t = make(null), a = t.natural(10, 10); a.h += 5;
    expect(t.natural(10, 10).h).not.toBe(a.h);
  });
});
