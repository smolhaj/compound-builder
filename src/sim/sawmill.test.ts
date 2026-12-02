import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { BLUEPRINTS, totalBill } from './blueprints';
import { KIT } from '../game/buildkit/kit';
import { needsPermit } from './paperwork';
import { catalogEntries } from './buildCatalog';
import { hasSawmill } from './farm';
import { LOGS_PER_BUNDLE, SAWMILL_LOGS_PER_BUNDLE, logsPerBundle, problem, run, sawHours } from './tradeChains';

const mill = (g: GameState, done: boolean) =>
  g.structures.push({ id: 't_sawmill', kind: 'sawmill', x: 30, z: 30, rot: 0, stage: done ? BLUEPRINTS.sawmill.stages.length : 1, done: 0, supplied: true, finishedAt: done ? 0 : undefined } as never);

describe('sawmill', () => {
  it('is a kit piece, a blueprint, a permit and a catalog entry', () => {
    expect(KIT.sawmill).toBeTruthy(); expect(BLUEPRINTS.sawmill.stages).toHaveLength(5);
    expect(needsPermit('sawmill')).toBe(true);
    expect(Object.keys(totalBill(BLUEPRINTS.sawmill)).length).toBeGreaterThan(1);
    expect(catalogEntries().some(e => e.key === 'sawmill')).toBe(true);
  });
  it('only a finished one counts, and it saves logs and hours', () => {
    const g = newGame(7); mill(g, false);
    expect(hasSawmill(g)).toBe(false); expect(logsPerBundle(g)).toBe(LOGS_PER_BUNDLE); expect(sawHours(g)).toBe(8);
    g.structures.length = 0; mill(g, true);
    expect(hasSawmill(g)).toBe(true); expect(logsPerBundle(g)).toBe(SAWMILL_LOGS_PER_BUNDLE); expect(sawHours(g)).toBe(3);
  });
  it('a bundle takes 6 logs with the mill and 8 without', () => {
    const g = newGame(7); g.stock.logs = 7;
    expect(problem(g, 'saw')).toMatch(/needs 8 logs/);
    mill(g, true);
    expect(problem(g, 'saw')).toBeNull();
    const lumber = g.stock.lumber; expect(run(g, 'saw')).toBeNull();
    expect(g.stock.lumber).toBe(lumber + 1); expect(g.stock.logs).toBeCloseTo(1);
  });
});
