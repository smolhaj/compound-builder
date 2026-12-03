import { describe, expect, it } from 'vitest';
import { lootLines } from './raidFacts';
import { lotsText } from './roadPassers';
import { haulText } from './scavenge';
import { pluralize } from './words';

/** "1 rounds" bugs: a count of exactly 1 takes the singular noun (raid aftermath, road trade, scavenging). */
describe('counts of one', () => {
  it('raid loot lines never say "1 rounds" or "1 cases"', () => {
    const what = ['ammo', 'guns', 'animals', 'canned', 'staples', 'frozen', 'fresh', 'fuel', 'meds', 'ifak'];
    for (const w of what) {
      const [one] = lootLines([{ what: w, n: 1, from: 'house' }]);
      expect(one, w).toMatch(/^1 /);
      expect(one, w).not.toMatch(/\b(rounds|cases|bags|baskets|cans|kits|guns|animals)\b/);
    }
    expect(lootLines([{ what: 'ammo', n: 1, from: 'house' }])[0]).toBe('1 round of ammunition');
    expect(lootLines([{ what: 'ammo', n: 40, from: 'house' }])[0]).toBe('40 rounds of ammunition');
  });
  it('trade lots and hauls', () => {
    expect(lotsText([{ good: 'ammo:556', qty: 1 }])).toBe('1 round of 556');
    expect(lotsText([{ good: 'ammo:556', qty: 20 }])).toBe('20 rounds of 556');
    expect(haulText({ 'ammo:556': 1 } as never)).toMatch(/^1 round of /);
  });
  it('pluralize is singular only for exactly one', () => {
    expect(pluralize(1, 'round')).toBe('1 round');
    expect(pluralize(2, 'round')).toBe('2 rounds');
  });
});
