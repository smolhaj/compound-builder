import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { planRun, type Pt } from './perimeter';
import { BLUEPRINTS } from './blueprints';
import { midGoals } from './midGoals';
import { enclosure } from './enclosure';
import { guardDay, guardsOf, hireGuard, dismissGuard, COLLAPSE } from './guards';
import { peaceOpen } from './peaceProjects';

const game = (): GameState => { const g = newGame(3); g.site = { ...g.site, creek: false }; g.clock.t = 400; g.disaster.phase = 'peace'; return g; };
const home = (g: GameState) => { g.structures.push({ id: 'h', kind: 'timber_cabin', x: 30, z: 30, rot: 0, stage: BLUEPRINTS.timber_cabin.stages.length, done: 0, supplied: true, finishedAt: 0 }); };
const compoundWall = (g: GameState, finished = true) => {
  const pts: Pt[] = [[24, 24], [36, 24], [36, 36], [24, 36], [24, 24]];
  const r = planRun(g, 'stone_wall', pts, [], 0, true);
  if (finished) { r.finishedAt = 0; r.done = r.hours; r.supplied = true; }
};
const goal = (g: GameState, id: string) => midGoals(g).goals.find(x => x.id === id)!;

describe('mid_ring: a closed ring around the homes counts', () => {
  it('no wall: not done', () => { const g = game(); home(g); expect(goal(g, 'mid_ring').status).not.toBe('done'); });
  it('the bot case: a compound-only wall (property line still open) satisfies it', () => {
    const g = game(); home(g); compoundWall(g);
    const e = enclosure(g); expect(e.openShare).toBeGreaterThan(0);   // the line itself is not walled
    expect(goal(g, 'mid_ring').status).toBe('done');
  });
  it('an unfinished or non-enclosing wall does not', () => {
    const a = game(); home(a); compoundWall(a, false); expect(goal(a, 'mid_ring').status).not.toBe('done');
    const b = game(); home(b); const r = planRun(b, 'stone_wall', [[24, 24], [36, 24], [36, 36]], [], 0, true); r.finishedAt = 0; r.done = r.hours;
    expect(goal(b, 'mid_ring').status).not.toBe('done');
  });
});

describe('mid_guard: latched once met', () => {
  it('stays done after the guard quits in a collapse, or is dismissed', () => {
    const g = game(); g.money = 100000; home(g);
    expect(goal(g, 'mid_guard').status).not.toBe('done');
    expect(hireGuard(g)).toBeNull();
    guardDay(g);   // a day on the payroll
    expect(goal(g, 'mid_guard').status).toBe('done');
    dismissGuard(g);
    expect(guardsOf(g).staff).toHaveLength(0);
    expect(goal(g, 'mid_guard').status).toBe('done');
    const h = game(); h.money = 100000; home(h); expect(hireGuard(h)).toBeNull(); guardDay(h);
    guardsOf(h).collapseDays = COLLAPSE.days + 30; guardsOf(h).staff.forEach(x => { x.alone = false; x.holds = 0; });
    h.guards!.staff = []; h.guards!.lastQuit = { name: 'x', day: 400, left: 0 };
    expect(goal(h, 'mid_guard').status).toBe('done');
  });
  it('never hired stays open', () => { expect(goal(game(), 'mid_guard').status).not.toBe('done'); });
});

describe('peace projects open once all six are met (ring + guard via the new paths)', () => {
  it('gate stays sane: year 1 and no impact phase', () => {
    const g = game(); g.clock.t = 100; expect(peaceOpen(g)).toBe(false);
    const h = game(); h.disaster.phase = 'impact' as never; expect(peaceOpen(h)).toBe(false);
  });
});
