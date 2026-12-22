import { describe, expect, it } from 'vitest';
import { fuzz, type FuzzRun } from './fuzz/stallFuzz';

const FULL = Number(import.meta.env.VITE_STALL_FUZZ_N ?? 0), FROM = Number(import.meta.env.VITE_STALL_FUZZ_FROM ?? 1);
const show = (r: FuzzRun) => `seed ${r.seed} [${r.setup}]: ` + r.violations.map(v => `${v.kind} d${v.day}: ${v.detail}`).join(' | ');

describe('stall fuzz: a passive player who only presses what the cards offer (log houses, a spread of starts, the manual run)', () => {
  // QA run 6: a log house waited 180 days for logs (not for sale) with $657k and a paid crew; the passive player must be led to mark pines
  for (const seed of [3, 11, 29]) {
    it(`log-house seed ${seed}: waiting on logs always has a card and ends`, () => {
      const r = fuzz(seed, 400, { logHouse: true });
      expect(r.violations.map(() => show(r))).toEqual([]);
    }, 120_000);
  }
  // (one test per seed: each is a fresh start across regions, lots, homes, disasters and difficulties)
  for (let seed = 1001; seed <= 1006; seed++) {
    it(`a fresh start, spread seed ${seed}`, { timeout: 300000 }, () => {
      const r = fuzz(seed);
      expect(r.violations.length ? [show(r)] : []).toEqual([]);
    });
  }
  it.skipIf(!FULL)('manual full run (VITE_STALL_FUZZ_N=300 VITE_STALL_FUZZ_FROM=1): prints every violating seed', () => {
    const bad: FuzzRun[] = [];
    for (let seed = FROM; seed < FROM + FULL; seed++) {
      const r = fuzz(seed);
      console.log('FUZZSEED ' + JSON.stringify({ seed, setup: r.setup, wiped: r.wipedAt, stats: r.stats, v: r.violations }));
      if (r.violations.length) bad.push(r);
    }
    console.log(`FUZZ ${FULL} seeds from ${FROM}, ${bad.length} with violations`);
    expect(bad.map(show)).toEqual([]);
  }, 7_200_000);
});
