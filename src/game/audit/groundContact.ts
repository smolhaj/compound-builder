/**
 * Ground contact (claude/hover63): nothing that stands on the ground hovers over it. Two read-only checks on a built headless world (harness.ts):
 *   - `floatingPieces`: every drawn piece (a building, a wall run, the camp, a prop or vehicle group) is a whole; its lowest points are seated when no
 *     part of them stands more than FLOAT_TOL above the drawn ground under it. A piece that is meant to leave the ground (a deck on a wall, a bridge,
 *     stilts) is named in FLOAT_OK with its reason.
 *   - `floatingFeet`: the ground-contact points a builder declares (`Parts.foot`: a stair's foot, a ramp's end) against the drawn ground. These are the
 *     parts a whole-piece test cannot see (a stair hovering at the corner of a house that stands well elsewhere).
 * Units: 1 u = 20 ft, so 0.05 is a foot.
 */
import * as THREE from 'three';
import type { AuditWorld } from './harness';
import { objectsOf, worldVerts } from './worldAudit';

/** The most a piece's lowest points may stand over the drawn ground (u; 0.05 is 1 ft). */
export const FLOAT_TOL = 0.05;
/** A declared foot may stand this far above the ground (u). */
export const FOOT_TOL = 0.05;

/** Pieces that leave the ground by design: `match` is tested on "<kind> <id>" or the piece's mesh names. */
export const FLOAT_OK: ReadonlyArray<{ match: RegExp; why: string; /** a larger tolerance for a piece that is allowed to stand a little proud (u); absent: the piece is skipped */ tol?: number }> = [
  { match: /^run /, why: 'a wall run rides its own wall-top, bridge or moat edge' },
  { match: /^bunker/, why: 'buried: the hatch stands on the roof of a room under the ground' },
  { match: /^camp yard/, tol: 0.07, why: 'the chore yard (woodpile, picnic table, grill) is one merged mesh on the camp pad; the slope across the yard stands its far props up to 0.07 u (17 in) proud (docs/BACKLOG.md: drape each prop)' },
];

export interface Floating { what: string; gap: number; at: [number, number] }

/** The drawn pieces of the world: named buildings, runs and the camp, then every other visible group that carries meshes. */
export function pieces(a: AuditWorld): Array<{ name: string; group: THREE.Object3D }> {
  const out: Array<{ name: string; group: THREE.Object3D }> = [], named = new Map<THREE.Object3D, string>();
  for (const o of objectsOf(a.world)) { named.set(o.group, o.kind === 'run' ? `run ${o.id}` : `${o.kind} ${o.id}`); }
  const walk = (o: THREE.Object3D) => {
    for (const c of o.children) {
      if ((c as THREE.Mesh).isMesh || (c as THREE.Points).isPoints || (c as THREE.Light).isLight || !c.children.length || !c.visible) continue;
      if (named.has(c)) { out.push({ name: named.get(c)!, group: c }); continue; }
      if (c.children.some(k => (k as THREE.Mesh).isMesh)) {
        const names: string[] = []; c.traverse(m => { if (m.name && names.length < 3) names.push(m.name); });
        out.push({ name: `${c.name || 'group'} [${names.join(',')}]`, group: c });
      } else walk(c);
    }
  };
  walk(a.scene);
  return out;
}

/** Meshes that are light, not things (the window spill and glow planes lie on the ground only when lit): they never count as a piece standing on it. */
const NOT_SOLID = /spill_glow|_glow|shadow|batch_warm/;   // (batch_warm: the hidden one-triangle meshes that link the batch shaders ahead, buildkit/buildingBatch.ts)

/** The lowest points of a piece against the drawn ground: the worst (greatest) height over it of any vertex within `band` of the piece's lowest, and where. Lights are not solid. */
export function lowestGap(root: THREE.Object3D, ground: (x: number, z: number) => number, band = 0.03): { gap: number; at: [number, number]; bad: boolean } {
  let minY = Infinity, bad = false;
  worldVerts(root, (x, y, z, m) => { if (NOT_SOLID.test(m.name)) return; if (!Number.isFinite(x + y + z)) { bad = true; return; } if (y < minY) minY = y; });
  let gap = -Infinity, at: [number, number] = [0, 0];
  worldVerts(root, (x, y, z, m) => { if (NOT_SOLID.test(m.name) || !Number.isFinite(x + y + z) || y > minY + band) return; const c = y - ground(x, z); if (c > gap) { gap = c; at = [x, z]; } });
  return { gap, at, bad };
}

export function floatingPieces(a: AuditWorld, tol = FLOAT_TOL): Floating[] {
  const bad: Floating[] = [];
  for (const p of pieces(a)) {
    const ok = FLOAT_OK.find(f => f.match.test(p.name));
    if (ok && ok.tol === undefined) continue;
    const c = lowestGap(p.group, a.world.groundAt);
    if (c.bad || c.gap > (ok?.tol ?? tol)) bad.push({ what: p.name, gap: c.gap, at: c.at });
  }
  return bad;
}

/** The declared ground-contact points (Parts.foot) of every drawn building, as world gaps over the drawn ground. */
export function feetOf(a: AuditWorld): Array<{ what: string; piece: string; gap: number; x: number; z: number }> {
  const out: Array<{ what: string; piece: string; gap: number; x: number; z: number }> = [], v = new THREE.Vector3();
  for (const o of objectsOf(a.world)) {
    o.group.updateMatrixWorld(true);
    o.group.traverse(n => {
      const feet = n.userData.feet as Array<{ x: number; z: number; y: number; what: string }> | undefined;
      if (!feet) return;
      for (const f of feet) { v.set(f.x, f.y, f.z).applyMatrix4(n.matrixWorld); out.push({ what: f.what, piece: `${o.kind} ${o.id}`, gap: v.y - a.world.groundAt(v.x, v.z), x: v.x, z: v.z }); }
    });
  }
  return out;
}

export function floatingFeet(a: AuditWorld, tol = FOOT_TOL): Floating[] {
  return feetOf(a).filter(f => f.gap > tol).map(f => ({ what: `${f.piece} ${f.what}`, gap: f.gap, at: [f.x, f.z] as [number, number] }));
}
