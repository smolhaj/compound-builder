import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { planStructure } from './construction';
import { planRun, type Pt } from './perimeter';
import { hookupTone, powerOnPlace, backupPower, fitRows, hookupsFor, needsHookup, storageTip } from './hookups';
import { defenseReport } from './defenseReport';
import { addFitWork, orderFit } from './utilities';
import { placeOrder } from './economy';

const fresh = () => { const g = newGame(11); g.structures = []; g.perimeter = []; g.utilities.grid = false; if (g.site.improvements) g.site.improvements.power = false; return g; };
const built = (g: GameState, kind: string, x: number, z: number) => { const st = planStructure(g, kind, x, z, 0); st.stage = 99; st.finishedAt = 0; return st; };
const line = (g: GameState, kind: 'power_cable' | 'water_pipe', a: Pt, b: Pt) => { const r = planRun(g, kind, [a, b], []); r.done = r.hours; r.finishedAt = 0; r.supplied = true; return r; };

describe('finished is not working (sim/hookups.ts)', () => {
  it('a finished house on a place with no power says what is missing: a source, not a cable', () => {
    const g = fresh();
    const h = built(g, 'cottage', 10, 10);
    const hk = hookupsFor(g, h);
    const wire = hk.find(x => x.kind === 'wire')!;
    expect(wire.state).toBe('missing');
    expect(wire.text).toMatch(/No power/);
    expect(wire.todo).toMatch(/Build a solar array/);
    expect(wire.tool).toBeNull();
    expect(wire.stake).toBe('solar_array');
    const plumb = hk.find(x => x.kind === 'plumb')!;
    expect(plumb.state).toBe('missing');
    expect(plumb.todo).toMatch(/drill a well or build a water tower/);   // no pressure source anywhere
    expect(needsHookup(g).map(x => x.kind)).toEqual(expect.arrayContaining(['wire', 'plumb']));
  });

  it('a cable is asked for only when the source stands out of reach; within it, midnight does the wiring and nothing is asked', () => {
    const g = fresh();
    const h = built(g, 'cottage', 10, 10); planStructure(g, 'solar_array', 60, 10, 0);
    expect(hookupsFor(g, h).find(x => x.kind === 'wire')!.state).toBe('underway');   // staked: on its way
    expect(needsHookup(g).some(x => x.kind === 'wire')).toBe(false);
    const sol = g.structures.find(x => x.kind === 'solar_array')!; sol.stage = 99; sol.finishedAt = 0;
    const far = hookupsFor(g, h).find(x => x.kind === 'wire')!;
    expect(far.tool).toBe('fence:power_cable');
    expect(far.todo).toMatch(/more than about 230 ft from the power/);
    sol.x = 14;
    expect(hookupsFor(g, h).find(x => x.kind === 'wire')!.state).toBe('ready');
    expect(needsHookup(g).some(x => x.kind === 'wire' || x.kind === 'power_link')).toBe(false);
  });

  it('unsafe old wiring asks for the parts, never a cable, and goes quiet once they are on order or on the shelf', () => {
    const g = fresh(); g.utilities.grid = true; g.money = 50_000;
    const h = built(g, 'cottage', 10, 10); h.fixes = [{ part: 'wiring', cond: 'poor', hours: 10, done: 0, supplied: false }];
    g.stock.cable = 0;
    const n = needsHookup(g).find(x => x.kind === 'wire')!;
    expect(n.tool).toBeNull();
    expect(n.order?.map(l => l.material)).toContain('cable');
    expect(placeOrder(g, n.order!)).not.toBeNull();
    expect(needsHookup(g).some(x => x.kind === 'wire')).toBe(false);
    expect(hookupsFor(g, h).find(x => x.kind === 'wire')!.text).toMatch(/on order/);
  });

  it('with a cable from the solar array the house needs wiring: one click, then it works', () => {
    const g = fresh();
    const h = built(g, 'cottage', 10, 10), sol = built(g, 'solar_array', 14, 10);
    line(g, 'power_cable', [sol.x, sol.z], [h.x, h.z]);
    const wire = hookupsFor(g, h).find(x => x.kind === 'wire')!;
    expect(wire.state).toBe('ready');
    expect(wire.text).toBe('Needs wiring');
    const f = orderFit(g, h.id, 'wire');
    expect(hookupsFor(g, h).find(x => x.kind === 'wire')!.state).toBe('underway');
    g.stock.cable += 3; g.stock.hardware += 1;
    addFitWork(g, f, 100, 5);
    expect(hookupsFor(g, h).find(x => x.kind === 'wire')!.state).toBe('done');
  });

  it('a solar array and a battery that share no cable are both flagged, and the Defense tab says there is no backup', () => {
    const g = fresh();
    const sol = built(g, 'solar_array', 14, 10), bat = built(g, 'battery_shed', 30, 30);
    expect(hookupsFor(g, bat).find(x => x.kind === 'power_link')!.state).toBe('missing');
    expect(hookupsFor(g, sol).find(x => x.kind === 'power_link')!.todo).toMatch(/Draw a power cable/);
    expect(backupPower(g).ok).toBe(false);
    expect(backupPower(g).detail).toMatch(/not on a cable/);
    expect(defenseReport(g).catastrophes.find(c => c.id === 'power')!.ok).toBe(false);
    line(g, 'power_cable', [sol.x, sol.z], [bat.x, bat.z]);
    expect(hookupsFor(g, bat).find(x => x.kind === 'power_link')!.state).toBe('done');
    const bp = backupPower(g);
    expect(bp.ok).toBe(true);
    expect(bp.detail).toMatch(/solar \+ battery bank/);
    expect(defenseReport(g).catastrophes.find(c => c.id === 'power')!.ok).toBe(true);
  });

  it('solar alone on the grid shuts off in an outage: not a backup', () => {
    const g = fresh();
    g.utilities.grid = true;
    const sol = built(g, 'solar_array', 14, 10), h = built(g, 'cottage', 10, 10);
    line(g, 'power_cable', [sol.x, sol.z], [h.x, h.z]);
    const bp = backupPower(g);
    expect(bp.ok).toBe(false);
    expect(bp.detail).toMatch(/Add a battery/);
  });

  it('tells you power is made but nothing keeps it', () => {
    const g = fresh();
    expect(storageTip(g)).toBeNull();
    built(g, 'solar_array', 14, 10);
    expect(storageTip(g)?.kind).toBe('battery_shed');
    planStructure(g, 'battery_shed', 20, 10, 0);   // staked is enough: it is on its way
    expect(storageTip(g)).toBeNull();
  });

  it('a hand well or a cistern does not pressurize a house: plumbing explains that in words', () => {
    const g = fresh();
    const h = built(g, 'cottage', 10, 10), w = built(g, 'well_hand', 14, 10);
    line(g, 'water_pipe', [w.x, w.z], [h.x, h.z]);
    const plumb = hookupsFor(g, h).find(x => x.kind === 'plumb')!;
    expect(plumb.state).toBe('missing');
    expect(plumb.todo).toMatch(/does not pressurize/);
    const d = built(g, 'well_drilled', 16, 10);
    line(g, 'water_pipe', [d.x, d.z], [h.x, h.z]);
    expect(hookupsFor(g, h).find(x => x.kind === 'plumb')!.state).toBe('ready');
  });

  it('bunker rooms and sources do not get wire / plumb rows', () => {
    expect(fitRows('bunker_dorm', false, false)).toEqual({ wire: false, plumb: false });
    expect(fitRows('solar_array', false, false)).toEqual({ wire: false, plumb: false });
    expect(fitRows('cottage', false, false)).toEqual({ wire: true, plumb: true });
  });

  it('a fresh game with the family house pre-fitted has nothing to finish', () => {
    const g = newGame(11);
    expect(needsHookup(g).filter(x => x.kind === 'wire' || x.kind === 'plumb')).toHaveLength(0);
  });
});

