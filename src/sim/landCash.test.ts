import { describe, expect, it } from 'vitest';
import { closingCost, landCashTone, landCashWarning, startCash } from './landCash';
import { listings } from './site';
import { newGame } from './state';
import { DIFFICULTY } from './difficulty';

describe('landCash', () => {
  it('is quiet at $50k and over, amber below, red below $20k', () => {
    expect(landCashTone(50_000)).toBe('ok');
    expect(landCashTone(49_999)).toBe('warn');
    expect(landCashTone(20_000)).toBe('warn');
    expect(landCashTone(19_999)).toBe('bad');
    expect(landCashWarning(120_000)).toBeNull();
    expect(landCashWarning(30_000)).toContain('$30,000');
    expect(landCashWarning(-5)).toContain('$0');
  });

  it('the wizard number is the day-zero cash: land and closing costs are both taken out', () => {
    expect(closingCost(363_500)).toBe(10_905);
    expect(startCash(140_500 + 363_500 + 10_905, 363_500)).toBe(140_500);
    for (const diff of ['cozy', 'standard', 'hardcore'] as const) for (let seed = 1; seed <= 6; seed++) {
      const site = listings(seed, 'appalachia', undefined, 1)[0];
      const g = newGame(seed, 105, 2027, { site, difficulty: diff });
      const budget = g.startFunds!.budget;
      expect(g.money, `${diff}/${seed}`).toBe(startCash(budget, site.price, DIFFICULTY[diff].money));
      if (diff === 'standard') expect(g.money).toBe(budget - site.price - closingCost(site.price));
    }
  });
});
