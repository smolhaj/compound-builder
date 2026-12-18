/**
 * Visual integrity, runtime half (docs/VISUAL_QA.md): the cheap checks the game runs once, when a piece is built or the world builds, never per frame.
 * Each check repairs rather than draws garbage and files one line in a small bounded log (`window.__cb.qa.integrity`): at most LOG_MAX
 * distinct entries, each with a count, so a bad piece built a thousand times is still one line. No standing memory beyond that.
 */
import * as THREE from 'three';

export interface IntegrityEntry { what: string; where: string; detail: string; count: number }
const LOG_MAX = 48;
const log: IntegrityEntry[] = [];
const byKey = new Map<string, IntegrityEntry>();
let dropped = 0;

/** File a finding (deduplicated by what+where; the first detail is kept). */
export function noteIntegrity(what: string, where: string, detail = ''): void {
  const k = `${what}|${where}`;
  const e = byKey.get(k);
  if (e) { e.count++; return; }
  if (log.length >= LOG_MAX) { dropped++; return; }
  const n = { what, where, detail: detail.slice(0, 160), count: 1 };
  log.push(n); byKey.set(k, n);
}

/** The log as QA reads it (`window.__cb.qa.integrity`). */
export const integrityLog = { get entries(): readonly IntegrityEntry[] { return log; }, get dropped(): number { return dropped; }, clear(): void { log.length = 0; byKey.clear(); dropped = 0; } };

/** Largest absolute coordinate a drawn vertex may have (u; the parcel is about 100 u across): beyond this the vertex is a blown-up value, not a shape. */
export const MAX_COORD = 400;

/**
 * Repair one geometry's position buffer in place: a NaN / Infinity / absurd coordinate is pulled to the geometry's first good vertex, which
 * collapses the triangles that used it to nothing (an invisible hole, not a spike across the screen). Returns how many vertices were bad.
 */
export function repairPositions(g: THREE.BufferGeometry): number {
  const p = g.getAttribute('position') as THREE.BufferAttribute | undefined;
  if (!p) return 0;
  const a = p.array as ArrayLike<number> & { [i: number]: number };
  const n = p.count, s = p.itemSize;
  let bad = 0, ok = -1;
  for (let i = 0; i < n; i++) {
    let good = true;
    for (let k = 0; k < 3; k++) { const v = a[i * s + k]; if (!(v > -MAX_COORD && v < MAX_COORD)) { good = false; break; } }   // (false for NaN)
    if (good) { if (ok < 0) ok = i; } else bad++;
  }
  if (!bad) return 0;
  if (ok < 0) { for (let i = 0; i < n * s; i++) a[i] = 0; }
  else for (let i = 0; i < n; i++) {
    let good = true;
    for (let k = 0; k < 3; k++) { const v = a[i * s + k]; if (!(v > -MAX_COORD && v < MAX_COORD)) { good = false; break; } }
    if (!good) for (let k = 0; k < 3; k++) a[i * s + k] = a[ok * s + k];
  }
  p.needsUpdate = true;
  g.computeBoundingBox(); g.computeBoundingSphere();
  return bad;
}

/** Repair every mesh of a built group; files one log line per repaired mesh. Cheap: one pass over the positions, once per build. */
export function repairGroup(root: THREE.Object3D, where: string): number {
  let total = 0;
  root.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry) return;
    const bad = repairPositions(m.geometry);
    if (bad) { total += bad; noteIntegrity('bad-vertices-repaired', where, `${m.name || 'mesh'}: ${bad} vertices`); }
  });
  return total;
}