describe('one source of truth for power: Get operational vs Next steps', () => {
  it('an unwired extra home is optional once a source stands and another home is wired', () => {
    const g = fresh();
    const h = built(g, 'cottage', 10, 10), sol = built(g, 'solar_array', 14, 10), tr = built(g, 'trailer', 60, 60);
    line(g, 'power_cable', [sol.x, sol.z], [h.x, h.z]);
    // the house is wired, the trailer is not reached
    const f = orderFit(g, h.id, 'wire');
    g.stock.cable += 3; g.stock.hardware += 1;
    addFitWork(g, f, 100, 5);
    expect(powerOnPlace(g)).toBe(true);
    const todo = needsHookup(g).filter(x => x.id === tr.id);
    expect(todo.length).toBeGreaterThan(0);
    expect(hookupTone(g, todo).optional).toBe(true);
  });
  it('is not optional when no home is wired yet, or no source stands', () => {
    const g = fresh();
    const tr = built(g, 'trailer', 60, 60);
    expect(powerOnPlace(g)).toBe(false);
    expect(hookupTone(g, needsHookup(g).filter(x => x.id === tr.id)).optional).toBe(false);
    built(g, 'solar_array', 14, 10);
    expect(hookupTone(g, needsHookup(g).filter(x => x.id === tr.id)).optional).toBe(false);   // the only home is the unwired one
  });
});
