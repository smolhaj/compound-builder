/** Defense pays (defenseTierCases.ts; the two ladders are defenseTiersLadder*.test.ts): the fortress, the overwhelming crew, the difficulties and the bare lot. */
import { LONG_TEST_MS } from '../testTime';
import { describe, expect, it } from 'vitest';
import { TIER_NAMES } from './defenseTierKit';
import { pct, run, STD } from './defenseTierCases';

describe('defense payoff', () => {
  it('standard: the fortress keeps most standard raids and costs far fewer lives, but an overwhelming crew still beats it a good share of the time', () => {
    const bare = run('standard', 'none', STD), fort = run('standard', 'fortress', STD), over = run('standard', 'fortress', ['overwhelming18'], 160);
    expect(pct(fort)).toBeGreaterThanOrEqual(85);
    expect(fort.dead / fort.n).toBeLessThan(0.6 * bare.dead / bare.n);
    // 70 % over 400 seeds. It was 57 % (bound 65 on 24 seeds) while a hand grenade thrown at a man on the wall knocked the whole wall down: docs/review/guards-monotone.md.
    // More seeds, so the bound means something: one seed of 24 was worth 4 points.
    expect(pct(over)).toBeLessThanOrEqual(78);
    expect(pct(over)).toBeGreaterThan(pct(run('standard', 'none', ['overwhelming18'])));
  }, 120_000);
  it('Hardcore is harsher than Standard, and Standard than Cozy, at every tier', { timeout: LONG_TEST_MS }, () => {
    for (const t of TIER_NAMES) {
      const c = pct(run('cozy', t, STD)), s = pct(run('standard', t, STD)), h = pct(run('hardcore', t, STD));
      expect(c, `${t} cozy vs standard`).toBeGreaterThanOrEqual(s);
      expect(s, `${t} standard vs hardcore`).toBeGreaterThanOrEqual(h);
    }
  });
  it('a bare lot is still survivable (an armed family with nothing built keeps the house a real share of the time)', () => {
    expect(pct(run('standard', 'none', STD))).toBeGreaterThanOrEqual(15);
    expect(pct(run('hardcore', 'none', STD))).toBeGreaterThanOrEqual(10);
  }, 120_000);
});
