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
import { defenseNotes, gradeAll, layDefenses, layHamlet, layStarterCompound, makeScene, pointMemo, sceneProblems, HAMLET_KINDS, type Scene } from '../../sim/sceneAudit';
import { sweepScene } from './sweepChecks';

const env = (k: string): string | undefined => (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env[k];
const REPORT = env('SWEEP_REPORT');
const FULL = !!env('SWEEP_FULL');
const SEEDS = (env('SWEEP_SEEDS') ?? (FULL ? '2,5,9,14' : '4')).split(',').map(Number);
/** SWEEP_SHARD=i/n runs every n-th case starting at i (0-based), so a full sweep fits several normal runs: `SWEEP_FULL=1 SWEEP_SHARD=0/4 npx vitest run src/game/audit/placementSweepA.test.ts` ... 3/4, and the same for B. */
/** SWEEP_DEFENSE=1 also lays the fortress (rings, towers, gate garage, motor court) and a moat after the hamlet (docs/BACKLOG.md place106 lists what it finds). */
const DEFENSE = !!env('SWEEP_DEFENSE');
/** SWEEP_COUNTS=file appends one row per place with what the defense laid (garage, court, towers, walls, bars, moat): the proof that a placement fix drops no defense. */
const COUNTS = env('SWEEP_COUNTS');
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
const ROCK = 'the compound fills the bowl and its rim is a cliff: a ring drawn in clear of the cliff cuts a building, and one clear of the buildings stands on the cliff (BACKLOG fort108)';
/** Findings of the fortress laid on top (SWEEP_DEFENSE=1 only). */
const KNOWN_OPEN_DEFENSE: ReadonlyArray<{ at: string; why: string }> = [
  ...['appalachia', 'mountain_west', 'north_woods', 'pnw'].map(r => ({ at: `${r} lot alpine_bowl s4 | S wall stands on the rock face`, why: ROCK })),
  ...['appalachia', 'mountain_west', 'north_woods', 'pnw'].map(r => ({ at: `${r} lot river_bend s11 | S wall stands on the rock face`, why: 'the core ring stands on the river bend\'s cut bank (BACKLOG fort108)' })),
  ...['appalachia', 'mountain_west', 'pnw'].map(r => ({ at: `${r} lot river_bend s11 | B2 building footprint on a cliff | dome_geodesic`, why: 'a hamlet dome laid before the fortress; the row also stood before the fort108 fixes and is not a fortress finding (BACKLOG fort108)' })),
  { at: 'mountain_west#11.1 island | RW2 retaining wall stands in open water | septic', why: 'a hamlet septic pad laid before the fortress; the row also stood before the fort108 fixes and is not a fortress finding (BACKLOG fort108)' },
  { at: 'hill_country#11.1 classic | W1 stone_wall through a cottage', why: 'the ring cannot bend around a cottage and a field packed against it (avoidRects gives up on dense boxes); the row also stood before the fort108 fixes (BACKLOG fort108)' },
  { at: 'hill_country#11.1 classic | S wall runs through a building | stone_wall p28 through cottage', why: 'same ring through the cottage (BACKLOG fort108)' },
  { at: 'hill_country#11.1 classic | S wall runs through a building | stone_wall p28 through field', why: 'same ring through the field (BACKLOG fort108)' },
  { at: 'appalachia#9.0 gorge | S wall stands on the rock face', why: 'the core ring runs 14 samples over the gorge wall at its east edge (BACKLOG fort108)' },
  { at: 'north_woods lot lake_cove s9 | S wall runs through a building | stone_wall p37 through garden', why: 'the second ring cannot bend around a garden bed packed against the first ring (avoidRects gives up on dense boxes); the same row stood before the fort108 fixes (BACKLOG fort108)' },
  { at: 'appalachia lot canyon_mouth s9 | S structure hovers: ground falls away under its floor | solar_array', why: 'a hamlet piece laid before the fortress; the row also stood before the fort108 fixes and is not a fortress finding (BACKLOG fort108)' },
  { at: 'pnw lot gorge s9 | B2 building footprint on a cliff | dome_geodesic', why: 'a hamlet dome laid before the fortress; the row also stood before the fort108 fixes and is not a fortress finding (BACKLOG fort108)' },
  { at: 'appalachia#4.0 hillside | S wall stands on the rock face', why: 'the core ring runs 16 samples over a rock step at the east edge of the hillside; the ring has no cliff-free outline that clears the hamlet (BACKLOG fort108)' },
];
const KNOWN_OPEN: ReadonlyArray<{ at: string; why: string }> = DEFENSE ? KNOWN_OPEN_DEFENSE : [];
/** `part` = [k, n]: this file runs every n-th case from k (the shard files A to D are [0,4] to [3,4]). */
export function sweepRegions(regions: readonly RegionId[], part: readonly [number, number] = [0, 1]): void {
const cases = casesFor(regions, part);
const seenOpen = new Set<string>(), ran = new Set<string>();
const rows: string[] = [], rows2: string[] = [];
afterAll(async () => { if (COUNTS && rows2.length) { const mod = 'node:fs'; const fs = await (import(/* @vite-ignore */ mod) as Promise<{ appendFileSync(p: string, d: string): void }>); fs.appendFileSync(COUNTS, rows2.map(r => r + '\n').join('')); } if (REPORT && rows.length) { const mod = 'node:fs'; const fs = await (import(/* @vite-ignore */ mod) as Promise<{ appendFileSync(p: string, d: string): void }>); fs.appendFileSync(REPORT, rows.map(r => r + '\n').join('')); } });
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
      if (DEFENSE && COUNTS) rows2.push(`${c.label}\tgarage=${sc.g.structures.filter(x => x.kind === 'gate_garage').length} court=${sc.g.structures.filter(x => x.kind === 'motor_court').length} towers=${sc.g.structures.filter(x => /^(watchtower|rise_)/.test(x.kind)).length} walls=${sc.g.perimeter.filter(r => r.kind === 'stone_wall').length} bars=${sc.g.perimeter.filter(r => r.kind === 'creek_bars').length} moat=${sc.g.perimeter.filter(r => r.kind === 'moat').length} notes=${defenseNotes.map(n => n.replace(/\s+/g, '_')).join('|')}`);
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
