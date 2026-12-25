import { describe, expect, it } from 'vitest';
import { newGame } from './state';
import { whatToDo } from './whatToDo';
import { placeAll } from './fuzz/passiveBot';
import { suggestions } from './guidance';
import { fixBasicsLabel, fixBasicsPlan, fixBasicsReason } from './fixBasics';
import { staplesToDays } from './spendGuard';
import { foodDaysAhead } from './foodAhead';

describe('UX 115', () => {
  it('the permit rush waits until the plans are ordered; the card never leads with it after Place all', () => {
    const g = newGame(3); placeAll(g);
    expect(suggestions(g, 12).some(x => x.id === 'rush_permit')).toBe(false);
    expect(whatToDo(g).rows.some(r => r.id === 'next:rush_permit')).toBe(false);
  });
  it('the basics button names what it buys', () => {
    const g = newGame(3), plan = fixBasicsPlan(g);
    expect(plan.steps.length).toBeGreaterThan(0);
    expect(fixBasicsLabel(plan)).toMatch(/^Buy staples/);
    expect(fixBasicsLabel({ ...plan, steps: [{ id: 'food', label: '', usd: 1 }, { id: 'motel', label: '', usd: 1 }, { id: 'crew', label: '', usd: 1 }], total: 3 })).toBe('Buy staples, a motel room and a crew ($3)');
  });
  it('staples to 90 days price the gap, and nothing once the shelf is there', () => {
    const g = newGame(3);
    const m = staplesToDays(g, 90, foodDaysAhead(g));
    expect(m && m.cost).toBeGreaterThan(0);
    expect(staplesToDays(g, 90, 95)).toBeNull();
  });
});

describe('polish 152', () => {
  it('the basics button says why it is there, whatever it buys', () => {
    const one = (id: 'food' | 'motel' | 'crew') => ({ id, label: '', usd: 1 }), plan = fixBasicsPlan(newGame(3));
    expect(fixBasicsReason({ ...plan, steps: [one('crew')] })).toBe('A crew of four would finish the house sooner than the family alone');
    expect(fixBasicsReason({ ...plan, steps: [one('food'), one('motel')] })).toBe('Under two weeks of food is put by, and not everyone has a roof tonight');
    expect(fixBasicsReason({ ...plan, steps: [] })).toBe('');
  });
});
