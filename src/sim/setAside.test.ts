/** Goods ordered for a stalled project are that project's until it takes them (sim/setAside.ts; words175: the rain cistern asked for the same cubic yard of concrete for two years). */
import { describe, expect, it } from 'vitest';
import { newGame, type GameState, type Structure } from './state';
import { addWork, blockedReason, blueprintOf, planStructure } from './construction';
import { BLUEPRINTS } from './blueprints';
import { emptyStock } from './materials';
import { placeOrder } from './economy';
import { groupKeys, groupStuckRows, missLines, noteStalls, stuckProject, stuckRows, waiters, GENTLE_DAYS, STALL_DAYS } from './stalls';
import { claims, freeStock } from './setAside';

const fresh = (): GameState => { const g = newGame(3); g.structures = []; g.perimeter = []; g.hardenJobs = []; g.utilities.fittings = []; g.stock = emptyStock(); g.orders = []; g.money = 400_000; return g; };
/** A cistern on its footing, which wants a cubic yard of concrete. */
const cistern = (g: GameState, x = 0): Structure => { const st = planStructure(g, 'cistern', x, 0, 0); delete st.permit; delete (st as { grade?: unknown }).grade; st.stage = 1; return st; };
const wait = (g: GameState, days: number): void => { noteStalls(g); g.clock.t += days; noteStalls(g); };
/** Everything on the way arrives. */
const land = (g: GameState): void => { for (const o of g.orders) if (o.status === 'ordered') { for (const l of o.lines) g.stock[l.material] += l.qty; o.status = 'delivered' as never; } g.orders = g.orders.filter(o => o.status === 'ordered'); };
const missing = (g: GameState, st: Structure) => waiters(g).find(w => w.at === st.id)?.miss ?? {};

