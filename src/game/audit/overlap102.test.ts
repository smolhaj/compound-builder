/**
 * Overlap probe 102 (docs/DECISIONS.md "Overlap 102"): numbers on a grown place for the things that must never share ground: a building or field on the county road, on the creek, on the
 * drive, on a neighbor's farmstead; a neighbor's yard on the county road or on the player's parcel road. OVERLAP102=1 prints the table (REGIONS=a,b SEEDS=7,11 to narrow); the
 * default run is two places and asserts zero findings.
 */
import { describe, expect, it } from 'vitest';
import { buildAuditWorld } from './harness';
import { overlapRows } from './overlapRows102';
import { REGION_IDS, type RegionId } from '../../sim/regions';
import { makeLotSite } from '../../sim/lotListing';
import { waterClips, propsInBuildings, wallsThroughBuildings, treesOnBuildings } from './worldAudit';

const env = (k: string): string | undefined => (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env[k];
const FULL = !!env('OVERLAP102');   // (the value is the file the table is appended to)
const regions = (env('REGIONS')?.split(',') as RegionId[] | undefined) ?? (FULL ? [...REGION_IDS] : ['ozarks', 'rust_belt'] as RegionId[]);
const seeds = (env('SEEDS')?.split(',').map(Number)) ?? (FULL ? [7, 11, 21] : [11]);
describe('overlap probe 102: grown place, structures against the road, the water, the drive and the neighbors', () => {
  for (const r of regions) for (const s of seeds) {
    it(`${r} seed ${s}`, { timeout: 240_000 }, () => {
      const rows = overlapRows(r, s);
      if (FULL) { const mod = 'node:fs'; void (import(/* @vite-ignore */ mod) as Promise<{ appendFileSync(p: string, d: string): void }>).then(fs => fs.appendFileSync(env('OVERLAP102') as string, (rows.join('\n') || `${r} s${s}\tclean`) + '\n')); }
      if (!FULL) expect(rows).toEqual([]);
    });
  }
});

describe('overlap probe 102: docks and boats on an island lot', () => {
  it('a pier is staked at the shore and nothing clips on the water side', { timeout: 240_000 }, () => {
    for (const [region, relief, seed] of [['north_woods', 6, 16], ['mountain_west', 8, 10]] as const) {
      const a = buildAuditWorld(makeLotSite({ region, kind: 'island', relief, seed }), seed, 'built', 1, 'medium', false, [['boat_dock', 0, 0], ['marina', 6, 6]]);
      const kinds = a.g.structures.map(s => s.kind);
      expect(kinds.some(k => k === 'boat_dock' || k === 'marina'), `${region}: a pier staked at the shore`).toBe(true);
      for (const f of [waterClips(a.world, a.g), propsInBuildings(a.world), wallsThroughBuildings(a.world, a.g), treesOnBuildings(a.world)]) expect(JSON.stringify(f), region).toBe('[]');
    }
  });
});
