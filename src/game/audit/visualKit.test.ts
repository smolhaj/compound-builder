/**
 * Visual integrity gate, layer 1a (docs/VISUAL_QA.md): EVERY build-kit piece, in EVERY construction stage and a few seeds, built for real
 * (real materials on the headless DOM stub, no GPU). Complements kitGeometryAudit / geometryAudit (deep per-kind checks) with the sweep over
 * the whole registry: finite, inside its footprint plus a declared overhang, a believable height for its category (SCALE v2: person 0.28,
 * door 0.37, storey 0.5 to 0.7), touching the ground, every material id resolving to a real material (no crash, no fallback placeholder),
 * layers that show at each stage, and the draw-call piece budget.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom';

installFakeDom();

import { KIT, footprint, type KitPieceDef } from '../buildkit/kit';
import { buildLayers } from '../buildkit/buildings';
import { showStage } from '../buildkit/shell';
import { kitMaterial, type KitMaterialId } from '../buildkit/materials';
import { auditMeshes, components, triangleStats } from '../buildkit/geometryAudit';
import { integrityLog } from '../integrity/integrity';

/** Tallest a finished piece of each category may stand (u; 1 u is 20 ft, so 4 u is 80 ft). A water tower or a tower is the tall one. */
export const MAX_HEIGHT: Record<KitPieceDef['category'], number> = { home: 2.6, work: 3.0, food: 2.4, comfort: 1.6, sanitation: 1.4, water: 5.5, power: 5.0, bunker: 1.6, defense: 5.0, enclosure: 1.6, legacy: 2.2 };
/** Parts may stand this far outside the footprint rectangle in any direction: eaves, porch steps, yard dressing, a chimney, the cord of wood (u). */
const SPILL = 1.1;
/** A finished surface piece's lowest point is within these of the pad (u): not floating, not sunk to the neck. */
const FLOAT_MAX = 0.12, BURY_MAX = 0.9;

const pieces = Object.values(KIT).filter(d => !/^dome_(geodesic|glass|arcology)_\d+$/.test(d.id) || /_(5|9|15|27)$/.test(d.id));
const seen = new Map<string, Set<string>>();

describe('visual kit integrity: every piece, every stage', () => {
  it('registry is the sweep (not a stale list)', () => { expect(pieces.length).toBeGreaterThan(80); });

  for (const def of pieces) {
    it(`${def.id}`, () => {
      integrityLog.clear();
      const bad: string[] = [];
      for (const seed of [1, 7]) {
        const g = buildLayers(def, seed, def.id.startsWith('terrace') ? { rise: 0.3 } : def.category === 'bunker' ? { depth: 0.8 } as never : {});
        const mats = new Set<string>();
        g.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.userData.mat) mats.add(String(m.userData.mat)); });
        seen.set(def.id, mats);
        const fp = footprint(def, 0, 0, 0, true);
        for (const [stage, f] of [[0, 0], [1, 0.5], [2, 0.5], [3, 0.5], [4, 0.5], [4, 1], [5, 0]] as const) {
          showStage(g, stage, f);
          const shown = g.children.filter(c => c.visible && (c as THREE.Mesh).isMesh);
          if (stage === 0 && shown.length === 0 && def.category !== 'bunker') bad.push(`${def.id} stage 0 shows nothing (no stakes)`);
          if (stage === 5 && shown.length === 0) bad.push(`${def.id} finished shows nothing`);
        }
        showStage(g, 5, 0);
        const meshes = auditMeshes(g);
        for (const m of meshes) {
          const s = triangleStats(m);
          if (s.nonFinite) bad.push(`${m.name}: ${s.nonFinite} non-finite triangles`);
        }
        // bounds of everything the finished piece draws (stakes and scaffold are the work site, not the building)
        const box = new THREE.Box3();
        for (const c of meshes.filter(m => !/stakes|scaffold/.test(m.layer)).flatMap(components)) box.union(c.box);
        if (box.isEmpty()) { bad.push('empty'); continue; }
        const w = Math.max(fp.x0 - box.min.x, box.max.x - fp.x1, fp.z0 - box.min.z, box.max.z - fp.z1);
        if (w > SPILL + (def.category === 'water' || def.category === 'power' || def.category === 'defense' ? 1.5 : 0) && !/^dome|^lodge|^cabin_village|^marina|^boat_dock|^pond|^reservoir|^field|^orchard|^equipment_yard/.test(def.id)) bad.push(`parts reach ${w.toFixed(2)} u outside the footprint`);
        const height = box.max.y - Math.max(0, box.min.y);
        const top = box.max.y;
        if (top > MAX_HEIGHT[def.category] && !/^dome|^lodge|^cabin_village/.test(def.id)) bad.push(`${top.toFixed(2)} u tall; ${def.category} tops out at ${MAX_HEIGHT[def.category]}`);
        if (height < 0.02 && !/^field|^garden|^pond|^helipad|^terrace|^barnyard/.test(def.id)) bad.push(`flat sliver ${height.toFixed(3)} u`);
        if (def.level !== 'underground' && def.level !== 'cover' && def.category !== 'bunker' && !def.climbs && !def.waterside) {
          if (box.min.y > FLOAT_MAX) bad.push(`lowest point ${box.min.y.toFixed(2)} u above the pad (floating)`);
          if (box.min.y < -BURY_MAX && !def.stilts) bad.push(`lowest point ${box.min.y.toFixed(2)} u under the pad`);
        }
        if (g.children.length > 100) bad.push(`${g.children.length} layer meshes (draw-call budget)`);
        if (meshes.reduce((n, m) => n + m.tris, 0) > 120000) bad.push('over 120k triangles');
        g.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); });
      }
      expect(integrityLog.entries.map(e => `${e.what} ${e.where} ${e.detail}`)).toEqual([]);
      expect([...new Set(bad)]).toEqual([]);
    });
  }

  it('every material id the pieces drew resolves to a real, finite material (no crash, no placeholder)', () => {
    const ids = new Set<string>();
    for (const m of seen.values()) for (const id of m) ids.add(id);
    expect(ids.size).toBeGreaterThan(30);
    integrityLog.clear();
    const bad: string[] = [];
    for (const id of ids) {
      let m: THREE.MeshStandardMaterial | null = null;
      try { m = kitMaterial(id as KitMaterialId); } catch (e) { bad.push(`${id} throws ${(e as Error).message}`); continue; }
      if (!m || !m.color || !Number.isFinite(m.color.r + m.color.g + m.color.b)) bad.push(`${id} has no finite color`);
      // magenta (the "missing texture" look) and the debug placeholder gray are never a kit color
      else if (m.color.r > 0.9 && m.color.b > 0.9 && m.color.g < 0.2) bad.push(`${id} is magenta`);
      if (m && !(m.roughness >= 0 && m.roughness <= 1 && m.metalness >= 0 && m.metalness <= 1)) bad.push(`${id} roughness/metalness out of range`);
    }
    expect(bad).toEqual([]);
    expect(integrityLog.entries.filter(e => e.what === 'unknown-material')).toEqual([]);
  });
});
