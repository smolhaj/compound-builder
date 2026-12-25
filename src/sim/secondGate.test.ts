import { describe, expect, it } from 'vitest';
import { newGame, SAVE_VERSION, type GameState } from './state';
import { CLASSIC } from './site';
import { CLOSE_USD, closeSecondGate, gateForTrip, orderSecondGate, secondGate, secondGateOptions, secondGateProblem, suggestedSide } from './secondGate';
import { siteJobsDay } from './improvements';
import { cutRoadGates, roadGateStatus, ungatedCrossings } from './roadGate';
import { approachWeights, sideApproach } from './sideApproach';
import { sideDriveOf } from './sideRoad';
import { roadPlanOf } from './roadState';
import { passesOfDay } from './roadPassers';
import { exportJson, importJson, migrate } from './save/migrations';
import type { PerimeterRun, Pt } from './perimeter';

const game = (road: 'cornerL' | 'cornerR' | null = 'cornerL'): GameState => {
  const g = newGame(7, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down', difficulty: 'standard', site: { ...structuredClone(CLASSIC), region: 'plains', creek: false, layout: { facing: 'E', ...(road ? { road } : {}) } } });
  g.site.improvements.drive = true; g.money = 200_000; g.structures = [];
  return g;
};
const opened = (road: 'cornerL' | 'cornerR' = 'cornerL'): GameState => {
  const g = game(road), o = secondGateOptions(g), i = suggestedSide(o);
  expect(i).toBeGreaterThanOrEqual(0);
  expect(orderSecondGate(g, o[i].x)).toBeNull();
  g.clock.t = g.site.entrance2!.due! + 0.01;
  siteJobsDay(g);
  return g;
};
const front = (g: GameState): Pt[] => roadPlanOf(g).pts.map(p => [p.x, p.z]);
const ring = (): PerimeterRun => ({ id: 'w', kind: 'log_palisade', pts: [[1, 1], [66, 1], [66, 66], [1, 66], [1, 1]], gates: [], done: 1, hours: 1, supplied: true, finishedAt: 0 } as unknown as PerimeterRun);

describe('buying it', () => {
  it('costs the drive, takes the crew\'s days, and opens', () => {
    const g = game(), o = secondGateOptions(g), i = suggestedSide(o), was = g.money;
    expect(orderSecondGate(g, o[i].x)).toBeNull();
    expect(was - g.money).toBe(o[i].usd); expect(secondGate(g)).toBe(false); expect(sideDriveOf(g)).toBeNull();
    expect(secondGateProblem(g)).toMatch(/at work/);
    g.clock.t = g.site.entrance2!.due! + 0.01; siteJobsDay(g);
    expect(secondGate(g)).toBe(true); expect(sideDriveOf(g)!.length).toBeGreaterThan(4);
  });
  it('is offered after the collapse too, and then takes twice as long', () => {
    const a = game(), x = secondGateOptions(a)[1].x, d0 = secondGateOptions(a)[1].days;
    a.disaster.tracks.banks = 0; a.disaster.tracks.law = 0;
    expect(secondGateOptions(a)[1].days).toBe(2 * d0); expect(orderSecondGate(a, x)).toBeNull();
  });
  it('says why not: no corner, no first drive, no money', () => {
    expect(secondGateProblem(game(null))).toMatch(/corner lot/);
    const g = game(); g.site.improvements.drive = false; expect(secondGateProblem(g)).toMatch(/first drive/);
    const p = game(), o = secondGateOptions(p); p.money = 10; expect(orderSecondGate(p, o[suggestedSide(o)].x)).toBe('not enough money');
  });
});

describe('the walls', () => {
  it('get a gate on each drive, and lose the second one when it is closed up', () => {
    const g = opened(), run = ring(); g.perimeter = [run];
    expect(ungatedCrossings(g, front(g)).length).toBe(2);
    cutRoadGates(g, front(g));
    expect(roadGateStatus(g, front(g))).toMatchObject({ crossing: 2, gated: 2, missing: 0 });
    expect(run.gates.length).toBe(2);
    const m = g.money;
    expect(closeSecondGate(g)).toBeNull();
    expect(m - g.money).toBe(CLOSE_USD); expect(run.gates.length).toBe(1); expect(g.site.entrance2).toBeNull();
    expect(roadGateStatus(g, front(g))).toMatchObject({ crossing: 1, gated: 1 });
    expect(secondGateProblem(g)).toBeNull();   // it can be opened again
  });
  it('gets its gate the day the drive opens, when the wall was there first', () => {
    const g = game(), o = secondGateOptions(g); g.perimeter = [ring()]; cutRoadGates(g, front(g));
    expect(orderSecondGate(g, o[suggestedSide(o)].x)).toBeNull();
    g.clock.t = g.site.entrance2!.due! + 0.01; siteJobsDay(g);
    expect(g.perimeter[0].gates.length).toBe(2);
  });
});

describe('who comes', () => {
  it('half as many people again pass, on the side road; without the gate the days are what they were', () => {
    const count = (g: GameState): { front: number; side: number; ids: string } => {
      g.clock.t = g.disaster.hitAt + 20; g.disaster.phase = 'collapse' as never;
      let f = 0, s = 0; const ids: string[] = [];
      for (let d = 0; d < 400; d++) for (const p of passesOfDay(g, d)) { if (p.side) s++; else { f++; ids.push(p.id); } }
      return { front: f, side: s, ids: ids.join() };
    };
    const a = count(game()), b = count(opened());
    expect(a.side).toBe(0); expect(b.ids).toBe(a.ids); expect(a.front).toBeGreaterThan(100);
    expect(b.side / b.front).toBeGreaterThan(0.38); expect(b.side / b.front).toBeLessThan(0.62);
  });
  it('a trip takes the nearer gate', () => {
    const g = opened(), side = sideDriveOf(g)!, f = roadPlanOf(g);
    expect(gateForTrip(g, side[4][0], side[4][1])).toBe('side'); expect(gateForTrip(g, f.pts[4].x, f.pts[4].z)).toBe('front');
    expect(gateForTrip(game(), side[4][0], side[4][1])).toBe('front');
  });
});

describe('the raid\'s other way in', () => {
  it('is there only while the gate stands, and runs in from the country end of the side road', () => {
    expect(sideApproach(game())).toBeNull();
    for (const road of ['cornerL', 'cornerR'] as const) {
      const g = opened(road), a = sideApproach(g)!, d = sideDriveOf(g)!;
      expect(a.way[0][0]).toBeLessThan(a.gate.x - 20); expect(a.way[a.way.length - 1]).toEqual(d[d.length - 1]);
      expect(Math.sign(a.way[0][1] - a.gate.z)).toBe(a.out[1]);
      for (let i = 1; i < a.way.length; i++) expect(Math.hypot(a.way[i][0] - a.way[i - 1][0], a.way[i][1] - a.way[i - 1][1])).toBeLessThan(3);
      expect(a.read).toEqual({ barrier: 0, watched: 0 });
    }
  });
  it('draws more crews the weaker and less watched it is, and never all of them', () => {
    expect(approachWeights([{ barrier: 0.5, watched: 0.5 }, { barrier: 0.5, watched: 0.5 }])).toEqual([0.5, 0.5]);
    const strong = { barrier: 1, watched: 1 }, w = (r: { barrier: number; watched: number }) => approachWeights([strong, r])[1];
    expect(w({ barrier: 0, watched: 1 })).toBeGreaterThan(0.5); expect(w({ barrier: 1, watched: 0 })).toBeGreaterThan(0.5);
    expect(w({ barrier: 0, watched: 0 })).toBeGreaterThan(w({ barrier: 0, watched: 1 })); expect(w({ barrier: 0, watched: 0 })).toBeLessThan(0.95);
    expect(approachWeights([strong, strong, strong]).reduce((a, b) => a + b)).toBeCloseTo(1);
  });
});

describe('saves', () => {
  it('an older corner lot loads as it was, with no second gate; a gate survives export and import', () => {
    const old = JSON.parse(JSON.stringify(game())) as Record<string, unknown>; old.version = 161;
    const back = migrate(old); expect(back.version).toBe(SAVE_VERSION); expect({ ...back, version: 0, stock: 0 }).toEqual({ ...(old as object), version: 0, stock: 0 });
    expect(secondGate(back)).toBe(false);
    const g = opened(), again = importJson(exportJson(g));
    expect(again.site.entrance2).toEqual(g.site.entrance2); expect(sideDriveOf(again)).toEqual(sideDriveOf(g));
  });
});
