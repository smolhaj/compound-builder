/** The places the road-mouth sweep looks at (roadMouth*.test.ts): real listings of the market, the old map with every road shape and creek, and every kind of lot. */
import type { CreekLay, RoadLay } from './layout';
import { LOT_KINDS } from './lots';
import { makeLotSite } from './lotListing';
import type { RegionId } from './regions';
import { driveMouth, sideMouth, GROUND_MOST, MOUTH_STEP } from './roadMouth';
import { MOUTH_CLEAR } from './roadState';
import { entrance2Range } from './sideRoad';
import { ANY_WISH, CLASSIC, listings, type Site } from './site';

export interface MouthCase { label: string; site: Site; seed: number }

const env = (k: string): string | undefined => (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env[k];
/** Game seeds whose listings are read (MOUTH_SEEDS=40 for a wide sweep). */
const SEEDS = Number(env('MOUTH_SEEDS') ?? 4);
/** Seeds of the lots of each kind. */
const LOT_SEEDS: readonly number[] = env('MOUTH_SEEDS') ? [1, 2, 3, 4, 5, 6, 7, 8] : [2, 3, 5];
const ROADS: RoadLay[] = ['bendL', 'bendR', 'cornerL', 'cornerR', 'across', 'teeL', 'teeR', 'deadL', 'deadR'];
const CREEKS: Array<CreekLay | undefined> = [undefined, 'diagL', 'diagR', 'front', 'back'];

/** Six listings a seed, as a player is offered them; with an entrance chosen at one end of the front line on every other one. */
export function listingCases(region: RegionId): MouthCase[] {
  const out: MouthCase[] = [];
  for (let seed = 1; seed <= SEEDS; seed++) listings(seed, region, ANY_WISH, 6, 5_000_000).forEach((site, k) => {
    out.push({ label: `${region}#${seed}.${k} ${site.lot?.kind ?? 'open'} ${site.acres}ac`, site, seed });
    if ((k + seed) % 2) { const h = site.home, z = h.z0 + (h.z1 - h.z0) * (0.2 + 0.6 * ((seed + k) % 4) / 3); out.push({ label: `${region}#${seed}.${k} ${site.lot?.kind ?? 'open'}, gate chosen at ${z.toFixed(0)}`, site: { ...site, entrance: z }, seed }); }
  });
  return out;
}
/** The forty as it always was, with each lay of the creek and each shape of the road (old saves and test starts). */
export function classicCases(region: RegionId): MouthCase[] {
  const out: MouthCase[] = [];
  for (const creek of CREEKS) for (const seed of [3, 7]) out.push({ label: `${region} old map, creek ${creek ?? 'across'}, seed ${seed}`, site: { ...CLASSIC, region, creek: true, layout: creek ? { creek } : undefined }, seed });
  for (const road of ROADS) out.push({ label: `${region} old map, ${road}`, site: { ...CLASSIC, region, creek: !/corner|across|tee/.test(road), layout: { road } }, seed: 7 });
  return out;
}
/** Every kind of lot in this region, on the seeds and reliefs the starter compounds are laid on (lotsMoreCases.ts); a creek on every other seed. */
export const lotCases = (region: RegionId, seeds: readonly number[] = LOT_SEEDS): MouthCase[] => LOT_KINDS.flatMap(kind => seeds.map(seed => ({
  label: `${region} lot ${kind} ${seed}`, site: makeLotSite({ region, kind, seed, relief: 6 + (seed % 4), acres: seed === 4 ? 5 : seed === 3 ? 20 : 40, elevM: 1800, creek: seed % 2 === 0 }), seed: 7 + seed,
})));


/** What is wrong at the mouths of a place, a line each (empty: nothing). */
export function mouthFaults(c: MouthCase): string[] {
  const out: string[] = [], m = driveMouth(c.site, c.seed);
  if (Math.abs(m.step) > MOUTH_STEP) out.push(`${c.label}: the road is ${(m.step / 0.05).toFixed(1)} ft over the drive at z ${m.z.toFixed(1)}`);
  if (m.deckOff < MOUTH_CLEAR) out.push(`${c.label}: a bridge ${m.deckOff < 0 ? 'over' : 'beside'} the mouth at z ${m.z.toFixed(1)} (${(m.deckOff / 0.05).toFixed(0)} ft)`);
  if (m.grade > m.gradeMost) out.push(`${c.label}: the drive leaves the road at ${(m.grade * 100).toFixed(0)}%`);
  if (m.ground > GROUND_MOST) out.push(`${c.label}: the ground under the drive is at ${(m.ground * 100).toFixed(0)}% near the mouth at z ${m.z.toFixed(1)}`);
  const r = entrance2Range(c.site);
  if (r) for (const f of [0.15, 0.8]) {
    const s = sideMouth(c.site, c.seed, r[0] + (r[1] - r[0]) * f)!;
    if (s.problem) continue;   // (the game does not offer it)
    if (Math.abs(s.step) > MOUTH_STEP) out.push(`${c.label}: the side road is ${(s.step / 0.05).toFixed(1)} ft over the second drive at x ${s.x.toFixed(1)}`);
    if (s.grade > s.gradeMost) out.push(`${c.label}: the second drive leaves the road at ${(s.grade * 100).toFixed(0)}%`);
    if (s.ground > GROUND_MOST) out.push(`${c.label}: the ground under the second drive is at ${(s.ground * 100).toFixed(0)}% near the mouth at x ${s.x.toFixed(1)}`);
  }
  return out;
}
