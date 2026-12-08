import { describe, expect, it } from 'vitest';
import { dressed, REGION_DRESS } from './regionStyle';
import { REGION_IDS } from '../../sim/regions';
import { Parts } from './shell';
import * as THREE from 'three';

describe('regional building style', () => {
  it('every region has a line and a roof', () => {
    for (const id of REGION_IDS) { expect(REGION_DRESS[id].line.length).toBeGreaterThan(20); expect(REGION_DRESS[id].roof.home).toBeTruthy(); }
  });
  it('only plain roofs and sidings change; the rest of a piece keeps its material', () => {
    expect(dressed('new_england', 'roof', 'metal_roof', true)).toBe('slate');
    expect(dressed('new_england', 'roof', 'shingle', true)).toBe('shingle');
    expect(dressed('desert', 'walls', 'timber_lap', true)).toBe('adobe');
    expect(dressed('desert', 'walls', 'fieldstone', true)).toBe('fieldstone');
    expect(dressed('desert', 'foundation', 'timber_lap', true)).toBe('timber_lap');
    expect(dressed('plains', 'roof', 'metal_roof', true)).toBe('metal_roof');
    expect(dressed(undefined, 'roof', 'metal_roof', true)).toBe('metal_roof');
  });
  it('mountain west: green metal on the house, sod on the shed', () => {
    expect(dressed('mountain_west', 'roof', 'metal_roof', true)).toBe('metal_roof_green');
    expect(dressed('mountain_west', 'roof', 'metal_roof', false)).toBe('sod_roof');
  });
  it('Parts swaps the material on the roof layer and leaves the mesh count alone', () => {
    const mk = (region?: 'north_woods'): Parts => { const p = new Parts(1, region ? { region, home: true } : {}); p.add('metal_roof', new THREE.BoxGeometry(1, 1, 1), 'roof'); p.add('timber_lap', new THREE.BoxGeometry(1, 1, 1), 'walls'); return p; };
    const a = mk(), b = mk('north_woods');
    expect([...a.map.keys()].sort()).toEqual(['roof|metal_roof', 'walls|timber_lap']);
    expect([...b.map.keys()].sort()).toEqual(['roof|cedar_shake', 'walls|log_wall']);
  });
});
