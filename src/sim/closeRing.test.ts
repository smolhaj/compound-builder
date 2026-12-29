import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { planStructure } from './construction';
import { BLUEPRINTS } from './blueprints';
import { layCloseRing, planCloseRing, closeRingCost, closeRingProblem, closeRingRect, ringUnderway } from './closeRing';
import { planRun, runFinished, type Pt } from './perimeter';
import { crossings, cutRoadGates, ungatedCrossings } from './roadGate';
import { buildingRects } from './obstacles';
import { outlineCuts } from './ringShape';
import { ringCount } from './rings';
import { midGoals } from './midGoals';

const withHome = (): GameState => {
  const g = newGame(7); g.site = { ...g.site, creek: false };
  const h = g.site.home; planStructure(g, 'timber_cabin', (h.x0 + h.x1) / 2, (h.z0 + h.z1) / 2, 0);
  for (const st of g.structures) st.stage = BLUEPRINTS[st.kind].stages.length;
  return g;
};
describe('Close the ring order', () => {
  it('is priced, lays a closed ring and closes the goal once the wall stands', () => {
    const g = withHome();
    const cost = closeRingCost(g);
    expect(cost).toBeGreaterThan(0); expect(cost).toBeLessThan(120000);
    expect(planCloseRing(g).runs.length).toBeGreaterThan(0);
    expect(ringUnderway(g)).toBe(false);
    expect(layCloseRing(g)).toBeGreaterThan(0);
    expect(ringUnderway(g)).toBe(true);
    expect(layCloseRing(g)).toBe(0);   // never laid twice
    expect(midGoals(g).goals.find(x => x.id === 'mid_ring')!.status).toBe('underway');
    for (const r of g.perimeter) r.finishedAt = 0;
    expect(ringCount(g)).toBeGreaterThanOrEqual(1);
    expect(midGoals(g).goals.find(x => x.id === 'mid_ring')!.status).toBe('done');
  });

  // regress160 / ring166: Great Plains seed 3, year 6. The farmhouse that came with the land (no spot found yet, at 0,0) was averaged into the middle of the homes, so the fence that stood round the cabin
  // did not count, and the family paid for a second one in open pieces that never could.
  const box = (x0: number, z0: number, x1: number, z1: number): Pt[] => [[x0, z0 + 2], [x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0 + 2]];
  const done = (g: GameState) => { for (const r of g.perimeter) { r.done = r.hours; r.finishedAt = 0; } };
  const cabin = (g: GameState) => g.structures.find(st => st.kind === 'timber_cabin')!;
  const crossed = (g: GameState): boolean => { const n = g.perimeter.at(-1)!; return g.perimeter.slice(0, -1).some(r => crossings(n.pts, r.pts).length > 0); };

  it('a fence round the homes counts though a house that came with the land has no spot yet', () => {
    const g = withHome(), c = cabin(g);
    planRun(g, 'woven_wire', box(c.x - 6, c.z - 6, c.x + 4, c.z + 7), [{ at: 5, w: 0.6 }], 0, true); done(g);
    expect(ringCount(g)).toBe(1);
    const st = planStructure(g, 'farmhouse', -200, -200, 0); st.unplaced = true; st.stage = BLUEPRINTS.farmhouse.stages.length;
    const h = { ...g };   // (a readout is remembered per state object)
    expect(ringCount(h)).toBe(1);
    expect(midGoals(h).goals.find(x => x.id === 'mid_ring')!.status).toBe('done');
    expect(layCloseRing(h)).toBe(0); expect(closeRingProblem(h)).toMatch(/already/);
  });

  it.each([
    ['the family built outside the old ring', -6, -6, 4, 7, 9, 7],
    ['the old ring runs a step outside the new one', -6, -6, 6, 6, 8, 0],
    ['the old fence cuts the corner of the yard', 2, 2, 12, 12, 3, 4],
  ])('beside an older fence it still comes out as one closed ring: %s', (_n, x0, z0, x1, z1, dx, dz) => {
    const g = withHome(), c = cabin(g);
    planRun(g, 'woven_wire', box(c.x + x0, c.z + z0, c.x + x1, c.z + z1), [{ at: 5, w: 0.6 }], 0, true); done(g);
    const m = planStructure(g, 'modular_home', c.x + dx, c.z + dz, 0); m.stage = BLUEPRINTS.modular_home.stages.length;
    if (ringCount({ ...g }) >= 1) return;   // (the old fence holds both homes: nothing to sell)
    const plan = planCloseRing(g);
    expect(closeRingProblem(g)).toBeNull(); expect(plan.runs).toHaveLength(1);
    expect(layCloseRing(g)).toBe(1); expect(ringUnderway(g)).toBe(true); expect(crossed(g)).toBe(false);
    done(g); expect(ringCount({ ...g })).toBeGreaterThanOrEqual(1);
  });

  it('where no closed ring fits it refuses before a dollar is spent and says why', () => {
    const g = withHome(), c = cabin(g), h = g.site.home;
    // a loose fence right through the yard, from one side of the land to the other, against the wall of the cabin
    planRun(g, 'chain_link', [[c.x + 1.6, h.z0], [c.x + 1.6, h.z1]], [], 0, true);
    planRun(g, 'chain_link', [[c.x - 1.6, h.z0], [c.x - 1.6, h.z1]], [], 0, true); done(g);
    const money = g.money, n = g.perimeter.length;
    expect(closeRingProblem(g)).toMatch(/older fence/); expect(layCloseRing(g)).toBe(0);
    expect(g.money).toBe(money); expect(g.perimeter).toHaveLength(n);
    expect(midGoals({ ...g }).goals.find(x => x.id === 'mid_ring')!.act!.act.type).toBe('open');   // (the button leads where the wall can be drawn, not to a refusal)
  });

  it('water in the way: the ring moves off it, or the order is refused', () => {
    const g = withHome(), r = closeRingRect(g), wet = (x: number) => Math.abs(x - (r.x1 + 0.2)) < 0.8;
    expect(closeRingProblem(g, { water: wet })).toBeNull();
    const p = planCloseRing(g, { water: wet }); expect(p.runs).toHaveLength(1); expect(p.barsM).toBe(0);
    const mid = (r.x0 + r.x1) / 2;
    expect(closeRingProblem(g, { water: x => Math.abs(x - mid) < 0.5 })).toMatch(/water/); expect(layCloseRing(g, { water: x => Math.abs(x - mid) < 0.5 })).toBe(0);
  });

  it('it does not run through a building, and the drive gets its gate', () => {
    const g = withHome(), r = closeRingRect(g); planStructure(g, 'barn', r.x1, (r.z0 + r.z1) / 2, 0);
    const drive: Pt[] = [[r.x0 - 30, (r.z0 + r.z1) / 2], [(r.x0 + r.x1) / 2 - 3, (r.z0 + r.z1) / 2]];
    expect(layCloseRing(g, { drive })).toBe(1); cutRoadGates(g, drive);
    const run = g.perimeter.at(-1)!; expect(outlineCuts(run.pts, buildingRects(g), 0, false)).toBe(false);
    expect(ungatedCrossings(g, drive)).toHaveLength(0); expect(runFinished(run)).toBe(false);
  });
});
