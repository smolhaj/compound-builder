import { afterAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('./materials', () => ({ kitMaterial: (m: string) => { const x = new THREE.MeshStandardMaterial(); x.name = `kit_${m}`; return x; }, setWindowGlow: () => {} }));

import type { SiteQuery } from './kit';
vi.resetModules();
afterAll(() => { vi.resetModules(); });
const { CELL, CROP_WATER_MARGIN, KIT, placementProblem, PROBLEM_TEXT } = await import('./kit');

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
  it('lets the pond sit at the water and says what to do', () => {
    const def = KIT.pond, half = def.cellsX * CELL / 2;
    expect(placementProblem(def, 0, 0, 0, creek(half + 0.05), [])).toBeNull();
    expect(PROBLEM_TEXT.near_water).toMatch(/dry bank/);
  });
});
