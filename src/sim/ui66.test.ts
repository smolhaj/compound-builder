import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { planStructure } from './construction';
import { planRun, type Pt } from './perimeter';
import { fixBasicsDuplicatesRow, fixBasicsPlan } from './fixBasics';
import { stuckSectionTitle } from './stalls';
import { whatToDo } from './whatToDo';
import { compoundBoard, heldText } from './compoundBoard';
import { operational } from './operational';
import { suppliesAlert } from './farmPlan';
import { stepButton, GUIDE_STEPS, ROOF_STEP_SHORT_OF_BEDS } from '../ui/hud/firstDayGuide';

const fresh = () => { const g = newGame(11); g.structures = []; g.perimeter = []; g.utilities.grid = false; if (g.site.improvements) g.site.improvements.power = false; return g; };
const built = (g: GameState, kind: string, x: number, z: number) => { const st = planStructure(g, kind, x, z, 0); st.stage = 99; st.finishedAt = 0; return st; };
const line = (g: GameState, a: Pt, b: Pt) => { const r = planRun(g, 'power_cable', [a, b], []); r.done = r.hours; r.finishedAt = 0; r.supplied = true; return r; };

describe('first hour 66: presentation', () => {
  it('fix the basics is not shown a second time beside the same staples order', () => {
    const g = newGame(5);
    const plan = fixBasicsPlan(g);
    const only = { ...plan, steps: plan.steps.filter(x => x.id === 'food') };
    const row = { act: { act: { type: 'order', lines: [{ material: 'staples' as const, qty: 3 }] } } };
    expect(fixBasicsDuplicatesRow({ ...only, steps: only.steps.length ? only.steps : [{ id: 'food', label: 'x', usd: 1 }] }, [row])).toBe(true);
    // a motel step with no motel row is not a duplicate; with a staples row, a motel row and a crew row every step is offered (UX 120)
    const all = [{ id: 'food' as const, label: 'x', usd: 1 }, { id: 'motel' as const, label: 'm', usd: 2 }, { id: 'crew' as const, label: 'c', usd: 3 }];
    expect(fixBasicsDuplicatesRow({ ...only, steps: all }, [row, { act: { act: { type: 'rent', kind: 'motel' } } }, { act: { act: { type: 'crew' } } }])).toBe(true);
    expect(fixBasicsDuplicatesRow({ ...only, steps: all }, [row, { act: { act: { type: 'crew' } } }])).toBe(false);
    expect(fixBasicsDuplicatesRow({ ...only, steps: [{ id: 'food', label: 'x', usd: 1 }, { id: 'motel', label: 'm', usd: 2 }] }, [row])).toBe(false);
    expect(fixBasicsDuplicatesRow({ ...only, steps: [{ id: 'food', label: 'x', usd: 1 }] }, [{ act: { act: { type: 'shop' } } }, {}])).toBe(false);
  });
  it('the short-of-beds welcome step does not say the family has no roof (UX 120)', () => {
    expect(ROOF_STEP_SHORT_OF_BEDS).toMatch(/not a bed for everyone/);
    expect(ROOF_STEP_SHORT_OF_BEDS).not.toMatch(/needs a roof/);
    expect(ROOF_STEP_SHORT_OF_BEDS).toContain(GUIDE_STEPS[0].text.slice(0, 80));
  });
  it('the Projects section is "stuck" only when something is stuck', () => {
    expect(stuckSectionTitle(0, 1)).toBe('Crew jobs');
    expect(stuckSectionTitle(2, 0)).toBe('Stuck jobs');
    expect(stuckSectionTitle(1, 1)).toBe('Stuck and crew jobs');
  });
  it('the food goal wears the food chip tone and says why it is calm while nobody is hungry', () => {
    const g = fresh();
    built(g, 'cottage', 10, 10); built(g, 'well_hand', 20, 10); const sol = built(g, 'solar_array', 14, 10);
    line(g, [sol.x, sol.z], [10, 10]);
    g.clock.t = 9; g.food.fromStores = true; g.money = 15_000;
    g.stock.staples = 1;
    const b = compoundBoard(g), food = b.vitals.find(v => v.id === 'food')!;
    const w = whatToDo(g, { board: b }), goal = w.rows.find(r => r.kind === 'goal' && r.id === 'goal:food');
    expect(goal).toBeTruthy();
    expect(food.tone).toBe('warn');
    expect(goal!.tone).toBe('warn');
    expect(goal!.sub).toMatch(/Nobody is hungry yet/);
  });
  it('the Power row keeps its tick but says the house has no power while it is unwired', () => {
    const g = fresh();
    built(g, 'cottage', 10, 10); built(g, 'solar_array', 14, 10);
    const p = operational(g).find(o => o.id === 'power')!;
    expect(p.done).toBe(true);
    expect(p.caveat).toMatch(/not wired/);
    expect(p.line).toMatch(/the house is wired at the next midnight/);
  });
  it('UX 113: the Power row does not read plain done while the pump of a drilled well is not running', () => {
    const g = fresh();
    built(g, 'solar_array', 14, 10); built(g, 'well_drilled', 20, 10);
    const p = operational(g).find(o => o.id === 'power')!;
    expect(p.done).toBe(true);
    expect(p.caveat).toMatch(/pump/);
    expect(p.line).toMatch(/well pump comes on at the next midnight/);
  });
  it('a permit wait is a wait, not stuck', () => {
    expect(heldText(2, 'Waiting on the county permit (2 days)')).toBe('2 projects are waiting on the county permit (2 days)');
    expect(heldText(1, 'Waiting on the county permit (1 day)')).toBe('1 project is waiting on the county permit (1 day)');
    expect(heldText(1, 'no road to the site')).toBe('1 project is stuck: no road to the site');
  });
  it('the Supplies mark is amber, not red, for a year-coverage worry in the first month of peace', () => {
    const g = newGame(5);
    expect(suppliesAlert(g, undefined)).not.toBe('bad');
    expect(suppliesAlert(g, 'bad')).toBe('bad');
  });
  it('the first two tip steps open their panel and only the last starts the clock', () => {
    expect(GUIDE_STEPS.map(s => stepButton(s.id).drawer)).toEqual(['build', 'supplies', null]);
    expect(stepButton('food').label).toMatch(/^Open Supplies/);
    expect(stepButton('start').label).toBe('Start');
  });
});
