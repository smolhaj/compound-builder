import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { emptyStock } from './materials';
import { planStructure, blueprintOf } from './construction';
import { clearPlan, clearStuck } from './clearStuck';
import { noteStalls } from './stalls';

function stuckGame(stage: number): { g: GameState; id: string } {
  const g = newGame(7); g.structures = []; g.perimeter = []; g.stock = emptyStock(); g.orders = []; g.crews = []; g.money = 1_000_000;
  const st = planStructure(g, 'timber_cabin', 10, 10, 0);
  st.stage = stage;
  noteStalls(g);
  g.clock.t += 90;
  noteStalls(g);
  return { g, id: st.id };
}

describe('Clear stuck projects', () => {
  it('lists a long-waiting staked structure and refunds the later stages already built in', () => {
    const { g, id } = stuckGame(3);
    const stages = blueprintOf(g.structures[0]).stages;
    const plan = clearPlan(g);
    expect(plan.ids).toEqual([id]);
    const want = (stages[1].materials.lumber ?? 0) + (stages[2].materials.lumber ?? 0);
    expect(plan.refund.lumber ?? 0).toBe(want);
  });
  it('does nothing for a project that has not waited long', () => {
    const { g } = stuckGame(1);
    g.clock.t -= 80;
    g.stalls = {}; noteStalls(g); g.clock.t += 10; noteStalls(g);
    expect(clearPlan(g).ids).toEqual([]);
    expect(clearStuck(g)).toBeNull();
  });
  it('takes it down, returns the materials and leaves no crew behind', () => {
    const { g, id } = stuckGame(3);
    g.crews.push({ id: 'c1', target: id, hiredAt: 0, hours: 0, paid: 0 });
    const before = { ...g.stock }, plan = clearPlan(g);
    const msg = clearStuck(g);
    expect(msg).toMatch(/Cleared 1 stuck project/);
    expect(g.structures).toHaveLength(0);
    expect(g.crews).toHaveLength(0);
    expect(g.stock.lumber).toBe(before.lumber + (plan.refund.lumber ?? 0));
  });
  it('never takes a home someone lives in', () => {
    const { g, id } = stuckGame(2);
    g.people[0].home = id;
    expect(clearPlan(g).ids).toEqual([]);
  });
});
