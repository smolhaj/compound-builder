import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { tracksAt } from './disaster';
import { threatsDay, brokenWorld } from './threats';
import { answerAsk, answerProblem, askOf, chainsDay, startChain } from './threatChains';
import { hireCost, hireHelp, seasonBill, sinksDay, sinksOf, SINKS_FROM_DAY } from './moneySinks';
import { ammoIndex, freightDrift, fuelIndex } from './priceDrift';
import { dailyOf } from './daily';
import { calendarOf, dayIndex } from './state';
import { prices } from './economy';

const broken = (g: GameState, years = 3) => {
  g.disaster.kind = 'grid_down'; g.disaster.hitAt = 0; g.disaster.warnAt = -10; g.disaster.phase = 'survival'; g.disaster.fate = 'never'; g.disaster.back = {};
  g.clock.t = years * 365 + 10;
  g.disaster.tracks = tracksAt(g.disaster, g.clock.t);
  g.stats.okSince = -1;
  return g;
};
const withHouse = (g: GameState) => { g.structures.push({ id: 'h', kind: 'timber_cabin', x: 30, z: 30, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 }); return g; };
const say = () => undefined;

describe('price drift', () => {
  it('starts at 1, is seeded and bounded, and fuel drifts up on average', () => {
    expect(fuelIndex(7, 0)).toBe(1); expect(ammoIndex(7, 0)).toBe(1);
    expect(fuelIndex(7, 1200)).toBe(fuelIndex(7, 1200));
    let sum = 0;
    for (let seed = 1; seed <= 40; seed++) { const v = fuelIndex(seed, 365 * 10); expect(v).toBeGreaterThanOrEqual(0.85); expect(v).toBeLessThanOrEqual(3); sum += v; }
    expect(sum / 40).toBeGreaterThan(1.1);
    expect(freightDrift(7, 3650)).toBeCloseTo(1 + 0.3 * (fuelIndex(7, 3650) - 1));
  });
  it('reaches the order price level', () => {
    const g = newGame(3, 105, 2027);
    const a = prices(g); g.clock.t += 3650;
    expect(prices(g) / a).toBeCloseTo(freightDrift(3, g.clock.t) / freightDrift(3, g.clock.t - 3650), 5);
  });
});

describe('season repair bills', () => {
  const run = (g: GameState, days: number) => { for (let i = 0; i < days; i++) { g.clock.t += 1; sinksDay(g); } };
  it('nothing in the first year; then a bill each season, capped by the savings, with hours left on the roster', () => {
    const g = withHouse(newGame(3, 105, 2027)); g.money = 80_000;
    run(g, SINKS_FROM_DAY - 1);
    expect(sinksOf(g).last).toBeNull(); expect(g.money).toBe(80_000);
    run(g, 365);
    const k = sinksOf(g);
    expect(k.last).not.toBeNull();
    expect(g.money).toBeLessThan(80_000);
    expect(k.spent).toBeGreaterThan(0);
    expect(k.owed).toBeGreaterThan(0);
    expect(Object.values(dailyOf(g).chores.levels).some(v => v > 0)).toBe(true);
  });
  it('a poor family is never pushed under: no more than a tenth of the savings a season', () => {
    const g = withHouse(newGame(3, 105, 2027)); g.money = 500; g.clock.t = SINKS_FROM_DAY;
    run(g, 365);
    expect(g.money).toBeGreaterThan(500 * Math.pow(0.9, 4) - 1);
  });
  it('land beyond the home forty adds upkeep', () => {
    const g = withHouse(newGame(3, 105, 2027));
    const base = seasonBill(g, 'spring').land;
    g.land.parcels[0].owner = 'you';
    expect(seasonBill(g, 'spring').land).toBeGreaterThan(base);
  });
  it('hiring help trades money for the owed hours; auto hire does it by itself', () => {
    const g = withHouse(newGame(3, 105, 2027)); g.money = 80_000;
    run(g, 365 + 365);
    const k = sinksOf(g);
    expect(k.owed).toBeGreaterThan(0);
    const before = g.money, cost = hireCost(g), chores = { ...dailyOf(g).chores.levels };
    expect(hireHelp(g)).toBeNull();
    expect(before - g.money).toBe(cost);
    expect(k.owed).toBe(0);
    expect(dailyOf(g).chores.levels.fences).toBeLessThanOrEqual(chores.fences);
    expect(hireHelp(g)).toBe('no season work is waiting');
    const h = withHouse(newGame(3, 105, 2027)); h.money = 400_000; sinksOf(h).auto = true;
    run(h, 365 + 365);
    expect(sinksOf(h).last?.hired).toBe(true);
  });
  it('the fall toll is billed once a year', () => {
    const g = withHouse(newGame(3, 105, 2027)); g.money = 50_000; sinksOf(g).toll = 2000; g.clock.t = SINKS_FROM_DAY;
    const m = g.money; run(g, 365);
    expect(m - g.money).toBeGreaterThanOrEqual(2000);
  });
});

