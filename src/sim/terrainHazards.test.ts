import { describe, expect, it } from 'vitest';
import { newGame, type GameState, type Structure } from './state';
import { makeLotSite } from './lotListing';
import { LOT_KINDS, type LotKind } from './lots';
import type { RegionId } from './regions';
import { HAZARD_KINDS, WORKS, bandOf, buyWork, groundFor, hazardDay, hazardFacts, hazardGrid, hazardLines, hazardOverlayNote, placementRiskLine, risksAt, structureRisks, toggleRider, workPrice, EVENTS } from './terrainHazards';
import { step } from './engine';
import { LOT_K } from './terrainHazardRisk';

const siteOf = (kind: LotKind, region: RegionId = 'mountain_west', seed = 3, cut = false) => makeLotSite({ region, kind, seed, relief: 8, acres: 40, elevM: 2300, cutbank: cut });
const add = (g: GameState, kind: string, x: number, z: number): Structure => {
  const st = { id: `t_${kind}_${g.structures.length}`, kind, x, z, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 } as Structure;
  g.structures.push(st); return st;
};

describe('terrain hazards: the numbers', () => {
  it('bands and odds are consistent', () => {
    expect(bandOf(0.005)).toBeNull(); expect(bandOf(0.02)).toBe('low'); expect(bandOf(0.05)).toBe('moderate'); expect(bandOf(0.1)).toBe('high');
  });
  it('every hazard has a work with a cut under 1 and a price', () => {
    for (const k of HAZARD_KINDS) { expect(WORKS[k].cut).toBeGreaterThan(0); expect(WORKS[k].cut).toBeLessThan(1); expect(WORKS[k].usd).toBeGreaterThan(0); }
  });
  it('is deterministic and finite across lots', () => {
    for (const kind of LOT_KINDS) for (const region of ['mountain_west', 'appalachia', 'pnw'] as RegionId[]) {
      const g = groundFor(siteOf(kind, region, 5));
      const a = risksAt(g, 30, 30, 'cottage'), b = risksAt(g, 30, 30, 'cottage');
      expect(a).toEqual(b);
      for (const r of a) { expect(Number.isFinite(r.pYear)).toBe(true); expect(r.pYear).toBeLessThanOrEqual(r.pBare + 1e-9); expect(r.pYear).toBeLessThan(0.5); }
    }
  });
  it('every lot kind named in the hazard tables is a real lot kind, and the newer kinds get hazard rows', () => {
    const names = new Set<string>(LOT_KINDS);
    for (const tbl of Object.values(LOT_K)) for (const k of Object.keys(tbl!)) expect(names.has(k), k).toBe(true);
    for (const k of ['canyon_mouth', 'alpine_bowl', 'river_bend', 'lake_cove'] as LotKind[]) expect(names.has(k)).toBe(true);
    const flood = (kind: LotKind) => groundFor(siteOf(kind, 'mountain_west', 5));
    expect(LOT_K.canyon_flood!.canyon_mouth).toBeGreaterThan(LOT_K.canyon_flood!.bench!);
    expect(LOT_K.ice_jam!.river_bend).toBeGreaterThan(LOT_K.ice_jam!.bench!);
    for (const k of ['canyon_mouth', 'alpine_bowl', 'river_bend', 'lake_cove'] as LotKind[]) {
      const g = flood(k);
      let any = false;
      for (let x = 4; x < 66 && !any; x += 4) for (let z = 4; z < 66 && !any; z += 4) any = risksAt(g, x, z, 'cottage').length > 0;
      expect(any, k).toBe(true);
    }
    const cg = flood('canyon_mouth');
    let cf = false;
    for (let x = 4; x < 66 && !cf; x += 4) for (let z = 4; z < 66 && !cf; z += 4) cf = risksAt(cg, x, z, 'cottage').some(r => r.kind === 'canyon_flood');
    expect(cf).toBe(true);
  });
  it('mitigation cuts the risk it names and no other', () => {
    const g = groundFor(siteOf('hillside', 'pnw', 4));
    let found = false;
    for (let x = 5; x < 60 && !found; x += 4) for (let z = 5; z < 60 && !found; z += 4) {
      const r = risksAt(g, x, z, 'cottage').find(q => q.kind === 'slump');
      if (!r || r.pBare < 0.03) continue;
      found = true;
      const m = risksAt(g, x, z, 'cottage', { works: new Set(['slump']), wall: true, drained: true }).find(q => q.kind === 'slump')!;
      expect(m.pYear).toBeLessThan(r.pBare * 0.1);
    }
    expect(found).toBe(true);
  });
  it('geometry matters: some spots on steep wet lots are exposed and some flat ones are clear', () => {
    const site = siteOf('hillside', 'pnw', 2);
    const grid = hazardGrid(site)!;
    const vals = Array.from(grid.worst);
    expect(Math.max(...vals)).toBeGreaterThan(0.03);
    expect(vals.filter(v => v < 0.01).length).toBeGreaterThan(vals.length * 0.1);
  });
  it('regions without the hazard have none', () => {
    const g = groundFor(siteOf('hillside', 'mountain_west', 2));
    expect(EVENTS.quake.plains).toBeLessThan(0.01);
    const arid = groundFor({ ...siteOf('hillside', 'mountain_west', 2), region: 'desert' });
    expect(risksAt(arid, 30, 30, 'cottage').every(r => r.kind !== 'avalanche')).toBe(true);
    void g;
  });
  it('the listing card and the placement line say it in words', () => {
    const facts = hazardFacts(siteOf('hillside', 'pnw', 2));
    expect(facts.length).toBeGreaterThan(0);
    for (const f of facts) expect(f.value).toMatch(/[a-z]/);
    expect(hazardFacts({ ...siteOf('hillside'), region: 'ozarks', lot: null }).some(f => f.label === 'Sinkhole')).toBe(true);
  });
});

