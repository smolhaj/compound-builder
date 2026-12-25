/**
 * The starter planner's quick search (spots scored first and judged from the best down, `sound` verdicts shared, searches remembered under `SiteQuery.rev`):
 * the same plan as judging every spot with every rule, and nothing remembered survives a change of anything the plan reads.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { LONG_TEST_MS } from '../testTime';
import { creekOff } from './creekLine';
import { planStructure } from './construction';
import { makeLotSite, REGION_LOTS } from './lotListing';
import type { LotKind } from './lots';
import type { RegionId } from './regions';
import { makeScene, pointMemo, type Scene } from './sceneAudit';
import { CLASSIC } from './site';
import { forgetStarterPlans, planStarter, spotStats, type StarterOpts } from './starterCompound';
import type { SiteQuery } from '../game/buildkit/kit';

const sceneOf = (region: RegionId, kind: LotKind | null, seed: number): Scene => {
  const site = kind ? makeLotSite({ region, kind, seed: seed * 5 + 1, relief: region === 'north_woods' ? 3 : 8, acres: 40, elevM: 1800 }) : { ...CLASSIC, region };
  const sc = makeScene(site, 7 + seed, `${region}/${kind ?? 'classic'}/${seed}`);
  sc.g.money = 600_000;
  sc.query = pointMemo(sc.query);
  return sc;
};
const geoOf = (sc: Scene): StarterOpts['geo'] => ({ drive: sc.access.drive, center: [sc.camp.x, sc.camp.z], roadGate: [sc.access.gate.x, sc.access.gate.z], creekZ: (x: number) => sc.parcel.creek.zAt(x), creekOff: (x: number, z: number) => creekOff(sc.parcel.creek, x, z), creekHalf: sc.parcel.creek.halfWidth });

beforeEach(() => forgetStarterPlans());

describe('the quick search against judging every spot', () => {
  const lots: Array<[RegionId, LotKind | null, number]> = [];
  for (const region of Object.keys(REGION_LOTS) as RegionId[]) (Object.keys(REGION_LOTS[region]?.kinds ?? {}) as LotKind[]).forEach((k, i) => { if (i % 5 === 0) lots.push([region, k, 1 + i % 2]); });
  for (const region of ['ozarks', 'plains', 'desert'] as RegionId[]) lots.push([region, null, 2]);
  for (const [region, kind, seed] of lots) {
    it(`${region} ${kind ?? 'classic'} ${seed}`, { timeout: LONG_TEST_MS }, () => {
      const sc = sceneOf(region, kind, seed), geo = geoOf(sc);
      const full = planStarter(sc.g, { query: sc.query, geo, exhaustive: true });
      forgetStarterPlans();
      const quick = planStarter(sc.g, { query: sc.query, geo });
      expect(quick).toEqual(full);
      // the second call (the chosen site is remembered) says what the first said
      expect(planStarter(sc.g, { query: sc.query, geo })).toEqual(quick);
      // and the same with the searches remembered: cold, then answered from memory
      const query: SiteQuery = { ...sc.query, rev: () => sc.label };
      forgetStarterPlans();
      expect(planStarter(sc.g, { query, geo })).toEqual(full);
      const run = spotStats.run;
      expect(planStarter(sc.g, { query, geo })).toEqual(full);
      expect(spotStats.run, 'nothing is searched twice').toBe(run);
    });
  }
});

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