describe('threat chains', () => {
  const chainGame = (kind: 'warlord' | 'plague' | 'famine' | 'hard_winter' | 'trade_turn', diff: 'cozy' | 'standard' | 'hardcore' = 'hardcore') => {
    const g = withHouse(broken(newGame(5, 105, 2027, { difficulty: diff, mode: 'scenario' })));
    g.money = 40_000; g.neighbors.forEach(n => { n.status = 'home'; n.disposition = 40; });
    const c = startChain(g, kind, 0.5, dayIndex(g.clock.t), () => 0.1)!;
    return { g, c };
  };
  const tick = (g: GameState, days: number) => { for (let i = 0; i < days; i++) { g.clock.t += 1; chainsDay(g, !brokenWorld(g), say); } };

  it('every kind asks, remembers the answer, returns changed and ends', () => {
    for (const kind of ['warlord', 'plague', 'famine', 'hard_winter', 'trade_turn'] as const) {
      const { g, c } = chainGame(kind);
      expect(c).not.toBeNull();
      tick(g, 15);
      const a1 = askOf(g)!;
      expect(a1.options.length).toBeGreaterThanOrEqual(2);
      expect(a1.text.length).toBeGreaterThan(60);
      const pick = a1.options.find(o => o.id !== a1.def && o.usd <= g.money)!;
      expect(answerProblem(g, pick.id)).toBeNull();
      if (kind === 'warlord' && pick.id === 'parley') continue;
      const ans = answerAsk(g, pick.id, say);
      if (!g.lineage.chain) continue;
      expect(ans).toBeTruthy();
      expect(g.lineage.chain.stage).toBe(2);
      tick(g, kind === 'trade_turn' ? 152 : 322);
      const a2 = askOf(g)!;
      expect(a2, kind + " " + JSON.stringify(g.lineage.chain)).not.toBeNull();
      expect(a2.text).not.toBe(a1.text);
      answerAsk(g, a2.options[0].id, say);
      expect(g.lineage.chain).toBeNull();
    }
  });
  it('an unanswered ask is answered by its default after twelve days', () => {
    const { g } = chainGame('plague');
    tick(g, 5); expect(askOf(g)).not.toBeNull();
    tick(g, 14);
    expect(askOf(g)).toBeNull();
    expect(g.lineage.chain?.path).toBe('open');
  });
  it('a refused warlord returns harder than a paid one; a paid one ends in a standing toll', () => {
    const k = (path: 'pay' | 'refuse') => {
      const { g } = chainGame('warlord'); tick(g, 6);
      answerAsk(g, path, say); g.lineage.threat = null; tick(g, 322);
      return g;
    };
    const paid = k('pay'), ref = k('refuse');
    expect(askOf(paid)!.text).toMatch(/ledger/);
    expect(askOf(ref)!.text).toMatch(/riders from the creek/);
    answerAsk(paid, 'standing', say);
    expect(sinksOf(paid).toll).toBeGreaterThan(0);
    answerAsk(ref, 'stand', say);
    expect(ref.lineage.threat?.kind).toBe('warlord');
    expect(ref.lineage.threat!.k).toBeCloseTo(0.5 * 1.5);
  });
  it('Cozy rolls only the trade partner: no lethal threat, ever', () => {
    let chains = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const g = withHouse(broken(newGame(seed, 105, 2027, { difficulty: 'cozy', mode: 'scenario' })));
      g.neighbors.forEach(n => { n.status = 'home'; n.disposition = 40; });
      for (let d = 0; d < 12 * 365; d++) {
        g.clock.t += 1; threatsDay(g, say);
        expect(g.lineage.threat).toBeNull();
        if (g.lineage.chain) { expect(g.lineage.chain.kind).toBe('trade_turn'); chains++; if (askOf(g)) answerAsk(g, askOf(g)!.def, say); }
      }
    }
    expect(chains).toBeGreaterThan(3);
  });
  it('a world that has come back ends the chain on its own', () => {
    const { g } = chainGame('famine'); tick(g, 6); answerAsk(g, 'thin', say);
    g.stats.okSince = 100; tick(g, 335);
    expect(g.lineage.chain).toBeNull();
  });
  it('the yearly roll starts a chain and the calendar year does not repeat the same text', () => {
    const g = withHouse(broken(newGame(4, 105, 2027, { difficulty: 'hardcore', mode: 'scenario' }), 2));
    g.neighbors.forEach(n => { n.status = 'home'; n.disposition = 40; });
    const texts = new Set<string>();
    for (let d = 0; d < 20 * 365; d++) { g.clock.t += 1; threatsDay(g, say); const a = askOf(g); if (a) { texts.add(a.text); answerAsk(g, a.def, say); } }
    expect(texts.size).toBeGreaterThan(6);
    void calendarOf;
  });
});
