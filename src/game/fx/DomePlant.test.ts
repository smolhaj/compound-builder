import { afterAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
vi.mock('../buildkit/materials', () => ({ kitMaterial: () => new THREE.MeshStandardMaterial(), setWindowGlow: () => {} }));

// The mock only reaches modules loaded after it: with shared modules (`--no-isolate`) an earlier file may have loaded the real materials, so drop the cache and load this file's own copies.
vi.resetModules();
afterAll(() => { vi.resetModules(); });   // and do not leave the mocked-material copies for the next file
const { CROP_NEAR, makeDomePlant } = await import('./DomePlant');
const { interiorPlan } = await import('./domeInteriorPlan');
const { plantLayout } = await import('../../sim/dome/plant');
const { auditMeshes, components, floaters, triangleStats } = await import('../buildkit/geometryAudit');
import type { Filtering } from '../../sim/dome/air';

const flat = (): number => 0.01;
const cases: Array<['glass' | 'arcology', number, Filtering]> = [['glass', 3.75, 'closed'], ['glass', 6, 'advanced'], ['arcology', 9, 'closed'], ['arcology', 15, 'closed'], ['arcology', 9, 'scrubber']];

describe('the dome plant geometry audit', () => {
  for (const [tier, r, filtering] of cases) {
    it(`${tier} r=${r} ${filtering}: finite, no zero-area triangles, nothing floating near the ground`, () => {
      const fx = makeDomePlant(tier, r, filtering, flat, { loop: 'recycle', spares: ['chiller', 'air', 'substation'] });
      const meshes = auditMeshes(fx.group).filter(m => m.name === 'plant_machinery');
      expect(meshes.length).toBe(1);
      for (const m of meshes) { const s = triangleStats(m); expect(s.nonFinite).toBe(0); expect(s.degenerate).toBe(0); }
      const comps = meshes.flatMap(m => components(m));
      // (roof hatches and the louver slots stand on the shell and its band, not on the ground: only parts that start near the ground must be joined to it)
      const fl = floaters(comps, 0.012, 0.03).filter(c => c.box.min.y < 0.35 && c.box.max.y < 1.2).filter(c => !(c.box.min.y > 0.2 && Math.hypot(c.box.min.x, c.box.min.z) > r - 0.1 && Math.hypot(c.box.min.x, c.box.min.z) < r + 0.1));   // (the band's louver slots are in the band's own face)
      expect(fl.map(c => `${c.box.min.toArray().map(n => n.toFixed(2))}->${c.box.max.toArray().map(n => n.toFixed(2))}`)).toEqual([]);
      fx.dispose();
    });
  }
  it('is three draw calls with lamps (machinery, lamp heads, light pools), and the buried lines and the passage add two hidden meshes', () => {
    const fx = makeDomePlant('arcology', 9, 'closed', flat, { loop: 'recycle' });
    const visible: THREE.Object3D[] = []; fx.group.traverse(o => { if ((o as THREE.Mesh).isMesh && o.visible) visible.push(o); });
    expect(visible.length).toBe(3);
    const all: THREE.Object3D[] = []; fx.group.traverse(o => { if ((o as THREE.Mesh).isMesh) all.push(o); });
    expect(all.length).toBe(5);
    fx.setUnder(true);
    const v2: THREE.Object3D[] = []; fx.group.traverse(o => { if ((o as THREE.Mesh).isMesh && o.visible) v2.push(o); });
    expect(v2.length).toBe(5);
    fx.setUnder(false); fx.setView('cutaway');
    const v3: THREE.Object3D[] = []; fx.group.traverse(o => { if ((o as THREE.Mesh).isMesh && o.visible) v3.push(o); });
    expect(v3.length).toBe(4);   // the passage shows in the cutaway view, the other buried lines do not
    fx.dispose();
  });
  it('a dark dome has no lamps and a burning unit adds no draw call', () => {
    const fx = makeDomePlant('glass', 3.75, 'closed', flat, { loop: 'recycle', hurt: { chiller: 'down', substation: 'damaged' }, dark: true });
    const visible: THREE.Object3D[] = []; fx.group.traverse(o => { if ((o as THREE.Mesh).isMesh && o.visible) visible.push(o); });
    expect(visible.length).toBe(1);
    fx.dispose();
  });
});

describe('the glass yard wall on a slope', () => {
  it('flags every plain wall segment to skirt the terrain (the arcology keeps its level armored wall)', () => {
    const glass = plantLayout('glass', 6, 'closed', {}), arc = plantLayout('arcology', 9, 'closed', {});
    expect(glass.parts.filter(q => q.skirt).length).toBeGreaterThan(8);
    expect(arc.parts.some(q => q.skirt)).toBe(false);
  });
});

describe('the empty tower slot on a bank', () => {
  it('draws no pad (it stood as a stray wedge on the bank, away from the wall)', () => {
    const slope = (x: number): number => 0.3 * x;   // a 17 degree bank rising with x
    const lay = plantLayout('glass', 6, 'closed', {}), y = lay.yard!, [tx, tz] = y.towerSlot;
    const fx = makeDomePlant('glass', 6, 'closed', slope, {});
    let mesh!: THREE.Mesh; fx.group.traverse(o => { if (o.name === 'plant_machinery') mesh = o as THREE.Mesh; });
    const pos = mesh.geometry.getAttribute('position');
    let near = 0; for (let i = 0; i < pos.count; i++) if (Math.hypot(pos.getX(i) - tx, pos.getZ(i) - tz) < 0.08 && pos.getY(i) > slope(tx) - 0.1) near++;   // (the apron's buried foot may pass under the slot; no pad stands on the bank)
    expect(near).toBe(0);
    fx.dispose();
  });
});

describe('dome day and night lamp look (docs/BACKLOG.md dome lamps)', () => {
  it('the day lens is dull and the night pool is a soft share of the old one', async () => {
    const { HEAD_DAY_TINT, INTERIOR_LAMP_POOL, INTERIOR_POOL_TINT } = await import('./DomePlant');
    expect(HEAD_DAY_TINT).toBeLessThanOrEqual(0.2);        // a cream head under glass was the brightest thing in a day frame
    expect(INTERIOR_LAMP_POOL * 0.55).toBeLessThanOrEqual(0.5);      // a pool 10 ft across its radius at most: nothing washes the ground to flat cream
    expect(INTERIOR_LAMP_POOL * 0.55 * INTERIOR_LAMP_POOL * 0.55 * INTERIOR_POOL_TINT).toBeLessThan(0.1);   // light delivered (area times strength) well under the old pool's
  });

  it('its lamp pools leave the scene while their shared material is off, and come back with it', () => {
    const f = makeDomePlant('arcology', 9, 'closed', () => 0), pools = f.group.getObjectByName('plant_pools') as THREE.InstancedMesh, m = pools.material as THREE.Material, was = m.visible;
    try { m.visible = false; f.syncPools(); expect(pools.visible).toBe(false); m.visible = true; f.syncPools(); expect(pools.visible).toBe(true); } finally { m.visible = was; f.dispose(); }
  });
});

describe('the grow hall from afar (dome159)', () => {
  it('leaves its crops out of the draw past CROP_NEAR and draws them all under the shell; they are the last vertices of the mesh', () => {
    const r = 9.35, plan = interiorPlan('arcology', r, [0.4, 2.4], [], 1, [4.2]);
    expect(plan.hydro).toBeDefined();
    const fx = makeDomePlant('arcology', r, 'closed', () => 0, { interior: plan }), m = fx.group.getObjectByName('plant_machinery') as THREE.Mesh, g = m.geometry, all = g.getAttribute('position').count;
    const cam = new THREE.PerspectiveCamera(), look = (x: number): number => { cam.position.set(x, 1, 0); m.onBeforeRender(null as never, null as never, cam, g, m.material as THREE.Material, null as never); return g.drawRange.count; };
    fx.group.position.set(100, 5, 0);
    const far = look(100 + r + CROP_NEAR + 5);
    expect((all - far) / 3).toBeGreaterThan(5000); expect(far % 3).toBe(0);
    expect(look(100 + r)).toBe(all); expect(look(100 - r)).toBe(all);
    const p = g.getAttribute('position'), h = plan.hydro!, R = Math.hypot(h.hx, h.hz) + 0.05;
    for (let i = far; i < all; i += 7) expect(Math.hypot(p.getX(i) - h.x, p.getZ(i) - h.z)).toBeLessThan(R);
    fx.dispose();
  });
});
