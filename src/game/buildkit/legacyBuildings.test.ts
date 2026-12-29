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

const { footOf, ruinState, syncRuin } = await import('./legacyRuin');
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
  it('burned out, it is a black shell with fallen timbers and no scaffold; the scaffold comes with the repair, and the soot goes when it is finished', () => {
    const st = { kind: 'stone_chapel' as const, roofLost: true, done: 0 };
    expect([ruinState(st, false), ruinState({ ...st, done: 3 }, false), ruinState(st, true), ruinState({ ...st, kind: 'log_house' as never }, false), ruinState({ ...st, roofLost: false }, false)]).toEqual(['gutted', 'mending', '', '', '']);
    for (const k of LEGACY_ORDER) {
      const g = buildLayers(KIT[k]), has = (n: string) => !!g.getObjectByName(n)?.visible;
      syncRuin(g, 'gutted'); showStage(g, 3, 0, false);
      expect([shown(g, 'walls'), shown(g, 'scaffold'), shown(g, 'rafters'), shown(g, 'roof'), has('legacyRuin'), has('legacySoot')], k).toEqual([true, false, false, false, true, true]);
      // what fell in stays inside the walls and under their tops, bar the rafter stubs
      const b = new THREE.Box3().setFromObject(g.getObjectByName('legacyRuin')!), w = new THREE.Box3(); for (const o of g.children) if (o.userData.layer === 'walls' && o.name.startsWith('bldg_')) w.union(new THREE.Box3().setFromObject(o));
      expect(b.min.x).toBeGreaterThanOrEqual(w.min.x - 3e-3); expect(b.max.x).toBeLessThanOrEqual(w.max.x + 3e-3); expect(b.min.z).toBeGreaterThanOrEqual(w.min.z - 1e-3); expect(b.max.z).toBeLessThanOrEqual(w.max.z + 1e-3);
      let tris = 0; for (const n of ['legacyRuin', 'legacySoot']) tris += (g.getObjectByName(n) as THREE.Mesh).geometry.getAttribute('position').count / 3; expect(tris, k).toBeLessThan(9000);
      syncRuin(g, 'mending'); showStage(g, 3, 0.05); expect([shown(g, 'scaffold'), has('legacyRuin'), has('legacySoot')]).toEqual([true, false, true]);
      syncRuin(g, ''); showStage(g, 5, 0); expect([has('legacyRuin'), has('legacySoot'), shown(g, 'roof')]).toEqual([false, false, true]);
    }
  });
  it('the shade at the wall foot follows the walls, not the lot: every strip faces away from the building', () => {
    for (const k of LEGACY_ORDER) {
      const g = buildLayers(KIT[k]), feet = g.userData.wallFeet as Array<[number, number, number, number]>, p = g.userData.ruin as { x0: number; x1: number; z0: number; z1: number; drum?: { x: number; z: number; r: number } };
      const inside = (x: number, z: number) => (x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1) || (!!p.drum && Math.hypot(x - p.drum.x, z - p.drum.z) < p.drum.r * 0.97);
      for (const q of feet) { const [ax, az, bx, bz, ox, oz] = footOf(g, q); expect(inside((ax + bx) / 2 + ox * 0.02, (az + bz) / 2 + oz * 0.02), `${k} ${q}`).toBe(false); }
    }
  });
  it('the library porch goes up as it can stand: columns and beams with the walls, its roof with the roof', () => {
    const g = buildLayers(KIT.county_library), box = (layer: string) => { const b = new THREE.Box3(); for (const o of g.children as THREE.Mesh[]) if (o.isMesh && o.userData.layer === layer) { o.geometry.computeBoundingBox(); b.union(o.geometry.boundingBox!); } return b; };
    expect(box('walls').max.z).toBeGreaterThan(0.82 + 0.25); expect(box('roof').max.z).toBeGreaterThan(0.82 + 0.25);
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
