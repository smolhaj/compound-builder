import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { planStructure } from './construction';
import { emptyStock } from './materials';
import { firstHour, EMPTY_MEMORY, type GoalMemory } from './firstHour';
import { whatToDo } from './whatToDo';
import { GUIDE_STEPS, openingStep, stepCounter } from '../ui/hud/firstDayGuide';

const bare = (): GameState => {
  const g = newGame(11); g.structures = []; g.perimeter = []; g.hardenJobs = []; g.utilities.fittings = []; g.stock = { ...emptyStock(), staples: 0.15 }; g.orders = []; g.money = 400_000;
  g.site = { ...g.site, gwDepth: 5, improvements: { ...g.site.improvements, drive: false, power: false } };
  return g;
};
const finish = (g: GameState, kind: string) => { const st = planStructure(g, kind, 0, 0, 0)!; st.stage = 99; st.finishedAt = 0; };

describe('the first hour reads in a sensible order (docs/DECISIONS.md 2026-12-01)', () => {
  it('walking the What to do now card on a bare lot gives roof, water, food, power, then the way in', () => {
    const g = bare(); let mem: GoalMemory = EMPTY_MEMORY;
    const seen: string[] = [];
    const finishers: Record<string, () => void> = {
      roof: () => finish(g, 'timber_cabin'), water: () => finish(g, 'well_hand'), food: () => { g.stock.staples = 400; },
      power: () => finish(g, 'solar_array'), drive: () => { g.site = { ...g.site, improvements: { ...g.site.improvements, drive: true } }; },
    };
    for (let i = 0; i < 5; i++) {
      const w = whatToDo(g, { goalMem: mem });
      const row = w.rows[0];
      expect(row.kind, `step ${i + 1} leads with the goal, not an alarm, on day 0`).toBe('goal');
      expect(row.act?.label.length, `step ${i + 1} has a button`).toBeGreaterThan(3);
      const id = row.id.replace(/^goal:/, '');
      seen.push(id);
      mem = firstHour(g, undefined, mem).memory;
      finishers[id]?.();
      mem = firstHour(g, undefined, mem).memory;
    }
    expect(seen).toEqual(['roof', 'water', 'food', 'power', 'drive']);
  });
  it('shelter comes before water, and nothing that needs a house or a pump comes earlier than the house', () => {
    const ids = firstHour(bare()).goals.map(x => x.id);
    expect(ids.indexOf('roof')).toBe(0);
    expect(ids.indexOf('water')).toBeLessThan(ids.indexOf('power'));
    expect(ids.indexOf('fence')).toBe(ids.length - 1);
  });
  it('the starter-compound button says it only proposes', () => {
    const a = firstHour(bare()).current!.act!;
    expect(a.act).toEqual({ type: 'starter' });
    expect(a.note).toMatch(/Place all/);
  });
  it('the opening is three short steps you do: a roof, a look at the food, the clock', () => {
    expect(GUIDE_STEPS.map(s => s.id)).toEqual(['roof', 'food', 'start']);
    for (const s of GUIDE_STEPS) expect(s.text.length).toBeLessThan(340);
    const all = GUIDE_STEPS.map(s => s.text).join(' ');
    for (const w of ['Build', 'Supplies', 'Space', 'Field Guide']) expect(all).toContain(w);
    expect(GUIDE_STEPS[0].ring).toEqual(['bar-build']);
    expect(GUIDE_STEPS[1].ring).toEqual(['bar-supplies']);
    expect(all).not.toMatch(/\b(tap|metric|meter|kilogram|operational|ring|vitals)\b/i);
  });
  it('each step is done by doing it, and the clock running ends the opening', () => {
    const f = { hasHome: false, openedSupplies: false, foodDays: 3, running: false };
    expect(openingStep(f)).toBe(0);
    expect(openingStep({ ...f, hasHome: true })).toBe(1);
    expect(openingStep({ ...f, hasHome: true, openedSupplies: true })).toBe(2);
    expect(openingStep({ ...f, hasHome: true, foodDays: 30 })).toBe(2);   // plenty of food: no need to be told to look
    expect(openingStep({ ...f, running: true })).toBeNull();
  });
});

describe('the opening card counter', () => {
  it('numbers from the first step shown: a lot that already has a house opens at Step 1 of 2', () => {
    expect(stepCounter(0, 0)).toBe('Step 1 of 3');
    expect(stepCounter(1, 0)).toBe('Step 2 of 3');
    expect(stepCounter(1, 1)).toBe('Step 1 of 2');
    expect(stepCounter(2, 1)).toBe('Step 2 of 2');
    expect(stepCounter(2, 2)).toBe('Step 1 of 1');
  });
  it('the step text carries no number of its own', () => { for (const s of GUIDE_STEPS) expect(s.text).not.toMatch(/\bStep \d/); });
});
