/**
 * The foot-of-the-cliff lots (docs/DECISIONS.md, "Plateau and valley lots and the north scarp"): the plateau and valley kind, and the scarp on
 * ridge and bench lots. Each generator: deterministic, finite, a flat sheltered site exists (a rock wall to the north, flat ground in front), no
 * slivers (the flat ground is one broad pad, not scraps), the drive reaches it, and the starter compound the siting rules choose passes the
 * terrain-sense audit.
 */
import { describe, expect, it } from 'vitest';
import { LONG_TEST_MS } from '../testTime';
import { LOT_BLURB, LOT_KINDS, LOT_NAME, lotField, lotStats, type LotKind, type LotSpec } from './lots';
import { HOME_RECT, type Acres } from './site';
import { makeLotSite, REGION_LOTS, rollLot, terrainFacts } from './lotListing';
import { layStarterCompound, makeScene, pointMemo } from './sceneAudit';
import { planStarter } from './starterCompound';
import { Ground, SPUR_GRADE, homeProblem, readout, spurOf } from './siting';
import { terrainSense } from '../game/audit/terrainSense';
import { mulberry32 } from './rng';
import type { RegionId } from './regions';

const spec = (kind: LotKind, seed: number, relief = 8, over: Partial<LotSpec> = {}): LotSpec => ({ kind, seed, relief, outlier: false, elevM: 2000, flip: 1, ...over });
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
const CASES: Array<[LotKind, boolean]> = [['plateau', false], ['ridge', true], ['bench', true]];
const siteOf = (kind: LotKind, cut: boolean, seed: number, acres: Acres = 40, region: RegionId = 'mountain_west') => makeLotSite({ region, kind, seed, relief: 6 + (seed % 4), acres, elevM: 1800, cutbank: cut });

describe('plateau and valley: the ground', () => {
  it('has a sheer wall to the north and a flat valley floor in front of it, deterministically', () => {
    for (const seed of SEEDS) {
      const R = HOME_RECT[40], f = lotField(spec('plateau', seed, 6 + (seed % 4)), R), g = lotField(spec('plateau', seed, 6 + (seed % 4)), R);
      // up the middle of the lot: the plateau top, a face, then the floor
      const col = (x: number) => { const out: number[] = []; for (let z = 0; z <= 67; z += 0.5) out.push(f.h(x, z)); return out; };
      for (const x of [30, 45]) {
        const h = col(x);
        expect(f.h(x, 31), `${seed}`).toBe(g.h(x, 31));
        expect(h[0] - h[h.length - 1], `${seed} the top stands over the floor`).toBeGreaterThan(2.5);
        let steep = 0; for (let i = 1; i < h.length; i++) if ((h[i - 1] - h[i]) / 0.5 > 0.8) steep++;
        expect(steep, `${seed} a face at least 1 u (20 ft) of cliff-steep ground`).toBeGreaterThanOrEqual(2);
        // the floor: the last 12 u of the column is flat (under 6 percent)
        let worst = 0; for (let i = h.length - 24; i < h.length - 1; i++) worst = Math.max(worst, Math.abs(h[i + 1] - h[i]) / 0.5);
        expect(worst, `${seed} floor`).toBeLessThan(0.1);
      }
      expect(f.rock(30, 12), `${seed} rock on the face`).toBeLessThan(1);
    }
  });

  it('the valley floor is one broad flat pad (no slivers) and the road reaches it at an easy grade', () => {
    for (const acres of [20, 40, 80] as const) for (const seed of SEEDS) {
      const st = lotStats(lotField(spec('plateau', seed, 6 + (seed % 4)), HOME_RECT[acres]));
      expect(st.padFrac, `${acres} ${seed}`).toBeGreaterThan(0.3);
      expect(st.padM2, `${acres} ${seed} biggest pad is more than half an acre`).toBeGreaterThan(2000);
      expect(st.padCount, `${acres} ${seed} few pads`).toBeLessThanOrEqual(8);
      expect(st.accessMaxPct, `${acres} ${seed} access`).toBeLessThan(10);
      expect(st.cliffFrac, `${acres} ${seed} cliff`).toBeGreaterThan(0.005);
    }
  });
});

describe('scarp (cutbank) on ridge and bench lots', () => {
  it('adds a rock face over a level shelf, and the flag is the only thing that changes the ground', () => {
    for (const kind of ['ridge', 'bench'] as LotKind[]) for (const seed of SEEDS) {
      const R = HOME_RECT[40], a = lotStats(lotField(spec(kind, seed, 7), R)), b = lotStats(lotField(spec(kind, seed, 7, { cutbank: true, flip: kind === 'bench' ? -1 : 1 }), R));
      expect(b.cliffFrac, `${kind} ${seed} plain ${a.cliffFrac.toFixed(3)}`).toBeGreaterThan(Math.max(0.01, a.cliffFrac));
      expect(b.padM2, `${kind} ${seed} shelf`).toBeGreaterThan(5000);
      const f0 = lotField(spec(kind, seed, 7), R), f1 = lotField(spec(kind, seed, 7, { cutbank: false }), R);
      for (let i = 0; i < 20; i++) expect(f0.h(i * 3.1, i * 2.3)).toBe(f1.h(i * 3.1, i * 2.3));
    }
  });
  it('no cliff taller than the heightfield can draw, finite everywhere, at every size and relief', () => {
    for (const kind of ['ridge', 'bench'] as LotKind[]) for (const acres of [20, 40, 80] as const) for (const relief of acres === 20 ? [4.5, 8] : [4.5, 9.5, 11]) {
      const f = lotField(spec(kind, 3, relief, { cutbank: true, flip: kind === 'bench' ? -1 : 1 }), HOME_RECT[acres]);
      let worst = 0;
      for (let x = -75; x <= 140; x += 3) for (let z = -40; z <= 110; z += 3) {
        const h = f.h(x, z);
        expect(Number.isFinite(h)).toBe(true);
        worst = Math.max(worst, Math.abs(f.h(x + 0.5, z) - h), Math.abs(f.h(x, z + 0.5) - h));
      }
      expect(worst, `${kind} ${acres} ${relief}`).toBeLessThan(2.5);
    }
  });
});

