/**
 * Autosave and per-day sim cost on a developed game (year 10 and year 20). Slow, machine-dependent: only with
 *   PERF=1 npx vitest run scripts/saveBench.test.ts
 * Prints the state size (JSON), how long one structuredClone takes (what an IndexedDB put does on the main thread
 * before it hands off, and what every store action pays), and the sim ms per day. GPU time is not measured here.
 */
import { describe, it } from 'vitest';
import { appendFileSync } from 'node:fs';
import { newGame } from '../src/sim/state';
import { step } from '../src/sim/engine';

const out = (s: string) => appendFileSync(process.env.PERF_OUT ?? '/dev/stderr', s + '\n');
const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

describe.skipIf(!process.env.PERF)('save cost', () => {
  it('clone and size at year 10 / 20', () => {
    let g = newGame(7);
    for (const years of [10, 20]) {
      const t0 = performance.now();
      while (g.clock.t < years * 365 && !g.ending) g = step(g, 5);
      const simMs = performance.now() - t0;
      const cl: number[] = [];
      for (let i = 0; i < 9; i++) { const t = performance.now(); structuredClone(g); cl.push(performance.now() - t); }
      const js = JSON.stringify(g);
      const t1 = performance.now(); JSON.parse(js); const parseMs = performance.now() - t1;
      out(`year ${years}: people ${g.people.length}, JSON ${(js.length / 1048576).toFixed(2)} MB, structuredClone median ${med(cl).toFixed(1)} ms, JSON.parse ${parseMs.toFixed(1)} ms, (stepped ${simMs.toFixed(0)} ms)${g.ending ? ' ENDED' : ''}`);
    }
  }, 600000);
});
