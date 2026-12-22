import { afterAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('./materials', () => ({ kitMaterial: (m: string) => { const x = new THREE.MeshStandardMaterial(); x.name = `kit_${m}`; return x; }, setWindowGlow: () => {} }));

import type { SiteQuery } from './kit';
vi.resetModules();
afterAll(() => { vi.resetModules(); });
const { CELL, BUILDING_WATER_MARGIN, CROP_WATER_MARGIN, WATER_MARGIN, KIT, placementProblem, PROBLEM_TEXT } = await import('./kit');

/** A creek on the +x side: water where x > xEdge. */
const creek = (xEdge: number): SiteQuery => ({ height: () => 0, owned: () => true, water: x => x > xEdge });

describe('dry ground between a piece and the water', () => {
  it('refuses a crop plot whose edge is on the bank and allows it a few feet back', () => {
    const def = KIT.field, half = def.cellsX * CELL / 2;
    expect(placementProblem(def, 0, 0, 0, creek(half + 0.05), [])).toBe('near_water');
    expect(placementProblem(def, 0, 0, 0, creek(half + CROP_WATER_MARGIN + 0.2), [])).toBeNull();
  });
  it('leaves houses to the flood-plain rule and still refuses water inside a footprint', () => {
    const def = KIT.cottage;
    expect(placementProblem(def, 0, 0, 0, creek(0), [])).toBe('water');
  });
  it('keeps every graded building off the lip of the bank: its pad and skirt never run into the channel (Overlap 102)', () => {
    for (const id of ['root_cellar', 'workshop', 'barn', 'chicken_coop', 'greenhouse', 'metal_garage']) {
      const def = KIT[id], half = def.cellsX * CELL / 2;
      // just past the roofed piece's own 3 ft margin (place100's 'water'), still inside the 12 ft bank rule
      expect(placementProblem(def, 0, 0, 0, creek(half + WATER_MARGIN + 0.1), []), id).toBe('near_water');
      expect(placementProblem(def, 0, 0, 0, creek(half + BUILDING_WATER_MARGIN + 0.2), []), `${id} a few feet back`).not.toBe('near_water');
    }
    for (const id of ['boat_dock', 'marina', 'well_hand']) expect(placementProblem(KIT[id], 0, 0, 0, creek(KIT[id].cellsX * CELL / 2 + 0.05), []), id).not.toBe('near_water');
  });
  it('lets the pond sit at the water and says what to do', () => {
    const def = KIT.pond, half = def.cellsX * CELL / 2;
    expect(placementProblem(def, 0, 0, 0, creek(half + 0.05), [])).toBeNull();
    expect(PROBLEM_TEXT.near_water).toMatch(/dry bank/);
  });
});
