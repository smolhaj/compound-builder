/** What the felt layer asks of the built world (`HomesteadWorld.feltHost`), with the county road as it is drawn: its line, end and side road, its surface, its bridges, and the place's own drives. */
import { distToLine, DRIVE_W } from '../region/access';
import type { HomesteadWorld } from '../HomesteadWorld';
import type { PlaceHost } from './markPlacement';

export function feltHostOn(w: HomesteadWorld): PlaceHost {
  const drives = [w.access.driveQ, ...(w.secondDrive ? [w.secondDrive.pts] : [])], gaps = w.countyGaps;
  return {
    ...w.feltHost(), county: w.county, roadY: (x, z) => w.countyY(x, z),
    bridge: (z, pad) => gaps.some(g => z > g.z0 - pad && z < g.z1 + pad),
    drive: (x, z, pad) => drives.some(d => distToLine(d, x, z) < DRIVE_W / 2 + pad),
  };
}
