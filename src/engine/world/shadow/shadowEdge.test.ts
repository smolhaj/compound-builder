import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { installShadowEdgeFade } from './shadowEdge';

describe('soft shadow frustum edge', () => {
  it('hooks the PCF getShadow of the three version in use, once', () => {
    expect(installShadowEdgeFade()).toBe(true);
    const once = THREE.ShaderChunk.shadowmap_pars_fragment;
    expect(once.split('seEdge = min(').length).toBe(2);
    expect(once.indexOf('seEdge')).toBeGreaterThan(once.indexOf('float getShadow( sampler2DShadow'));
    expect(installShadowEdgeFade()).toBe(true);
    expect(THREE.ShaderChunk.shadowmap_pars_fragment).toBe(once);
  });
});
