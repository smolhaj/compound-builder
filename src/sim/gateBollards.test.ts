import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { MATERIALS } from './materials';
import { planRun, type Pt } from './perimeter';
import { BOLLARD } from './breachMeans';
import { bollardAdvice, bollardSpots, fitBollards, fitBollardsProblem } from './gateBollards';
import { approachesOf, bollardGates, bollardSet, seenShare } from './roadSide';
import { autoRoadGates } from './roadGate';
import { secondGateOptions, suggestedSide, surveyRound } from './secondGate';
import { sideDriveOf } from './sideRoad';
import { roadPlanOf } from './roadState';

const game = (seed = 7): GameState => { const g = newGame(seed); g.site = { ...g.site, creek: false }; return g; };
describe('the bollard line where a wall gets its road gate', () => {
  it('shows once there is a vehicle gate in a wall, says why it cannot be bought, and goes when they are in', () => {
    const g = game(); g.money = 100_000;
    expect(bollardAdvice(g)).toBeNull();
    planRun(g, 'split_rail', [[0, 0], [10, 0]], [{ at: 5, w: 0.6 }]);
    expect(bollardAdvice(g)).toBeNull();                       // a rail fence stops nobody: no truck needs its gate
    planRun(g, 'concrete_wall', [[0, 5], [10, 5]], [{ at: 5, w: 0.3 }]);
    expect(bollardAdvice(g)).toBeNull();                       // a man-door
    planRun(g, 'concrete_wall', [[0, 9], [10, 9]], [{ at: 5, w: 0.6 }]);
    const a = bollardAdvice(g)!;
    expect(a).toMatchObject({ price: MATERIALS.bollards.price, problem: null });
    expect(a.line).toMatch(new RegExp(`${Math.round((1 - BOLLARD.gate) * 10)} such trucks in 10`));
    expect(bollardAdvice({ ...g, money: 10 })!.problem).toMatch(/money/);
    expect(fitBollards(g)).toBeNull();
    expect(bollardAdvice(g)).toBeNull();
  });
});

describe('two gates', () => {
  /** A corner lot with both gates in, walled round the whole home place, a gate for each drive. */
  const two = (): GameState => {
    const g = game(); g.site.layout = { facing: 'S', road: 'cornerR' }; g.site.improvements.drive = true; g.money = 100_000;
    const o = secondGateOptions(g); g.site.entrance2 = { x: o[suggestedSide(o)].x, avoid: surveyRound(g), due: null };
    const h = g.site.home, m = 1, pts: Pt[] = [[h.x0 + m, h.z0 + m], [h.x1 - m, h.z0 + m], [h.x1 - m, h.z1 - m], [h.x0 + m, h.z1 - m], [h.x0 + m, h.z0 + m]];
    const r = planRun(g, 'concrete_wall', pts, autoRoadGates('concrete_wall', pts, autoRoadGates('concrete_wall', pts, [], roadPlanOf(g).pts.map(p => [p.x, p.z] as Pt)).gates, sideDriveOf(g)!).gates); r.done = r.hours; r.finishedAt = 0;
    return g;
  };
  it('take a set each: the first is at the drive, the line then names the other gate', () => {
    const g = two(), [front, side] = approachesOf(g);
    expect(bollardGates(g)).toBe(2); expect([bollardSet(g, front), bollardSet(g, side)]).toEqual([1, 2]);
    expect(bollardAdvice(g)!.line).toMatch(/^Neither gate has bollards.* first goes to the gate on the south road, the next to the gate on the west road/);
    g.stock.bollards = 1;   // (what an older save has: it stays at the drive)
    expect(bollardSpots(g).map(x => x.fitted)).toEqual([true, false]);
    expect(bollardAdvice(g)!.line).toMatch(/^The gate on the south road has its bollards; the gate on the west road still needs a set/);
    const m = g.money; expect(fitBollards(g)).toBeNull(); expect(m - g.money).toBe(MATERIALS.bollards.price); expect(g.stock.bollards).toBe(2);
    expect(bollardAdvice(g)).toBeNull(); expect(fitBollardsProblem(g)).toMatch(/already/);
  });
  it('split the watch: a crew is seen later at a gate no tower stands over, and one gate is as it was', () => {
    const g = two(), [f0, s0] = approachesOf(g);
    expect(seenShare(f0)).toBeLessThan(1); expect(seenShare(s0)).toBeLessThan(1);
    g.structures.push({ id: 'tw', kind: 'watchtower_wood', x: s0.gate[0] - 1, z: s0.gate[1] - 2.5, rot: 0, stage: 9, done: 0, supplied: true, finishedAt: 0 });
    const [f1, s1] = approachesOf(g);
    expect(seenShare(s1)).toBeGreaterThan(0.9); expect(seenShare(f1)).toBeLessThan(seenShare(s1));
    g.site.entrance2 = null;
    expect(seenShare(approachesOf(g)[0])).toBe(1); expect(bollardGates(g)).toBe(1);
  });
});
