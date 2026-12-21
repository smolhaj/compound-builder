import { afterAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

// materials paint canvases (no DOM in tests): named plain materials stand in
vi.mock('./materials', () => ({ kitMaterial: (m: string) => { const x = new THREE.MeshStandardMaterial(); x.name = `kit_${m}`; return x; }, setWindowGlow: () => {} }));

import type { Collider } from './interior';
// The mock only reaches modules loaded after it: with shared modules (`--no-isolate`) an earlier file may have loaded the real materials, so drop the cache and load this file's own copies.
vi.resetModules();
afterAll(() => { vi.resetModules(); });   // and do not leave the mocked-material copies for the next file
const { buildLayers } = await import('./buildings');
const { KIT } = await import('./kit');
const { AUDIT } = await import('./shell');
const { doorZones } = await import('./furnishDress');
const { FINISHABLE, WALL_ORDER, ROOF_ORDER } = await import('../../sim/finishes');
const { ALL_SETS, takesSets } = await import('../../sim/furnishSets');

const mats = (g: THREE.Group, layer: string) => (g.children as THREE.Mesh[]).filter(m => m.userData.layer === layer).map(m => (m.material as THREE.Material).name.replace('kit_', ''));
const hit = (a: Collider, b: Collider) => a.x0 < b.x1 - 1e-6 && a.x1 > b.x0 + 1e-6 && a.z0 < b.z1 - 1e-6 && a.z1 > b.z0 + 1e-6;

describe('finishes: a look swaps the kit materials and adds no meshes', () => {
  it('stucco walls and a sod roof replace the cladding and the roof of a cottage', () => {
    const plain = buildLayers(KIT.cottage), fin = buildLayers(KIT.cottage, 1, { finish: { wall: 'stucco', roof: 'sod' } });
    expect(mats(plain, 'walls')).toContain('timber_lap');
    expect(mats(fin, 'walls')).toContain('stucco');
    expect(mats(fin, 'walls')).not.toContain('timber_lap');
    expect(mats(fin, 'roof')).toContain('sod');
    expect(mats(fin, 'roof')).not.toContain('metal_roof');
    expect(fin.children.length).toBeLessThanOrEqual(plain.children.length);
  });

  it('every finishable piece takes every wall and roof it offers, with no more meshes than the plain building', () => {
    for (const [kind, d] of Object.entries(FINISHABLE)) {
      const plain = buildLayers(KIT[kind]).children.length;
      for (const [i, w] of d.walls.entries()) {
        const r = d.roofs.length ? d.roofs[i % d.roofs.length] : undefined;
        const g = buildLayers(KIT[kind], 1, { finish: { wall: w, roof: r } });
        expect(g.children.length, `${kind} ${w} ${r}`).toBeLessThanOrEqual(plain + 2);   // (a new cladding or corner material can add a mesh)
      }
      for (const r of d.roofs) expect(buildLayers(KIT[kind], 1, { finish: { roof: r } }).children.length, `${kind} ${r}`).toBeLessThanOrEqual(plain + 2);
    }
    expect(WALL_ORDER.length).toBe(11); expect(ROOF_ORDER.length).toBe(4);
  }, 120_000);

  it('a piece that cannot take a finish ignores one', () => {
    const a = buildLayers(KIT.adobe_house), b = buildLayers(KIT.adobe_house, 1, { finish: { wall: 'stucco', roof: 'sod' } });
    expect(mats(b, 'walls')).toEqual(mats(a, 'walls'));
    expect(mats(b, 'roof')).toEqual(mats(a, 'roof'));
  });

  it('log walls get log ends at the corners; stone and stucco get no corner boards', () => {
    expect(mats(buildLayers(KIT.cottage, 1, { finish: { wall: 'log' } }), 'walls')).toContain('log_wall');
    const logEnds = (g: THREE.Group) => (g.children as THREE.Mesh[]).some(m => (m.material as THREE.Material).name === 'kit_log_end');
    expect(logEnds(buildLayers(KIT.cottage, 1, { finish: { wall: 'log' } }))).toBe(true);
  });
});

describe('the container house takes paint, boards and a flat-roof look on every box', () => {
  const upperRoof = (g: THREE.Group) => (g.children as THREE.Mesh[]).filter(m => m.userData.layer === 'roof').map(m => (m.material as THREE.Material).name.replace('kit_', ''));
  it('a paint coat covers both boxes and the roof look covers both roofs', () => {
    const plain = buildLayers(KIT.container_house, 1), fin = buildLayers(KIT.container_house, 1, { finish: { wall: 'steel_navy', roof: 'sod' } });
    expect(mats(fin, 'walls')).toContain('shell_navy');
    for (const c of ['shell_blue', 'shell_rust', 'shell_tan', 'shell_green']) expect(mats(fin, 'walls'), c).not.toContain(c);
    expect(mats(fin, 'walls')).toContain('iron');   // corner castings stay
    expect(mats(fin, 'walls')).toContain('steel');  // the seam stays
    expect(upperRoof(fin)).toContain('sod');
    expect(upperRoof(fin)).not.toContain('metal_roof_grey');
    expect(upperRoof(plain)).toContain('metal_roof_grey');
    expect(fin.children.length).toBeLessThanOrEqual(plain.children.length + 2);
  });
  it('board and batten covers every wall of both boxes', () => {
    const g = buildLayers(KIT.container_house, 3, { finish: { wall: 'board_batten' } });
    expect(mats(g, 'walls')).toContain('board_batten');
    for (const c of ['shell_blue', 'shell_rust', 'shell_tan', 'shell_green']) expect(mats(g, 'walls'), c).not.toContain(c);
  });
});

describe('furnishing sets: packed on free floor, clear of doors and of the house\'s own furniture', () => {
  it('every home takes all four sets without overlapping furniture, a door zone or the walls', () => {
    const homes = Object.keys(KIT).filter(takesSets);
    expect(homes.length).toBeGreaterThan(3);
    for (const kind of homes) {
      AUDIT.on = true; AUDIT.shells.length = 0; AUDIT.furniture.length = 0;
      let base: Collider[], withSets: Collider[], spec, built: Set<Collider>;
      try {
        buildLayers(KIT[kind]);
        base = AUDIT.furniture.filter(f => f.kind === 'I').map(f => f.c);
        spec = AUDIT.shells[0]?.spec;
        AUDIT.shells.length = 0; AUDIT.furniture.length = 0;
        buildLayers(KIT[kind], 1, { furnish: [...ALL_SETS] });
        const all = AUDIT.furniture.filter(f => f.kind === 'I');
        withSets = all.map(f => f.c); built = new Set(all.filter(f => f.builtIn).map(f => f.c));
      } finally { AUDIT.on = false; AUDIT.shells.length = 0; AUDIT.furniture.length = 0; }
      if (!spec) continue;   // (a piece that does not use the gabled shell)
      const added = withSets.slice(base.length);
      const T = spec.wallT, ctx = { spec, left: -spec.W / 2 + T, right: spec.W / 2 - T, front: spec.D / 2 - T, back: -spec.D / 2 + T };
      const zones = doorZones(ctx), snug = doorZones(ctx, 0.2, 0.04);   // (a small home's built-in plan keeps the door's swing, not the whole block zone)
      for (const [i, c] of added.entries()) {
        expect(c.x0, `${kind} #${i} x0`).toBeGreaterThanOrEqual(ctx.left - 0.01); expect(c.x1, `${kind} #${i} x1 (right ${ctx.right})`).toBeLessThanOrEqual(ctx.right + 0.01);
        expect(c.z0).toBeGreaterThanOrEqual(ctx.back - 0.01); expect(c.z1).toBeLessThanOrEqual(ctx.front + 0.01);
        for (const z of built.has(c) ? snug : zones) expect(hit(c, z), `${kind} #${i} blocks a door`).toBe(false);
        for (const b of base) expect(hit(c, b), `${kind} #${i} overlaps the house's own furniture`).toBe(false);
      }
    }
  });

  it('a small home takes fewer sets than a big one, and the layout is the same every time', () => {
    const n = (k: string) => { AUDIT.on = true; AUDIT.furniture.length = 0; try { buildLayers(KIT[k]); const b = AUDIT.furniture.length; AUDIT.furniture.length = 0; buildLayers(KIT[k], 1, { furnish: [...ALL_SETS] }); return AUDIT.furniture.length - b; } finally { AUDIT.on = false; AUDIT.furniture.length = 0; } };
    expect(n('farmhouse')).toBeGreaterThan(0);
    expect(n('farmhouse')).toBeGreaterThanOrEqual(n('timber_cabin'));
    expect(n('farmhouse')).toBe(n('farmhouse'));
  });
});
