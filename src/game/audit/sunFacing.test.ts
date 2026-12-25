/**
 * What stands for the sun faces the drawn sun (solar150). A place's road can lie on any side (sim/compass.ts), and a piece can be turned with R: in the real world build, on lots that
 * front all four ways, every ground rack must point at the noon sun the sky draws, and roof panels must lean toward it.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildAuditWorld } from './harness';
import { WorldScene } from '../../engine/world/WorldScene';
import { FACINGS, quarterTurns, southOf, type Facing } from '../../sim/compass';
import { CLASSIC, type Site } from '../../sim/site';
import { LONG_TEST_MS } from '../../testTime';

/** The noon sun as the sky draws it: WorldScene's own noon vector (due south, x = 0) through its own turn. */
function drawnNoonSouth(site: Site): THREE.Vector3 {
  const v = new THREE.Vector3(0, 0, 50);
  (WorldScene.prototype as unknown as { _turn(this: { _quarter: number }, v: THREE.Vector3): void })._turn.call({ _quarter: quarterTurns(site) }, v);
  return v.normalize();
}
/** Area-weighted world normal of a building's panel faces. */
function panelNormal(g: THREE.Object3D): THREE.Vector3 {
  const sum = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  g.updateMatrixWorld(true);
  g.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.userData.mat !== 'solar_cell') return;
    const p = m.geometry.getAttribute('position'), ix = m.geometry.index, n = ix ? ix.count : p.count, at = (i: number, v: THREE.Vector3) => v.fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(m.matrixWorld);
    for (let i = 0; i < n; i += 3) { at(i, a); at(i + 1, b); at(i + 2, c); sum.add(b.sub(a).cross(c.sub(a))); }
  });
  return sum.normalize();
}
const offSouth = (n: THREE.Vector3, s: THREE.Vector3): number => Math.acos(Math.max(-1, Math.min(1, (n.x * s.x + n.z * s.z) / Math.hypot(n.x, n.z)))) * 180 / Math.PI;

const KINDS = ['solar_array', 'solar_farm', 'garage_solar', 'lodge_solar'] as const;
describe('solar panels point at the drawn sun', () => {
  for (const facing of FACINGS as readonly Facing[]) {
    it(`a place with its road on the ${facing} side`, { timeout: LONG_TEST_MS }, () => {
      const site: Site = { ...CLASSIC, layout: { ...CLASSIC.layout, facing } }, sun = drawnNoonSouth(site), s = southOf(site) ?? [0, 1];
      expect(sun.x).toBeCloseTo(s[0], 9); expect(sun.z).toBeCloseTo(s[1], 9);
      const { world } = buildAuditWorld(site, 7, 'bare', 1, 'low'), off: Record<string, number[]> = {};
      const built = (world as unknown as { _built: Map<string, { group: THREE.Group }> })._built;
      KINDS.forEach((kind, i) => { off[kind] = [0, 1, 2, 3].map(rot => { const id = `sun_${kind}_${rot}`; world.addStructure({ id, kind, x: 12 + i * 8, z: 14 + rot * 8, rot }); return Math.round(offSouth(panelNormal(built.get(id)!.group), sun)); }); });
      console.log('SUN', facing, JSON.stringify(off));
      for (const kind of KINDS) for (const [rot, d] of off[kind].entries()) expect(d, `${kind} at quarter turn ${rot}`).toBeLessThanOrEqual(kind.startsWith('solar_') ? 1 : 40);
    });
  }
});
