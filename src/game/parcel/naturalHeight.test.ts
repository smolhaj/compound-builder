import { describe, expect, it } from 'vitest';
import { makeLotSite, REGION_LOTS } from '../../sim/lotListing';
import type { LotKind } from '../../sim/lots';
import { REGIONS, type RegionId } from '../../sim/regions';
import { ANY_WISH, listings } from '../../sim/site';
import { PARCEL_SIZE, ParcelTerrain } from './parcelTerrain';

describe('ParcelTerrain.naturalH', () => {
  it('is the height of the whole read, bit for bit, in every region, on lots, laid-out places and farm ponds', () => {
    const places: Array<[string, ParcelTerrain]> = [];
    for (const region of Object.keys(REGIONS) as RegionId[]) {
      places.push([`${region} classic`, new ParcelTerrain(11, { region })]);
      for (const kind of Object.keys(REGION_LOTS[region]?.kinds ?? {}) as LotKind[]) {
        const s = makeLotSite({ region, kind, seed: 6, relief: 8, acres: 40, elevM: 1800, creek: true });
        places.push([`${region} ${kind}`, new ParcelTerrain(12, { creek: s.creek, timber: s.timber, region, lot: s.lot ?? null, home: s.home, layout: s.layout })]);
      }
      for (const s of listings(5, region, ANY_WISH, 4, 5_000_000)) places.push([`${region} listing`, new ParcelTerrain(5, { creek: s.creek, timber: s.timber, region, lot: s.lot ?? null, home: s.home, layout: s.layout })]);
    }
    let ponds = 0, turned = 0;
    for (const [label, t] of places) {
      let differ = 0;
      const same = (x: number, z: number) => { if (!Object.is(t.naturalH(x, z), t.natural(x, z).h)) differ++; };
      for (let i = 0; i < 1200; i++) {
        const a = i * 2.399963, r = 1.6 * Math.sqrt(i) * (i % 7 === 0 ? 8 : 1);
        same(PARCEL_SIZE / 2 + r * Math.cos(a), PARCEL_SIZE / 2 + r * Math.sin(a));
        if (t.pond) same(t.pond.x + (i % 40 - 20) * 0.7, t.pond.z + (i % 37 - 18) * 0.7);
      }
      if (t.pond) ponds++;
      if (t.creek.frame) turned++;
      expect(differ, label).toBe(0);
    }
    expect(ponds).toBeGreaterThan(0);
    expect(turned).toBeGreaterThan(0);
  });
});
