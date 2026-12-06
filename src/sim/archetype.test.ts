import { describe, expect, it } from 'vitest';
import { ARCHETYPES, archetypeCash, archetypeFunds, archetypePlan, goodsValue, CASH_SHARE } from './archetype';
import { newGame } from './state';
import { listings, ANY_WISH } from './site';
import { startFunds } from './startFunds';
import { generateFamily } from './family';
import { migrate } from './save/migrations';

const lot = (seed: number) => listings(seed, 'mountain_west', ANY_WISH, 6, 2_000_000)[0];
const make = (seed: number, archetype?: 'prepper' | 'dreamer') => newGame(seed, 105, 2027, { site: lot(seed), lifestyle: 'fulltime', archetype });

describe('family outlook at setup', () => {
  it('none changes nothing', () => {
    const a = make(11), b = newGame(11, 105, 2027, { site: lot(11), lifestyle: 'fulltime' });
    expect(a.archetype).toBeUndefined();
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('is deterministic with the seed', () => {
    for (const id of ARCHETYPES) expect(JSON.stringify(make(5, id))).toBe(JSON.stringify(make(5, id)));
  });

  it('records what it moved on the game state', () => {
    for (const id of ARCHETYPES) {
      const g = make(7, id);
      expect(g.archetype?.id).toBe(id);
      expect(g.archetype?.cash).toBe(archetypeCash(g.startFunds));
      expect(Math.sign(g.archetype!.cash)).toBe(Math.sign(CASH_SHARE[id]));
    }
  });

  it('moves the opening cash by about a tenth, both ways', () => {
    for (const seed of [1, 2, 3, 4]) {
      const base = make(seed), p = make(seed, 'prepper'), d = make(seed, 'dreamer');
      const b = base.startFunds!.budget;
      expect(p.startFunds!.budget - b).toBeCloseTo(-0.1 * b, -4);
      expect(d.startFunds!.budget - b).toBeCloseTo(0.1 * b, -4);
      expect(p.money).toBeLessThan(base.money);
      expect(d.money).toBeGreaterThan(base.money);
    }
  });

  it('prepper stocks the shelf and the toolbox, dreamer does not', () => {
    const base = make(9), p = make(9, 'prepper'), d = make(9, 'dreamer');
    expect(p.stock.staples).toBeGreaterThan(base.stock.staples);
    expect(p.stock.water_jugs).toBeGreaterThan(base.stock.water_jugs);
    expect(p.tools!.items.length).toBeGreaterThan(base.tools!.items.length);
    expect(d.stock.canned).toBe(0);
    expect(d.tools!.items.every(t => t.grade === undefined)).toBe(true);
  });

  it('moves skills by one point, inside 0 to 10', () => {
    const base = make(3), p = make(3, 'prepper'), d = make(3, 'dreamer');
    const sum = (g: typeof base) => g.people.reduce((a, x) => a + Object.values(x.skills).reduce((m, v) => m + v, 0), 0);
    expect(sum(p)).toBeLessThanOrEqual(sum(base));
    expect(sum(p)).toBeGreaterThanOrEqual(sum(base) - 2);
    expect(sum(d)).toBeGreaterThan(sum(base) - 1);
    expect(sum(d)).toBeLessThanOrEqual(sum(base) + 2);
    for (const g of [p, d]) for (const x of g.people) for (const v of Object.values(x.skills)) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(10); }
  });

  it('the cash given up and the goods got stay within a modest range of the budget', () => {
    for (const seed of [1, 2, 3]) {
      const fam = generateFamily(seed), f = startFunds(fam, 'fulltime', seed);
      const plan = archetypePlan('prepper', fam);
      expect(goodsValue(plan.goods)).toBeLessThan(0.15 * f.budget);
      expect(Math.abs(archetypeFunds(f, 'prepper').budget - f.budget)).toBeLessThanOrEqual(0.15 * f.budget);
    }
  });

  it('funds passed in are used as given (the wizard already added the line)', () => {
    const fam = generateFamily(4), f = archetypeFunds(startFunds(fam, 'fulltime', 4), 'dreamer');
    const g = newGame(4, 105, 2027, { site: lot(4), lifestyle: 'fulltime', family: fam, funds: f, archetype: 'dreamer' });
    expect(g.startFunds!.budget).toBe(f.budget);
    expect(g.archetype!.cash).toBe(archetypeCash(f));
  });

  it('a v132 save migrates to the current version with no archetype', () => {
    const g = make(2);
    const old = { ...JSON.parse(JSON.stringify(g)), version: 132 };
    delete old.archetype;
    const m = migrate(old);
    expect(m.archetype).toBeUndefined();
  });
});
