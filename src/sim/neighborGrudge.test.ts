import { describe, expect, it, vi } from 'vitest';
import { newGame, dayIndex, type GameState } from './state';
import { houseOf, ledgerDay, ledgerOf, recordFavor } from './neighborLedger';
import { grudgeCrewHands, grudgeDay, grudgeLine, headOf, isHostile, parley, parleyProblem, stageOf, successionDay, GRUDGE_DAYS, WARN_DAYS, DEMAND_DAYS, THEFT_MAX } from './neighborGrudge';
import { reliefHouses } from './neighborRelief';
import { repay, swapProblem } from './neighborTrade';
import * as shelter from './domeShelter';

function afterHit(seed = 1): GameState {
  const g = newGame(seed, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down' });
  g.clock.t = g.disaster.hitAt + 20;
  g.disaster.tracks = { ...g.disaster.tracks, law: 0, stores: 0, deliveries: 0, banks: 0, fuel: 0, medical: 0 };
  g.stock.canned = 60; g.stock.fuel = 10; g.stock.staples = 10; g.stock.firewood = 10;
  return g;
}
const home = (g: GameState) => g.neighbors.find(n => n.status === 'home')!;
/** The family owes `n` a big old debt. */
function indebted(g: GameState, usd = 400, aged = GRUDGE_DAYS + 5) {
  const n = home(g);
  n.disposition = 40;
  recordFavor(g, n.id, -usd);
  houseOf(g, n.id).since = dayIndex(g.clock.t) - aged;
  return n;
}
const step = (g: GameState, days: number, detect = () => 0) => { const out: string[] = []; for (let i = 0; i < days; i++) { g.clock.t += 1; out.push(...grudgeDay(g, detect)); } return out; };

describe('staged escalation', () => {
  it('a small or recent debt never starts a grudge', () => {
    const g = afterHit();
    const n = indebted(g, 100); step(g, 5);
    expect(stageOf(g, n.id)).toBe('cool');
    const g2 = afterHit(2); const m = indebted(g2, 400, 30); step(g2, 5);
    expect(stageOf(g2, m.id)).toBe('cool');
  });
  it('goes cool, grudge (a warning), demand, hostile, never skipping a stage and always with warning time', () => {
    const g = afterHit();
    const n = indebted(g);
    const lines = step(g, 1);
    expect(stageOf(g, n.id)).toBe('grudge');
    expect(lines.join(' ')).toMatch(/settle it|talk to them/i);
    expect(isHostile(g, n.id)).toBe(false);
    step(g, WARN_DAYS - 1); expect(stageOf(g, n.id)).toBe('grudge');
    step(g, 1); expect(stageOf(g, n.id)).toBe('demand');
    step(g, DEMAND_DAYS - 2); expect(stageOf(g, n.id)).toBe('demand');
    expect(n.disposition).toBeGreaterThan(0);
    step(g, 2); expect(stageOf(g, n.id)).toBe('hostile');
    expect(n.disposition).toBeLessThan(0);
  });
  it('the line reads for each stage', () => {
    const g = afterHit(); const n = indebted(g);
    step(g, 1); expect(grudgeLine(g, n.id)).toMatch(/festers/);
    step(g, WARN_DAYS); expect(grudgeLine(g, n.id)).toMatch(/by [A-Z][a-z]{2} \d+/);
    step(g, DEMAND_DAYS); expect(grudgeLine(g, n.id)).toMatch(/grudge/);
  });
  it('does nothing before the hit', () => {
    const g = newGame(1); const n = home(g);
    recordFavor(g, n.id, -500); houseOf(g, n.id).since = -500;
    expect(grudgeDay(g)).toEqual([]);
  });
  it('is deterministic: the same seed gives the same thefts', () => {
    const run = () => { const g = afterHit(3); indebted(g, 600); const lines = step(g, 120); return [lines, g.stock.canned, g.stock.fuel, ledgerOf(g).thefts ?? 0]; };
    expect(run()).toEqual(run());
  });
});

describe('ways out', () => {
  it('repaying the debt below the line ends the grudge at any stage before hostility', () => {
    const g = afterHit(); const n = indebted(g, 300);
    step(g, 1 + WARN_DAYS); expect(stageOf(g, n.id)).toBe('demand');
    repay(g, n.id); repay(g, n.id);
    step(g, 1);
    expect(stageOf(g, n.id)).toBe('cool');
    step(g, DEMAND_DAYS + 5);
    expect(isHostile(g, n.id)).toBe(false);
  });
  it('a hostile household makes peace when most of the debt is paid', () => {
    const g = afterHit(); const n = indebted(g, 500);
    step(g, 1 + WARN_DAYS + DEMAND_DAYS); expect(isHostile(g, n.id)).toBe(true);
    recordFavor(g, n.id, 420);
    const lines = step(g, 1);
    expect(isHostile(g, n.id)).toBe(false);
    expect(n.disposition).toBeGreaterThanOrEqual(0);
    expect(lines.join(' ')).toMatch(/square/);
  });
  it('a won parley trims the debt and pauses the grudge; it is limited to once a week', () => {
    let won = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const g = afterHit(seed); const n = indebted(g);
      step(g, 1 + WARN_DAYS + DEMAND_DAYS); // hostile
      expect(parleyProblem(g, n.id)).toBeNull();
      const msg = parley(g, n.id);
      expect(parleyProblem(g, n.id)).toMatch(/short while/);
      if (/heard you out/.test(msg)) { won++; expect(stageOf(g, n.id)).toBe('cool'); expect(isHostile(g, n.id)).toBe(false); }
      else expect(isHostile(g, n.id)).toBe(true);
    }
    expect(won).toBeGreaterThan(0); expect(won).toBeLessThan(12);
  });
  it('a good negotiator talks it down more often', () => {
    const rate = (skill: number) => { let w = 0; for (let seed = 1; seed <= 40; seed++) { const g = afterHit(seed); g.people.forEach(p => { p.skills.negotiator = skill; }); const n = indebted(g); step(g, 1); if (/heard you out/.test(parley(g, n.id))) w++; } return w; };
    expect(rate(8)).toBeGreaterThan(rate(0));
  });
});

