import { describe, expect, it } from 'vitest';
import { makeLotSite } from '../../sim/lotListing';
import { parcelFor, roadPlanFor } from '../../sim/roadState';
import { CLASSIC } from '../../sim/site';
import { TOWN_Y } from '../../engine/world/terrain/regionalLandscape';
import { creekYNear } from '../../sim/creekLine';
import { roadBedOf } from '../../sim/roadPlan';
import { bedMoves } from '../../sim/roadBed';

/** `isCreek` and `bedMoves` ask for the ground's height only where it can matter: the same answers as working it out everywhere (perf 156). */
describe('water and road-bed tests skip the ground height where nothing depends on it', () => {
  const sites = [{ ...CLASSIC, region: 'ozarks' as const }, makeLotSite({ kind: 'hillside', seed: 8, acres: 40, relief: 9, region: 'pnw', cutbank: true, elevM: 600 }), makeLotSite({ region: 'upper_midwest', kind: 'island', relief: 4, seed: 3 }), makeLotSite({ region: 'ozarks', kind: 'gorge', relief: 6, seed: 5 })];
  sites.forEach((site, k) => it(`site ${k}`, () => {
    const p = parcelFor(site, 7), bed = roadBedOf(roadPlanFor(site, 7, p));
    let wet = 0, moved = 0;
    for (let x = -80; x <= 80; x += 1.7) for (let z = -80; z <= 80; z += 1.7) {
      const h = p.naturalH(x, z), lake = p.lot?.lake;
      const was = (!!lake && h < TOWN_Y + lake.y + 0.02) || (!!p.pond && p.pondOff(x, z) < 0) || h < creekYNear(p.creek, x, z) - 0.01;
      if (p.isCreek(x, z) !== was) throw new Error(`water differs at ${x}, ${z}`);
      const b = bed.bbox, road = !bed.empty && x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3] && Math.abs(bed.apply(x, z, h).h - h) > 0.04;
      if (bedMoves(bed, p.naturalH.bind(p), x, z) !== road) throw new Error(`road bed differs at ${x}, ${z}`);
      wet += +was; moved += +road;
    }
    expect(wet + moved).toBeGreaterThan(0);
  }));
});
