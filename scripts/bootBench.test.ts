// CPU-only boot benchmark (no GL): the pure planners a world replant runs, timed per pass. BOOTBENCH=1 npx vitest run scripts/bootBench.test.ts
import { describe, it } from 'vitest';
import { appendFileSync } from 'node:fs';
import { PARCEL_SIZE, ParcelTerrain } from '../src/game/parcel/parcelTerrain';
import { planParcelTrees, planUnderstory } from '../src/game/parcel/parcelTrees';

const on = !!process.env.BOOTBENCH;
describe.skipIf(!on)('boot bench', () => {
  it('replanting the woods, pass by pass', () => {
    const rect = { x0: 0, z0: 0, x1: PARCEL_SIZE, z1: PARCEL_SIZE };
    const t = new ParcelTerrain(7, { region: 'pnw', home: rect, lot: { kind: 'hillside', seed: 8, relief: 9, outlier: false, elevM: 600, flip: 1, creek: true } });
    const rows: string[] = [];
    // BOOTBENCH_RAW=1: bypass the memo (the cost before it)
    if (process.env.BOOTBENCH_RAW) t.natural = (x, z) => (t as unknown as { naturalRaw(x: number, z: number): ReturnType<typeof t.natural> }).naturalRaw(x, z);
    for (let pass = 1; pass <= 4; pass++) {
      const t0 = performance.now();
      const a = planParcelTrees(t, { margin: 26, density: 0.85 }), b = planUnderstory(t, { margin: 26, density: 0.85 });
      rows.push(`pass ${pass}: ${(performance.now() - t0).toFixed(0)} ms  (${a.length} trees, ${b.length} understory)`);
    }
    const out = process.env.BOOTBENCH_OUT;
    if (out) appendFileSync(out, rows.join('\n') + '\n'); else console.log(rows.join('\n'));
  });
});
