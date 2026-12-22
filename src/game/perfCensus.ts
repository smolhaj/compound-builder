import * as THREE from 'three';

/**
 * A census of what the scene would ask the GPU to draw, counted from the scene graph (no GL needed, so it runs in CI):
 * draw calls (one per visible mesh / line / points / sprite, per material), triangles, shadow casters and the triangles
 * they put in the shadow pass. It ignores frustum culling (counts everything visible in the graph), so it is an upper bound
 * that does not depend on where the camera looks.
 */
export interface Census {
  drawCalls: number;
  triangles: number;
  meshes: number;
  instancedMeshes: number;
  shadowCasters: number;
  shadowTriangles: number;
  lights: number;
  shadowLights: number;
  /** Top-level groups by draw calls, for finding what to cut. */
  top: Array<{ label: string; calls: number; tris: number; casters: number }>;
  /** Draw calls by what the top-level object is (`userData.type`, else its name, else its class), summed over every top-level object with that label. */
  byLabel: Record<string, { objects: number; calls: number; tris: number; casters: number }>;
  /** Draw calls inside building groups by kit layer (walls, roof, interior ...), to see which layers the buildings spend them on. */
  byLayer: Record<string, { calls: number; tris: number; casters: number }>;
  /** Draw calls of the buildings that draw on their own, by kit kind (needs `kindOf`; a batched building's calls are in `building_batch`). */
  byKind: Record<string, { objects: number; calls: number }>;
}

const triOf = (m: THREE.Mesh): number => {
  const g = m.geometry as THREE.BufferGeometry;
  const n = g.index ? g.index.count : (g.attributes.position?.count ?? 0);
  const dr = g.drawRange, c = Math.min(n - dr.start, dr.count === Infinity ? n : dr.count);
  const per = (m as THREE.InstancedMesh).isInstancedMesh ? Math.max(0, (m as THREE.InstancedMesh).count) : 1;
  return Math.max(0, Math.floor(c / 3)) * per;
};

const visible = (o: THREE.Object3D): boolean => { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false; return true; };

export function sceneCensus(scene: THREE.Object3D, kindOf?: (buildingId: string) => string | undefined): Census {
  const out: Census = { drawCalls: 0, triangles: 0, meshes: 0, instancedMeshes: 0, shadowCasters: 0, shadowTriangles: 0, lights: 0, shadowLights: 0, top: [], byLabel: {}, byLayer: {}, byKind: {} };
  for (const top of scene.children) {
    let calls = 0, tris = 0, casters = 0;
    const isBuilding = top.userData?.type === 'building';
    // a plain unnamed group (the world's root holds the yard, the fences, the gate, the camp) is split by its children, so the label says what the calls are
    const plain = top.type === 'Group' && !top.name && !top.userData?.type;
    const topLab = String(top.userData?.type ?? (top.name || top.type)), seen = new Set<string>();
    top.traverse(o => {
      const l = o as THREE.Light;
      if (l.isLight && visible(o)) { out.lights++; if (l.castShadow) out.shadowLights++; }
      const m = o as THREE.Mesh;
      const drawable = m.isMesh || (o as THREE.Line).isLine || (o as THREE.Points).isPoints || (o as THREE.Sprite).isSprite;
      if (!drawable || !visible(o) || !o.layers.isEnabled(0)) return;   // (the camera draws layer 0 only: a building's meshes a batch has taken over are off it)
      // an instanced mesh with no instances is skipped by the renderer (renderBufferDirect returns on a zero instance count): no draw call, so none here (the forest and tree LODs and the battle layer keep empty meshes parked)
      if ((m as THREE.InstancedMesh).isInstancedMesh && (m as THREE.InstancedMesh).count <= 0) return;
      const nm = Array.isArray(m.material) ? m.material.length : 1;
      calls += nm;
      let lab = topLab;
      if (plain) { let c: THREE.Object3D = o; while (c.parent && c.parent !== top) c = c.parent; lab = 'Group>' + String(c.userData?.type ?? (c.name || c.type)); }
      const le = (out.byLabel[lab] ??= { objects: 0, calls: 0, tris: 0, casters: 0 });
      if (!seen.has(lab)) { seen.add(lab); le.objects++; }
      le.calls += nm;
      if (m.isMesh) {
        { const t = triOf(m); le.tris += t; if (m.castShadow) le.casters++; }
        out.meshes++; if ((m as THREE.InstancedMesh).isInstancedMesh) out.instancedMeshes++;
        const t = triOf(m); tris += t;
        if (m.castShadow) { casters++; out.shadowTriangles += t; }
        if (isBuilding) { const k = String(o.userData?.layer ?? '(none)'), e = (out.byLayer[k] ??= { calls: 0, tris: 0, casters: 0 }); e.calls += nm; e.tris += t; if (m.castShadow) e.casters++; }
      }
    });
    if (isBuilding && kindOf) { const k = kindOf(String(top.userData.buildingId)) ?? '?', e = (out.byKind[k] ??= { objects: 0, calls: 0 }); e.objects++; e.calls += calls; }
    out.drawCalls += calls; out.triangles += tris; out.shadowCasters += casters;
    out.top.push({ label: top.name || top.type, calls, tris, casters });
  }
  out.top.sort((a, b) => b.calls - a.calls);
  out.top = out.top.slice(0, 12);
  return out;
}
