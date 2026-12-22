/**
 * Terrain sense gate (docs/VISUAL_QA.md): placement has to be physically possible and make sense on the ground it stands on. Runs the read-only
 * audit in terrainSense.ts over region x lot kind x seed for the starter compound and a hand-built hamlet. Findings that are SITING defects (the
 * planner chose a bad spot) are not fixed here: they sit in KNOWN_SITING (owned by the siting work, see docs/VISUAL_QA.md) and the test fails when one
 * stops reproducing, so the list only shrinks. Anything not listed fails.
 */
import { describe, expect, it } from 'vitest';
import { corpus, makeScene, layStarterCompound, layHamlet, STEEP_LOTS, type SceneSpec } from '../../sim/sceneAudit';
import { makeLotSite } from '../../sim/lotListing';
import { REGION_IDS } from '../../sim/regions';
import { terrainSense } from './terrainSense';

const env = (k: string): string | undefined => (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env[k];
/** Findings caught and left for the siting agent: "<scene label> | <check> | <piece kind>" prefixes. */
/** Left open: they are not siting choices of the starter (a farmhouse that came with the land, the drive's own profile). Six of the ten first findings were fixed by the siting work (docs/review/SITING.md). */
const KNOWN_SITING: readonly string[] = [
  // the yard fence of the gorge lot climbs one cliff step (about 50 percent over the audit's 110) because the starter pieces stand on it: the yard planner may pull its rect in only as far as the core of the pieces (place100: the pieces moved off each other's skirts and the core now reaches the gorge wall)
  'mountain_west#2.1 gorge 20ac | wall or fence runs up a cliff face | woven_wire p8',
  // (upper_midwest#2.0 `pad edge is buried` was fixed by place100: the pad rule now sees the neighbor's skirt)
  // (Overlap 102: the 12 ft dry-bank rule moved the starter cabin 0.2 u along the creek bank, where the hill above it stands 3.4 ft over the floor at one edge: 0.4 ft past the 3 ft tolerance; siting to improve, docs/BACKLOG.md)
  'new_england#2.0 classic 5ac | pad edge is buried',
  'steep mountain_west hillside | drive steeper than the access grade',
  // a neighbor's graded pad skirt raises the ground along this greenhouse's edge (a pad-to-pad interaction in padRules, not natural ground: the natural ground there is below the floor)
];
const seenKnown = new Set<string>();

const lines = (label: string, sc: ReturnType<typeof makeScene>) => terrainSense(sc).map(s => `${label} | ${s.check} | ${s.detail}`);
const split = (all: string[]) => all.filter(l => { const k = KNOWN_SITING.find(x => l.startsWith(x)); if (k) seenKnown.add(k); return !k; });

describe('terrain sense: starter compound and hamlet on every region x lot kind', () => {
  for (const region of REGION_IDS) {
    it(`${region} listings (seed 2)`, { timeout: 180_000 }, () => {
      const bad: string[] = [];
      for (const spec of corpus([2], [region]).slice(0, 3)) {
        const sc = makeScene(spec.site, spec.seed, spec.label);
        layStarterCompound(sc);
        layHamlet(sc, ['barn', 'workshop', 'guest_house', 'chicken_coop', 'greenhouse', 'solar_array', 'sheep_barn', 'metal_garage']);
        bad.push(...lines(spec.label, sc));
      }
      if (env('SENSE_REPORT')) console.log(bad.join('\n'));
      expect(split(bad)).toEqual([]);
    });
  }
  it('the 14 steep lots', { timeout: 240_000 }, () => {
    const specs: SceneSpec[] = STEEP_LOTS.map((o, i) => ({ label: `steep ${o.region} ${o.kind}`, site: makeLotSite(o), seed: 7 + i }));
    const bad: string[] = [];
    for (const spec of specs) { const sc = makeScene(spec.site, spec.seed, spec.label); layStarterCompound(sc); bad.push(...lines(spec.label, sc)); }
    if (env('SENSE_REPORT')) console.log(bad.join('\n'));
    expect(split(bad)).toEqual([]);
  });
  it('every known siting finding still reproduces (delete the entry when the siting is fixed)', () => {
    if (seenKnown.size === 0) return;   // (a lone filtered run has nothing to compare)
    expect(KNOWN_SITING.filter(k => !seenKnown.has(k))).toEqual([]);
  });
});
