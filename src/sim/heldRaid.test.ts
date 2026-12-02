import { describe, expect, it } from 'vitest';
import type { Battle } from './battleTypes';
import { decorateBreach } from './breach';
import { houseAssaultWanted, planHouseAssault } from './houseAssault';
import { LineDirector } from './raidDialogue';
import { yardSolid, SMALL_HOUSE, invasionBattle, gameWithWall } from './cutFixtures';

const withEnd = (b: Battle, result: 'repelled' | 'fled' | 'breached' | 'overrun'): Battle => ({ ...b, events: b.events.map(e => (e.kind === 'end' ? { ...e, result } : e)) });
const plan = (result: 'repelled' | 'fled' | 'breached' | 'overrun') => {
  const g = gameWithWall(), solid = yardSolid(g, [SMALL_HOUSE]);
  const dir = new LineDirector(5);
  const b = decorateBreach(withEnd(invasionBattle('crew', true), result), g.perimeter, { x: 0, z: 0 }, 5, false, dir);
  return { b, out: planHouseAssault(b, { box: SMALL_HOUSE, blocked: solid, seed: 5, dir, nameOf: id => id }) };
};

describe('a held raid does not play the house assault', () => {
  it('only an overrun (or a crew at the house door) wants the assault', () => {
    expect(houseAssaultWanted(withEnd(invasionBattle(), 'overrun'))).toBe(true);
    expect(houseAssaultWanted(withEnd(invasionBattle(), 'repelled'))).toBe(false);
    expect(houseAssaultWanted(withEnd(invasionBattle(), 'fled'))).toBe(false);
    // no raid facts (an older save's battle): breached keeps the old reading
    expect(houseAssaultWanted(withEnd(invasionBattle(), 'breached'))).toBe(true);
    const yard = { ...withEnd(invasionBattle(), 'breached'), raid: { reached: 'yard' } } as unknown as Battle;
    const house = { ...withEnd(invasionBattle(), 'breached'), raid: { reached: 'house' } } as unknown as Battle;
    expect(houseAssaultWanted(yard)).toBe(false);
    expect(houseAssaultWanted(house)).toBe(true);
    expect(houseAssaultWanted({ ...invasionBattle(), events: [{ t: 5, kind: 'end', result: 'overrun' }] })).toBe(false);   // no breach at all
  });
  it('held (repelled / fled): the battle comes back untouched, no kicked door, no house fight', () => {
    for (const r of ['repelled', 'fled'] as const) { const { b, out } = plan(r); expect(out).toBe(b); expect(out.invasion?.interior).toBeUndefined(); }
  });
  it('overrun still plans the house fight and stretches the scene', () => {
    const { b, out } = plan('overrun');
    expect(out).not.toBe(b);
    expect(out.duration).toBeGreaterThan(b.duration);
    expect(out.invasion?.interior).toBeTruthy();
  });
  it('breached with the crew holding only the yard (raid facts) does not play it', () => {
    const g = gameWithWall(), solid = yardSolid(g, [SMALL_HOUSE]), dir = new LineDirector(5);
    const b = { ...decorateBreach(invasionBattle('crew', true), g.perimeter, { x: 0, z: 0 }, 5, false, dir), raid: { reached: 'yard' } } as unknown as Battle;
    expect(planHouseAssault(b, { box: SMALL_HOUSE, blocked: solid, seed: 5, dir, nameOf: id => id })).toBe(b);
  });
});
