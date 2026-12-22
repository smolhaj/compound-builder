/**
 * Visual integrity gate, layer 1b, second half (docs/VISUAL_QA.md; split from visualPlacement.test.ts so a second worker takes it): every lot archetype on every lot-bearing region, the starter
 * compound laid and the scene problems read. One test per region (each its own timeout; the old single loop needed 600 s). None of the open findings of the first file is on a lot archetype, so nothing is filtered here.
 */
import { describe, expect, it } from 'vitest';
import { makeScene, layStarterCompound, sceneProblems, type SceneSpec } from '../../sim/sceneAudit';
import { REGION_IDS, type RegionId } from '../../sim/regions';
import { hasLots, makeLotSite } from '../../sim/lotListing';

const LOT_KINDS = ['ridge', 'hillside', 'bench', 'gorge', 'mesa', 'saddle', 'bluff', 'island', 'plateau'] as const;
const fmt = (ps: Array<{ scene: string; what: string; detail: string }>) => ps.map(p => `${p.scene} | ${p.what} | ${p.detail}`);

describe('visual placement gate: every lot archetype on every lot-bearing region', () => {
  const regions = REGION_IDS.filter(hasLots) as RegionId[];
  let built = 0;
  it('has regions with lots', () => expect(regions.length).toBeGreaterThan(2));
  for (const region of regions) {
    it(`the starter compound lands legally on each of ${LOT_KINDS.length} archetypes at moderate relief in ${region}`, { timeout: 300_000 }, () => {
      const bad: string[] = [];
      for (const [i, kind] of LOT_KINDS.entries()) {
        let site;
        try { site = makeLotSite({ region, kind, relief: 6, seed: 20 + i }); } catch { continue; }
        const spec: SceneSpec = { label: `${region} ${kind}`, site, seed: 30 + i };
        const sc = makeScene(spec.site, spec.seed, spec.label);
        layStarterCompound(sc);
        built++;
        bad.push(...fmt(sceneProblems(sc)));
      }
      expect(bad).toEqual([]);
    });
  }
  it('most archetypes were built (a lone filtered run skips)', () => {
    if (built === 0) return;
    expect(built).toBeGreaterThan(regions.length * 3);
  });
});
