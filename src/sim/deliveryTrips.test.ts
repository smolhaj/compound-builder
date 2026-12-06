import { describe, expect, it } from 'vitest';
import { newGame, type GameState, type OrderLine } from './state';
import { step } from './engine';
import { deliverOrders, orderCost, placeOrder, prices } from './economy';
import { DELIVERY_FEE, RUN_WEAR, SMALL_USD, TRUCK_TRACK, errandOf, listUsd, makeRun, modeFor, pendingRun, runPlan, takeErrand, tripLine, tripQuote } from './deliveryTrips';
import { planQuickBuy, fundsOf } from './shopQuickBuy';
import { applySpendIt, spendItPlan } from './spendIt';
import { setAutopilot, autopilotDay, shoppingList } from './autopilot';
import { fleetOf } from './vehicles';
import { MATERIALS } from './materials';

const big: OrderLine[] = [{ material: 'lumber', qty: 20 }];       // well over SMALL_USD
const cheap = (Object.values(MATERIALS).find(m => m.price !== null && m.price > 5 && m.price < 60)!).id;
const small: OrderLine[] = [{ material: cheap, qty: 1 }];   // under it
const game = (seed = 11): GameState => { const g = newGame(seed); g.money = 100000; return g; };

describe('delivery trips', () => {
  it('a big order comes by truck with the fee, as it always did', () => {
    const g = game();
    expect(listUsd(big)).toBeGreaterThan(SMALL_USD);
    const q = tripQuote(g, big);
    expect(q.mode).toBe('truck'); expect(q.fee).toBe(DELIVERY_FEE); expect(q.hours).toBe(0);
    const m0 = g.money, id = placeOrder(g, big);
    expect(id).toBeTruthy(); expect(g.money).toBe(m0 - orderCost(big, prices(g)));
    expect(g.orders[0].fetch).toBeUndefined();
  });
  it('a small order is fetched while a truck with fuel runs: no fee, a cheap run', () => {
    const g = game();
    expect(listUsd(small)).toBeLessThan(SMALL_USD);
    const q = tripQuote(g, small);
    expect(q.mode).toBe('fetch'); expect(q.fee).toBe(0); expect(q.foot).toBe(false);
    expect(q.hours).toBeGreaterThan(0.5); expect(q.hours).toBeLessThan(4); expect(q.liters).toBeGreaterThan(0);
    const m0 = g.money; placeOrder(g, small);
    expect(g.money).toBe(m0 - (orderCost(small, prices(g)) - DELIVERY_FEE));
    expect(g.orders[0].fetch).toBe(true);
  });
  it('with no running vehicle a small order still goes by truck (a walk for a hinge is not worth it)', () => {
    const g = game(); for (const v of fleetOf(g)) v.fuel = 0; g.stock.fuel = 0;
    expect(runPlan(g).foot).toBe(true);
    expect(modeFor(g, small)).toBe('truck');
  });
  it('when the county trucks stop, every order is a run, and on foot it costs many hours', () => {
    const g = game(); g.disaster.tracks.deliveries = TRUCK_TRACK - 0.1;
    expect(modeFor(g, big)).toBe('fetch');
    const by = tripQuote(g, big);
    for (const v of fleetOf(g)) v.fuel = 0; g.stock.fuel = 0;
    const foot = tripQuote(g, big);
    expect(foot.foot).toBe(true); expect(foot.hours).toBeGreaterThan(by.hours + 5); expect(foot.liters).toBe(0);
    expect(tripLine(foot)).toMatch(/on foot/); expect(tripLine(by)).toMatch(/in the truck/);
  });
  it('a hired errand (caretaker, steward) is never a family trip', () => {
    const g = game(); g.disaster.tracks.deliveries = 0.3;
    expect(modeFor(g, small, { by: 'hired' })).toBe('truck');
  });
  it('the player can choose to fetch a big order', () => {
    const g = game(); expect(modeFor(g, big, { fetch: true })).toBe('fetch');
  });
  it('orders placed before the run leaves ride the same run and cost only handling', () => {
    const g = game();
    const first = tripQuote(g, small, { fetch: true });
    placeOrder(g, small, { fetch: true });
    const second = tripQuote(g, small, { fetch: true });
    expect(second.joins).toBe(true); expect(second.hours).toBeLessThan(first.hours / 2); expect(second.liters).toBe(0);
    placeOrder(g, small, { fetch: true });
    expect(g.orders[1].dueAt).toBe(g.orders[0].dueAt);
    expect(pendingRun(g)).toBeTruthy();
    // one run for both: one trip's fuel, one tally
    g.clock.t = g.orders[0].dueAt + 0.01;
    const tank = fleetOf(g)[0].fuel; deliverOrders(g);
    const e = errandOf(g);
    expect(e.runs).toBe(1); expect(e.batched).toBe(1); expect(g.orders.every(o => o.status === 'delivered')).toBe(true);
    expect(fleetOf(g)[0].fuel).toBeLessThan(tank);
    expect(e.owed).toBeGreaterThan(0);
  });
  it('the run burns fuel, wears the truck, owes hours and the goods arrive', () => {
    const g = game(); const v = fleetOf(g)[0]; const f0 = v.fuel, c0 = v.condition, h0 = g.stock[cheap];
    placeOrder(g, small, { fetch: true }); g.clock.t = g.orders[0].dueAt;
    deliverOrders(g);
    expect(g.stock[cheap]).toBeGreaterThan(h0);
    expect(v.fuel).toBeLessThan(f0); expect(v.condition).toBeLessThanOrEqual(c0 - RUN_WEAR + 1e-9);
    expect(errandOf(g).owed).toBeCloseTo(errandOf(g).hours);
  });
  it('is deterministic: the same seed and the same order make the same run', () => {
    const a = game(5), b = game(5);
    for (const g of [a, b]) { g.disaster.tracks.deliveries = 0.4; placeOrder(g, big); g.clock.t = g.orders[0].dueAt; deliverOrders(g); }
    expect(errandOf(a)).toEqual(errandOf(b)); expect(a.log.slice(-3)).toEqual(b.log.slice(-3));
  });
  it('the road can cost a day: breakdowns add hours through the fleet machinery', () => {
    let lost = 0;
    for (let seed = 1; seed < 60; seed++) {
      const g = game(seed); g.site.miles = 60; for (const v of fleetOf(g)) { v.condition = 0.2; }
      makeRun(g, [{ id: 'o1', lines: big, cost: 0, placedAt: 0, dueAt: 0, status: 'ordered', fetch: true }]); lost += errandOf(g).lost;
    }
    expect(lost).toBeGreaterThan(0);
  });
  it('owed hours come off the family work as it is done', () => {
    const g = game(); errandOf(g).owed = 6;
    expect(takeErrand(g, 4)).toBe(4); expect(takeErrand(g, 4)).toBe(2); expect(takeErrand(g, 4)).toBe(0);
    const h = game(); expect(takeErrand(h, 5)).toBe(0);   // nothing owed, nothing taken (and no state made)
    expect(h.errand).toBeUndefined();
  });
  it('the engine works the debt off over the days that follow', () => {
    let g = game(); errandOf(g).owed = 12;
    g = step(g, 3);
    expect(g.errand!.owed).toBeLessThan(12);
  });
  it('fetched orders play through a whole week without losing the goods', () => {
    let g = game(); g.disaster.tracks.deliveries = 0.3;   // (the service would be set by the clock; pinned here)
    placeOrder(g, big); const lumber = g.stock.lumber;
    g = step(g, 4);
    expect(g.stock.lumber).toBeGreaterThanOrEqual(lumber);
  });

  describe('the flows that order for the family still work and count the trip sensibly', () => {
    it('quick-buy plans are priced in dollars only; the trip is a separate quote and the plan is not bought twice', () => {
      const g = game(); const opts = { ids: ['water_jugs', 'meds', 'hygiene'] as never[], foodDays: 0 };
      const plan = planQuickBuy(g, {}, {}, opts);
      expect(plan.addedCost).toBeGreaterThan(0);
      const lines = Object.entries(plan.add).map(([material, qty]) => ({ material: material as never, qty: qty as number }));
      expect(lines.length).toBeGreaterThan(0);
      expect(plan.addedCost).toBeCloseTo(orderCost(lines, prices(g)), 0);   // the planner's price is orderCost, no trip dollars hidden in it
      const q = tripQuote(g, lines);
      expect(q.mode === 'truck' ? q.hours : q.fee).toBe(0);
      expect(placeOrder(g, lines)).toBeTruthy();
      const again = planQuickBuy(g, {}, {}, opts);
      expect(Object.keys(again.add).length).toBe(0);   // what is on order counts: pressing again buys no single twice
      expect(fundsOf(g)).toBeGreaterThan(0);
    });
    it('Spend it now is one order, so one truck delivery with one fee; applying it twice buys nothing new', () => {
      let g = newGame(7, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down', dayJobs: true, grid: true });
      g.money = 400000;
      for (let i = 0; i < 700 && g.disaster.phase !== 'warning'; i++) g = step(g, 1);
      g.money = 400000;
      const p = spendItPlan(g)!;
      expect(p.lines.length).toBeGreaterThan(0);
      expect(modeFor(g, p.lines)).toBe('truck');
      const n0 = g.orders.length;
      expect(applySpendIt(g)).toBeNull();
      expect(g.orders.length).toBe(n0 + 1); expect(g.orders[n0].fetch).toBeUndefined();
      expect(errandOf(g).runs).toBe(0);
      const again = spendItPlan(g);
      expect(again === null || again.lines.length === 0).toBe(true);
    });
    it('the caretaker shops without a family trip even when the trucks are thin', () => {
      const g = game(); setAutopilot(g, 'caretaker'); g.disaster.tracks.deliveries = 0.4; g.disaster.tracks.banks = 1;
      g.autopilot!.lastShop = -999;
      const n0 = g.orders.length; autopilotDay(g);
      expect(shoppingList(g).length + (g.orders.length - n0)).toBeGreaterThan(0);
      expect(g.orders.length).toBeGreaterThan(n0);
      expect(g.orders.slice(n0).every(o => !o.fetch)).toBe(true); expect(errandOf(g).runs).toBe(0);
    });
    it('the same order by hand when the trucks are thin is a run the family makes', () => {
      const g = game(); g.disaster.tracks.deliveries = 0.4;
      const n0 = g.orders.length; placeOrder(g, big);
      expect(g.orders[n0].fetch).toBe(true);
    });
  });
});
