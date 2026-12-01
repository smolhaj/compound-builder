import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { tracksAt } from './disaster';
import { guardDay, guardsOf, wageDay } from './guards';
import { insiderDay } from './insider';
import { yearlyTax, assessed } from './paperwork';
import { openCaptives, recordTaken } from './rescue';
import { buyFreight, buyOut, buyoutProblem, dragBill, freightProblem, freightQuote, hireMerc, mercHireProblem, mercQuote, overheadDay, reassessFactor, wealthDay, wealthOf, DRAG, FREIGHT, MERC } from './lastResort';
import { exportJson, importJson } from './save/migrations';

const broken = (g: GameState, years = 3) => {
  g.disaster.kind = 'grid_down'; g.disaster.hitAt = 0; g.disaster.warnAt = -10; g.disaster.phase = 'survival'; g.disaster.fate = 'never'; g.disaster.back = {};
  g.clock.t = years * 365 + 10;
  g.disaster.tracks = tracksAt(g.disaster, g.clock.t);
  g.stats.okSince = -1;
  return g;
};
const withHouse = (g: GameState) => { g.structures.push({ id: 'h', kind: 'timber_cabin', x: 30, z: 30, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 }); return g; };
const calm = (g: GameState, years = 3) => { g.clock.t = years * 365 + 10; return g; };

describe('weight of wealth', () => {
  it('idle cash above the line pays a capped quarterly carrying cost; nothing in year one or under the line', () => {
    const g = calm(newGame(5, 105, 2027), 3);
    g.money = 150_000; expect(dragBill(g)).toBe(0);
    g.money = 1_250_000; const b = dragBill(g);
    expect(b).toBe(Math.round(1_100_000 * DRAG.rate / 4));
    expect(b).toBeLessThanOrEqual(1_100_000 * DRAG.cap);
    g.clock.t = 100; expect(dragBill(g)).toBe(0);
  });
  it('doubles when the banks fail, except under a standing shell; Cozy pays half', () => {
    const g = broken(newGame(5, 105, 2027));
    g.money = 1_250_000; g.disaster.tracks.banks = 0;
    expect(dragBill(g)).toBe(Math.round(1_100_000 * DRAG.rateCollapse / 4));
    const c = broken(newGame(5, 105, 2027)); c.disaster.difficulty = 'cozy'; c.money = 1_250_000; c.disaster.tracks.banks = 0;
    expect(dragBill(c)).toBe(Math.round(dragBill(g) * DRAG.cozy));
  });
  it('is billed once a quarter by wealthDay, and never pushes cash below the line', () => {
    const g = calm(newGame(5, 105, 2027)); g.money = 400_000;
    const m0 = g.money; wealthDay(g); wealthDay(g);
    expect(m0 - g.money).toBe(dragBill({ ...g, money: m0 } as GameState));
    expect(g.money).toBeGreaterThan(DRAG.from);
    expect(wealthOf(g).dragPaid).toBe(m0 - g.money);
  });
  it('built value raises the tax, up to +50 percent', () => {
    const g = calm(newGame(5, 105, 2027));
    expect(reassessFactor(g)).toBe(1);
    withHouse(g);
    expect(reassessFactor(g)).toBeGreaterThan(1);
    for (let i = 0; i < 400; i++) g.structures.push({ id: `x${i}`, kind: 'timber_cabin', x: i, z: 0, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 });
    expect(reassessFactor(g)).toBe(1.5);
    const a = assessed(g); expect(yearlyTax(g)).toBeGreaterThan(Math.round((a.land + a.built) * 0.0001));
  });
  it('guards past the third cost 12 percent of a wage more; hired guns are not counted', () => {
    const g = broken(withHouse(newGame(5, 105, 2027)));
    g.money = 1_000_000;
    const gs = guardsOf(g);
    gs.staff.push({ id: 'a0', until: undefined, shift: 6 } as never);
    for (let i = 1; i < 3; i++) gs.staff.push({ ...gs.staff[0], id: `a${i}` } as never);
    expect(overheadDay(g)).toBe(0);
    for (let i = 3; i < 5; i++) gs.staff.push({ ...gs.staff[0], id: `a${i}` } as never);
    expect(overheadDay(g)).toBe(Math.round(2 * wageDay(g) * 0.12));
    gs.staff.push({ ...gs.staff[0], id: 'm', until: 1e9 } as never);
    expect(overheadDay(g)).toBe(Math.round(2 * wageDay(g) * 0.12));
  });
});

