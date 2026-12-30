/** What the starter planner's memory is keyed on: a change of anything the plan reads is searched again (the quick search itself: starterPlanCache.test.ts). */
import { beforeEach, describe, expect, it } from 'vitest';
import { LONG_TEST_MS } from '../testTime';
import { planStructure } from './construction';
import { forgetStarterPlans, planStarter, spotStats, type StarterOpts } from './starterCompound';
import { geoOf, sceneOf } from './starterPlanKit';
import type { SiteQuery } from '../game/buildkit/kit';

beforeEach(() => forgetStarterPlans());

describe('what a remembered search is keyed on', () => {
  it('a change of any input is searched again and gives the plan of a planner with no memory', { timeout: LONG_TEST_MS * 2 }, () => {
    const sc = sceneOf('pnw', 'bench', 1), geo = geoOf(sc);
    // the ground can be changed under the query, as buying land, moving the road or digging a pond does; `rev` says so
    let ground = 0, bump = (_x: number, _z: number) => 0, shut = (_x: number, _z: number) => false, wet = (_x: number, _z: number) => false, off = (_x: number, _z: number) => false;
    const q: SiteQuery = { ...sc.query, height: (x, z) => sc.query.height(x, z) + bump(x, z), blocked: (x, z) => sc.query.blocked!(x, z) || shut(x, z), water: (x, z) => sc.query.water(x, z) || wet(x, z), owned: (x, z) => sc.query.owned(x, z) && !off(x, z) };
    const warm = (extra: Partial<StarterOpts> = {}) => planStarter(sc.g, { query: { ...q, rev: () => `pnw:${ground}` }, geo, ...extra });
    const cold = (extra: Partial<StarterOpts> = {}) => planStarter(sc.g, { query: q, geo, exhaustive: true, ...extra });
    const first = warm(), home = first.pieces.find(p => p.key === 'home' && !p.later)!, well = first.pieces.find(p => p.key === 'well' && !p.later)!;
    expect(home && well).toBeTruthy();
    const near = (p: { x: number; z: number }, r: number) => (x: number, z: number) => Math.hypot(x - p.x, z - p.z) < r;
    let seen = JSON.stringify(first), changed = 0;
    const check = (what: string, moves = true, extra: Partial<StarterOpts> = {}) => {
      warm(extra);
      const run = spotStats.run, a = warm(extra);
      expect(spotStats.run, `${what}: the second time is from memory`).toBe(run);
      expect(a, what).toEqual(cold(extra));
      const t = JSON.stringify(a);
      if (moves) { expect(t, `${what} moves something`).not.toBe(seen); changed++; }
      seen = t;
    };
    check('as it is', false);
    ground++; shut = near(home, 3); check('a road through the house');
    ground++; shut = () => false; wet = near(well, 2); check('water at the well');
    ground++; wet = () => false; off = near(home, 4); check('land not owned');
    ground++; off = () => false; bump = (x, z) => (near(home, 3)(x, z) ? 2 * Math.sin(3 * x) : 0); check('broken ground');
    ground++; bump = () => 0; check('back as it was');
    // the household and the place
    sc.g.seed += 1; check('another seed'); sc.g.seed -= 1; check('the seed again');
    const people = sc.g.people; sc.g.people = people.slice(0, 1); check('one person'); sc.g.people = people; check('everyone again');
    const deep = sc.g.site.gwDepth; sc.g.site.gwDepth = deep > 9 ? 3 : 30; check('water at another depth'); sc.g.site.gwDepth = deep; check('and back');
    const lot = sc.g.site.home; sc.g.site.home = { ...lot, x0: Math.max(lot.x0, home.x - 6) }; check('a smaller lot', false); sc.g.site.home = lot;
    // the camp and the end of the drive
    check('the camp moved', true, { geo: { ...geo, center: [sc.camp.x + 6, sc.camp.z + 5] } });
    check('the drive ends elsewhere', false, { geo: { ...geo, drive: [...geo.drive!.slice(0, -1), [sc.camp.x + 9, sc.camp.z - 9]] } });
    // what stands: added, moved, turned, taken away
    check('as at the start');
    const st = planStructure(sc.g, 'barn', well.x, well.z, 0); check('a barn on the well');
    st.x += 3; check('the barn moved'); st.rot = 1; check('the barn turned', false);
    st.unplaced = true; check('the barn not placed yet');
    // cash and dropped pieces do not move a spot: answered from memory, and what a planner that searches again says (both keep the site chosen first)
    sc.g.structures = sc.g.structures.filter(x => x !== st);
    const again = (extra: Partial<StarterOpts> = {}) => planStarter(sc.g, { query: q, geo, ...extra });
    warm(); again();
    const states: Array<[number, string[]]> = [[60_000, []], [600_000, ['garden']], [250_000, ['yard', 'solar']]];
    for (const [money, skip] of states) {
      sc.g.money = money;
      const run = spotStats.run, a = warm({ skip });
      expect(spotStats.run, `${money} dollars: from memory`).toBe(run);
      expect(a).toEqual(again({ skip }));
      expect(spotStats.run).toBeGreaterThan(run);
    }
    expect(changed).toBeGreaterThan(12);
  });

  it('a query that does not name its ground is never remembered', () => {
    const sc = sceneOf('ozarks', null, 2), geo = geoOf(sc);
    planStarter(sc.g, { query: sc.query, geo }); const hits = spotStats.hit;
    planStarter(sc.g, { query: sc.query, geo });
    expect(spotStats.hit).toBe(hits);
  });
});