describe('hostile households', () => {
  it('stop sending relief and refuse swaps', () => {
    const g = afterHit(); const n = indebted(g);
    n.km = 3; n.disposition = 70;
    expect(reliefHouses(g).some(x => x.id === n.id)).toBe(true);
    step(g, 1 + WARN_DAYS + DEMAND_DAYS);
    expect(reliefHouses(g).some(x => x.id === n.id)).toBe(false);
    expect(swapProblem(g, n.id)).toMatch(/won't deal/);
  });
  it('steal small amounts, taken out of the debt, and the watch can see them off', () => {
    const g = afterHit(); const n = indebted(g, 600);
    step(g, 1 + WARN_DAYS + DEMAND_DAYS);
    const before = { c: g.stock.canned, debt: -houseOf(g, n.id).credit };
    const lines = step(g, 200, () => 0);
    const thefts = ledgerOf(g).thefts ?? 0;
    expect(thefts).toBeGreaterThan(0);
    expect(lines.some(l => /took/.test(l))).toBe(true);
    expect(-houseOf(g, n.id).credit).toBeLessThan(before.debt);
    expect(thefts * THEFT_MAX).toBeGreaterThan(0);
    const g2 = afterHit(); const m = indebted(g2, 600);
    step(g2, 1 + WARN_DAYS + DEMAND_DAYS);
    const seen = step(g2, 200, () => 100);
    expect(seen.some(l => /turned somebody off/.test(l))).toBe(true);
    expect(m.id).toBeTruthy();
  });
  it('may ride with a raid, at most once a month each', () => {
    let any = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const g = afterHit(seed); indebted(g, 600);
      step(g, 1 + WARN_DAYS + DEMAND_DAYS);
      const day = dayIndex(g.clock.t);
      const h = grudgeCrewHands(g, day + 3);
      if (h) { any++; expect(h.hands).toBeGreaterThan(0); expect(grudgeCrewHands(g, day + 4)).toBeNull(); }
    }
    expect(any).toBeGreaterThan(0);
    const g = afterHit(); indebted(g); expect(grudgeCrewHands(g, 5)).toBeNull();
  });
});

