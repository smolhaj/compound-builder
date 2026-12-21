/**
 * Overlap probe 102 (docs/DECISIONS.md "Overlap 102"): numbers on a grown place for the things that must never share ground: a building or field on the county road, on the creek, on the
 * drive, on a neighbor's farmstead; a neighbor's yard on the county road or on the player's parcel road. OVERLAP102=1 prints the table (REGIONS=a,b SEEDS=7,11 to narrow); the
 * default run is two places and asserts zero findings.
 */
import { describe, expect, it } from 'vitest';
import { buildAuditWorld } from './harness';
import { CLASSIC } from '../../sim/site';
import { REGION_IDS, type RegionId } from '../../sim/regions';
import { KIT, footprint } from '../buildkit/kit';
import { ROAD_W } from '../region/countyRoad';
import { distToLine } from '../region/access';
import { openWater } from '../region/neighbors';
import { makeLotSite } from '../../sim/lotListing';
import { waterClips, propsInBuildings, wallsThroughBuildings, treesOnBuildings } from './worldAudit';

const env = (k: string): string | undefined => (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env[k];
const FULL = !!env('OVERLAP102');   // (the value is the file the table is appended to)
const regions = (env('REGIONS')?.split(',') as RegionId[] | undefined) ?? (FULL ? [...REGION_IDS] : ['ozarks', 'rust_belt'] as RegionId[]);
const seeds = (env('SEEDS')?.split(',').map(Number)) ?? (FULL ? [7, 11, 21] : [11]);
/** Pieces that are ground or water by design: they may sit on the creek bank, over the drive's verge or beside the road. */
const WET_OK = /^(boat_dock|marina|pond|reservoir|micro_hydro|aquaponics|stilted)/;
const EXTRA: Array<[string, number, number]> = [['boat_dock', 26, 0], ['marina', 30, 6], ['polytunnel', -24, 6], ['high_tunnel', -24, -14], ['orchard_terraced', 20, -22], ['pond', 8, 24], ['solar_array', -30, 0], ['helipad', 30, -14], ['vehicle_yard', 26, 22], ['sawmill', -30, 20], ['aquaponics', 4, 30], ['cabin_village', -34, -24]];

export function overlapRows(region: RegionId, seed: number): string[] {
  const a = buildAuditWorld({ ...CLASSIC, region }, seed, 'built', 1, 'medium', true, EXTRA);
  const w = a.world, rows: string[] = [], P = w.parcel, tag = `${region} s${seed}`;
  const road = (x: number, z: number) => Math.abs(x - w.county.x(z));
  for (const st of a.g.structures) {
    if (st.unplaced) continue;
    const def = KIT[st.kind]; if (!def) continue;
    const fp = footprint(def, st.x, st.z, st.rot, false);
    let onRoad = Infinity, wet = 0, n = 0, onDrive = Infinity;
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) {
      const x = fp.x0 + (fp.x1 - fp.x0) * i / 4, z = fp.z0 + (fp.z1 - fp.z0) * j / 4;
      onRoad = Math.min(onRoad, road(x, z)); onDrive = Math.min(onDrive, distToLine(w.access.drive, x, z)); n++;
      if (openWater(P, x, z)) wet++;
    }
    if (onRoad < ROAD_W / 2) rows.push(`${tag}\t${st.kind} ${st.id}\ton the county road (${(onRoad * 20).toFixed(0)} ft from its center)`);
    if (wet && !WET_OK.test(st.kind) && !def.waterside) rows.push(`${tag}\t${st.kind} ${st.id}\ton water (${wet}/${n} samples)`);
    if (onDrive < 0.2 && !/^(vehicle_yard|motor_court|gate_garage|helipad|equipment_yard|barnyard)/.test(st.kind)) rows.push(`${tag}\t${st.kind} ${st.id}\tover the drive (${(onDrive * 20).toFixed(0)} ft from its line)`);
  }
  const farms = (w as unknown as { farms: Array<{ x: number; z: number }> }).farms;
  for (const f of farms) {
    const rd = road(f.x, f.z);
    if (rd < 10) rows.push(`${tag}\tneighbor farm at ${f.x.toFixed(0)}, ${f.z.toFixed(0)}\t${(rd * 20).toFixed(0)} ft from the county road center (yard is about 9 u across)`);
    if (openWater(P, f.x, f.z)) rows.push(`${tag}\tneighbor farm at ${f.x.toFixed(0)}, ${f.z.toFixed(0)}\ton water`);
  }
  return rows;
}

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
  it('a boat dock and a marina are staked at the shore and nothing clips on the water side', { timeout: 240_000 }, () => {
    for (const [region, relief, seed] of [['north_woods', 6, 16], ['mountain_west', 8, 10]] as const) {
      const a = buildAuditWorld(makeLotSite({ region, kind: 'island', relief, seed }), seed, 'built', 1, 'medium', false, [['boat_dock', 0, 0], ['marina', 6, 6]]);
      const kinds = a.g.structures.map(s => s.kind);
      expect(kinds, region).toContain('boat_dock');
      expect(kinds, region).toContain('marina');
      for (const f of [waterClips(a.world, a.g), propsInBuildings(a.world), wallsThroughBuildings(a.world, a.g), treesOnBuildings(a.world)]) expect(JSON.stringify(f), region).toBe('[]');
    }
  });
});
