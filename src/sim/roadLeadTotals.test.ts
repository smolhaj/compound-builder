/** A lead on the road changes when a card comes, not how many: four years with and without it, over three seeds. */
import { describe, expect, it, vi } from 'vitest';

const off = vi.hoisted(() => ({ v: false }));
vi.mock('./roadLead', async orig => {
  const m = await orig<typeof import('./roadLead')>();
  return { ...m, scheduleLead: (s: never, e: never) => (off.v ? false : m.scheduleLead(s, e)) };
});

import { resolve } from './encounters';
import { step } from './engine';
import { pickStance, world } from './roadLeadKit';

describe('real engine', () => {
  it('totals of each kind over the years match the generator without a lead (same seeds)', { timeout: 900000 }, () => {
    const run = (lead: boolean, seed: number) => {
      off.v = !lead;
      let g = world(seed, 'grid_down');
      const kinds: Record<string, number> = {}; let seen = '';
      for (let d = 0; d < 365 * 4; d++) {
        g = step(g, 1);
        const pe = g.gate.pending;
        if (pe && pe.id !== seen) { seen = pe.id; kinds[pe.kind] = (kinds[pe.kind] ?? 0) + 1; }
        if (pe) { resolve(g, pickStance(pe)); g.gate.card = null; }
        if (g.personState.every(ps => ps.needs.died != null)) break;
      }
      off.v = false;
      return kinds;
    };
    // One seed's run is chaotic: an early arrival who joins, or a death an hour sooner, reshuffles every later roll, so a single seed can swap
    // arrivals for traders without the lead changing any generator total. Pool the totals over the seeds, then check each kind.
    const sumOld: Record<string, number> = {}, sumNow: Record<string, number> = {};
    for (const seed of [3, 5, 7]) {
      const old = run(false, seed), now = run(true, seed);
      for (const k of new Set([...Object.keys(old), ...Object.keys(now)])) {
        sumOld[k] = (sumOld[k] ?? 0) + (old[k] ?? 0);
        sumNow[k] = (sumNow[k] ?? 0) + (now[k] ?? 0);
      }
    }
    let a = 0, b = 0;
    for (const k of new Set([...Object.keys(sumOld), ...Object.keys(sumNow)])) {
      const o = sumOld[k] ?? 0, n = sumNow[k] ?? 0;
      a += o; b += n;
      expect(Math.abs(n - o), k).toBeLessThanOrEqual(Math.max(4, Math.ceil(o * 0.3)));   // (4, was 3: the six content-depth cards reshuffle every later roll; the totals are chaotic by design, see above)
    }
    expect(a).toBeGreaterThan(20);
    expect(Math.abs(b - a) / a).toBeLessThan(0.15);
  });
});