describe('terrain hazards: in a game', () => {
  const mk = (diff: 'standard' | 'cozy' | 'hardcore', region: RegionId = 'pnw') => newGame(11, 105, 2027, { difficulty: diff, site: siteOf('hillside', region, 2) });
  it('Cozy and Hardcore never touch state', () => {
    for (const d of ['cozy', 'hardcore'] as const) {
      const g = mk(d); add(g, 'cottage', 30, 30);
      for (let i = 0; i < 400; i++) { g.clock.t += 1; expect(hazardDay(g)).toEqual([]); }
      expect(g.hazards).toBeUndefined();
      expect(hazardLines(g)).toEqual([]);
      expect(structureRisks(g, g.structures[g.structures.length - 1])).toEqual([]);
    }
  });
  it('works are bought, priced, refused when pointless, and cut the readout', () => {
    const g = mk('standard');
    g.money = 100000;
    // find an exposed spot
    const gr = groundFor(g.site); let spot: [number, number] | null = null;
    for (let x = 5; x < 60 && !spot; x += 3) for (let z = 5; z < 60 && !spot; z += 3) if (risksAt(gr, x, z, 'cottage').some(r => r.kind === 'slump' && r.pBare >= 0.03)) spot = [x, z];
    expect(spot).not.toBeNull();
    const st = add(g, 'cottage', spot![0], spot![1]);
    const before = structureRisks(g, st).find(r => r.kind === 'slump')!;
    expect(buyWork(g, st.id, 'slump')).not.toMatch(/^Cannot/);
    expect(g.money).toBe(100000 - workPrice('slump', 'cottage'));
    expect(buyWork(g, st.id, 'slump')).toMatch(/^Cannot/);
    const after = structureRisks(g, st).find(r => r.kind === 'slump')!;
    expect(after.pYear).toBeLessThan(before.pYear);
    expect(hazardLines(g).join(' ')).toMatch(/Landslide/);
    expect(hazardOverlayNote(g)).toBeTruthy();
    expect(placementRiskLine(g, spot![0], spot![1], 'cottage')).toMatch(/risk/);
  });
  it('the rider needs a policy', () => {
    const g = mk('standard');
    g.paper.insured = false;
    expect(toggleRider(g)).toMatch(/^Cannot/);
  });
  it('a slide warns first, and when it strikes an unworked house is knocked back', () => {
    const g = newGame(3, 60, 2027, { difficulty: 'standard', site: siteOf('hillside', 'pnw', 2) });
    let best: { x: number; z: number; p: number } | null = null;
    for (let x = 5; x < 60; x += 3) for (let z = 5; z < 60; z += 3) {
      const probe = add(g, 'cottage', x, z);
      const r = structureRisks(g, probe).find(q => q.kind === 'slump');
      g.structures.pop();
      if (r && (!best || r.pYear > best.p)) best = { x, z, p: r.pYear };
    }
    expect(best!.p).toBeGreaterThan(0.02);
    const st = add(g, 'cottage', best!.x, best!.z);
    // the first slide of the season is announced days ahead
    const first: string[] = [];
    for (let d = 0; d < 1500 && !first.length; d++) { g.clock.t += 1; first.push(...hazardDay(g)); }
    expect(first[0]).toMatch(/slope is moving|rattling|Avalanche|ice|creek|shock|pond/);
    // and when it comes, a building that rolls a hit is knocked back with a plain line
    let hit = false;
    for (let d = 0; d < 600 && !hit; d++) {
      g.clock.t += 1; g.hazards!.last = {}; g.hazards!.pending = [{ kind: 'slump', at: Math.floor(g.clock.t) }];
      if (hazardDay(g).some(l => /slid and took/.test(l))) hit = true;
    }
    expect(hit).toBe(true);
    expect(st.finishedAt).toBeNull();
  });
  it('a year of ordinary play still steps', () => {
    const g = mk('standard');
    for (let i = 0; i < 4 * 30; i++) step(g, 1);
    expect(Number.isFinite(g.money)).toBe(true);
  });
});
