import * as THREE from 'three';

/**
 * Materials made outside the kit that still print too bright at night (a canvas tent, a lumber stack, a clone of the plant yard's steel): they register here
 * and `setWindowGlow` takes `albedo` off their color and `emissive` off their self-light at full night (a day value is untouched). Weak refs: a rebuilt world's
 * old materials simply drop out; nothing here owns or disposes them.
 */
const _nightDimmed: Array<{ ref: WeakRef<THREE.MeshStandardMaterial>; color: THREE.Color; emissive: number; albedo: number; emis: number }> = [];
export function registerNightDim(mat: THREE.MeshStandardMaterial, albedo: number, emissive = 0): THREE.MeshStandardMaterial {
  if (_nightDimmed.some(e => e.ref.deref() === mat)) return mat;
  _nightDimmed.push({ ref: new WeakRef(mat), color: mat.color.clone(), emissive: mat.emissiveIntensity, albedo, emis: emissive });
  return mat;
}
export function applyNightDimmed(k: number): void {
  const kc = Math.max(0, Math.min(1, k));
  for (let i = _nightDimmed.length - 1; i >= 0; i--) {
    const e = _nightDimmed[i], m = e.ref.deref();
    if (!m) { _nightDimmed.splice(i, 1); continue; }
    m.color.copy(e.color).multiplyScalar(1 - e.albedo * kc);
    m.emissiveIntensity = e.emissive * (1 - e.emis * kc);
  }
}
