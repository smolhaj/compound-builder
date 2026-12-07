/**
 * Siting rules (docs/DECISIONS.md, "Siting the starter compound"): over every lot kind x seed x region the starter's home stands on sound ground
 * (the named rules), the scored siting is deterministic, and its site is never worse than the old rule's. Pieces that find no sound spot are "later",
 * never placed illegally.
 */
import { describe, expect, it } from 'vitest';
import { LONG_TEST_MS } from '../testTime';
import { makeLotSite, REGION_LOTS } from './lotListing';
import { makeScene } from './sceneAudit';
import { planStarter } from './starterCompound';
import { Ground, homeProblem, readout, siteScore, spurOf, sunProblem, FLOOD_RISE, SPUR_GRADE } from './siting';
import type { LotKind } from './lots';
import type { RegionId } from './regions';
import { KIT, PROBLEM_TEXT, type SiteQuery } from '../game/buildkit/kit';
import { siteProblem } from '../game/buildkit/underground';
import type { Rect } from './land';

const HOME: Rect = { x0: 0, z0: 0, x1: 67, z1: 67 };
const flatQ = (h: (x: number, z: number) => number, water: (x: number, z: number) => boolean = () => false): SiteQuery => ({ height: h, owned: () => true, water });

describe('named siting rules', () => {
  it('a flat dry field is sound', () => {
    const G = new Ground(flatQ(() => 0));
    expect(homeProblem(G, HOME, 30, 30, { x: 40, z: 30 })).toBeNull();
  });
  it('flood plain: low ground by the creek is refused, a bench above it is not', () => {
    const q = flatQ((x) => (x < 30 ? 0 : 1.2 + (x - 30) * 0.01), (x, z) => x < 22 && Math.abs(z - 30) < 40);
    const G = new Ground(q);
    expect(homeProblem(G, HOME, 25, 30, null)).toBe('flood_plain');
    expect(homeProblem(G, HOME, 34, 30, null)).toBeNull();
    expect(FLOOD_RISE).toBeGreaterThan(0);
  });
  it('rock-fall: no house at the foot of a tall cliff, one set back is fine', () => {
    // a cliff rising 4 u along x = 40 (a 4 u step over 1 u)
    const G = new Ground(flatQ(x => (x < 40 ? 0 : 8)));
    expect(homeProblem(G, HOME, 38, 30, null)).toBe('rockfall_zone');
    expect(homeProblem(G, HOME, 32, 30, null)).toBeNull();
  });
  it('the lip of a drop is refused', () => {
    const G = new Ground(flatQ(x => (x < 40 ? 0 : -4)));
    expect(homeProblem(G, HOME, 38, 30, null)).toBe('drop_edge');
  });
  it('no spur: a cliff or a creek across the way in, or a grade over the limit', () => {
    const wall = new Ground(flatQ(x => (x > 34.5 && x < 36.5 ? 5 : 0)));
    expect(homeProblem(wall, HOME, 20, 30, { x: 50, z: 30 })).toBe('no_spur');
    const steep = new Ground(flatQ(x => (x - 20) * 0.3));
    expect(spurOf(steep, { x: 20, z: 30 }, 28, 30).maxGrade).toBeGreaterThan(SPUR_GRADE);
    expect(homeProblem(steep, HOME, 28, 30, { x: 20, z: 30 })).toBe('no_spur');
  });
  it('winter shade: a ridge close to the south shades solar; the north side of a ridge does not', () => {
    const G = new Ground(flatQ((_x, z) => (z > 38 && z < 44 ? 5 : 0)));
    expect(sunProblem(G, 42, 30, 35)).toBe('hill_shade');
    expect(sunProblem(G, 42, 30, 10)).toBeNull();
  });
  it('a north-facing slope is refused for sun pieces', () => {
    const G = new Ground(flatQ((_x, z) => z * 0.2));
    expect(sunProblem(G, 42, 30, 30)).toBe('north_facing');
  });
  it('score: shelter from a rock face behind (north) and a flat pad beat open ground', () => {
    const open = new Ground(flatQ(() => 0));
    const backed = new Ground(flatQ((_x, z) => (z < 20 ? 4 : 0)));
    const a = siteScore(readout(open, HOME, 30, 30), 5, 0), b = siteScore(readout(backed, HOME, 30, 28), 5, 0);
    expect(b).toBeGreaterThan(a);
  });
});

