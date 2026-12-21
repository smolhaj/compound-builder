import { describe, it, expect } from 'vitest';
import { animalGoal, pastureOf, type Home } from './livestockPlan';

const ring: Array<[number, number]> = [[10, 0], [24, 0], [24, 10], [10, 10], [10, 0]];
const run = { id: 'r1', kind: 'split_rail', pts: ring, gates: [{ at: 7, w: 0.8 }], finishedAt: 0 };
const barn: Home = { id: 'b', kind: 'barn', x: 0, z: 0, rot: 0, w: 2, d: 2, depth: 0 };

describe('pasture grazing (cosmetic)', () => {
  it('finds a closed stock fence with no dwelling in it', () => {
    expect(pastureOf([run], [0, 0], [])?.id).toBe('r1');
    expect(pastureOf([run], [0, 0], [[15, 5]])).toBeNull();
    expect(pastureOf([{ ...run, gates: [] }], [0, 0], [])).toBeNull();      // no gate, no way in
    expect(pastureOf([{ ...run, finishedAt: null }], [0, 0], [])).toBeNull();
    expect(pastureOf([{ ...run, kind: 'stone_wall' }], [0, 0], [])).toBeNull();
    expect(pastureOf([{ ...run, pts: ring.slice(0, 4) }], [0, 0], [])).toBeNull();
  });
  it('cattle graze inside it by day and go to the barn at night; pigs keep to the yard', () => {
    const pasture = pastureOf([run], [0, 0], []);
    const c = { pasture, hour: 12, raided: false, storm: false, house: [0, 5] as [number, number], clock: 10 };
    for (let i = 0; i < 6; i++) {
      const g = animalGoal({ id: `cow${i}`, kind: 'cow' }, [barn], c);
      expect(g.inside).toBe(false);
      expect(g.x).toBeGreaterThan(10); expect(g.x).toBeLessThan(24); expect(g.z).toBeGreaterThan(0); expect(g.z).toBeLessThan(10);
    }
    expect(animalGoal({ id: 'pig0', kind: 'pig' }, [barn], c).x).toBeLessThan(10);
    expect(animalGoal({ id: 'cow0', kind: 'cow' }, [barn], { ...c, hour: 22 }).inside).toBe(true);
  });
});