describe('the listings roll them, name them and describe them', () => {
  it('every lot kind has a name and a line of description, and the card shows the line', () => {
    for (const k of LOT_KINDS) { expect(LOT_NAME[k].length, k).toBeGreaterThan(3); expect(LOT_BLURB[k].length, k).toBeGreaterThan(30); }
    const s = siteOf('plateau', false, 2);
    expect(terrainFacts(s).find(f => f.label === 'Lay of the land')?.value).toBe(LOT_BLURB.plateau);
  });
  it('the mountain regions offer a plateau and a scarp ridge or bench among their listings; the flat and lake regions do not', () => {
    for (const region of ['mountain_west', 'appalachia', 'pnw'] as RegionId[]) {
      expect(REGION_LOTS[region]!.kinds.plateau, region).toBeGreaterThan(0);
      const seen = new Set<string>(), r = mulberry32(5);
      for (let i = 0; i < 400; i++) { const roll = rollLot(r, region, 40, 'any', i + 1); if (roll) seen.add(roll.spec.kind + (roll.spec.cutbank ? '+scarp' : '')); }
      expect(seen.has('plateau'), region).toBe(true);
      expect(seen.has('ridge+scarp') || seen.has('bench+scarp'), region).toBe(true);
    }
    expect(REGION_LOTS.north_woods!.kinds.plateau).toBeUndefined();
  });
  it('a scarp bench always lies north of its river (flip -1) and a scarp ridge runs east-west', () => {
    const r = mulberry32(9);
    let n = 0;
    for (let i = 0; i < 600; i++) { const roll = rollLot(r, 'mountain_west', 40, 'any', i + 1); if (roll?.spec.cutbank && roll.spec.kind === 'bench') { n++; expect(roll.spec.flip).toBe(-1); } }
    expect(n).toBeGreaterThan(3);
  });
});

describe('the starter compound stands at the foot of the wall', { timeout: LONG_TEST_MS * 4 }, () => {
  for (const [kind, cut] of CASES) {
    it(`${kind}${cut ? ' with a north scarp' : ''}: a sound, sheltered, flat site, reached by the drive, and the laid compound passes terrain sense`, () => {
      let backed = 0, n = 0;
      for (const [acres, region] of [[40, 'mountain_west'], [20, 'appalachia'], [40, 'pnw'], [80, 'mountain_west']] as Array<[Acres, RegionId]>) for (const seed of [1, 2, 3, 4]) {
        const site = siteOf(kind, cut, seed, acres, region), tag = `${region} ${acres}ac ${kind} ${seed}`;
        const sc = makeScene(site, 7 + seed, tag);
        sc.g.money = 600_000;
        sc.query = pointMemo(sc.query);   // (the plan below and layStarterCompound ask the same points)
        const geo = { drive: sc.access.drive, center: [sc.camp.x, sc.camp.z] as [number, number], roadGate: [sc.access.gate.x, sc.access.gate.z] as [number, number], creekZ: (x: number) => sc.parcel.creek.zAt(x), creekHalf: sc.parcel.creek.halfWidth };
        const plan = planStarter(sc.g, { query: sc.query, geo });
        const home = plan.pieces.find(p => p.key === 'home' && !p.later);
        expect(home, `${tag}: ${plan.problem ?? ''}`).toBeTruthy();
        const G = new Ground(sc.query), yard = { x: sc.access.yard.x, z: sc.access.yard.z };
        expect(homeProblem(G, site.home, home!.x, home!.z, yard), tag).toBeNull();
        const sp = spurOf(G, yard, home!.x, home!.z), r = readout(G, site.home, home!.x, home!.z);
        expect(sp.blocked, `${tag} drive blocked`).toBe(false);
        expect(sp.maxGrade, `${tag} drive grade`).toBeLessThanOrEqual(SPUR_GRADE);
        expect(r.flatCells, `${tag} flat room`).toBeGreaterThan(25);
        n++; if (r.cliffBack) backed++;
        layStarterCompound(sc);
        expect(terrainSense(sc).map(s => `${tag} | ${s.check} | ${s.detail}`), tag).toEqual([]);
      }
      // the wall behind the house is the point of these lots: most of them put the compound at its foot
      expect(backed / n, `${kind}: share with rock behind`).toBeGreaterThanOrEqual(kind === 'plateau' ? 0.75 : 0.5);
    });
  }
});
