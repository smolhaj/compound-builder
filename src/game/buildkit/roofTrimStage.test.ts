import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { showStage } from './shell';

/** The dark roof trim (ridge cap, gutters, downspouts) is the roof layer's chimney-cap material; it must not stand clear of a half-built roof. */
describe('roof trim by construction stage', () => {
  const trim = (): [THREE.Group, THREE.Mesh] => {
    const g = new THREE.Group(), geo = new THREE.BoxGeometry(1, 1, 1), mat = new THREE.MeshBasicMaterial(); mat.name = 'kit_chimney_cap';
    const m = new THREE.Mesh(geo, mat); m.userData = { layer: 'roof', vertexCount: geo.getAttribute('position').count };
    g.add(m);
    return [g, m];
  };
  it('is hidden through the rafters, the roofing and the first of the siding, whole once the openings go in, and there when done', () => {
    const [g, m] = trim();
    for (const [st, f] of [[3, 0.5], [3, 0.99], [4, 0.2]] as const) { showStage(g, st, f); expect(m.visible).toBe(false); }
    showStage(g, 4, 0.8); expect(m.visible).toBe(true); expect(m.geometry.drawRange.count).toBe(Infinity);
    showStage(g, 5, 0); expect(m.visible).toBe(true);
  });
});
