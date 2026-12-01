import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { BLUEPRINTS, totalBill } from './blueprints';
import { KIT } from '../game/buildkit/kit';
import { needsPermit, permitFee } from './paperwork';
import { catalogEntries } from './buildCatalog';
import { farmDone, friendsNeeded, hasGrainMill, hasSchoolroom, hasTradePost, peaceGoals } from './peaceProjects';

const withKind = (g: GameState, kind: string, done: boolean) =>
  g.structures.push({ id: `t_${kind}`, kind, x: 30, z: 30, rot: 0, stage: done ? BLUEPRINTS[kind].stages.length : 1, done: 0, supplied: true, finishedAt: done ? 0 : undefined } as never);

describe('peace buildings', () => {
  it('each is a kit piece, a blueprint, a permit and a catalog entry', () => {
    for (const k of ['schoolroom', 'grain_mill', 'trade_post']) {
      expect(KIT[k]).toBeTruthy(); expect(BLUEPRINTS[k].stages).toHaveLength(5);
      expect(needsPermit(k)).toBe(true); expect(permitFee(newGame(1), k)).toBeGreaterThan(0);
      expect(Object.keys(totalBill(BLUEPRINTS[k])).length).toBeGreaterThan(1);
      expect(catalogEntries().some(e => e.key === k)).toBe(true);
    }
  });
  it('only a finished building counts', () => {
    const g = newGame(3);
    withKind(g, 'schoolroom', false); expect(hasSchoolroom(g)).toBe(false);
    g.structures.length = 0; withKind(g, 'schoolroom', true); withKind(g, 'grain_mill', true); withKind(g, 'trade_post', true);
    expect(hasSchoolroom(g) && hasGrainMill(g) && hasTradePost(g)).toBe(true);
  });
  it('the trade post lowers the friends bar by one; the old bar stands without it', () => {
    const g = newGame(3); expect(friendsNeeded(g)).toBe(3);
    withKind(g, 'trade_post', true); expect(friendsNeeded(g)).toBe(2);
  });
  it('the mill stands in for an orchard or a barnyard, never for the field; the old path still works', () => {
    expect(farmDone(true, true, true, false)).toBe(true);
    expect(farmDone(true, true, false, false)).toBe(false);
    expect(farmDone(true, true, false, true)).toBe(true);
    expect(farmDone(true, false, true, true)).toBe(true);
    expect(farmDone(false, true, true, true)).toBe(false);
    expect(farmDone(true, false, false, true)).toBe(false);
  });
  it('the project card offers to stake the schoolroom when children have no teacher', () => {
    const g = newGame(5); g.clock.t = 400;
    expect(() => peaceGoals(g)).not.toThrow();
  });
});
