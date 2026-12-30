/** A lot with money to plan on, for starterPlanCache.test.ts and starterPlanKeys.test.ts. */
import { creekOff } from './creekLine';
import { makeLotSite } from './lotListing';
import type { LotKind } from './lots';
import type { RegionId } from './regions';
import { makeScene, pointMemo, type Scene } from './sceneAudit';
import { CLASSIC } from './site';
import type { StarterOpts } from './starterCompound';

export const sceneOf = (region: RegionId, kind: LotKind | null, seed: number): Scene => {
  const site = kind ? makeLotSite({ region, kind, seed: seed * 5 + 1, relief: region === 'north_woods' ? 3 : 8, acres: 40, elevM: 1800 }) : { ...CLASSIC, region };
  const sc = makeScene(site, 7 + seed, `${region}/${kind ?? 'classic'}/${seed}`);
  sc.g.money = 600_000;
  sc.query = pointMemo(sc.query);
  return sc;
};
export const geoOf = (sc: Scene): StarterOpts['geo'] => ({ drive: sc.access.drive, center: [sc.camp.x, sc.camp.z], roadGate: [sc.access.gate.x, sc.access.gate.z], creekZ: (x: number) => sc.parcel.creek.zAt(x), creekOff: (x: number, z: number) => creekOff(sc.parcel.creek, x, z), creekHalf: sc.parcel.creek.halfWidth });
