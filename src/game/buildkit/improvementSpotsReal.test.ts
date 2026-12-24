import { describe, expect, it } from 'vitest';
import { improvementSpots } from './improvementSpots';
import { KIT, placementProblem, type SiteQuery } from './kit';

/** Playthru 109: a joiner's home (a rig, a modular home, a cabin) is sited by the sim near the house, then re-checked against the terrain once. */
describe('joiner home siting', () => {
  it('a spot is legal for the real building, not only for the wider yard cell around it (the wide footprint read its grade from edges that missed the bump: 13 of 48 homes on hillside, island and 5-acre lots stood too steep or buried)', () => {
    // a corrugated hillside: ridges 0.35 u apart, so a footprint's two edge samples can land on a crest and a trough or both on the flat
    const bumpy: SiteQuery = { height: (x, z) => 0.5 * Math.max(0, Math.cos(2 * Math.PI * x / 1.3)) ** 6 + 0.002 * z, owned: () => true, water: () => false };
    const real = KIT.modular_home, wide = { ...real, cellsX: real.cellsX + 2, cellsZ: real.cellsZ + 2 };
    let split = 0;
    for (let x = 4; x < 12; x += 0.125) if (!placementProblem(wide, x, 3, 0, bumpy, []) && placementProblem(real, x, 3, 0, bumpy, [])) split++;
    expect(split, 'the defect: spots the wide cell passes and the real home refuses').toBeGreaterThan(0);
    const out = improvementSpots([{ id: 'j1', kind: 'modular_home' }], bumpy, { x: 0, z: 0 }, [], { x: 4, z: 3 });
    const spot = out.j1;
    expect(spot).toBeTruthy();
    expect(placementProblem(real, spot.x, spot.z, spot.rot, bumpy, [])).toBeNull();
  });
});
