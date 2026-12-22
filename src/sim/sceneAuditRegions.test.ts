import { describe, expect, it } from 'vitest';
import { corpus, makeScene, layStarterCompound, sceneProblems } from './sceneAudit';
import { REGION_IDS } from './regions';

/** The first block of the scene audit (sceneAudit.test.ts, which has the rest and the long comment on what it checks), split out so a second worker takes it. */
const fmt = (ps: Array<{ scene: string; what: string; detail: string }>) => ps.map(p => `${p.scene} | ${p.what} | ${p.detail}`);

describe('scene audit: the starter compound on every region\'s listings', () => {
  for (const region of REGION_IDS) {
    it(`${region}: six listings, each with what came with the land and the starter compound laid`, { timeout: 120_000 }, () => {
      const specs = corpus([1], [region]);
      const bad: string[] = [];
      for (const spec of specs) {
        const sc = makeScene(spec.site, spec.seed, spec.label);
        layStarterCompound(sc);
        bad.push(...fmt(sceneProblems(sc)));
      }
      expect(bad).toEqual([]);
    });
  }
});