describe('freight', () => {
  it('is refused while shops work, then arrives after the wait, one at a time, at a punishing price', () => {
    const g = calm(withHouse(newGame(5, 105, 2027)));
    g.disaster.hitAt = 1e9;
    expect(freightProblem(g)).toMatch(/ordinary way/);
    broken(g); g.disaster.tracks.stores = 0; g.disaster.tracks.deliveries = 0; g.money = 100_000;
    const q = freightQuote(g), list = 38 * Math.ceil(g.personState.length * 30 * 2000 / 6000);
    expect(q).toBeGreaterThan(list * 6);
    const canned = g.stock.canned ?? 0, m = g.money;
    expect(buyFreight(g)).toBeNull();
    expect(m - g.money).toBe(q);
    expect(freightProblem(g)).toMatch(/already on the road/);
    wealthDay(g); expect(g.stock.canned ?? 0).toBe(canned);
    g.clock.t += FREIGHT.wait + 1; wealthDay(g);
    expect(g.stock.canned ?? 0).toBeGreaterThan(canned);
    expect(freightProblem(g)).toMatch(/last convoy/);
    g.clock.t += FREIGHT.cooldown; expect(freightProblem(g)).toBeNull();
  });
  it('is capped per game and never overdraws', () => {
    const g = broken(withHouse(newGame(5, 105, 2027))); g.disaster.tracks.stores = 0; g.disaster.tracks.deliveries = 0;
    g.money = 100; expect(freightProblem(g)).toBe('not enough money');
    g.money = 1e6; wealthOf(g).freights = FREIGHT.max; expect(freightProblem(g)).toMatch(/no hauler/);
  });
  it('Cozy pays 20 percent less', () => {
    const a = broken(withHouse(newGame(5, 105, 2027))), b = broken(withHouse(newGame(5, 105, 2027))); b.disaster.difficulty = 'cozy';
    expect(freightQuote(b)).toBeLessThan(freightQuote(a) * 0.85);
  });
});

describe('hired guns', () => {
  it('are for sale only when no agency is sending, prepaid, never quit, leave when the term ends', () => {
    const g = withHouse(calm(newGame(5, 105, 2027))); g.money = 500_000;
    expect(mercHireProblem(g)).toMatch(/agency is still/);
    broken(g); g.disaster.tracks.banks = 0; g.disaster.tracks.law = 0; g.guards.collapseDays = 40;
    const q = mercQuote(g), m = g.money;
    expect(hireMerc(g)).toBeNull();
    expect(m - g.money).toBe(q);
    expect(g.guards.staff).toHaveLength(1);
    const mg = g.guards.staff[0];
    expect(mg.plant).toBeFalsy();
    const after = g.money;
    for (let i = 0; i < 20; i++) { g.clock.t += 1; guardDay(g); insiderDay(g); }
    expect(g.guards.staff).toHaveLength(1);    // permanent collapse, 40 days: an ordinary guard has long gone
    expect(g.money).toBe(after);              // no wage after the prepayment
    g.clock.t = mg.until! + 0.1; guardDay(g);
    expect(g.guards.staff).toHaveLength(0);
    for (let i = 0; i < MERC.max + 1; i++) hireMerc(g);
    expect(g.guards.staff.length).toBeLessThanOrEqual(MERC.max);
  });
});

describe('buy-out', () => {
  const held = () => {
    const g = broken(withHouse(newGame(5, 105, 2027))); g.money = 300_000;
    const kid = g.people.find(p => p.kid) ?? g.people[1];
    const i = g.people.findIndex(p => p.id === kid.id);
    g.personState[i].needs.taken = true;
    const c = recordTaken(g, kid.id, 6, 'hard', 0);
    c.leads.push({ day: Math.floor(g.clock.t), source: 'trader', text: 'x', far: false } as never);
    return { g, c, pid: kid.id };
  };
  it('needs a lead and the money; one try a person; success brings them home, failure costs the money and the deal', () => {
    const { g, c, pid } = held();
    c.leads = []; expect(buyoutProblem(g, pid)).toMatch(/lead/);
    c.leads.push({ day: Math.floor(g.clock.t), source: 'trader', text: 'x', far: false } as never);
    expect(buyoutProblem(g, pid)).toBeNull();
    const m = g.money;
    expect(buyOut(g, pid)).toBeNull();
    expect(m - g.money).toBe(Math.round(45_000 * 1.2));
    expect(buyoutProblem(g, pid)).toMatch(/already tried/);
    const home = c.closed === 'home';
    if (!home) expect(c.deals).toBe(false);
  });
  it('is deterministic and never works on someone no longer held', () => {
    const a = held(), b = held();
    buyOut(a.g, a.pid); buyOut(b.g, b.pid);
    expect(a.c.closed).toBe(b.c.closed);
    const d = held(); d.c.status = 'dead'; buyOut(d.g, d.pid);
    expect(d.c.closed).not.toBe('home'); expect(openCaptives(d.g)).toHaveLength(1);
  });
});

describe('save', () => {
  it('round trips with the wealth state', () => {
    const g = broken(withHouse(newGame(5, 105, 2027))); g.disaster.tracks.stores = 0; g.disaster.tracks.deliveries = 0; g.money = 1e6;
    buyFreight(g);
    const back = importJson(exportJson(g));
    expect(back.wealth?.inbound).toEqual(g.wealth?.inbound);
  });
});
