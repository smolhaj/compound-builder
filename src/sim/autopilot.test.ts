import { LONG_TEST_MS } from '../testTime';
import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { step } from './engine';
import { daysOfFood, KCAL, needOf } from './needs';
import { placeOrder } from './economy';
import { BUDGET_FLOOR, FOOD_DAYS, HAND_PACE, SERVICE_FEE, WARNING_DAYS, autopilotDay, autopilotOf, budgetLeft, coverOf, policyOf, setAutopilot, shoppingList, type AutoPolicy } from './autopilot';
import { householdsOf } from './quarters';

const fresh = (policy: AutoPolicy, seed = 7): GameState => {
  const s = newGame(seed, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down', dayJobs: true, grid: true });
  if (policy !== 'off') setAutopilot(s, policy);
  return s;
};
/** Days to play, then the food days on the shelf and the money spent. */
const run = (s: GameState, days: number): GameState => { for (let d = 0; d < days; d++) s = step(s, 1); return s; };

describe('standing orders (partial autopilot)', () => {
  it('is off by default and covers nobody', () => {
    const s = fresh('off');
    expect(s.autopilot).toBeUndefined();
    expect(coverOf(s).care).toBe(0);
    expect(autopilotDay(s)).toEqual([]);
    expect(shoppingList(s)).toEqual([]);
  });
  it('sets a default and a per-household override', () => {
    const s = fresh('caretaker');
    const h = householdsOf(s.people)[0];
    expect(policyOf(s, h.id)).toBe('caretaker');
    expect(setAutopilot(s, 'steward', h.id)).toBeNull();
    expect(policyOf(s, h.id)).toBe('steward');
    expect(setAutopilot(s, 'steward', 'nobody')).not.toBeNull();
    setAutopilot(s, 'off', h.id);
    expect(coverOf(s).care).toBe(0);   // the only household is switched off
  });
  it('is deliberately thin: far under a prepper year, dearer than buying by hand, and slower than a family hand', () => {
    expect(FOOD_DAYS.steward).toBeLessThan(60);
    expect(WARNING_DAYS.steward).toBeLessThan(180);
    expect(SERVICE_FEE).toBeGreaterThan(0);
    expect(HAND_PACE).toBeLessThan(1);
    expect(FOOD_DAYS.caretaker).toBeLessThan(FOOD_DAYS.steward);
  });
  it('orders staples to its target, keeps within the budget and the service fee is paid', () => {
    const s = fresh('steward');
    s.stock.staples = 0; s.stock.canned = 0;
    const list = shoppingList(s);
    const want = list.find(l => l.material === 'staples')!;
    const perDay = s.people.reduce((a, p) => a + needOf(p), 0);
    expect(want.qty).toBe(Math.ceil(perDay * FOOD_DAYS.steward / KCAL.staples));
    const before = s.money;
    const lines = autopilotDay(s);
    expect(lines.join(' ')).toContain('Standing order');
    expect(before - s.money).toBeGreaterThan(0);
    expect(autopilotOf(s).windowSpent).toBeLessThanOrEqual(Math.max(BUDGET_FLOOR, budgetLeft(s, 'steward') + autopilotOf(s).windowSpent));
    expect(autopilotOf(s).orders).toBe(1);
    // a second visit inside the week does nothing
    expect(autopilotDay(s)).toEqual([]);
  });
  it('does nothing when the shop is shut', () => {
    const s = fresh('steward');
    s.stock.staples = 0; s.stock.canned = 0;
    s.disaster.tracks.deliveries = 0;
    expect(autopilotDay(s)).toEqual([]);
    expect(autopilotOf(s).orders).toBe(0);
  });
  it('never takes the account under the living reserve', () => {
    const s = fresh('steward');
    s.stock.staples = 0; s.money = 400;
    autopilotDay(s);
    expect(s.money).toBeGreaterThanOrEqual(0);
  });
  it('the steward hires a hand for a chore that fell behind, paid, at less than a family pace; the caretaker does not', () => {
    for (const [policy, works] of [['steward', true], ['caretaker', false]] as const) {
      const s = fresh(policy);
      const lv = s.daily!.chores.levels;
      lv.fences = 80;
      const money = s.money, hours = HAND_PACE;
      autopilotDay(s);
      expect(lv.fences < 80).toBe(works);
      if (works) {
        expect(s.money).toBeLessThan(money);
        expect(80 - lv.fences).toBeLessThan(100 / 10 * 4 * hours + 1);   // never more than the hand's pace on a 10-hour chore
        expect(autopilotOf(s).handHours).toBeGreaterThan(0);
      }
    }
  });
  it('the slope: an unattended family does worst, standing orders in between, an active one best (food on the shelf 100 days on)', { timeout: LONG_TEST_MS }, () => {
    const food = (policy: AutoPolicy, active = false) => {
      let s = fresh(policy);
      s.stock.staples = 0; s.stock.canned = 0; s.stock.fresh = 0; s.stock.frozen = 0;
      if (active) placeOrder(s, [{ material: 'staples', qty: Math.ceil(s.people.reduce((a, p) => a + needOf(p), 0) * 365 / KCAL.staples) }]);
      s = run(s, 100);
      return daysOfFood(s);
    };
    const off = food('off'), care = food('caretaker'), stew = food('steward'), act = food('off', true);
    expect(off).toBeLessThan(care);
    expect(care).toBeLessThanOrEqual(stew);
    expect(stew).toBeLessThan(act);
  });
});
