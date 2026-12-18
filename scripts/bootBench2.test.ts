import { describe, it } from 'vitest';
import { appendFileSync } from 'node:fs';
import { PARCEL_SIZE, ParcelTerrain } from '../src/game/parcel/parcelTerrain';
const on = !!process.env.BOOTBENCH;
describe.skipIf(!on)('natural cost split', () => {
  it('per call', () => {
    const rect = { x0: 0, z0: 0, x1: PARCEL_SIZE, z1: PARCEL_SIZE };
    const t = new ParcelTerrain(7, { region: 'pnw', home: rect, lot: { kind: 'hillside', seed: 8, relief: 9, outlier: false, elevM: 600, flip: 1, creek: true } }) as unknown as Record<string, any>;
    const N = 60000, pts: number[] = [];
    for (let i = 0; i < N; i++) pts.push(-200 + ((i * 7919) % 4001) * 0.1, -200 + ((i * 104729) % 4003) * 0.1);
    const time = (label: string, f: (x: number, z: number) => unknown) => {
      for (let w = 0; w < 2000; w++) f(pts[w * 2], pts[w * 2 + 1]);
      const t0 = performance.now(); for (let i = 0; i < N; i++) f(pts[i * 2], pts[i * 2 + 1]);
      return `${label}: ${((performance.now() - t0) / N * 1000).toFixed(2)} us`;
    };
    const rows = [
      time('naturalRaw', (x, z) => t.naturalRaw(x, z)),
      time('_cover', (x, z) => t._cover(x, z)),
      time('lotSlope', (x, z) => t.lotSlope(x, z)),
      time('lot.h', (x, z) => t.lot.h(x, z)),
      time('lot.rock', (x, z) => t.lot.rock(x, z)),
      time('region.sample', (x, z) => t.region.sample(x, z)),
      time('_local', (x, z) => t._local(x, z)),
      time('_outside', (x, z) => t._outside(x, z)),
      time('_floodplainY', (x, z) => t._floodplainY(x)),
    ];
    const out = process.env.BOOTBENCH_OUT; if (out) appendFileSync(out, rows.join('\n') + '\n'); else console.log(rows.join('\n'));
  });
});
