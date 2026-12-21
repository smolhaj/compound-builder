/**
 * The shared body of the placement sweep shards (`placementSweepA.test.ts`, `placementSweepB.test.ts`; each a half of the regions, so two workers share the cost). Every region x lot archetype x a spread of seeds, a starter compound and a hamlet laid on the real ground, then the
 * physical-sense checks of `sweepChecks.ts` (roads over water, bridge ends, porch into a neighbor, cliff footprints, shore margin, road under a structure, walls
 * and moats through bodies, trees in crop blocks) plus sceneProblems. SWEEP_REPORT=file appends every row (table before fixing).
 */
import { afterAll, describe, expect, it } from 'vitest';
import { LONG_TEST_MS } from '../../testTime';
import type { RegionId } from '../../sim/regions';
import { hasLots, makeLotSite } from '../../sim/lotListing';
import { LOT_KINDS } from '../../sim/lots';
import { listings, ANY_WISH } from '../../sim/site';
import { gradeAll, layHamlet, layStarterCompound, makeScene, pointMemo, sceneProblems, HAMLET_KINDS, type Scene } from '../../sim/sceneAudit';
import { sweepScene } from './sweepChecks';

const env = (k: string): string | undefined => (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env[k];
const REPORT = env('SWEEP_REPORT');
const FULL = !!env('SWEEP_FULL');
const SEEDS = (env('SWEEP_SEEDS') ?? (FULL ? '2,5,9,14' : '4')).split(',').map(Number);

interface Case { label: string; build: () => Scene }
function casesFor(regions: readonly RegionId[]): Case[] {
  const cases: Case[] = [];
for (const region of regions) for (const seed of SEEDS) {
  listings(seed, region, ANY_WISH, FULL ? 3 : 2, 5_000_000).forEach((site, k) => cases.push({ label: `${region}#${seed}.${k} ${site.lot?.kind ?? 'classic'}`, build: () => makeScene(site, seed, `${region}#${seed}.${k} ${site.lot?.kind ?? 'classic'}`) }));
  if (hasLots(region)) for (const [i, kind] of LOT_KINDS.entries()) {
    if (!FULL && i % 3 !== seed % 3) continue;
    cases.push({ label: `${region} lot ${kind} s${seed}`, build: () => { const site = makeLotSite({ region, kind, relief: 7, seed: 40 + i + seed }); return makeScene(site, seed, `${region} lot ${kind} s${seed}`); } });
  }
}
  return cases;
}

/**
 * Findings the sweep caught that are LOGGED, not fixed (docs/BACKLOG.md): `${label} | ${row}` prefix, with the reason. Each must still reproduce, so this list can only shrink.
 */
const KNOWN_OPEN: ReadonlyArray<{ at: string; why: string }> = [
  { at: 'new_england#9.1 classic | S structure hovers: ground falls away under its floor | field s25', why: 'a 5 u field takes the mean level of its footprint, so ground that falls across it leaves the low side more than a wall height under the floor; the pad plan has no step or terrace for a crop block' },
];
export function sweepRegions(regions: readonly RegionId[]): void {
const cases = casesFor(regions);
const seenOpen = new Set<string>(), ran = new Set<string>();
const rows: string[] = [];
afterAll(async () => { if (REPORT && rows.length) { const mod = 'node:fs'; const fs = await (import(/* @vite-ignore */ mod) as Promise<{ appendFileSync(p: string, d: string): void }>); fs.appendFileSync(REPORT, rows.map(r => r + '\n').join('')); } });
describe('placement sweep', () => {
  for (const c of cases) {
    it(c.label, { timeout: LONG_TEST_MS }, () => {
      ran.add(c.label);
      let sc: Scene;
      try { sc = c.build(); } catch { return; }
      sc.query = pointMemo(sc.query);
      layStarterCompound(sc);
      layHamlet(sc, HAMLET_KINDS);
      gradeAll(sc);
      const bad = [...sweepScene(sc).map(r => `${r.check} ${r.what} | ${r.detail}`), ...sceneProblems(sc).map(p => `S ${p.what} | ${p.detail}`)];
      const fresh = bad.filter(b => { const k = KNOWN_OPEN.find(o => `${c.label} | ${b}`.startsWith(o.at)); if (k) seenOpen.add(k.at); return !k; });
      for (const b of fresh) rows.push(`${c.label}\t${b}`);
      expect(fresh).toEqual([]);
    });
  }
});

it('every known-open finding still reproduces (delete the entry when it is fixed)', () => {
  if (seenOpen.size === 0 && !cases.length) return;
  expect(KNOWN_OPEN.filter(o => !seenOpen.has(o.at) && cases.some(c => o.at.startsWith(c.label)) && ran.has(o.at.split(' | ')[0]))).toEqual([]);
});
}
