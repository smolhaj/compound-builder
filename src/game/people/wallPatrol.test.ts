import { describe, expect, it } from 'vitest';
import { patrolAt, patrolRoutes, PATROL_MAX } from './wallPatrol';
import { newGame } from '../../sim/state';
import { planRun } from '../../sim/perimeter';
import { layWalkway } from '../../sim/walkway';
import type { Pt } from '../../sim/perimeter';

const ground = (x: number) => 0.01 * x;

function walled() {
  const s = newGame(7);
  const pts: Pt[] = [[10, 10], [40, 10], [40, 40], [10, 40], [10, 10]];
  const host = planRun(s, 'stone_wall', pts, [], 0, true);
  host.done = host.hours; host.supplied = true; host.finishedAt = 0;
  const w = layWalkway(s, host, true);
  w.done = w.hours; w.supplied = true; w.finishedAt = 0;
  return s;
}

describe('wall-top patrol (presentation)', () => {
  it('has no route without a finished deck', () => {
    expect(patrolRoutes(newGame(7), ground)).toEqual([]);
  });
  it('lays one or two routes on the deck, no longer than the cap, with the deck top above the ground', () => {
    const s = walled();
    const r = patrolRoutes(s, ground);
    expect(r.length).toBeGreaterThanOrEqual(1);
    for (const q of r) {
      expect(q.length).toBeLessThanOrEqual(PATROL_MAX + 1.3);
      for (const p of q.pts) expect(p[2]).toBeGreaterThan(ground(p[0]) + 0.05);
    }
  });
  it('walks the route and pauses at the ends, staying at the deck height', () => {
    const r = patrolRoutes(walled(), ground)[0];
    const seen = new Set<boolean>();
    for (let t = 0; t < 400; t += 1.5) {
      const f = patrolAt(r, t, 0, true);
      seen.add(f.moving);
      expect(f.y).toBeGreaterThan(ground(f.x));
    }
    expect(seen.has(true) && seen.has(false)).toBe(true);
  });
});
