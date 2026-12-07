import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { townPicture, townLines, townKnown, townDay, townNewsAge, townSignature } from './townWatch';
import { roadOf } from './roadPassers';

const world = (kind: 'grid_down' | 'lawless' = 'lawless', diff: 'cozy' | 'standard' | 'hardcore' = 'standard'): GameState => {
  const g = newGame(3, 105, 2027, { mode: 'scenario', peace: 'short', kind, difficulty: diff });
  g.clock.t = g.disaster.hitAt + 20.5;
  g.disaster.phase = 'survival';
  return g;
};
describe('town watch', () => {
  it('is hidden with nobody watching, shown after a seen pass, and fades', () => {
    const g = world();
    expect(townKnown(g)).toBe(false);
    expect(townLines(g)).toEqual([]);
    const r = roadOf(g);
    r.recent.push({ day: Math.floor(g.clock.t), cls: 'wanderers', heads: 3, seen: true, id: 'x' });
    expect(townNewsAge(g)).toBe(0);
    expect(townKnown(g)).toBe(true);
    g.clock.t += 5;
    expect(townKnown(g)).toBe(false);
  });
  it('cozy always knows; before the hit nothing shows', () => {
    expect(townKnown(world('lawless', 'cozy'))).toBe(true);
    const g = world('lawless', 'cozy'); g.clock.t = g.disaster.hitAt - 5;
    expect(townLines(g)).toEqual([]);
  });
  it('a collapsed town reads worse than a recovered one and burned places follow lawless kinds', () => {
    const g = world();
    const early = townPicture(g, g.disaster.hitAt + 1), late = townPicture(g, g.disaster.hitAt + 40);
    expect(early.shelves).toBeLessThanOrEqual(2);
    expect(late.burned).toBeGreaterThan(0);
    const calm = world('grid_down');
    expect(townPicture(calm).burned).toBeLessThanOrEqual(1);
  });
  it('logs once when the picture changed and is known, and never throws without road state', () => {
    const g = world('lawless', 'cozy');
    let hit = false;
    for (let d = 0; d < 40 && !hit; d++) { g.clock.t = g.disaster.hitAt + 1 + d; const n = g.log.length; townDay(g); if (g.log.length > n) hit = true; }
    expect(hit).toBe(true);
    expect(townSignature(townPicture(g))).toMatch(/^\d{7}$/);
  });
});
