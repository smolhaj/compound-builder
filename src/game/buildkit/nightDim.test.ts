import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { applyNightDimmed, registerNightDim } from './nightDim';

describe('night dim of registered materials', () => {
  it('leaves day alone, takes albedo and self-light off at night, and restores', () => {
    const m = new THREE.MeshStandardMaterial({ color: 0xd9bd8c, emissive: 0x5a646b, emissiveIntensity: 1 });
    const c0 = m.color.clone();
    registerNightDim(m, 0.4, 0.75);
    registerNightDim(m, 0.9, 0.9);   // (a second registration is ignored)
    applyNightDimmed(0);
    expect(m.color.r).toBeCloseTo(c0.r, 6);
    expect(m.emissiveIntensity).toBeCloseTo(1, 6);
    applyNightDimmed(1);
    expect(m.color.r).toBeCloseTo(c0.r * 0.6, 6);
    expect(m.emissiveIntensity).toBeCloseTo(0.25, 6);
    applyNightDimmed(0);
    expect(m.color.g).toBeCloseTo(c0.g, 6);
    expect(m.emissiveIntensity).toBeCloseTo(1, 6);
  });
});
