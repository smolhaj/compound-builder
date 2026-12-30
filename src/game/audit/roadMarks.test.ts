/** The disasters' roadside set on real places, one of every road shape: on the county road and its shoulders as drawn, off the drive and the bridges, clear of the traffic's open lane (marks192). */
import { describe, expect, it } from 'vitest';
import type { DisasterKind } from '../../sim/disaster';
import { tracksAt, triggerDisaster } from '../../sim/disaster';
import { feltMarks } from '../../sim/felt/marks';
import type { SiteLayout } from '../../sim/layout';
import { makeLotSite } from '../../sim/lotListing';
import type { RegionId } from '../../sim/regions';
import { CLASSIC, type Site } from '../../sim/site';
import { LONG_TEST_MS } from '../../testTime';
import { distToLine } from '../region/access';
import { onCountyRoad, pastRoadEnd } from '../region/countyRoad';
import { placeMarks, touch, footOf } from '../felt/markPlacement';
import { feltHostOn } from '../felt/worldHost';
import { buildAuditWorld } from './harness';
import { offPavement } from './roadMovers';

const flat = (region: RegionId, layout: SiteLayout | undefined, creek = false): Site => ({ ...CLASSIC, region, creek, layout });
const PLACES: Array<[string, Site, number]> = [
  ['the old map, creek', flat('appalachia', undefined, true), 3],
  ['bendR over a slantwise creek', flat('pnw', { facing: 'W', road: 'bendR', creek: 'diagL' }, true), 8],
  ['cornerL', flat('hill_country', { facing: 'S', road: 'cornerL' }), 5],
  ['across', flat('new_england', { facing: 'S', road: 'across' }), 5],
  ['teeL', flat('plains', { facing: 'N', road: 'teeL' }), 23],
  ['deadR', flat('ozarks', { facing: 'N', road: 'deadR' }), 7],
  ['deadL, creek along the front', flat('appalachia', { facing: 'W', road: 'deadL', creek: 'front' }, true), 3],
  ['a mountain bend, road west', makeLotSite({ kind: 'river_bend', seed: 4, layout: { facing: 'W' } }), 3],
];
const KINDS: DisasterKind[] = ['invasion', 'zombies', 'mass_exodus', 'wildfire', 'cult_takeover', 'dam_flood', 'oil_shock', 'pandemic'];

describe('the roadside set of a disaster stands on the road the player sees', () => {
  for (const [name, site, seed] of PLACES) it(name, { timeout: LONG_TEST_MS }, () => {
    const { world: w, g } = buildAuditWorld(site, seed, 'bare'), h = feltHostOn(w), bad: string[] = [];
    let blocks = 0, camps = 0;
    for (const kind of KINDS) {
      const s = structuredClone(g);
      s.disaster.phase = 'peace'; triggerDisaster(s.disaster, 0, kind, s.seed, 14); s.disaster.hitAt = 20; s.clock.t = 27; s.disaster.tracks = tracksAt(s.disaster, 27);
      const marks = feltMarks(s, 7, null), placed = placeMarks(s, marks, h), at = new Map(marks.map(m => [m.id, m]));
      for (const p of placed.props) {
        const m = at.get(p.markId)!, f = footOf(p), tag = `${kind} ${m.kind} ${p.type} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`;
        if (m.anchor.at !== 'road' || !f) continue;
        const off = offPavement(w.county, p.x, p.z), past = pastRoadEnd(w.county, p.z);
        if (past && w.county.end?.kind === 'dead') bad.push(`${tag} past the end`);
        if (distToLine(w.access.driveQ, p.x, p.z) < 0.275 + Math.min(f.w, f.d)) bad.push(`${tag} on the drive`);
        if (!past && w.countyGaps.some(q => p.z > q.z0 && p.z < q.z1) && off < 3) bad.push(`${tag} on or under a bridge`);
        if (off > (m.kind === 'camp' ? 11 : 4)) bad.push(`${tag} is ${off.toFixed(1)} from the road`);
        const lat = (p.x - w.county.x(p.z)) * Math.cos(Math.atan(w.county.x(p.z + 0.5) - w.county.x(p.z - 0.5)));
        if (!past && lat < 0.03 + (p.type === 'figure' ? 0.06 : p.type === 'cone' ? 0.02 : 0) && onCountyRoad(w.county, p.x, p.z, 0.3)) bad.push(`${tag} in the open lane`);
        if (p.type === 'barrier') blocks++;
        if (p.type === 'tent') camps++;
      }
      placed.props.forEach((p, i) => { const a = footOf(p); if (a && !p.afloat) for (const q of placed.props.slice(i + 1)) { const b = footOf(q); if (b && !q.afloat && touch(a, b)) bad.push(`${kind}: a ${p.type} in a ${q.type}`); } });
      for (const p of placed.props) if (p.afloat && p.y < h.creekWaterY(p.x, p.z) - 1e-6) bad.push(`${kind}: ${p.type} under the water`);
    }
    expect(bad).toEqual([]);
    expect(blocks, 'roadblocks').toBeGreaterThan(name.includes('mountain') ? 0 : 4); expect(camps, 'tents').toBeGreaterThan(name.includes('mountain') ? 0 : 3);
  });
});
