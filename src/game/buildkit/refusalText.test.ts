import { describe, expect, it } from 'vitest';
import { footprint, KIT, placementProblem, PROBLEM_TEXT, type SiteQuery } from './kit';

/** Playthru 109: what the placement ghost says when it is red must tell the player what is wrong and what to do. */
describe('placement refusal words', () => {
  const flat = (blocked: (x: number, z: number) => boolean, water: (x: number, z: number) => boolean = () => false): SiteQuery => ({ height: () => 0, owned: () => true, water, blocked });

  it('a piece on the drive or the camp ground is told so, not that it overlaps a building (there is none)', () => {
    const def = KIT.workshop, fp = footprint(def, 10, 10, 0, true), mid = (fp.x0 + fp.x1) / 2;
    const p = placementProblem(def, 10, 10, 0, flat(x => Math.abs(x - mid) < 0.2), []);
    expect(p).toBe('on_road');
    expect(PROBLEM_TEXT[p!]).toMatch(/drive|road/);
    expect(PROBLEM_TEXT[p!]).not.toMatch(/building/);
  });

  it('standing in a creek, pond or lake says water and how much dry bank it needs (it used to say "In the creek", on a lake too)', () => {
    const def = KIT.workshop, fp = footprint(def, 10, 10, 0, true), mid = (fp.x0 + fp.x1) / 2;
    const p = placementProblem(def, 10, 10, 0, flat(() => false, x => Math.abs(x - mid) < 0.2), []);
    expect(p).toBe('water');
    expect(PROBLEM_TEXT.water).toMatch(/dry/);
    expect(PROBLEM_TEXT.water).toMatch(/12 ft/);
  });

  it('every refusal has a sentence that is more than a label', () => {
    for (const [k, t] of Object.entries(PROBLEM_TEXT)) expect(t.length, k).toBeGreaterThan(24);
  });
});

describe('refusal words say what to do (UX 113)', () => {
  it.each(['too_steep', 'overlaps', 'near_water', 'thin_cover', 'too_deep'] as const)('%s names a move to make', k => {
    expect(PROBLEM_TEXT[k]).toMatch(/slide|move|turn|higher|flatter/i);
  });
});
