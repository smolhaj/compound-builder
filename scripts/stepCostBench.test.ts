/** PERF=1 npx vitest run scripts/stepCostBench.test.ts : state size, clone ms, ms per sim day and per frame-sized step at year 1, 10, 20. */
import { describe, it } from 'vitest';
import { appendFileSync } from 'node:fs';
import { newGame } from '../src/sim/state';
import { step } from '../src/sim/engine';
import { fastClone, findCloneHazards } from '../src/sim/fastClone';

describe.skipIf(!process.env.PERF)('step cost', () => {
  it('year 1, 10, 20', () => {
    let g = newGame(7);
    const out: string[] = [];
    let year = 0;
    for (const y of [1, 10, 20]) {
      while (year < y - 1 && !g.ending) { for (let d = 0; d < 365 && !g.ending; d += 5) g = step(g, 5); year++; }
      const json = JSON.stringify(g).length;
      const c0 = performance.now(); for (let i = 0; i < 10; i++) structuredClone(g); const clone = (performance.now() - c0) / 10;
      const f0c = performance.now(); for (let i = 0; i < 10; i++) fastClone(g); const fclone = (performance.now() - f0c) / 10;
      const sizes = Object.entries(g).map(([k, v]) => [k, JSON.stringify(v)?.length ?? 0] as const).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => `${k}:${(n / 1000).toFixed(0)}k`).join(' ');
      const hz = findCloneHazards(g);
      const f0 = performance.now(); let h = g; for (let i = 0; i < 200; i++) h = step(h, 0.0105); const frame = (performance.now() - f0) / 200;
      const d0 = performance.now(); let k = g; for (let d = 0; d < 20; d++) k = step(k, 1); const day = (performance.now() - d0) / 20;
      out.push(`year ${y}: json ${(json / 1e6).toFixed(2)} MB, structuredClone ${clone.toFixed(1)} ms, fastClone ${fclone.toFixed(1)} ms, step(0.0105) ${frame.toFixed(2)} ms, step(1 day) ${day.toFixed(2)} ms, people ${g.people.length}, structures ${g.structures.length}\n  biggest: ${sizes}\n  hazards ${hz.length}: ${hz.slice(0, 6).join(' | ')}`);
    }
    appendFileSync(process.env.PERF_OUT ?? '/dev/stderr', out.join('\n') + '\n');
  }, 900000);
});
