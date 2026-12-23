import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CliffWalls } from './CliffWalls';
import { applyNightDimmed } from '../buildkit/nightDim';
import type { CliffSeg } from './cliffFaces';

const seg: CliffSeg = { ax: 0, az: 0, bx: 4, bz: 0, ya: 0, yb: 0, tax: 0, taz: 2, tbx: 4, tbz: 2, yta: 3, ytb: 3, nx: 0, nz: -1, nax: 0, naz: -1, nbx: 0, nbz: -1 };

describe('cliff wall night treatment (gfx116)', () => {
  it('the rock face dims at night like the retaining wall (one night frame held a6a6a6 and ffffff)', () => {
    const scene = new THREE.Scene(), cw = new CliffWalls(scene);
    cw.build([seg], 0x8a8478, 'medium');
    const m = cw.mesh?.material as THREE.MeshStandardMaterial | undefined;
    expect(m).toBeDefined();
    applyNightDimmed(0);
    expect(m.color.getHex()).toBe(0xffffff);
    applyNightDimmed(1);
    expect(m.color.r).toBeLessThan(0.45);
    applyNightDimmed(0);
    expect(m.color.getHex()).toBe(0xffffff);
    cw.dispose();
  });
});
