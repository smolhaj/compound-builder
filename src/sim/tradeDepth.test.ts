import { describe, expect, it } from 'vitest';
import { newGame, dayIndex, type GameState } from './state';
import { barterPrices } from './barter';
import { houseOf } from './neighborLedger';
import { quote } from './tradeChains';
import { kitOf, addTool } from './tools';
import { depthOf, shockMult, shockNow, shocksDay, FADE_TO } from './tradeShocks';
import { accuracyOf, cardOf, hire, pupilFor, serviceProblem, standingOf, tradeDay, TRADE_OF, trendOf, recordOf, ACCURACY } from './tradeDepth';
import { levelOf } from './skills';
import { step } from './engine';

function afterHit(seed = 1, diff?: 'cozy' | 'hardcore'): GameState {
  const g = newGame(seed, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down' });
  if (diff) g.disaster.difficulty = diff;
  g.clock.t = g.disaster.hitAt + 20;
  g.disaster.tracks = { ...g.disaster.tracks, law: 0, stores: 0, deliveries: 0, banks: 0, fuel: 0, medical: 0 };
  g.stock.canned = 40; g.stock.staples = 10; g.stock.hygiene = 5; g.stock.firewood = 5; g.stock.meds = 3;
  return g;
}
const kindHome = (g: GameState, kind: string) => g.neighbors.find(n => n.kind === kind && n.status === 'home');
/** A neighbor of a kind on good terms, set so a hire can work. */
function friend(g: GameState, kind: 'loner' | 'widow'): string {
  let n = kindHome(g, kind);
  if (!n) { n = g.neighbors[0]; n.kind = kind; n.status = 'home'; n.members = Math.max(1, n.members); }
  n.disposition = 60; for (const o of g.neighbors) if (o.status === 'home') o.disposition = Math.max(o.disposition, 45);
  return n.id;
}

describe('price shocks', () => {
  it('a raid starts a dated shock that begins after a lead, fades, and moves the barter price', () => {
    const g = afterHit();
    shocksDay(g);   // reads the tally
    const before = barterPrices(g)['ammo:9mm'], medsBefore = barterPrices(g).meds;
    g.gate.raidsHeld++;
    const lines = shocksDay(g);
    expect(lines.join(' ')).toMatch(/raid/);
    const d = depthOf(g), ammo = d.shocks.find(x => x.good === 'ammo')!;
    expect(ammo.from).toBeGreaterThan(g.clock.t);
    expect(barterPrices(g)['ammo:9mm']).toBeCloseTo(before);   // not yet: the lead
    g.clock.t = ammo.from + 1;
    expect(barterPrices(g)['ammo:9mm']).toBeGreaterThan(before * 1.2);
    expect(barterPrices(g).meds).toBeGreaterThan(medsBefore);
    expect(shockNow(ammo, ammo.until - 0.01)).toBeCloseTo(1 + (ammo.mult - 1) * FADE_TO, 1);
    g.clock.t = ammo.until + 1; shocksDay(g);
    expect(shockMult(g, 'ammo:9mm')).toBe(1);
    expect(depthOf(g).shocks.length).toBe(0);
  });
  it('an epidemic and a storm each start their own, never above the cap, and the chain quote carries the reason', () => {
    const g = afterHit(3);
    shocksDay(g);
    g.medical = { ...(g.medical ?? { day: -1, lasting: {}, pregnancies: {}, policy: 'serious', seen: 0, noted: [] }), epidemic: { kind: 'flu', since: 0, quarantine: false, asked: false, cases: 2 } } as never;
    shocksDay(g);
    expect(depthOf(g).shocks.some(x => x.good === 'meds')).toBe(true);
    g.weather = { active: { kind: 'blizzard', at: 0, until: 1 }, last: -999 };
    shocksDay(g);
    g.weather = { active: null, last: g.clock.t };
    shocksDay(g);
    const fw = depthOf(g).shocks.find(x => x.good === 'firewood')!;
    expect(fw).toBeTruthy();
    g.clock.t = fw.from + 1;
    expect(quote(g, 'lumber').factor).toBeGreaterThan(0);
    expect(shockMult(g, 'firewood')).toBeGreaterThan(1.1);
    expect(depthOf(g).shocks.length).toBeLessThanOrEqual(8);
  });
  it('changes nothing in Cozy or Hardcore: no state, same prices', () => {
    for (const diff of ['cozy', 'hardcore'] as const) {
      const g = afterHit(1, diff), p = JSON.stringify(barterPrices(g));
      shocksDay(g); g.gate.raidsHeld += 2;
      expect(shocksDay(g)).toEqual([]);
      expect(tradeDay(g)).toEqual([]);
      expect(g.tradeDepth).toBeUndefined();
      expect(JSON.stringify(barterPrices(g))).toBe(p);
      expect(cardOf(g)).toBeNull();
      expect(serviceProblem(g, g.neighbors[0].id, 'lesson')).not.toBeNull();
    }
  });
});

describe('off Standard', () => {
  it('step() leaves tradeDepth absent in Cozy and Hardcore', { timeout: 120000 }, () => {
    for (const diff of ['cozy', 'hardcore'] as const) {
      const g = afterHit(2, diff);
      g.gate.raidsHeld++;
      step(g, 3);
      expect(g.tradeDepth).toBeUndefined();
    }
  });
});

describe('standing', () => {
  it('rises with goodwill and favors and falls with a hostile house', () => {
    const g = afterHit();
    const base = standingOf(g).score;
    for (const n of g.neighbors) n.disposition = 80;
    const warm = standingOf(g);
    expect(warm.score).toBeGreaterThan(base);
    expect(warm.tier).toMatch(/Trusted|Kin/);
    houseOf(g, g.neighbors[0].id).grudge = 3;
    expect(standingOf(g).score).toBe(warm.score - 10);
    for (const n of g.neighbors) n.disposition = -80;
    expect(standingOf(g).tier).toBe('Strangers');
  });
});

describe('rumors', () => {
  it('a coming shock is told by a truthful source, checked later, and the source keeps a record', () => {
    const g = afterHit(2);
    for (const n of g.neighbors) { n.kind = 'prepper'; n.disposition = 90; }
    shocksDay(g); g.gate.raidsHeld++; shocksDay(g);
    let told = 0, right = 0, wrong = 0;
    for (let i = 0; i < 80; i++) {
      g.clock.t += 1;
      const lines = tradeDay(g);
      if (lines.some(l => /will go/.test(l))) told++;
      if (lines.some(l => /it has\./.test(l))) right++;
      if (lines.some(l => /instead|nothing has changed/.test(l))) wrong++;
    }
    expect(told).toBeGreaterThan(0);
    expect(right + wrong).toBeGreaterThan(0);
    const total = Object.values(depthOf(g).track).reduce((a, x) => a + x.right + x.wrong, 0);
    expect(total).toBe(right + wrong);
    expect(depthOf(g).rumors.length).toBeLessThanOrEqual(8);
  });
  it('is deterministic, and accuracy follows the kind and stays in bounds', () => {
    const run = () => { const g = afterHit(5); for (let i = 0; i < 90; i++) { g.clock.t += 1; if (i === 3) g.gate.raidsHeld++; tradeDay(g); } return JSON.stringify(g.tradeDepth); };
    expect(run()).toBe(run());
    const g = afterHit();
    const n = g.neighbors[0];
    for (const k of Object.keys(ACCURACY) as Array<keyof typeof ACCURACY>) { n.kind = k; n.disposition = 100; const a = accuracyOf(g, n); expect(a).toBeGreaterThanOrEqual(0.35); expect(a).toBeLessThanOrEqual(0.95); }
    n.kind = 'prepper'; const hi = accuracyOf(g, n); n.kind = 'loner'; expect(accuracyOf(g, n)).toBeLessThan(hi);
  });
  it('a made-up rumor never scores right by the season, and every other good can be picked for one', () => {
    const g = afterHit(4);
    for (const n of g.neighbors) { n.kind = 'loner'; n.disposition = 10; }
    const seen = new Set<string>();
    for (let i = 0; i < 400; i++) {
      g.clock.t += 1;
      for (const l of tradeDay(g)) if (/will go/.test(l)) seen.add(l.replace(/^.* says /, '').replace(/ will go.*$/, ''));
    }
    const d = depthOf(g);
    expect(d.rumors.filter(r => r.done === 'right').length).toBe(0);   // nothing was moving, so no idle rumor can have been right
    expect(seen.has('ammunition')).toBe(true);   // the last good of the gossip list is reachable
  });
  it('trend reads events and flat otherwise', () => {
    const g = afterHit();
    expect(trendOf(g, 'ammo')).toBe('flat');
    shocksDay(g); g.gate.raidsHeld++; shocksDay(g);
    g.clock.t = depthOf(g).shocks[0].from + 1;
    expect(trendOf(g, 'ammo')).toBe('dear');
    expect(recordOf(g, 'nobody')).toEqual({ right: 0, wrong: 0 });
  });
});

describe('specialists', () => {
  it('a lesson raises the skill, owes the hours and is paid; it cannot be repeated for two weeks', () => {
    const g = afterHit(1);
    const id = friend(g, 'widow');
    const sk = TRADE_OF.widow.skill!;
    const pu = pupilFor(g, sk)!;
    const before = levelOf(g, pu.id, sk);
    const owed = g.errand?.owed ?? 0, cans = g.stock.canned + g.stock.staples + g.stock.hygiene + g.stock.firewood;
    expect(serviceProblem(g, id, 'lesson')).toBeNull();
    const msg = hire(g, id, 'lesson');
    expect(msg).toMatch(/Paid/);
    expect(g.errand!.owed).toBe(owed + 4);
    expect(g.stock.canned + g.stock.staples + g.stock.hygiene + g.stock.firewood).toBeLessThan(cans);
    expect(levelOf(g, pu.id, sk)).toBeGreaterThanOrEqual(before);
    expect(serviceProblem(g, id, 'lesson')).toMatch(/try again in 14 days/);
    g.clock.t += 15;
    expect(serviceProblem(g, id, 'lesson')).toBeNull();
  });
  it('refuses strangers, hostile houses and the one with nothing to mend; the mechanic brings back a broken tool', () => {
    const g = afterHit(1);
    const id = friend(g, 'loner');
    expect(serviceProblem(g, id, 'mend')).toMatch(/Nothing needs/);
    const kit = kitOf(g);
    const t = addTool(g, 'hammer' in ({} as never) ? 'hammer' as never : kit.items[0]?.kind ?? ('hammer' as never), 0, 1);
    t.cond = 0;
    expect(serviceProblem(g, id, 'mend')).toBeNull();
    expect(hire(g, id, 'mend')).toMatch(/Paid/);
    expect(t.cond).toBeCloseTo(0.7);
    g.clock.t += 15;
    houseOf(g, id).grudge = 3;
    expect(serviceProblem(g, id, 'mend')).toMatch(/know you well enough/);
    houseOf(g, id).grudge = 0;
    g.neighbors.find(n => n.id === id)!.disposition = 5;
    expect(serviceProblem(g, id, 'mend')).toMatch(/know you well enough/);
  });
  it('favors owed pay for a service before goods do', () => {
    const g = afterHit(1);
    const id = friend(g, 'widow');
    houseOf(g, id).credit = 200;
    const stock = JSON.stringify(g.stock);
    hire(g, id, 'lesson');
    expect(JSON.stringify(g.stock)).toBe(stock);
    expect(houseOf(g, id).credit).toBeCloseTo(110);
  });
  it('the card lists rumors, shocks and who can be hired, and a day is unused when no neighbors are home', () => {
    const g = afterHit(1);
    friend(g, 'widow');
    const c = cardOf(g)!;
    expect(c.households.some(h => h.can.length)).toBe(true);
    for (const n of g.neighbors) n.status = 'gone';
    expect(cardOf(g)).toBeNull();
    expect(dayIndex(g.clock.t)).toBeGreaterThan(0);
  });
});
