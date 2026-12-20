/**
 * Soft additive pools of lamplight on the ground or a deck (render only): one shared radial-gradient texture and material, flat quads merged into one mesh per
 * piece (no real light, no shadow, one draw call, hidden by day). The wall-top patrol deck's lamps and the stair-foot lamp use it (perimeterGeometry 'wall_walk');
 * the floodlight tower's own pool lives in HomesteadWorld (`floodPool`).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const LAMP_POOL_NAME = 'lamppool';
/** Opacity at full night (about the floodlight pool's standby strength, a little lower: these are small lamps). */
export const LAMP_POOL_OPACITY = 0.22;

let _mat: THREE.MeshBasicMaterial | null = null;
export function lampPoolMaterial(): THREE.MeshBasicMaterial {
  if (_mat) return _mat;
  const c = typeof document === 'undefined' ? null : document.createElement('canvas');   // (no canvas in a headless test: the pool is then a plain tinted quad)
  if (c) c.width = c.height = 64;
  const g = c?.getContext('2d');
  if (g) {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,222,160,0.85)'); gr.addColorStop(0.4, 'rgba(255,210,140,0.34)'); gr.addColorStop(0.75, 'rgba(255,200,130,0.08)'); gr.addColorStop(1, 'rgba(255,200,130,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  }
  const map = c ? new THREE.CanvasTexture(c) : null; if (map) map.colorSpace = THREE.SRGBColorSpace;
  _mat = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: LAMP_POOL_OPACITY, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: true, name: 'lamppool' });
  return _mat;
}

export interface PoolQuad { x: number; y: number; z: number; /** Side of the square (world units). */ size: number }

/** One merged mesh of flat pool quads (hidden until the world shows it at night), or null for none. */
export function lampPoolMesh(quads: readonly PoolQuad[]): THREE.Mesh | null {
  if (!quads.length) return null;
  const geos = quads.map(q => new THREE.PlaneGeometry(q.size, q.size).rotateX(-Math.PI / 2).translate(q.x, q.y, q.z));
  const geo = mergeGeometries(geos);
  geos.forEach(g => g.dispose());
  if (!geo) return null;
  const m = new THREE.Mesh(geo, lampPoolMaterial());
  m.name = LAMP_POOL_NAME; m.renderOrder = 3; m.castShadow = false; m.receiveShadow = false; m.visible = false;
  return m;
}
