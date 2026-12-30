/** The real engine turns every approach on the road into exactly one card, one at a time (two years, hour by hour). */
import { describe, expect, it } from 'vitest';
import { resolve } from './encounters';
import { step } from './engine';
import { pickStance, world } from './roadLeadKit';

describe('real engine', () => {
  it('every approach turns into exactly one card, one at a time, hour by hour', { timeout: 600000 }, () => {
    let total = 0;
    for (const [seed, kind] of [[3, 'grid_down'], [11, 'pandemic']] as const) {
      let g = world(seed, kind);
      const started = new Map<string, number>(), cards = new Map<string, number>();
      let prevPending: string | null = null;
      for (let h = 0; h < 24 * 365 * 2; h++) {
        g = step(g, 1 / 24);
        const inc = g.gate.incoming, pe = g.gate.pending;
        if (inc && !started.has(inc.e.id)) started.set(inc.e.id, g.clock.t);
        if (inc && pe) expect(pe.id === inc.e.id).toBe(false);   // never the same card twice
        if (pe && pe.id !== prevPending) cards.set(pe.id, (cards.get(pe.id) ?? 0) + 1);
        prevPending = pe?.id ?? null;
        if (pe) { resolve(g, pickStance(pe)); g.gate.card = null; }
        if (g.people.every((_, i) => g.personState[i].needs.died != null)) break;
      }
      total += started.size;
      for (const id of started.keys()) expect(cards.get(id)).toBe(1);
      for (const n of cards.values()) expect(n).toBe(1);
      expect(g.gate.incoming === null || started.has(g.gate.incoming!.e.id)).toBe(true);
    }
    expect(total).toBeGreaterThanOrEqual(5);
  });
});
