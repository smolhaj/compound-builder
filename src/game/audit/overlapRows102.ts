/**
 * Overlap probe 102 rows (shared by overlap102.test.ts and agedPlaces106.test.ts): a grown place's structures against the county road, the water, the drive and the neighbors' farmsteads.
 */
import { buildAuditWorld, type AuditWorld } from './harness';
import { CLASSIC } from '../../sim/site';
import type { RegionId } from '../../sim/regions';
import { KIT, footprint } from '../buildkit/kit';
import { ROAD_W } from '../region/countyRoad';
import { distToLine } from '../region/access';
import { openWater } from '../region/neighbors';

/** Pieces that are ground or water by design: they may sit on the creek bank, over the drive's verge or beside the road. */
const WET_OK = /^(boat_dock|marina|pond|reservoir|micro_hydro|aquaponics|stilted)/;
export const EXTRA: Array<[string, number, number]> = [['boat_dock', 26, 0], ['marina', 30, 6], ['polytunnel', -24, 6], ['high_tunnel', -24, -14], ['orchard_terraced', 20, -22], ['pond', 8, 24], ['solar_array', -30, 0], ['helipad', 30, -14], ['vehicle_yard', 26, 22], ['sawmill', -30, 20], ['aquaponics', 4, 30], ['cabin_village', -34, -24]];

export function overlapRows(region: RegionId, seed: number): string[] {
  return rowsOfWorld(buildAuditWorld({ ...CLASSIC, region }, seed, 'built', 1, 'medium', true, EXTRA), `${region} s${seed}`);
}

/** The same rows for a world built by the caller (the aged places of agedPlaces106.test.ts). */
export function rowsOfWorld(a: AuditWorld, tag: string): string[] {
  const w = a.world, rows: string[] = [], P = w.parcel;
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