describe('goods bought for a stalled project', () => {
  it('end its stall: another project cannot spend them first', () => {
    const g = fresh(), rain = cistern(g);
    wait(g, GENTLE_DAYS + 20);
    const row = stuckProject(g)!;
    expect(row.at).toBe(rain.id);
    expect(placeOrder(g, row.lines)).not.toBeNull();
    expect(stuckProject(g)).toBeNull();
    const oven = cistern(g, 8);   // a newer project that wants the same good, and that somebody is at work on
    land(g);
    expect(addWork(g, oven, 4)).toBe(0);
    expect(blockedReason(g, oven)).toMatch(/^Waiting for 1 cubic yard of concrete.*bought for the other rain cistern, 160 ft west of this one/);
    expect(blockedReason(g, rain)).toBeNull();
    expect(addWork(g, rain, 4)).toBe(4);
    expect(rain.supplied).toBe(true);
    expect(g.stalls?.['s:' + rain.id]).toBeUndefined();   // the wait is over: the next stage starts its own count
  });
  it('a load that comes in two parts is kept together, and the wait does not end by itself after two days', () => {
    const g = fresh(), rain = cistern(g); rain.stage = 3;   // gutters: a coil of pipe and a kit of hardware
    wait(g, 10);
    expect(placeOrder(g, stuckProject(g)!.lines)).not.toBeNull();
    g.orders = [];
    g.stock.pipe = 1; g.orders.push({ id: 'late', lines: [{ material: 'hardware', qty: 1 }], cost: 0, placedAt: 0, dueAt: 99, status: 'ordered' });
    const other = cistern(g, 8); other.stage = 3;
    expect(freeStock(g, 's:' + other.id).pipe).toBe(0);
    land(g);
    for (let d = 0; d < 6; d++) { g.clock.t += 1; noteStalls(g); }   // nobody has had time for the cistern yet
    expect(missing(g, rain)).toEqual({});
    expect(addWork(g, other, 4)).toBe(0);
    expect(addWork(g, rain, 4)).toBe(4);
  });
  it('the other project asks for its own, and one more order ends that wait too', () => {
    const g = fresh(), a = cistern(g), b = cistern(g, 8);
    wait(g, GENTLE_DAYS + 20);
    const rows = stuckRows(g);
    expect(rows).toHaveLength(2);
    placeOrder(g, rows[1].lines!, { for: [rows[1].key] });   // the row the player pressed, not the first one that wants the same good
    expect(claims(g).map(c => c.key)).toEqual([rows[1].key]);
    expect(stuckProject(g)!.key).toBe(rows[0].key);
    placeOrder(g, stuckProject(g)!.lines);
    expect(stuckProject(g)).toBeNull();
    land(g);
    expect(addWork(g, a, 4)).toBe(4); expect(addWork(g, b, 4)).toBe(4);
  });
  it('one order for a group of projects covers them all, though each alone wants less than the shelf holds', () => {
    const g = fresh(), all = [0, 8, 16].map(x => { const st = planStructure(g, 'timber_cabin', x, 0, 0); delete st.permit; st.stage = 1; return st; }), each = BLUEPRINTS.timber_cabin.stages[1].materials.fieldstone!; g.stock.fieldstone = each - 1;
    wait(g, GENTLE_DAYS + 20);
    const group = groupStuckRows(g, stuckRows(g))[0];
    expect(group.count).toBe(3);
    expect(group.lines).toEqual([{ material: 'fieldstone', qty: 2 * each + 1 }]);
    placeOrder(g, group.lines!, { for: groupKeys(group, stuckRows(g)) });
    expect(claims(g)).toHaveLength(3);
    land(g);
    for (const st of all) expect(addWork(g, st, 4)).toBe(4);
  });
  it('lets go when the goods were lost or the project is gone', () => {
    const g = fresh(), rain = cistern(g), b = cistern(g, 8);
    wait(g, 10);
    placeOrder(g, stuckRows(g)[0].lines!);
    g.orders = [];   // the truck never came
    expect(claims(g)).toEqual([]);
    g.stock.concrete = 1;
    placeOrder(g, [{ material: 'pipe', qty: 1 }]);
    expect(claims(g).map(c => c.key)).toEqual(['s:' + rain.id]);
    g.structures = g.structures.filter(x => x !== rain);
    expect(claims(g)).toEqual([]);
    expect(addWork(g, b, 4)).toBe(4);
  });
  it('a home that lost its roof comes before every claim, and a patch for a roof that is gone holds nothing', () => {
    const g = fresh(), house = planStructure(g, 'farmhouse', 0, 0, 0), roof = BLUEPRINTS.farmhouse.stages.findIndex(x => x.id === 'roof'), bill = blueprintOf(house).stages[roof].materials;
    delete house.permit; house.stage = BLUEPRINTS.farmhouse.stages.length; house.finishedAt = 0; house.supplied = false;
    house.fixes = [{ part: 'roof', cond: 'poor', done: 0, hours: 160, supplied: false }];
    wait(g, 100);
    placeOrder(g, stuckRows(g)[0].lines!, { for: [stuckRows(g)[0].key] });
    expect(claims(g).map(c => c.key)).toEqual([`f:${house.id}:roof`]);
    house.finishedAt = null; house.stage = roof; house.roofLost = true;   // the snow takes the roof the patch was bought for
    expect(claims(g)).toEqual([]);
    const shed = cistern(g, 9); noteStalls(g); g.clock.t += 10; noteStalls(g);
    g.stock.concrete = 0; for (const [k, n] of Object.entries(bill)) g.stock[k as 'lumber'] += n as number;
    placeOrder(g, missLines(g, waiters(g).find(w => w.at === shed.id)!.miss), { for: ['s:' + shed.id] });
    expect(addWork(g, house, 4)).toBe(4);
  });
  it('an order for a project staked this morning is not carried off by an older one', () => {
    const g = fresh(), cabin = (x: number) => { const st = planStructure(g, 'timber_cabin', x, 0, 0); delete st.permit; st.stage = 1; return st; }, old = cabin(0);
    wait(g, 60);
    const young = cabin(12);
    placeOrder(g, [{ material: 'fieldstone', qty: BLUEPRINTS.timber_cabin.stages[1].materials.fieldstone! }], { for: ['s:' + young.id] });
    expect(claims(g).map(c => c.key)).toEqual(['s:' + young.id]);
    expect(missing(g, old)).not.toEqual({});
  });
  it('property: whatever is waiting, the order on the card ends the wait it names', () => {
    const kinds = ['cistern', 'shed', 'barn', 'septic', 'root_cellar', 'well_hand', 'watchtower_wood', 'timber_cabin'].filter(k => BLUEPRINTS[k]);
    for (let seed = 1; seed <= 120; seed++) {
      let z = seed; const r = () => { z = (z * 1664525 + 1013904223) >>> 0; return z / 2 ** 32; };
      const g = fresh(); g.money = 5_000_000;
      const sts = Array.from({ length: 5 }, (_, i) => { const st = planStructure(g, kinds[Math.floor(r() * kinds.length)], i * 9, 0, 0); delete st.permit; st.stage = Math.floor(r() * BLUEPRINTS[st.kind].stages.length); return st; });
      for (const k of ['lumber', 'concrete', 'hardware', 'roofing'] as const) g.stock[k] = Math.floor(r() * 4);
      wait(g, STALL_DAYS + 1 + r() * 80);
      for (let i = 0; i < 8; i++) {
        const row = stuckProject(g);
        if (!row) break;
        expect(placeOrder(g, row.lines), `seed ${seed}`).not.toBeNull();
        land(g);
        // everyone else tries to get at the goods first
        for (const st of [...sts].reverse()) if (st.id !== row.at) addWork(g, st, 0.01);
        const st = sts.find(x => x.id === row.at)!, buyable = Object.keys(missing(g, st)).filter(k => k !== 'logs');
        expect(buyable, `seed ${seed}: ${row.label} was sent ${JSON.stringify(row.lines)}`).toEqual([]);
      }
      expect(stuckProject(g)).toBeNull();
    }
  });
});