const KIND_SEEDS: Array<[RegionId, LotKind]> = [];
for (const region of ['mountain_west', 'appalachia', 'pnw', 'north_woods'] as RegionId[]) for (const k of Object.keys(REGION_LOTS[region]?.kinds ?? {}) as LotKind[]) KIND_SEEDS.push([region, k]);

describe('the starter proposal on every lot kind', () => {
  it('valid, deterministic, never worse than the old site, never on unsound ground', { timeout: LONG_TEST_MS * 4 }, () => {
    let n = 0;
    for (const [region, kind] of KIND_SEEDS) for (const ls of [1, 2]) {
      const site = makeLotSite({ region, kind, seed: ls * 5 + 1, relief: region === 'north_woods' ? 3 : 8, acres: 40, elevM: 1800 });
      const sc = makeScene(site, 7 + ls, `${region}/${kind}/${ls}`);
      sc.g.money = 600_000;
      const geo = { drive: sc.access.drive, center: [sc.camp.x, sc.camp.z] as [number, number], roadGate: [sc.access.gate.x, sc.access.gate.z] as [number, number], creekZ: (x: number) => sc.parcel.creek.zAt(x), creekHalf: sc.parcel.creek.halfWidth };
      const G = new Ground(sc.query), yard = { x: sc.access.yard.x, z: sc.access.yard.z };
      const old = planStarter(sc.g, { query: sc.query, geo, legacy: true }), now = planStarter(sc.g, { query: sc.query, geo }), again = planStarter(sc.g, { query: sc.query, geo });
      const tag = sc.label;
      expect(JSON.stringify(again.pieces), tag).toBe(JSON.stringify(now.pieces));
      const hn = now.pieces.find(p => p.key === 'home' && !p.later), ho = old.pieces.find(p => p.key === 'home' && !p.later);
      if (hn) {
        expect(homeProblem(G, site.home, hn.x, hn.z, yard), tag).toBeNull();
        if (ho && !homeProblem(G, site.home, ho.x, ho.z, yard)) {
          const s = (p: { x: number; z: number }) => { const sp = spurOf(G, yard, p.x, p.z); return siteScore(readout(G, site.home, p.x, p.z), sp.lenU, sp.maxGrade); };
          expect(s(hn), tag).toBeGreaterThanOrEqual(s(ho) - 1e-9);
        }
        // solar and garden stand in sun
        for (const p of now.pieces.filter(x => !x.later && (x.key === 'solar' || x.key === 'garden'))) expect(sunProblem(G, 42, p.x, p.z), `${tag} ${p.key}`).toBeNull();
      } else expect(now.problem ?? now.pieces.some(p => p.later), tag).toBeTruthy();
      n++;
    }
    expect(n).toBe(KIND_SEEDS.length * 2);
  });
});

describe('hand placement asks the same physical rules', () => {
  const cottage = KIT.cottage, solar = KIT.solar_array, garden = KIT.garden;
  it('a dwelling at the foot of a cliff, on a flood plain or on a lip is refused with words', () => {
    const cliff = flatQ(x => (x < 40 ? 0 : 8));
    expect(siteProblem(cottage, 38, 30, 0, cliff, [])).toBe('rockfall_zone');
    expect(siteProblem(cottage, 30, 30, 0, cliff, [])).toBeNull();
    const lip = flatQ(x => (x < 40 ? 0 : -4));
    expect(siteProblem(cottage, 38, 30, 0, lip, [])).toBe('drop_edge');
    const creek = flatQ(() => 0, (x) => x < 22);
    expect(siteProblem(cottage, 25, 30, 0, creek, [])).toBe('flood_plain');
    expect(PROBLEM_TEXT.rockfall_zone).toMatch(/cliff/);
  });
  it('solar and a garden refuse a hill\'s winter shadow; a garden refuses a north-facing slope, solar does not mind it', () => {
    const ridge = flatQ((_x, z) => (z > 43 && z < 50 ? 5 : 0));   // (8 u south of the piece: far enough not to be a cliff over it, near enough to shade it)
    expect(siteProblem(solar, 30, 35, 0, ridge, [])).toBe('hill_shade');
    expect(siteProblem(garden, 30, 35, 0, ridge, [])).toBe('hill_shade');
    expect(siteProblem(solar, 30, 10, 0, ridge, [])).toBeNull();
    const north = flatQ((_x, z) => z * 0.1);
    expect(siteProblem(garden, 30, 30, 0, north, [])).toBe('north_facing');
    expect(siteProblem(solar, 30, 30, 0, north, [])).toBeNull();
  });
});