describe('dome rule', () => {
  it('nothing is stolen while the dome shelters the place, and the household still turns hostile', () => {
    const g = afterHit(); const n = indebted(g, 600);
    step(g, 1 + WARN_DAYS + DEMAND_DAYS);
    expect(isHostile(g, n.id)).toBe(true);
    vi.spyOn(shelter, 'domeImmune').mockReturnValue(true);
    const canned = g.stock.canned;
    const lines = step(g, 300);
    vi.restoreAllMocks();
    expect(lines.some(l => /took|turned somebody/.test(l))).toBe(false);
    expect(g.stock.canned).toBe(canned);
    expect(ledgerOf(g).thefts ?? 0).toBe(0);
  });
});

describe('succession', () => {
  it('halves every favor and debt when the head of the family dies, once', () => {
    const g = afterHit(); const n = home(g);
    recordFavor(g, n.id, -400);
    const other = g.neighbors.filter(x => x.status === 'home')[1];
    if (other) recordFavor(g, other.id, 200);
    expect(successionDay(g)).toEqual([]);
    const head = headOf(g)!;
    const i = g.people.findIndex(p => p.id === head);
    g.personState[i].needs.died = g.clock.t;
    const lines = successionDay(g);
    expect(lines.join(' ')).toMatch(/cut in half/);
    expect(houseOf(g, n.id).credit).toBeCloseTo(-200, 0);
    if (other) expect(houseOf(g, other.id).credit).toBeCloseTo(100, 0);
    expect(successionDay(g)).toEqual([]);
    expect(houseOf(g, n.id).credit).toBeCloseTo(-200, 0);
  });
  it('a hostile household eases to a demand with fresh warning time, and ends if the halved debt is under the line', () => {
    const g = afterHit(); const n = indebted(g, 400);
    step(g, 1 + WARN_DAYS + DEMAND_DAYS); expect(isHostile(g, n.id)).toBe(true);
    successionDay(g);
    const i = g.people.findIndex(p => p.id === headOf(g));
    g.personState[i].needs.died = g.clock.t;
    successionDay(g);
    expect(stageOf(g, n.id)).toBe('demand');
    expect(n.disposition).toBeGreaterThanOrEqual(0);
    step(g, DEMAND_DAYS - 2); expect(isHostile(g, n.id)).toBe(false);
    const g2 = afterHit(); const m = indebted(g2, 300);
    step(g2, 1 + WARN_DAYS + DEMAND_DAYS);
    successionDay(g2); g2.personState[g2.people.findIndex(p => p.id === headOf(g2))].needs.died = g2.clock.t; successionDay(g2);
    step(g2, 1);
    expect(stageOf(g2, m.id)).toBe('cool');
  });
  it('plain ledger fade still runs alongside', () => {
    const g = afterHit(); const n = home(g); recordFavor(g, n.id, -300);
    ledgerDay(g); expect(houseOf(g, n.id).credit).toBeGreaterThan(-300);
  });
});

describe('parley pause', () => {
  it('a won parley takes a quarter off and keeps the cycle from restarting for months', () => {
    let tried = 0;
    for (let seed = 1; seed <= 30 && tried < 1; seed++) {
      const g = afterHit(seed); g.people.forEach(p => { p.skills.negotiator = 10; }); const n = indebted(g, 600);
      step(g, 1 + WARN_DAYS);
      const before = -houseOf(g, n.id).credit;
      if (!/heard you out/.test(parley(g, n.id))) continue;
      tried++;
      expect(-houseOf(g, n.id).credit).toBeLessThan(before * 0.8);
      const lines = step(g, 100);
      expect(stageOf(g, n.id)).toBe('cool');
      expect(lines.join(' ')).not.toMatch(/started to say what you owe/);
    }
    expect(tried).toBe(1);
  });
});
