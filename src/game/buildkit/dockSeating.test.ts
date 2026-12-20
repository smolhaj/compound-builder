import { afterAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('./materials', () => ({ kitMaterial: (id: string) => { const m = new THREE.MeshStandardMaterial(); m.name = id; return m; }, setWindowGlow: () => {} }));

// The mock only reaches modules loaded after it: with shared modules (`--no-isolate`) an earlier file may have loaded the real materials, so drop the cache and load this file's own copies.
vi.resetModules();
afterAll(() => { vi.resetModules(); });   // and do not leave the mocked-material copies for the next file
const { buildLayers } = await import('./buildings');
const { KIT, CELL } = await import('./kit');
const { M } = await import('./interior');

/** A pier is founded on the shore profile: piles reach the bed, the deck rides over the bank, never under it (DECISIONS: Coast 16). */
describe('dock seating on the shore profile', () => {
  for (const id of ['boat_dock', 'marina']) {
    it(`${id}: piles reach the bed and the deck clears the bank`, () => {
      const def = KIT[id], half = def.cellsZ * CELL / 2;
      // water end at -z: a bed 1 m down at the tip, the waterline half way, the bank rising 0.4 u above the deck at the land end
      const ground = (_x: number, z: number) => -1.1 * M + (z + half) / (2 * half) * 0.55;
      const g = buildLayers(def, 3, { ground });
      g.updateMatrixWorld(true);
      let loPile = Infinity, hiDeck = -Infinity;
      g.traverse(o => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !m.geometry) return;
        const bb = new THREE.Box3().setFromObject(m);
        if (m.name.includes('foundation')) loPile = Math.min(loPile, bb.min.y);
        if (m.name.includes('deck')) hiDeck = Math.max(hiDeck, bb.max.y);
      });
      expect(loPile).toBeLessThanOrEqual(ground(0, -half));
      expect(hiDeck).toBeGreaterThanOrEqual(ground(0, half) - 0.02);   // the boardwalk follows the bank up
    });
  }

  it('marina: only the berths with water under them hold a drawn boat', () => {
    const def = KIT.marina, half = def.cellsZ * CELL / 2;
    const rising = (_x: number, z: number) => -2.5 * M + (z + half) / (2 * half) * 4 * M;   // the bank climbs out of the water toward +z
    const boats = buildLayers(def, 3, { ground: rising }).userData.boats as Array<{ wet: boolean }>;
    expect(boats.some(b => b.wet)).toBe(true);
    expect(boats.some(b => !b.wet)).toBe(true);   // the far berths lie on the bank
    const deep = (buildLayers(def, 3, {}).userData.boats as Array<{ wet: boolean }>);
    expect(deep.every(b => b.wet)).toBe(true);    // no ground function (the kit audits): all afloat
  });

  it('marina: a 32 ft harbor boat lies along the T-head, one mesh, afloat only where the water is deep enough', () => {
    const def = KIT.marina, half = def.cellsZ * CELL / 2;
    const deepG = buildLayers(def, 3, {}), h = deepG.userData.harbor as { g: THREE.Group; wet: boolean };
    expect(h.wet).toBe(true);
    expect(h.g.visible).toBe(false);   // the life pass shows it
    const meshes: THREE.Mesh[] = [];
    h.g.traverse(o => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    expect(meshes.length).toBe(1);     // one draw call, one shadow caster
    const bb = new THREE.Box3().setFromObject(h.g);
    expect(bb.max.x - bb.min.x).toBeGreaterThan(9.8 * M);   // hull plus wake
    expect(bb.min.z).toBeLessThan(-half - 3 * M);           // on the water side of the T-head...
    expect(bb.max.z).toBeLessThan(-half + 0.3 * M);          // ...and never over its deck
    const shallow = buildLayers(def, 3, { ground: () => -0.5 * M }).userData.harbor as { wet: boolean };
    expect(shallow.wet).toBe(false);
    expect((buildLayers(KIT.boat_dock, 3, {}).userData as { harbor?: unknown }).harbor).toBeUndefined();
  });
});
