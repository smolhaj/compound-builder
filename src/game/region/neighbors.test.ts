import { creekDist } from '../../sim/creekLine';
import { describe, expect, it } from 'vitest';
import { ParcelTerrain, PARCEL_SIZE } from '../parcel/parcelTerrain';
import { FARM_ROAD_CLEAR, openWater, planNeighbors } from './neighbors';
import { countyRoad } from './countyRoad';
import { REGION_IDS } from '../../sim/regions';

describe('planNeighbors', () => {
  it('places a few spaced farms off the parcel on level, dry ground', () => {
    for (const seed of [1, 7, 42]) {
      const t = new ParcelTerrain(seed);
      const farms = planNeighbors(t);
      expect(farms.length).toBe(3);
      for (const f of farms) {
        expect(Math.max(Math.abs(f.x - PARCEL_SIZE / 2), Math.abs(f.z - PARCEL_SIZE / 2))).toBeGreaterThan(PARCEL_SIZE / 2 + 20);
        expect(creekDist(t.creek, f.x, f.z)).toBeGreaterThan(15);
      }
      for (let i = 0; i < farms.length; i++) for (let j = i + 1; j < farms.length; j++) {
        expect(Math.hypot(farms[i].x - farms[j].x, farms[i].z - farms[j].z)).toBeGreaterThan(59);
      }
      expect(planNeighbors(t)).toEqual(farms);
    }
  });

  it('keeps every yard off the county road and out of open water, in every region (Overlap 102)', { timeout: 60_000 }, () => {
    for (const region of REGION_IDS) for (const seed of [7, 11, 21]) {
      const t = new ParcelTerrain(seed, { region }), road = countyRoad(region, seed).x;
      const farms = planNeighbors(t, 3, road);
      expect(farms.length, `${region} ${seed}`).toBeGreaterThanOrEqual(1);
      for (const f of farms) {
        for (const dz of [-11, 0, 11]) expect(Math.abs(f.x - road(f.z + dz)), `${region} ${seed} yard on the road`).toBeGreaterThanOrEqual(FARM_ROAD_CLEAR);
        for (const [dx, dz] of [[0, 0], [11, 11], [-11, -11], [11, -11], [-11, 11]]) expect(openWater(t, f.x + dx, f.z + dz), `${region} ${seed} yard in water`).toBe(false);
      }
    }
  });
});
