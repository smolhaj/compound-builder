import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { buildLayers } from './buildings';
import { KIT, CELL } from './kit';
import { M } from './interior';

vi.mock('./materials', () => ({ kitMaterial: (id: string) => { const m = new THREE.MeshStandardMaterial(); m.name = id; return m; }, setWindowGlow: () => {} }));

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
});
