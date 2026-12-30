/** The gate over five years of each disaster (gateLoopKit.ts): one card at a time, always with an answer. */
import { describe, expect, it } from 'vitest';
import type { DisasterKind } from './disaster';
import { first, play, rich } from './gateLoopKit';

describe('the gate over years (rich, idle, walled family)', () => {
  for (const kind of ['pandemic', 'drought', 'grid_down'] as DisasterKind[]) {
    it(`${kind}: one card at a time, every card has a kind and an answer, sizes stay small`, () => {
      const t = play(rich(11, kind), 365 * 5, 3, first);
      expect(t.cards).toBeGreaterThan(5);
      expect(t.replaced).toBe(0);
      expect(t.noKind).toBe(0);
      expect(t.noStance).toBe(0);
      expect(t.uncleared).toEqual([]);
      for (const [k, size] of Object.entries(t.maxSize)) expect(size, k).toBeLessThanOrEqual(30);
    }, 120_000);
  }
});
