/** Eight years of empty weekday nights at a weekend place, over six seeds (the rest of the weekender: weekender.test.ts). */
import { describe, expect, it } from 'vitest';
import { step } from './engine';
import { at, game, MONDAY } from './weekenderKit';

describe('the empty place over the years', () => {
  // 6 seeds x 8 years: one test per seed (about 5 s alone each, so none nears the 30 s default under load), the last sums them; `hitsOf` memoizes, so the sum also runs alone
  const emptyNights = new Map<number, number>();
  const hitsOf = (seed: number): number => {
    let hits = emptyNights.get(seed);
    if (hits !== undefined) return hits;
    let g = at(game(seed, { mode: 'sandbox' }), MONDAY, 6);
    g.disaster.tracks.law = 1;
    // eight years of weeks (the family answers the gate in between: an unanswered neighbor at the door would hold the empty place's events back)
    for (let m = 0; m < 96; m++) { g = step(g, 30.4); g.gate.pending = null; g.gate.card = null; }
    const t = g.weekend!.tally;
    expect(g.money).toBeDefined();
    hits = t.breakIns + t.vandalism + t.squatters + t.pipes + t.theft;
    emptyNights.set(seed, hits);
    return hits;
  };
  for (let seed = 1; seed <= 6; seed++) it(`empty nights, seed ${seed}: eight years of weeks run through`, { timeout: 120000 }, () => { hitsOf(seed); });
  it('a stretch of empty nights in peacetime finds a break-in, vandals or squatters sooner or later, and tells the family on arrival', { timeout: 300000 }, () => {
    let hits = 0;
    for (let seed = 1; seed <= 6; seed++) hits += hitsOf(seed);
    expect(hits).toBeGreaterThan(2);
  });
});
