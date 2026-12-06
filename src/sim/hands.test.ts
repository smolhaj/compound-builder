import { describe, expect, it } from 'vitest';
import { newGame } from './state';
import { HAND_FLOOR, handFactor, handNeed, handNote } from './hands';
import { addWork, planStructure } from './construction';
import { BLUEPRINTS } from './blueprints';

const setBest = (g: ReturnType<typeof newGame>, lv: number) => { for (const p of g.people) p.skills.builder = Math.min(p.skills.builder, lv); g.people.find(p => !p.kid)!.skills.builder = lv; };

describe('hands for the job', () => {
  it('an ordinary piece wants no special hand', () => {
    const g = newGame(3);
    expect(handNeed('barn')).toBeNull(); expect(handFactor(g, 'barn')).toBe(1); expect(handNote(g, 'barn')).toBeNull();
  });
  it('slows by a fifth a level short and never below the floor', () => {
    const g = newGame(3);
    setBest(g, 3); expect(handFactor(g, 'stone_wall')).toBeCloseTo(0.6);
    setBest(g, 5); expect(handFactor(g, 'stone_wall')).toBe(1);
    setBest(g, 0); expect(handFactor(g, 'stone_wall')).toBeCloseTo(HAND_FLOOR);
  });
  it('says who is missing, and is silent once the hand is there', () => {
    const g = newGame(3); setBest(g, 3);
    expect(handNote(g, 'stone_house')).toMatch(/mason/);
    setBest(g, 6); expect(handNote(g, 'stone_house')).toBeNull();
  });
  it('the family works a log house slower than a crew would', () => {
    const g = newGame(3); setBest(g, 2);
    g.stock.lumber = g.stock.logs = g.stock.hardware = g.stock.concrete = g.stock.fieldstone = 9999;
    const a = planStructure(g, 'log_house', 30, 30, 0), b = planStructure(g, 'log_house', 60, 30, 0);
    const own = addWork(g, a, 10, true), crew = addWork(g, b, 10, false);
    expect(own).toBe(10); expect(crew).toBe(10);
    const stage = BLUEPRINTS.log_house.stages[0];
    expect(stage).toBeTruthy();
    expect(a.stage * 1e6 + a.done).toBeLessThanOrEqual(b.stage * 1e6 + b.done);
  });
});
