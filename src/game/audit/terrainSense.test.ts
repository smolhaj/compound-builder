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
const KNOWN_SITING: readonly string[] = [
  'appalachia#2.0 hillside 5ac | stands under a cliff | solar_array',
  'appalachia#2.0 hillside 5ac | wall or fence spans a gully | woven_wire',
  'appalachia#2.0 hillside 5ac | wall or fence runs up a cliff face | woven_wire',
  'hill_country#2.1 classic 20ac | stands under a cliff | sheep_barn',
  'north_woods#2.1 bluff 20ac | wall or fence spans a gully | woven_wire',
  'upper_midwest#2.0 classic 5ac | pad edge is buried',
  'steep appalachia hillside | drive steeper than the access grade',
  'steep mountain_west hillside | drive steeper than the access grade',
  'steep north_woods bluff | stands under a cliff',
  'steep pnw hillside | wall or fence spans a gully | woven_wire',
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
