/**
 * Aged places (Place 106): a grown place at years 5, 10 and 15 on real ground, with every world-level audit that reads drawn geometry: structures against the county road, the water, the drive and
 * the neighbors (overlapRows102), props, walls and trees through buildings, water clips, paths and routes through solids and water (collideAudit, including the ways people and trucks are sent),
 * and pieces floating over or buried in the ground (groundContact). The years differ in what the place has grown by then, laid by the showcase's own planner and the harness's placement:
 *   year 5   the starter ring and the first sheds and barn, two beds
 *   year 10  the full late kit (houses, workshop, garage, greenhouse, barn, cellar, tower) and a pier, tunnels, solar
 *   year 15  everything above plus the second ring, a pond, a helipad, the vehicle yard, sawmill, aquaponics, a terraced orchard and a cabin village
 * Default: two places x three ages. AGED106=1 runs every region (REGIONS=a,b, SEEDS=7,11 to narrow); AGED106_OUT=file appends the rows.
 */
import { describe, expect, it } from 'vitest';
import { buildAuditWorld, LATE_KINDS, type AuditWorld } from './harness';
import { rowsOfWorld, EXTRA } from './overlapRows102';
import { collideAll } from './collideAudit';
import { floatingFeet, floatingPieces } from './groundContact';
import { propsInBuildings, treesOnBuildings, wallsOnRoads, wallsThroughBuildings, waterClips } from './worldAudit';
import { CLASSIC } from '../../sim/site';
import { REGION_IDS, type RegionId } from '../../sim/regions';
import { makeLotSite } from '../../sim/lotListing';
import type { Site } from '../../sim/site';

const env = (k: string): string | undefined => (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env[k];
const FULL = !!env('AGED106');
const regions = (env('REGIONS')?.split(',') as RegionId[] | undefined) ?? (FULL ? [...REGION_IDS] : ['hill_country', 'new_england'] as RegionId[]);
const seeds = (env('SEEDS')?.split(',').map(Number)) ?? (FULL ? [7, 11] : [11]);

export interface Age { year: number; rings: number; late: boolean; extra: Array<[string, number, number]> }
export const AGES: Age[] = [
  { year: 5, rings: 1, late: false, extra: LATE_KINDS.slice(7, 13) },
  { year: 10, rings: 1, late: true, extra: EXTRA.slice(0, 4) },
  { year: 15, rings: 2, late: true, extra: EXTRA },
];

/** Every row the world-level audits find, as one string each. */
export function agedRows(a: AuditWorld, tag: string): string[] {
  const rows: string[] = [...rowsOfWorld(a, tag)];
  a.world.paths.update(a.g, 1e9);
  a.world.tick(0.1, 120, 200, 'auto' as never, undefined, 0);
  for (const h of collideAll(a.world, a.g)) rows.push(`${tag}\t${h.check}: ${h.detail}`);
  for (const [name, f] of [['prop in a building', propsInBuildings(a.world)], ['wall through a building', wallsThroughBuildings(a.world, a.g)], ['wall on a road', wallsOnRoads(a.world, a.g)], ['clip in the water', waterClips(a.world, a.g)]] as const) for (const r of f) rows.push(`${tag}\t${name}: ${r.what} ${r.detail}`);
  for (const t of treesOnBuildings(a.world)) rows.push(`${tag}\ttree on a building: ${t.what} at ${t.x.toFixed(1)}, ${t.z.toFixed(1)}`);
  for (const f of floatingPieces(a)) rows.push(`${tag}\tpiece floats or is buried: ${f.what} gap ${f.gap.toFixed(2)} at ${f.at[0].toFixed(1)}, ${f.at[1].toFixed(1)}`);
  for (const f of floatingFeet(a)) rows.push(`${tag}\tfoot floats: ${f.what} gap ${f.gap.toFixed(2)} at ${f.at[0].toFixed(1)}, ${f.at[1].toFixed(1)}`);
  return rows;
}

/** Findings logged, not fixed (docs/BACKLOG.md, place106): `match` is tested on the row; each reason says why it stays. The list can only shrink (a stale entry fails the test below). */
export const AGED_KNOWN: ReadonlyArray<{ match: RegExp; why: string; years: readonly number[] }> = [
  { years: [15], match: /^mountain_west gorge y15\tpiece floats or is buried: sawmill s40 gap 0\.0[6-9]/, why: 'the sawmill\'s log deck stands 4 in over the tolerance on the ground that falls away at the lip of the gorge lot; the sawmill\'s pad is only its body, the deck reaches past it' },
  { years: [10, 15], match: /^mountain_west gorge y(10|15)\tperson route through a solid: .*through a greenhouse/, why: 'a route into a greenhouse ends inside the glass at the gorge lot: the route finder takes the doorway side the probe does not know; check `walkRoute` hard test for greenhouses' },
];
const seenKnown = new Set<number>();
const known = (row: string): boolean => { const i = AGED_KNOWN.findIndex(k => k.match.test(row)); if (i >= 0) seenKnown.add(i); return i >= 0; };

const places: Array<[string, Site, number]> = [...regions.flatMap(r => seeds.map(s => [`${r} s${s}`, { ...CLASSIC, region: r } as Site, s] as [string, Site, number]))];
if (!FULL) places.push(['mountain_west gorge', makeLotSite({ region: 'mountain_west', kind: 'gorge', relief: 8, seed: 10 }), 10]);

/** `part` = [k, n]: this file runs every n-th (place, year) pair from k (agedPlaces106.test.ts to agedPlaces106c are [0,3] to [2,3]). */
export function agedShard(part: readonly [number, number]): void {
const cases = places.flatMap(([name, site, seed]) => AGES.map(age => [name, site, seed, age] as const)).filter((_, i) => i % part[1] === part[0]);
describe('aged places: years 5, 10 and 15', () => {
  for (const [name, site, seed, age] of cases) {
    it(`${name} year ${age.year}`, { timeout: 280_000 }, async () => {
      const a = buildAuditWorld(site, seed, 'built', age.rings, 'medium', age.late, age.extra);
      const rows = agedRows(a, `${name} y${age.year}`).filter(r => !known(r));
      const out = env('AGED106_OUT');
      if (out) { const mod = 'node:fs'; const fs = await (import(/* @vite-ignore */ mod) as Promise<{ appendFileSync(p: string, d: string): void }>); fs.appendFileSync(out, (rows.join('\n') || `${name} y${age.year}\tclean`) + '\n'); }
      if (!out || !FULL) expect(rows).toEqual([]);
    });
  }
});

it('every known aged finding still reproduces (delete the entry when it is fixed)', () => {
  if (seenKnown.size === 0) return;   // (a lone filtered run has nothing to compare)
  expect(AGED_KNOWN.map((_, i) => i).filter(i => !seenKnown.has(i) && cases.some(c => c[0].startsWith('mountain_west gorge') && AGED_KNOWN[i].years.includes(c[3].year)))).toEqual([]);
});
}
