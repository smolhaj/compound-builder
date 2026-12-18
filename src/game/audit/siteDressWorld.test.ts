/** The world dresses a building under construction (lumber, ladder, workers: buildkit/siteDress.ts) with at most three extra meshes, and a finished one carries none. */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildAuditWorld } from './harness';
import { listings } from '../../sim/site';
import { planStructure, blueprintOf } from '../../sim/construction';
import { SITE_MESH_CAP } from '../buildkit/siteDress';

describe('world site dressing', () => {
  it('a cabin at each stage: dressed while it is built, bare when done, never more than two extra meshes', { timeout: 120_000 }, () => {
    const a = buildAuditWorld(listings(3, 'mountain_west')[0], 3), world = a.world;
    const st = planStructure(a.g, 'timber_cabin', a.camp[0] + 6, a.camp[1] + 6, 0);
    st.permit = 'ok'; st.supplied = true;
    const stages = blueprintOf(st).stages;
    const dress = () => world.syncProgress(a.g.structures, { [st.id]: 3 });
    const meshes = (): number => { let n = 0; world.syncStructures(a.g.structures.filter(x => !x.unplaced)); dress(); a.scene.traverse(o => { if (o.name === 'siteDress') o.traverse(m => { if ((m as THREE.Mesh).isMesh) n++; }); }); return n; };
    const seen: number[] = [];
    for (let i = 0; i < stages.length; i++) { st.stage = i; st.done = stages[i].hours * 0.5; seen.push(meshes()); }
    expect(seen.slice(0, 4).every(n => n >= 1 && n <= SITE_MESH_CAP), JSON.stringify(seen)).toBe(true);
    expect(Math.max(...seen)).toBeLessThanOrEqual(SITE_MESH_CAP);
    // the chimney's crown goes on with the last of the stack, not into the air over a half-built one
    st.stage = 4; st.done = stages[4].hours * 0.5; meshes();
    const crowns: THREE.Mesh[] = [];
    (world as unknown as { _built: Map<string, { group: THREE.Group }> })._built.get(st.id)!.group.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.userData.layer === 'chimney' && (m.material as THREE.Material).name === 'kit_chimney_cap') crowns.push(m); });
    expect(crowns.length).toBeGreaterThan(0);
    expect(crowns.every(m => !m.visible)).toBe(true);
    st.stage = stages.length; st.done = 0; st.finishedAt = 0;
    expect(meshes()).toBe(0);
  });
});
