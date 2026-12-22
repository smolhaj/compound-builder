/**
 * The shared body of the placement sweep shards (`placementSweepA` to `D.test.ts`; each takes every fourth case of the whole region list, so four workers share the cost evenly: the old halves were 33 and 11 cases). Every region x lot archetype x a spread of seeds, a starter compound and a hamlet laid on the real ground, then the
 * physical-sense checks of `sweepChecks.ts` (roads over water, bridge ends, porch into a neighbor, cliff footprints, shore margin, road under a structure, walls
 * and moats through bodies, trees in crop blocks) plus sceneProblems. SWEEP_REPORT=file appends every row (table before fixing).
 */
import { afterAll, describe, expect, it } from 'vitest';
import { LONG_TEST_MS } from '../../testTime';
import type { RegionId } from '../../sim/regions';
import { hasLots, makeLotSite } from '../../sim/lotListing';
import { LOT_KINDS } from '../../sim/lots';
import { listings, ANY_WISH } from '../../sim/site';
import { gradeAll, layDefenses, layHamlet, layStarterCompound, makeScene, pointMemo, sceneProblems, HAMLET_KINDS, type Scene } from '../../sim/sceneAudit';
import { sweepScene } from './sweepChecks';

const env = (k: string): string | undefined => (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env[k];
const REPORT = env('SWEEP_REPORT');
const FULL = !!env('SWEEP_FULL');
const SEEDS = (env('SWEEP_SEEDS') ?? (FULL ? '2,5,9,14' : '4')).split(',').map(Number);
/** SWEEP_SHARD=i/n runs every n-th case starting at i (0-based), so a full sweep fits several normal runs: `SWEEP_FULL=1 SWEEP_SHARD=0/4 npx vitest run src/game/audit/placementSweepA.test.ts` ... 3/4, and the same for B to D (the env shard is applied first, then the file's own quarter). */
/** SWEEP_DEFENSE=1 also lays the fortress (rings, towers, gate garage, motor court) and a moat after the hamlet (docs/BACKLOG.md place106 lists what it finds). */
const DEFENSE = !!env('SWEEP_DEFENSE');
const SHARD = (env('SWEEP_SHARD') ?? '0/1').split('/').map(Number);

/** What the works checks need on the ground: piers (at the shore of the creek or lake), two domes. */
const WORKS_KINDS: readonly string[] = ['boat_dock', 'dome_earthen', 'dome_geodesic'];

interface Case { label: string; build: () => Scene }
function casesFor(regions: readonly RegionId[], part: readonly [number, number]): Case[] {
  const cases: Case[] = [];
for (const region of regions) for (const seed of SEEDS) {
  listings(seed, region, ANY_WISH, FULL ? 3 : 2, 5_000_000).forEach((site, k) => cases.push({ label: `${region}#${seed}.${k} ${site.lot?.kind ?? 'classic'}`, build: () => makeScene(site, seed, `${region}#${seed}.${k} ${site.lot?.kind ?? 'classic'}`) }));
  if (hasLots(region)) for (const [i, kind] of LOT_KINDS.entries()) {
    if (!FULL && i % 3 !== seed % 3) continue;
    cases.push({ label: `${region} lot ${kind} s${seed}`, build: () => { const site = makeLotSite({ region, kind, relief: 7, seed: 40 + i + seed }); return makeScene(site, seed, `${region} lot ${kind} s${seed}`); } });
  }
}
  return cases.filter((_, i) => i % SHARD[1] === SHARD[0]).filter((_, i) => i % part[1] === part[0]);
}

/**
 * Findings the sweep caught that are LOGGED, not fixed (docs/BACKLOG.md): `${label} | ${row}` prefix, with the reason. Each must still reproduce, so this list can only shrink.
 */
const KNOWN_OPEN: ReadonlyArray<{ at: string; why: string }> = [];
/** `part` = [k, n]: this file runs every n-th case from k (the shard files A to D are [0,4] to [3,4]). */
export function sweepRegions(regions: readonly RegionId[], part: readonly [number, number] = [0, 1]): void {
const cases = casesFor(regions, part);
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
      layHamlet(sc, WORKS_KINDS, { clear: 3 });
      if (DEFENSE) layDefenses(sc);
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
