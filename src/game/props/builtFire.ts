/**
 * The flame and the pool of light on the ground for the fire pits the player builds (kit piece `fire_pit`, sim/comfortPieces.ts).
 * The stone ring and benches are the kit geometry; this is only what burns, added by the atmosphere while the evening fire is lit
 * (atmosphere/nightLife.firePitLit). One shared flame geometry and one shared pair of materials however many pits stand, no point
 * light and no smoke (the camp's own fire in props/firePit.ts keeps those), made only when a first pit is finished and let go
 * when the last one goes.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { poolTexture } from './firePit';

let _flame: THREE.BufferGeometry | null = null;
let _disc: THREE.BufferGeometry | null = null;
let _flameMat: THREE.MeshBasicMaterial | null = null;
let _glowMat: THREE.MeshBasicMaterial | null = null;
let _users = 0;

function shared(): void {
  if (_flame) return;
  const parts = [
    new THREE.ConeGeometry(0.034, 0.12, 6).translate(0, 0.075, 0),
    new THREE.ConeGeometry(0.02, 0.08, 5).translate(0.02, 0.055, 0.01),
    new THREE.ConeGeometry(0.018, 0.07, 5).translate(-0.018, 0.05, -0.012),
  ].map(g => { g.deleteAttribute('uv'); return g.toNonIndexed(); });
  _flame = mergeGeometries(parts);
  parts.forEach(g => g.dispose());
  _disc = new THREE.CircleGeometry(0.62, 24).rotateX(-Math.PI / 2).translate(0, 0.016, 0);
  _flameMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.0, 0.3), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  _glowMat = new THREE.MeshBasicMaterial({ map: poolTexture(), color: new THREE.Color(1, 0.55, 0.22), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
}

/** A fire's flame and ground glow for one pit (a Group to add at the pit's position; hidden until it is lit). */
export function makeBuiltFire(): THREE.Group {
  shared();
  _users++;
  const g = new THREE.Group();
  const flame = new THREE.Mesh(_flame!, _flameMat!);
  flame.name = 'builtfire_flame'; flame.userData.noSSAO = true;
  const pool = new THREE.Mesh(_disc!, _glowMat!);
  pool.name = 'builtfire_glow'; pool.userData.noSSAO = true; pool.renderOrder = 2;
  g.add(flame, pool);
  g.visible = false;
  return g;
}

/** Drive every pit's flame: `lit` 0-1 (smoothed by the caller), `time` seconds, `daylight` 0-1 (the glow is washed out by day). Sets the shared materials. */
export function updateBuiltFire(time: number, lit: number, daylight: number): void {
  if (!_flameMat || !_glowMat) return;
  const f = 0.75 + 0.25 * Math.sin(time * 13) * Math.sin(time * 7.3 + 1);
  _flameMat.color.setRGB(2.2 * f, 1.0 * f, 0.3 * f);
  _flameMat.opacity = 0.9 * lit;
  _glowMat.opacity = lit * f * (0.08 + 0.52 * (1 - daylight));
}

/** One pit is gone: free the shared geometry and materials with the last. */
export function releaseBuiltFire(g: THREE.Group): void {
  g.parent?.remove(g);
  if (--_users > 0) return;
  _users = 0;
  _flame?.dispose(); _disc?.dispose(); _flameMat?.dispose(); _glowMat?.dispose();
  _flame = _disc = null; _flameMat = _glowMat = null;
}
