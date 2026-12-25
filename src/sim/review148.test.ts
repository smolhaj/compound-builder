import { describe, expect, it } from 'vitest';
import { LONG_TEST_MS } from '../testTime';
import type { SiteLayout } from './layout';
import { isRadioNews } from './radio';
import { sourceOf } from './threatJournal';
import { KIT } from '../game/buildkit/kit';
import { altitudeClimate, regionFor } from './climate';
import { facingsFor, lotLay } from './layout';
import { foldKey } from './logDigest';
import { makeLotSite, siteLot } from './lotListing';
import { sentenceName } from './kindName';
import { listings, ANY_WISH, CLASSIC } from './site';
import { makeScene } from './sceneAudit';
import { planStarter } from './starterCompound';
import { REGION_IDS } from './regions';
import { groundFor, NO_MIT, risksAt } from './terrainHazardRisk';
import type { Facing } from './compass';
import type { Battle } from './battleTypes';
import { raidReport } from './raidCutscene';
import { newGame, type GameState } from './state';

/** Review 148: defects found by reading the merged diff of #831 to #856, each with the input that showed it. */
describe('review 148', () => {
  it('the "wired" and "plumbed" lines fold for every building name, not only plain lower-case ones ("Mom\'s house", "Greenhouse (heated)")', () => {
    const names = Object.keys(KIT).map(sentenceName);
    expect(names.some(n => !/^[a-z ]+$/.test(n))).toBe(true);
    for (const n of names) { expect(foldKey(`The ${n} is plumbed: water on tap.`), n).toBe('plumbed'); expect(foldKey(`The ${n} is wired: lights on.`), n).toBe('wired'); }
  });

  it('a name that starts with an acronym keeps it in a sentence ("The RV (Class C) is finished", not "rV")', () => {
    expect(sentenceName('rv_camper')).toMatch(/^RV/); expect(sentenceName('well_drilled')).toMatch(/^drilled/);
  });

  const lay = (kind: 'river_bend' | 'plateau' | 'hillside', facing: Facing) => makeLotSite({ kind, seed: 11, relief: 9, layout: { facing } });

  it('ground hazards read the lot as it lies: a mirrored or turned lot never gets the ground of the same lot laid the first way', () => {
    for (const f of ['E', 'W', 'S'] as const) {
      const s = lay('river_bend', f), a = groundFor(s).field!, b = siteLot(s)!.field;
      for (let x = 2; x < 67; x += 9) for (let z = 2; z < 67; z += 9) expect(a.h(x, z), `${f} ${x},${z}`).toBeCloseTo(b.h(x, z), 9);
    }
  });

  it('a lot turned a quarter has the same ground hazards at the same spot of the land (the creek bed is read along the creek)', () => {
    const e = lay('river_bend', 'E'), s = lay('river_bend', 'S'), ge = groundFor(e), gs = groundFor(s);
    expect(lotLay(e.lot!, 'S')).toEqual({ turn: true });
    let n = 0;
    for (let x = 4; x < 67; x += 3) for (let z = 4; z < 67; z += 3) {
      const at = (g: typeof ge, px: number, pz: number) => risksAt(g, px, pz, 'cottage', NO_MIT, false).filter(r => r.kind !== 'sinkhole').map(r => `${r.kind} ${r.pYear.toFixed(6)}`).sort();
      const want = at(ge, x, z);
      n += want.length;
      expect(at(gs, z, 67 - x), `${x},${z}`).toEqual(want);   // (the turn lays the shape's north side at the back)
    }
    expect(n).toBeGreaterThan(20);
  });

  it('the climate of a lot is its own facing\'s, whichever facing of the same ground was read first', () => {
    let n = 0;
    for (let seed = 1; seed <= 40 && n < 3; seed++) {
      const at = (facing: Facing) => makeLotSite({ kind: 'hillside', seed, relief: 14, layout: { facing } }), sun = (f: Facing) => siteLot(at(f))!.stats.sun;
      if (!(sun('S') >= 1.08 && sun('N') <= 0.93)) continue;
      n++;
      const south = regionFor(at('S')).frost, north = regionFor(at('N')).frost;
      expect(altitudeClimate(at('S'))!.notes.join(' '), `${seed}`).toMatch(/south-facing/); expect(altitudeClimate(at('N'))!.notes.join(' '), `${seed}`).toMatch(/north-facing/);
      expect(north[0]).toBeGreaterThan(south[0]);   // slower to thaw
    }
    expect(n).toBeGreaterThan(0);
  });

  it('the fallback lot the agent finds never faces its slope north in hill country', () => {
    let n = 0;
    for (const region of REGION_IDS) for (let seed = 1; seed <= 60; seed++) for (const l of listings(seed, region, ANY_WISH, 6, 30_000)) if (l.name === 'Two Mile Road lot' && !l.lot && l.acres === 5) { n++; expect(facingsFor(region, null, 5), `${region} ${seed}`).toContain(l.layout!.facing); }
    expect(n).toBeGreaterThan(20);
  });

  it('a rumor noted before save v161 ("Someone at the crossroads says ...", no colon) still counts for its source', () => {
    expect(sourceOf('Someone at the crossroads says the bridge is out.')).toBe('none');
    expect(sourceOf('Someone at the crossroads says: the bridge is out.')).toBe('none');
    expect(isRadioNews('Someone at the crossroads says the bridge is out.')).toBe(true);
    expect(sourceOf('Frost likely tonight.')).toBeNull();
  });

  it('the starter compound is sited for the lay of the place: the same listing with another layout does not reuse the first one\'s spot', { timeout: LONG_TEST_MS }, () => {
    const lays: SiteLayout[] = [{ facing: 'E' }, { facing: 'S', creek: 'diagL' }, { facing: 'W', creek: 'back', camp: 'front' }];
    for (const seed of [1, 2]) {
      const go = (layout: SiteLayout, id: string): string[] => {
        const sc = makeScene({ ...CLASSIC, id, region: 'mountain_west', layout }, seed, 'review148'); sc.g.money = 600_000;
        const geo = { drive: sc.access.drive, center: [sc.camp.x, sc.camp.z] as [number, number], roadGate: [sc.access.gate.x, sc.access.gate.z] as [number, number] };
        return planStarter(sc.g, { query: sc.query, geo }).pieces.map(p => `${p.kind}@${p.x},${p.z}`);
      };
      for (let i = 0; i < 3; i++) expect(go(lays[i], 'same'), `${seed} ${JSON.stringify(lays[i])}`).toEqual(go(lays[i], `own${i}`));
    }
  });

  it('the raid card keeps the dead in its words when only some of the fight\'s deaths were softened to wounds', () => {
    const g = newGame(5);
    const st = (n: number): GameState => { const h = structuredClone(g); for (let i = 0; i < n; i++) h.personState[i].needs.died = 1; return h; };
    const after = st(1);
    after.gate.battle = { units: g.people.slice(0, 3).map((p, i) => ({ id: `h_${i}`, side: 'home', x: 0, z: 0, post: 'open', personId: p.id })), duration: 10, result: 'overrun', events: [0, 1, 2].map(i => ({ t: i + 1, kind: 'death', unit: `h_${i}` })),
      raid: { result: 'overrun', linePassed: true, loot: [], fires: [], hostages: [], loss: { yard: [], house: [], people: { killed: 3, wounded: 0, taken: 0, held: 0, spared: 0 } } } } as unknown as Battle;
    const r = raidReport(g, after, { title: 'Overrun', text: 'The crew overran the houses. People: 3 killed.', tone: 'bad', lines: [] });
    expect(r.killed).toHaveLength(1);
    expect(r.text).toContain('1 killed'); expect(r.text).toContain('2 badly wounded'); expect(r.text).not.toContain('3 killed');
    const family = r.breakdown!.lines.filter(l => l.layer === 'family').map(l => l.text).join(' ');
    expect(family).toMatch(/2 people in the family went down badly wounded/); expect(family).toMatch(/1 person in the family (was killed|died)/);
  });
});
