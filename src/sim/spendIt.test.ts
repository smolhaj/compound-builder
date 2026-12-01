import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { step } from './engine';
import { setAutopilot, foodDays } from './autopilot';
import { applySpendIt, pantryLow, spendItOpen, spendItPlan } from './spendIt';
import { whatToDo } from './whatToDo';
import { daysOfFood } from './needs';

const game = (): GameState => newGame(7, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down', dayJobs: true, grid: true });
const toWarning = (s: GameState, cash: number): GameState => {
  s.money = cash;
  for (let i = 0; i < 700 && s.disaster.phase !== 'warning'; i++) s = step(s, 1);
  s.money = cash;
  return s;
};

describe('spend it now', () => {
  it('is closed in peace and when the cash is small', () => {
    const s = game(); s.money = 500000;
    expect(spendItOpen(s)).toBe(false);
    const w = toWarning(game(), 5000);
    expect(spendItPlan(w)).toBeNull();
  });
  it('proposes a bundle priced to the cash, buys it once and never twice', () => {
    const s = toWarning(game(), 400000);
    expect(s.disaster.phase).toBe('warning');
    const p = spendItPlan(s)!;
    expect(p).not.toBeNull();
    expect(p.total).toBeLessThanOrEqual(400000 * 0.5);
    expect(p.foodDays).toBeGreaterThanOrEqual(90);
    const row = whatToDo(s).rows.find(r => r.id === 'next:spend_it');
    expect(row?.act?.note).toContain('Total');
    const before = s.money;
    expect(applySpendIt(s)).toBeNull();
    expect(s.money).toBeLessThan(before);
    const again = spendItPlan(s);
    expect(again === null || again.lines.length === 0).toBe(true);
    expect(again?.gun ?? false).toBe(false);
    expect(again?.guard ?? false).toBe(false);
  });
  it('is deterministic', () => {
    const a = spendItPlan(toWarning(game(), 300000)), b = spendItPlan(toWarning(game(), 300000));
    expect(a).toEqual(b);
  });
});

describe('pantry early warning', () => {
  it('fires when the shelf and harvest run short inside 90 days, and not with a full shelf', () => {
    const s = game(); for (let i = 0; i < 10; i++) step(s, 1);
    const g = step(game(), 10);
    g.stock.staples = 0; g.stock.canned = 0;
    expect(pantryLow(g)).not.toBeNull();
    g.stock.staples = 400000;
    expect(pantryLow(g)).toBeNull();
  });
});

describe('autopilot scales by cash', () => {
  it('stocks deeper in the warning when rich, same when poor', () => {
    const rich = toWarning(game(), 600000), poor = toWarning(game(), 2000);
    expect(foodDays(rich, 'caretaker')).toBe(180);
    expect(foodDays(rich, 'steward')).toBe(270);
    expect(foodDays(poor, 'caretaker')).toBe(45);
  });
  it('rich idle caretaker keeps food on the shelf well past day 72 of the collapse', () => {
    let s = toWarning(game(), 608000);
    setAutopilot(s, 'caretaker');
    const hit = s.disaster.hitAt;
    while (s.clock.t < hit + 120) s = step(s, 1);
    expect(daysOfFood(s)).toBeGreaterThan(0);
  });
});
