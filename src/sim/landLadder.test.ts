import { describe, expect, it } from 'vitest';
import { newGame } from './state';
import { buyLand, buyProblem, ownsAt, priceOf } from './land';
import { closeAllNow, closingDays, extraLine, extraPasture, lineLength, lineUpkeepYear, propertyLine, rungCount, rungFactor } from './landLadder';
import { landClosingDay, yearlyCostOf } from './landDeals';
import { yearlyTax } from './paperwork';
import { seasonBill } from './moneySinks';

const rich = (seed = 5) => {
  const g = newGame(seed); g.money = 50_000_000;
  for (const p of g.land.parcels) { p.forSale = true; p.kind = 'hay'; }
  return g;
};
const west = (g: ReturnType<typeof rich>) => g.land.parcels.find(p => p.name === 'the west forty')!;

describe('the land ladder', () => {
  it('signing takes price plus fees, the deed records later, and the land is yours only then', () => {
    const g = rich(), p = west(g), m = g.money, price = priceOf(g, p);
    expect(buyLand(g, p.id)).toBeNull();
    expect(g.money).toBeLessThan(m - price);
    expect(p.owner).not.toBe('you');
    expect(buyProblem(g, p)).toMatch(/under contract/);
    expect(ownsAt(g, -10, 30)).toBe(false);
    g.clock.t += (p.closes! - 0) + 1;      // days are the clock's unit
    landClosingDay(g);
    expect(p.owner).toBe('you');
    expect(ownsAt(g, -10, 30)).toBe(true);
  });
  it('each rung costs more and takes longer; a contract parcel gives no edge to the next', () => {
    const g = rich(6), a = west(g), nw = g.land.parcels.find(p => p.name === 'the northwest forty')!;
    const first = priceOf(g, nw), d0 = closingDays(g);
    buyLand(g, a.id);
    expect(rungCount(g)).toBe(1);
    expect(priceOf(g, nw)).toBeGreaterThan(first);
    expect(rungFactor(g)).toBeGreaterThan(1);
    expect(closingDays(g)).toBeGreaterThan(d0);
    expect(buyProblem(g, nw)).toMatch(/between first/);
    closeAllNow(g);
    expect(buyProblem(g, nw)).toBeNull();
  });
  it('the deal falls through and the money comes back when the county is gone', () => {
    const g = rich(7), p = west(g), m = g.money;
    buyLand(g, p.id);
    g.disaster.tracks.banks = 0;
    landClosingDay(g);
    expect(g.money).toBe(m);
    expect(p.closes).toBeUndefined();
    expect(p.paid).toBeUndefined();
    expect(rungCount(g)).toBe(0);
  });
  it('bought land raises the property tax, the line upkeep and the pasture', () => {
    const g = rich(8), p = west(g);
    const tax0 = yearlyTax(g), pas0 = extraPasture(g), bill0 = seasonBill(g, 'spring').land;
    const est = yearlyCostOf(g, p, priceOf(g, p));
    expect(est.tax).toBeGreaterThan(0);
    buyLand(g, p.id); closeAllNow(g);
    expect(yearlyTax(g)).toBeGreaterThan(tax0);
    expect(extraPasture(g)).toBeGreaterThan(pas0);
    expect(lineUpkeepYear(g)).toBeGreaterThan(0);
    expect(seasonBill(g, 'spring').land).toBeGreaterThan(bill0);
  });
  it('line length: shared edges are not line', () => {
    const a = { x0: 0, z0: 0, x1: 10, z1: 10 }, b = { x0: -10, z0: 0, x1: 0, z1: 10 };
    expect(lineLength([a])).toBe(40);
    expect(lineLength([a, b])).toBe(60);
    const g = rich(9);
    expect(extraLine(g)).toBe(0);
    buyLand(g, west(g).id); closeAllNow(g);
    expect(propertyLine(g)).toBeGreaterThan(extraLine(g));
    expect(extraLine(g)).toBeGreaterThan(0);
  });
});
