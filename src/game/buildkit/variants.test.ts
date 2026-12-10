/**
 * Kit variants: stable per building and region, varied across buildings, and every variant builds clean (shell validates, no furniture
 * clips, the triangle and mesh caps hold).
 */
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('./materials', () => ({ kitMaterial: () => new THREE.MeshStandardMaterial(), setWindowGlow: () => {} }));

import { buildLayers } from './buildings';
import { KIT } from './kit';
import { checkRecorded } from './clipAudit';
import { kitLook, lookKey, looksVary, followFinish } from './variants';
import { SPEC_PROBLEMS } from './shell';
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
      for (const v of checkRecorded(`${k}/${seed}`)) bad.push(`${v.owner} ${v.kind} ${v.a} x ${v.b} ${v.depth.toFixed(3)}`);
    }
    expect(bad.slice(0, 20)).toEqual([]);
  });
});
