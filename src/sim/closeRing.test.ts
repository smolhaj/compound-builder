import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { planStructure } from './construction';
import { BLUEPRINTS } from './blueprints';
import { layCloseRing, planCloseRing, closeRingCost, ringUnderway } from './closeRing';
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
});
