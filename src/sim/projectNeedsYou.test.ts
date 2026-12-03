import { describe, expect, it } from 'vitest';
import { newGame } from './state';
import { blueprintOf, planStructure } from './construction';
import { projectNeedsYou } from './projectsAlert';

describe('projectNeedsYou (the Projects chip)', () => {
  it('is calm for a plain permit wait and amber for a project that needs something done', () => {
    const g = newGame(5);
    const st = planStructure(g, 'cottage', 0, 0, 0); st.stage = 1;
    st.supplied = true;
    st.permit = 'review'; st.permitAt = g.clock.t + 20;
    expect(projectNeedsYou(g, st)).toBe(false);   // the county's clock, nothing to press
    st.permit = 'ok';
    st.supplied = false;
    for (const k of Object.keys(g.stock) as Array<keyof typeof g.stock>) if (typeof g.stock[k] === 'number') (g.stock[k] as number) = 0;
    g.orders = []; g.roadside = [];
    expect(projectNeedsYou(g, st)).toBe(true);   // materials missing and nothing on order: yours to fix
  });
  it('stays calm when the materials are already on the truck', () => {
    const g = newGame(5);
    const st = planStructure(g, 'cottage', 0, 0, 0); st.stage = 1;
    st.permit = 'ok'; st.supplied = false;
    for (const k of Object.keys(g.stock) as Array<keyof typeof g.stock>) if (typeof g.stock[k] === 'number') (g.stock[k] as number) = 0;
    g.orders = []; g.roadside = [];
    expect(projectNeedsYou(g, st)).toBe(true);
    g.roadside = [{ lines: Object.entries(blueprintOf(st).stages[1].materials).map(([material, qty]) => ({ material, qty: qty as number })) } as never];
    expect(projectNeedsYou(g, st)).toBe(false);
  });
});
