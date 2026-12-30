/** The dome shelter rule: when it holds, and every outside threat on Cozy (Standard and Hardcore: domeShelterStandard, domeShelterHardcore). */
import { describe, expect, it } from 'vitest';
import { place } from './raidTestKit';
import { domeCover, domeSupplies, domeImmune, personInside, OUTSIDE_THREATS, SHELTER_LINES, shelterLine } from './domeShelter';
import { kindOfCells, sizesOf } from './dome/tiers';
import { arcology, threatCases, under } from './domeShelterCases';

describe('the condition: standing, powered, barrier up, over the home', () => {
  it('a standing powered arcology over the home covers it', () => { expect(domeCover(under(1, 'hardcore'))).not.toBeNull(); });
  it('a sized arcology kind counts too', () => { expect(domeCover(under(1, 'standard', kindOfCells('arcology', sizesOf('arcology').at(-1)!)))).not.toBeNull(); });
  it('no dome, or a lower tier: no immunity', () => {
    expect(domeCover(place(1, 'hardcore', 'bare'))).toBeNull();
    for (const k of ['dome_earthen', 'dome_geodesic', 'dome_glass']) expect(domeCover(under(1, 'hardcore', k))).toBeNull();
  });
  it('a dome still going up gives nothing', () => { const g = under(1, 'hardcore'); const d = g.structures.find(s => s.id === 'dome1')!; d.finishedAt = null; d.stage = 2; expect(domeCover(g)).toBeNull(); });
  it('the arcology carries its own plant: no wiring, no solar array, no grid, shed or fried list can switch it off', () => {
    const g = under(1, 'hardcore'); g.utilities.fittings = []; g.structures = g.structures.filter(s => s.id !== 'sol'); g.disaster.tracks.grid = 0; g.utilities.fried.push('dome1');
    expect(domeCover(g)).not.toBeNull(); expect(domeSupplies(g)).toBe(true);
  });
  it('a panel down: the barrier is down', () => {
    const g = under(1, 'hardcore');
    g.raidDamage = [{ id: 'j', kind: 'panel', structure: 'dome1', x: 0, z: 0, hours: 10, done: 0, panels: 1 } as never];
    expect(domeCover(g)).toBeNull();
  });
  it('a dome out in the field, not over the home: no immunity', () => { expect(domeCover(arcology(place(1, 'hardcore', 'bare'), 'dome_arcology', [60, 60]))).toBeNull(); });
  it('someone out on a run, at work or taken is not inside', () => {
    const g = under(1, 'hardcore'), id = g.people[0].id;
    expect(personInside(g, id)).toBe(true);
    g.personState[0].task = 'away'; expect(domeImmune(g, 'raid', { personId: id })).toBe(false);
    g.personState[0].task = 'idle'; g.personState[0].needs.left = true; expect(domeImmune(g, 'raid', { personId: id })).toBe(false);
  });
  it('every threat kind has an in-world line', () => { for (const t of OUTSIDE_THREATS) { expect(SHELTER_LINES[t].length).toBeGreaterThan(20); expect(shelterLine(t)).toBeTruthy(); } });
});

threatCases('cozy');
