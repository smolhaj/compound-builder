/**
 * Kit variants: stable per building and region, varied across buildings, and every variant builds clean (shell validates, no furniture
 * clips, the triangle and mesh caps hold).
 */
import { afterAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('./materials', () => ({ kitMaterial: () => new THREE.MeshStandardMaterial(), setWindowGlow: () => {} }));

// The mock only reaches modules loaded after it: with shared modules (`--no-isolate`) an earlier file may have loaded the real materials, so drop the cache and load this file's own copies.
vi.resetModules();
afterAll(() => { vi.resetModules(); });   // and do not leave the mocked-material copies for the next file
const { buildLayers } = await import('./buildings');
const { KIT } = await import('./kit');
const { checkRecorded, namedClip } = await import('./clipAudit');
const { kitLook, lookKey, looksVary, followFinish } = await import('./variants');
const { SPEC_PROBLEMS } = await import('./shell');

import type { RegionId } from '../../sim/regions';

const KINDS = ['timber_cabin', 'log_house', 'farmhouse', 'cottage', 'guest_house', 'moms_house', 'barn', 'sheep_barn', 'chicken_coop', 'outhouse', 'workshop'];
const REGIONS: RegionId[] = ['mountain_west', 'new_england', 'desert', 'pnw', 'plains', 'appalachia', 'hill_country', 'north_woods', 'upper_midwest', 'ozarks', 'rust_belt'];

describe('kit variants', () => {
  it('are stable for the same id and region, and differ across ids', () => {
    for (const k of KINDS) {
      expect(lookKey(kitLook(k, 12345, 'plains'))).toBe(lookKey(kitLook(k, 12345, 'plains')));
      const keys = new Set(Array.from({ length: 40 }, (_, i) => lookKey(kitLook(k, 1000 + i * 7919, 'plains'))));
      expect(keys.size, k).toBeGreaterThan(20);
    }
    expect(kitLook('garden', 1, 'plains')).toBeNull();
    expect(looksVary('farmhouse')).toBe(true);
  });
  it('follow the region: the desert favors stucco and low roofs, New England brick and steep ones', () => {
    const avg = (r: RegionId): number => { let t = 0; for (let i = 0; i < 60; i++) t += kitLook('farmhouse', 77 + i * 131, r)!.pitch; return t / 60; };
    expect(avg('new_england')).toBeGreaterThan(avg('desert'));
    const desertWalls = new Set(Array.from({ length: 60 }, (_, i) => kitLook('cottage', 5 + i * 17, 'desert')!.wall));
    expect(desertWalls.has('stucco')).toBe(true);
  });
  it('a chosen finish stays: the look drops its own cladding and the chimney follows the wall', () => {
    const l = kitLook('farmhouse', 9, 'new_england')!;
    const f = followFinish(l, 'stone', 'asphalt');
    expect(f.wall).toBeNull(); expect(f.roof).toBeNull(); expect(f.chimneyMat).toBe('fieldstone');
    expect(followFinish(l, 'log', undefined).porchPost).toBe('log');
  });
  it('every variant builds clean: valid shell, no clipping, within the triangle and mesh caps', { timeout: 120_000 }, () => {
    const bad: string[] = [];
    for (const k of KINDS) for (let i = 0; i < 14; i++) {
      const region = REGIONS[i % REGIONS.length], seed = 31 + i * 104729;
      const def = KIT[k];
      const before = SPEC_PROBLEMS.length;
      const g = buildLayers(def, seed, { region, home: def.sleeps > 0, plumbed: true, wired: true });
      let tris = 0;
      g.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { const ix = m.geometry.getIndex(); tris += (ix ? ix.count : m.geometry.getAttribute('position').count) / 3; } });
      if (tris > 40_000) bad.push(`${k}/${seed} ${tris} tris`);
      if (g.children.length > 100) bad.push(`${k}/${seed} ${g.children.length} meshes`);
      if (SPEC_PROBLEMS.length > before) bad.push(`${k}/${seed} ${SPEC_PROBLEMS.slice(before).join(';')}`);
      for (const v of checkRecorded(`${k}/${seed}`).filter(x => !namedClip(x))) bad.push(`${v.owner} ${v.kind} ${v.a} x ${v.b} ${v.depth.toFixed(3)}`);
    }
    expect(bad.slice(0, 20)).toEqual([]);
  });
});

// the building detail contract: a variant adds triangles, not draw calls. With a region set, every kind keeps (at most) the
// layer x material meshes of its plain build, and one mesh per layer x material.
describe('kit variants keep the mesh budget', () => {
  it('no kind gains a layer x material mesh with a region set (cottage stays within its 48)', { timeout: 120_000 }, () => {
    const keyOf = (g: THREE.Group): string[] => (g.children as THREE.Mesh[]).map(m => `${m.userData.layer}|${m.userData.mat ?? (m.material as THREE.Material).name}`);
    const bad: string[] = [];
    for (const k of KINDS) {
      for (let i = 0; i < 16; i++) {
        const region = REGIONS[i % REGIONS.length], seed = 7 + i * 7919;
        const plain = keyOf(buildLayers(KIT[k], seed));   // (the same seed: its own clutter and art are the same, only the variant differs)
        for (const opts of [{}, { finish: { wall: 'stone', roof: 'sod' } }, { finish: { wall: 'log' } }] as const) {
          const keys = keyOf(buildLayers(KIT[k], seed, { region, ...(opts as object) } as never));
          if (new Set(keys).size !== keys.length) bad.push(`${k}/${seed}: two meshes share a layer and material`);
          if (!('finish' in opts) && keys.length > plain.length) bad.push(`${k}/${seed}/${region}: ${keys.length} meshes vs ${plain.length} plain (${keys.filter(x => !plain.includes(x)).join(',')})`);
        }
      }
    }
    // interiorDetail's own cap for the cottage (48, seed 1) holds in every region
    for (const region of REGIONS) { const n = buildLayers(KIT.cottage, 1, { region }).children.length; if (n > 48) bad.push(`cottage/${region}: ${n} > 48`); }
    expect(bad.slice(0, 20)).toEqual([]);
  });
});
