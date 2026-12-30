import { describe, expect, it } from 'vitest';
import { fuzz, type FuzzRun } from './fuzz/stallFuzz';

/**
 * Seeds that stalled before the road-pile fix (a drive-less lot's deliveries sat at the road in one lump, the stuck card never
 * showed because the pile counted as "on order", and a crew would not carry it). Each must now run clean.
 */
export const REGRESSION_SEEDS = [22, 45, 57, 138, 144, 218, 223, 234, 258];

const show = (r: FuzzRun) => `seed ${r.seed} [${r.setup}]: ` + r.violations.map(v => `${v.kind} d${v.day}: ${v.detail}`).join(' | ');

/** Every n-th seed from k: stallFuzz.test.ts runs [0, 2], stallFuzz1b.test.ts [1, 2]. */
export const regressionCases = (k: number, n: number) => describe('stall fuzz: a passive player who only presses what the cards offer', () => {
  for (const seed of REGRESSION_SEEDS.filter((_, i) => i % n === k)) {
    it(`regression seed ${seed} has no stalled project`, () => {
      const r = fuzz(seed);
      expect(r.violations.map(() => show(r))).toEqual([]);
    }, 120_000);
  }
});
