import { describe, expect, it } from 'vitest';
import { newGame, dayIndex, type GameState } from './state';
import { threatsDay, brokenWorld, settledYear } from './threats';
import { askOf, answerAsk, chainOf } from './threatChains';

const world = (seed: number, settled: boolean): GameState => {
  const g = newGame(seed, 105, 2027, { difficulty: 'standard', mode: 'scenario' });
  g.disaster.kind = 'grid_down'; g.disaster.hitAt = 0; g.disaster.warnAt = -10; g.disaster.phase = 'survival'; g.disaster.fate = 'never'; g.disaster.back = {};
  g.clock.t = 3 * 365 + 10; g.stats.okSince = settled ? 100 : -1; g.money = 20000;
  g.neighbors.forEach(n => { n.disposition = 40; });
  return g;
};

/** Run years, answering each ask with the first option the family can pay for. */
function live(g: GameState, years: number) {
  const r = { chains: 0, asks: 0, answered: 0, stage2: 0, ended: 0 };
  let had = false;
  for (let d = 0; d < years * 365; d++) {
    g.clock.t += 1;
    threatsDay(g, () => undefined);
    const c = chainOf(g);
    if (c && !had) r.chains++;
    if (!c && had) r.ended++;
    had = !!c;
    const v = askOf(g);
    if (v) {
      r.asks++; if (v.chain.stage === 2) r.stage2++;
      const o = v.options.find(x => x.usd <= g.money) ?? v.options[0];
      if (answerAsk(g, o.id, () => undefined)) r.answered++;
      g.money = Math.max(g.money, 20000);
    }
  }
  return r;
}

describe('threat chains over a long run', () => {
  it('settled years still roll the gentle trade chain, so asks come up', () => {
    let asks = 0, answered = 0;
    for (let seed = 1; seed <= 12; seed++) { const g = world(seed, true); expect(brokenWorld(g)).toBe(false); expect(settledYear(g)).toBe(true); const r = live(g, 20); asks += r.asks; answered += r.answered; }
    expect(asks).toBeGreaterThan(10);
    expect(answered).toBe(asks);
  });
  it('a broken world reaches asks, returns for stage 2, and every answer lands', () => {
    let asks = 0, answered = 0, stage2 = 0, chains = 0;
    for (let seed = 1; seed <= 12; seed++) { const r = live(world(seed, false), 20); asks += r.asks; answered += r.answered; stage2 += r.stage2; chains += r.chains; }
    expect(chains).toBeGreaterThan(12);
    expect(stage2).toBeGreaterThan(0);
    expect(answered).toBe(asks);
  });
  it('an ask nobody answers is answered by its default', () => {
    const g = world(3, true);
    for (let d = 0; d < 20 * 365 && !askOf(g); d++) { g.clock.t += 1; threatsDay(g, () => undefined); }
    const v = askOf(g); expect(v).not.toBeNull();
    g.clock.t += 20; threatsDay(g, () => undefined);
    expect(askOf(g)?.chain.ask).not.toBe(v!.chain.ask);
    expect(dayIndex(g.clock.t)).toBeGreaterThan(0);
  });
});
