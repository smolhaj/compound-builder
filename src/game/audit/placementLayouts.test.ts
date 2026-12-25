/**
 * The placement checks of placement.test.ts on places laid out another way (docs/layout/variety.md): a creek across the front, slantwise or behind, a corner lot's second
 * road, a bend, a shelterbelt, a mountain lot turned or mirrored. The full compound with its ring is built on each; nothing may stand in the water, on a road, in a tree or in a wall.
 */
import { describe, expect, it } from 'vitest';
import { LONG_TEST_MS } from '../../testTime';
import { creekDist } from '../../sim/creekLine';
import type { SiteLayout } from '../../sim/layout';
import { makeLotSite } from '../../sim/lotListing';
import type { RegionId } from '../../sim/regions';
import { CLASSIC, type Site } from '../../sim/site';
import { onCountyRoad } from '../region/countyRoad';
import { buildAuditWorld } from './harness';
import { crownsOverBuildings, propsInBuildings, treesOnBuildings, wallsOnRoads, wallsThroughBuildings, waterClips } from './worldAudit';

const flat = (region: RegionId, layout: SiteLayout, creek = true): Site => ({ ...CLASSIC, region, creek, layout });
const PLACES: Array<[string, Site, number]> = [
  ['new_england front creek', flat('new_england', { facing: 'S', creek: 'front', woods: 'left' }), 7],
  ['pnw diagonal creek', flat('pnw', { facing: 'W', creek: 'diagL', road: 'bendR', woods: 'front' }), 8],
  ['north_woods creek behind', flat('north_woods', { facing: 'N', creek: 'back' }), 4],
  ['plains corner lot, belt', flat('plains', { facing: 'N', road: 'cornerR', woods: 'belt', camp: 'left' }, false), 11],
  ['hill_country diagonal creek', flat('hill_country', { facing: 'E', creek: 'diagR', camp: 'back' }), 12],
  ['ozarks farm pond, dead-end road', flat('ozarks', { facing: 'N', road: 'deadR', woods: 'back', pond: 'yes' }, false), 7],
  ['new_england orchard, pond, side road across', flat('new_england', { facing: 'S', road: 'across', woods: 'orchard', pond: 'yes' }, false), 5],
  ['plains tee, pond', flat('plains', { facing: 'N', road: 'teeL', pond: 'yes', camp: 'back' }, false), 23],
  ['mountain plateau, road south', makeLotSite({ kind: 'plateau', seed: 14, layout: { facing: 'S' } }), 2],
  ['mountain river bend, road west', makeLotSite({ kind: 'river_bend', seed: 4, layout: { facing: 'W' } }), 3],
];

describe('placement on places laid out another way', () => {
  for (const [name, site, seed] of PLACES) it(name, { timeout: LONG_TEST_MS }, () => {
    const a = buildAuditWorld(site, seed, 'built', 1, 'medium', true), w = a.world, rows = (r: Array<{ what: string; detail: string }>) => r.map(x => `${x.what}: ${x.detail}`);
    expect(a.g.structures.length, 'a full compound').toBeGreaterThan(12);
    expect(rows(wallsOnRoads(w, a.g))).toEqual([]);
    expect(rows(wallsThroughBuildings(w, a.g))).toEqual([]);
    expect(rows(waterClips(w, a.g))).toEqual([]);
    expect(rows(propsInBuildings(w))).toEqual([]);
    expect(treesOnBuildings(w).map(t => `${t.what} (${t.x.toFixed(1)}, ${t.z.toFixed(1)})`)).toEqual([]);
    expect(crownsOverBuildings(w).map(c => `crown r ${c.r.toFixed(2)} at (${c.x.toFixed(1)}, ${c.z.toFixed(1)})`)).toEqual([]);
    // no tree in the channel or on either county road
    expect(w.treeSpecs.filter(t => w.parcel.hasStream && creekDist(w.parcel.creek, t.x, t.z) < w.parcel.creek.halfWidth * 0.8 && w.parcel.isCreek(t.x, t.z)).length, 'trees in the creek').toBe(0);
    expect(w.treeSpecs.filter(t => onCountyRoad(w.county, t.x, t.z)).length, 'trees on a road').toBe(0);
    if (site.layout?.pond) { expect(w.parcel.pond, 'the pond is dug').not.toBeNull(); expect(w.treeSpecs.filter(t => w.parcel.pondOff(t.x, t.z) < 0.4).length, 'trees in the pond').toBe(0); }
    for (const f of w.farms) expect(onCountyRoad(w.county, f.x, f.z, 8), 'a farm on a road').toBe(false);
  });
});
