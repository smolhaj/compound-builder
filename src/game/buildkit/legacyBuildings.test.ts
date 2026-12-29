import { afterAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

const { made } = vi.hoisted(() => ({ made: new Map<string, { name: string }>() }));
vi.mock('./materials', async () => { const T = await import('three'); return { kitMaterial: (id: string) => { let m = made.get(id); if (!m) { m = new T.MeshStandardMaterial(); m.name = `kit_${id}`; made.set(id, m); } return m; }, setWindowGlow: () => {} }; });
vi.resetModules();
afterAll(() => { vi.resetModules(); });
const { KIT, LEGACY_ORDER } = await import('./kit');
const { buildLayers } = await import('./buildings');
const { showStage } = await import('./shell');
const { stoneLayers } = await import('./legacyBuildings');

const mats = (g: THREE.Group) => new Set(g.children.filter(o => (o as THREE.Mesh).isMesh).map(o => o.userData.mat as string));
const shown = (g: THREE.Group, layer: string) => g.children.some(o => o.visible && o.userData.layer === layer);
const top = (g: THREE.Group) => { const b = new THREE.Box3(); for (const o of g.children as THREE.Mesh[]) if (o.isMesh && o.userData.layer !== 'scaffold') { o.geometry.computeBoundingBox(); b.union(o.geometry.boundingBox!); } return b.max.y; };

describe('the legacy works, drawn', () => {
  it('stand at their true heights (1 unit is 20 ft): the bell tower about 38 ft, the dome about 32 ft, the library under both', () => {
    expect(top(buildLayers(KIT.stone_chapel)) * 20).toBeGreaterThan(36); expect(top(buildLayers(KIT.stone_chapel)) * 20).toBeLessThan(41);
    expect(top(buildLayers(KIT.observatory)) * 20).toBeGreaterThan(29); expect(top(buildLayers(KIT.observatory)) * 20).toBeLessThan(34);
    expect(top(buildLayers(KIT.county_library)) * 20).toBeLessThan(33);
  });
  it('rise as laid stone: a first lift, the full walls inside a scaffold, then the roof; no stud frame', () => {
    expect(stoneLayers(2, 0.2, true).walls).toBe(0); expect(stoneLayers(2, 0.2, true).frame).toBeGreaterThan(0);
    let last = 0; for (let f = 0; f <= 1.001; f += 0.05) { const w = stoneLayers(2, f, true).walls!; expect(w).toBeGreaterThanOrEqual(last); last = w; }
    for (const k of LEGACY_ORDER) {
      const g = buildLayers(KIT[k]);
      expect(g.children.some(o => o.userData.layer === 'frame' && o.userData.mat === 'frame'), `${k}: studs`).toBe(false);
      showStage(g, 1, 0.9); expect([shown(g, 'foundation'), shown(g, 'walls'), shown(g, 'roof')]).toEqual([true, false, false]);
      showStage(g, 2, 0.3); expect([shown(g, 'frame'), shown(g, 'walls'), shown(g, 'scaffold')]).toEqual([true, false, true]);
      showStage(g, 3, 0.9); expect([shown(g, 'frame'), shown(g, 'walls'), shown(g, 'roof'), shown(g, 'openings')]).toEqual([false, true, true, false]);
      showStage(g, 5, 0); expect([shown(g, 'walls'), shown(g, 'roof'), shown(g, 'openings'), shown(g, 'interior'), shown(g, 'frame')]).toEqual([true, true, true, true, false]);
    }
  });
  it('a burned work (the roof stage again) keeps its stone and shows no roof', () => {
    for (const k of LEGACY_ORDER) { const g = buildLayers(KIT[k]); showStage(g, 3, 0.02); expect([shown(g, 'walls'), shown(g, 'roof')]).toEqual([true, false]); }
  });
  it('is laid in the stone the family chose, and the copper ages from penny to brown to green', () => {
    for (const k of LEGACY_ORDER) {
      const rubble = mats(buildLayers(KIT[k], 1, { finish: { wall: 'stone' } })), cut = mats(buildLayers(KIT[k], 1, { finish: { wall: 'cut_stone' } }));
      expect(rubble.has('ashlar')).toBe(false); expect(cut.has('ashlar')).toBe(true);
    }
    const dome = (age?: 1 | 2) => [...mats(buildLayers(KIT.observatory, 1, age ? { age } : {}))].find(m => /^copper_|verdigris/.test(m));
    expect([dome(), dome(1), dome(2)]).toEqual(['copper_roof', 'copper_brown', 'verdigris']);
  });
  it('costs no more to draw than a log house', () => {
    const census = (k: string) => { let t = 0, m = 0; for (const o of buildLayers(KIT[k]).children as THREE.Mesh[]) if (o.isMesh) { m++; const g = o.geometry; t += (g.index ? g.index.count : g.getAttribute('position').count) / 3; } return { t: Math.round(t), m }; };
    const peer = census('log_house');
    for (const k of LEGACY_ORDER) { const c = census(k); console.log(k, c, 'log_house', peer); expect(c.t).toBeLessThanOrEqual(peer.t); expect(c.m).toBeLessThanOrEqual(peer.m); }
  });
});
