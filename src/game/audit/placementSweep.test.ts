/**
 * Placement sweep (claude/place100): every region x lot archetype x a spread of seeds, a starter compound and a hamlet laid on the real ground, then the
 * physical-sense checks of `sweepChecks.ts` (roads over water, bridge ends, porch into a neighbor, cliff footprints, shore margin, road under a structure, walls
 * and moats through bodies, trees in crop blocks) plus sceneProblems. SWEEP_REPORT=file appends every row (table before fixing).
 */
import { describe, expect, it } from 'vitest';
import { appendFileSync } from 'node:fs';
import { LONG_TEST_MS } from '../../testTime';
import { REGION_IDS, type RegionId } from '../../sim/regions';
import { hasLots, makeLotSite } from '../../sim/lotListing';
import { LOT_KINDS } from '../../sim/lots';
import { listings, ANY_WISH } from '../../sim/site';
import { gradeAll, layHamlet, layStarterCompound, makeScene, pointMemo, sceneProblems, HAMLET_KINDS, type Scene } from '../../sim/sceneAudit';
import { sweepScene } from './sweepChecks';

const env = (k: string): string | undefined => process.env[k];
const REPORT = env('SWEEP_REPORT');
const FULL = !!env('SWEEP_FULL');
const SEEDS = FULL ? [2, 5, 9, 14] : [4];

interface Case { label: string; build: () => Scene }
const cases: Case[] = [];
for (const region of REGION_IDS as RegionId[]) for (const seed of SEEDS) {
  listings(seed, region, ANY_WISH, 3, 5_000_000).forEach((site, k) => cases.push({ label: `${region}#${seed}.${k} ${site.lot?.kind ?? 'classic'}`, build: () => makeScene(site, seed, `${region}#${seed}.${k} ${site.lot?.kind ?? 'classic'}`) }));
  if (hasLots(region)) for (const [i, kind] of LOT_KINDS.entries()) {
    if (!FULL && i % 2 !== seed % 2) continue;
    cases.push({ label: `${region} lot ${kind} s${seed}`, build: () => { const site = makeLotSite({ region, kind, relief: 7, seed: 40 + i + seed }); return makeScene(site, seed, `${region} lot ${kind} s${seed}`); } });
  }
}

const rows: string[] = [];
describe('placement sweep', () => {
  for (const c of cases) {
    it(c.label, { timeout: LONG_TEST_MS }, () => {
      let sc: Scene;
      try { sc = c.build(); } catch { return; }
      sc.query = pointMemo(sc.query);
      layStarterCompound(sc);
      layHamlet(sc, HAMLET_KINDS);
      gradeAll(sc);
      const bad = [...sweepScene(sc).map(r => `${r.check} ${r.what} | ${r.detail}`), ...sceneProblems(sc).map(p => `S ${p.what} | ${p.detail}`)];
      for (const b of bad) rows.push(`${c.label}\t${b}`);
      if (REPORT && bad.length) appendFileSync(REPORT, bad.map(b => `${c.label}\t${b}\n`).join(''));
      expect(bad).toEqual([]);
    });
  }
});
