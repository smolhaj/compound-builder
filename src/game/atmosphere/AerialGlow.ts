/**
 * AerialGlow: what a lit night compound looks like from above. From a high camera the walls (and their windows) are hidden and a lamp is a
 * pin-prick, so the place sank into the blue floor of the night lift with nothing to say where anyone lives. This draws one soft warm pool
 * on the ground at every lit building and at every wall lantern, only when the camera is high (it is zero at eye level, where the real
 * windows, lamps and point lights carry the night) and only at night.
 *
 * Budget: one Points draw (additive, no depth write, no point lights), hidden by day, at eye level and when nothing is lit.
 */
import * as THREE from 'three';
import { heightLift } from '../../engine/world/sky/nightAerial';

const VERT = /* glsl */`
  attribute float aSize; attribute float aK;
  uniform float uScale; uniform float uLevel;
  varying float vA;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vA = uLevel * aK;
    gl_PointSize = clamp(aSize * uScale / max(0.2, -mv.z), 2.0, 160.0);
    gl_Position = projectionMatrix * mv;
  }`;
const FRAG = /* glsl */`
  varying float vA;
  void main() {
    vec2 c = gl_PointCoord - 0.5; float d = length(c) * 2.0;
    if (d > 1.0) discard;
    float pool = pow(1.0 - d, 2.2), core = exp(-d * d * 9.0);
    vec3 col = vec3(1.0, 0.56, 0.2) * (pool * 0.55 + core * 0.55) + vec3(1.0, 0.82, 0.55) * core * 0.12;
    gl_FragColor = vec4(col * vA, 1.0);
  }`;

export interface GlowSpot { x: number; y: number; z: number; /** world radius of the pool */ r: number; /** 0-1 strength */ k: number }

/** 0-1 how visible the glow is: from the camera height (nothing at eye level) and how dark the night is. Pure. */
export function aerialGlowLevel(camY: number, night: number): number {
  return heightLift(camY) * Math.min(1, Math.max(0, (night - 0.3) / 0.4));
}

export class AerialGlow {
  private readonly _scene: THREE.Scene;
  private readonly _u = { uScale: { value: 600 }, uLevel: { value: 0 } };
  private readonly _mat = new THREE.ShaderMaterial({ uniforms: this._u, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  private _pts: THREE.Points | null = null;
  private _key = '';
  private _count = 0;

  constructor(scene: THREE.Scene) { this._scene = scene; }
  get visible(): boolean { return !!this._pts?.visible; }

  update(spots: readonly GlowSpot[], camY: number, night: number, fovDeg: number, viewportH: number): void {
    const level = spots.length ? aerialGlowLevel(camY, night) : 0;
    if (level < 0.01) { if (this._pts) this._pts.visible = false; return; }
    const key = spots.map(s => `${s.x.toFixed(1)},${s.z.toFixed(1)},${s.r.toFixed(1)},${s.k.toFixed(2)}`).join('|');
    if (key !== this._key || spots.length !== this._count) this._rebuild(spots, key);
    if (this._pts) this._pts.visible = true;
    this._u.uLevel.value = level;
    this._u.uScale.value = viewportH / (2 * Math.tan((fovDeg * Math.PI) / 360));
  }

  private _rebuild(spots: readonly GlowSpot[], key: string): void {
    this._clear();
    this._key = key; this._count = spots.length;
    const pos = new Float32Array(spots.length * 3), size = new Float32Array(spots.length), k = new Float32Array(spots.length);
    spots.forEach((s, i) => { pos[i * 3] = s.x; pos[i * 3 + 1] = s.y; pos[i * 3 + 2] = s.z; size[i] = s.r * 2; k[i] = s.k; });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aK', new THREE.BufferAttribute(k, 1));
    const p = new THREE.Points(g, this._mat);
    p.frustumCulled = false; p.name = 'aerial_night_glow'; p.renderOrder = 5;
    this._scene.add(p); this._pts = p;
  }

  private _clear(): void {
    if (!this._pts) return;
    this._scene.remove(this._pts); this._pts.geometry.dispose(); this._pts = null;
  }

  dispose(): void { this._clear(); this._mat.dispose(); }
}
