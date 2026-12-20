import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('./materials', () => ({ kitMaterial: () => new THREE.MeshStandardMaterial(), setWindowGlow: () => {} }));

import type { DetailTier } from './buildingDetail';
// The mock only reaches modules loaded after it: with shared modules (`--no-isolate`) an earlier file may have loaded the real materials, so drop the cache and load this file's own copies.
vi.resetModules();
afterAll(() => { vi.resetModules(); });   // and do not leave the mocked-material copies for the next file
const { buildLayers } = await import('./buildings');
const { KIT } = await import('./kit');
const { setDetailTier } = await import('./buildingDetail');
const { domeRemap } = await import('./domeBuildings');


/** The draw calls of a finished dome (one per mesh) and its triangles, per kind and detail tier. Perf budget (scripts/perfBudget.json dome_* scenes): never raise it; keep these caps. */
function census(kind: string, tier: DetailTier): { calls: number; tris: number; names: string[] } {
  setDetailTier(tier);
  const g = buildLayers(KIT[kind], 1, {});
  let calls = 0, tris = 0; const names: string[] = [];
  g.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; calls++; names.push(m.name); tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3; });
  return { calls, tris, names };
}

const CAP: Record<string, number> = { dome_geodesic: 12, dome_glass: 12, dome_arcology: 14 };

describe('a dome folds pieces that share a material into one mesh', () => {
  afterEach(() => setDetailTier('high'));
  for (const kind of Object.keys(CAP)) for (const tier of ['low', 'medium', 'high'] as const) {
    it(`${kind} at ${tier} is at most ${CAP[kind]} draw calls, none for the same material twice`, () => {
      const c = census(kind, tier);
      expect(c.calls).toBeLessThanOrEqual(CAP[kind]);
      const mats = c.names.map(n => n.replace(/^bldg_[a-z]+_/, ''));
      // a material appears in at most one layer, except where a layer has its own timing (stem, frame, stakes, interior)
      const timed = new Set(kind === 'dome_arcology' ? ['panel_dark', 'steel'] : kind === 'dome_glass' ? ['steel'] : []);      // (the control block's interior keeps its own layer, it stays in the cutaway; the anchor flange and the spire's pipe are not frame members: the lattice tests read the frame mesh)
      const dup = mats.filter((m, i) => mats.indexOf(m) !== i && !timed.has(m));
      expect(dup).toEqual([]);
    });
  }
  it('the remap keeps glaze in the roof layer and the earthen dome as it was', () => {
    const r = domeRemap('arcology');
    expect(r('walls', 'arcology')).toEqual(['roof', 'arcology']);
    expect(r('openings', 'glass')).toEqual(['roof', 'arcology']);
    expect(r('openings', 'panel_dark')).toEqual(['walls', 'panel_dark']);
    expect(r('roof', 'panel_light')).toEqual(['walls', 'panel_light']);
    expect(r('frame', 'steel')).toEqual(['frame', 'steel']);
    expect(domeRemap('earthen')('openings', 'adobe')).toEqual(['openings', 'adobe']);
  });
});
