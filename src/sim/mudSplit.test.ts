import { describe, expect, it } from 'vitest';
import { newGame, type GameState, type OrderLine } from './state';
import { deliverOrders, LEAD_TIME_DAYS, mudSplit, onOrder, orderCost, placeOrder, prices } from './economy';
import { diffAction } from './feedbackDiff';
import { foodDaysAhead } from './foodAhead';
import { step } from './engine';
import { etaFor } from './homeEta';
import { planStructure } from './construction';
import { BLUEPRINTS } from './blueprints';

/** The Mountain West in the first week of May (its last frost is about May 20): mud season holds heavy loads for about a month. */
const thaw = (doy = 125): GameState => { const g = newGame(1, doy, 2027); g.money = 100_000; g.site.improvements.drive = true; return g; };
const MIXED: OrderLine[] = [{ material: 'concrete', qty: 4 }, { material: 'staples', qty: 6 }, { material: 'meds', qty: 2 }, { material: 'tank', qty: 1 }, { material: 'hardware', qty: 3 }];

describe('mud season splits an order (coordinator default, polish 152)', () => {
  it('the light goods keep the usual schedule, the heavy ones wait, and the bill is charged once with one delivery fee', () => {
    const g = thaw(), was = g.money, bill = orderCost(MIXED, prices(g));
    expect(placeOrder(g, MIXED)).not.toBeNull();
    expect(was - g.money).toBe(bill);
    expect(g.orders).toHaveLength(2);
    const [light, heavy] = g.orders;
    expect(light.lines.map(l => l.material)).toEqual(['staples', 'meds', 'hardware']);
    expect(heavy.lines.map(l => l.material)).toEqual(['concrete', 'tank']);
    expect(light.cost + heavy.cost).toBe(bill);
    expect(heavy.cost).toBeGreaterThan(0);
    expect(light.id).not.toBe(heavy.id);
    expect(light.dueAt - g.clock.t).toBeLessThanOrEqual(LEAD_TIME_DAYS + Math.floor(g.site.miles / 15) + 1);
    expect(heavy.dueAt - light.dueAt).toBeGreaterThan(20);
    expect(foodDaysAhead(g)).toBeGreaterThan(foodDaysAhead(thaw()));
  });

  it('every item arrives exactly once', () => {
    const g = thaw(), was = { ...g.stock };
    placeOrder(g, MIXED);
    for (const l of MIXED) expect(onOrder(g)[l.material]).toBe(l.qty);
    g.clock.t = g.orders[0].dueAt;
    deliverOrders(g); deliverOrders(g);
    expect(g.stock.staples).toBe(was.staples + 6);
    expect(g.stock.concrete).toBe(was.concrete);
    expect(onOrder(g).staples).toBeUndefined();
    expect(onOrder(g).concrete).toBe(4);
    g.clock.t = g.orders[1].dueAt;
    deliverOrders(g); deliverOrders(g);
    for (const l of MIXED) expect(g.stock[l.material]).toBe(was[l.material] + l.qty);
  });

  it('the toast and the log say which part waits and until when', () => {
    const a = thaw(), b = structuredClone(a);
    placeOrder(b, MIXED);
    const evs = diffAction(a, b);
    expect(evs).toHaveLength(1);
    expect(evs[0].cost).toBe(a.money - b.money);
    const logged = b.log.map(l => l.text).find(t => t.startsWith('Ordered')) ?? '';
    for (const t of [evs[0].note ?? '', logged]) expect(t).toMatch(/The heavy goods \(.*concrete.*\) wait until about (May|June) \d+ \(mud season: .*\); the rest comes in about \d days?\./);
  });

  it('an order of one kind, a summer order and a fetched order are not split', () => {
    const g = thaw(), s = thaw(200);
    expect(mudSplit(g, MIXED.slice(0, 1))).toBeNull();
    expect(mudSplit(g, MIXED.slice(1, 3))).toBeNull();
    placeOrder(g, [MIXED[0]]);
    expect(g.orders).toHaveLength(1);
    placeOrder(s, MIXED);
    expect(s.orders).toHaveLength(1);
  });

  it('a house that needs none of the heavy goods is not said to wait for them (review 161)', () => {
    /** A cottage at the first stage that wants `m`, with none of it on the shelf, and `lines` just ordered. */
    const at = (m: 'lumber' | 'concrete', lines: OrderLine[]) => {
      const g = thaw(); g.structures = []; g.orders = []; g.stock.lumber = 0; g.stock.concrete = 0;
      const h = g.site.home, st = planStructure(g, 'cottage', (h.x0 + h.x1) / 2, (h.z0 + h.z1) / 2, 0); delete (st as { permit?: string }).permit;
      st.stage = BLUEPRINTS.cottage.stages.findIndex(q => (q.materials[m] ?? 0) > 0); st.supplied = false;
      expect(placeOrder(g, lines)).not.toBeNull();
      return etaFor(g, st)!;
    };
    const lumber: OrderLine = { material: 'lumber', qty: 60 }, plain = at('lumber', [lumber]), both = at('lumber', [lumber, { material: 'tank', qty: 1 }]);
    expect(plain.deliveryDays).toBeGreaterThan(0);
    expect(both.deliveryDays).toBe(plain.deliveryDays); expect(both.days).toBe(plain.days);
    expect(at('concrete', [lumber, { material: 'concrete', qty: 20 }]).deliveryDays).toBeGreaterThan(20);   // (the concrete it does need is waited for)
  });

  it('on the live clock the staples are home within a week and the concrete is still on order', () => {
    let g = thaw();
    placeOrder(g, MIXED);
    const [light, heavy] = g.orders.map(o => o.id);
    g = step(g, 7);
    expect(g.orders.find(o => o.id === light)?.status ?? 'delivered').toBe('delivered');
    expect(g.orders.find(o => o.id === heavy)?.status).toBe('ordered');
  });
});
