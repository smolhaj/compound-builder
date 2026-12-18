/**
 * BreathFx — breath you can see on a cold morning: a small soft puff leaves a person's mouth, drifts a hand's width ahead, swells and fades in
 * about a second and a half, every few seconds. One Points draw for the whole household; the puff's state is a pure function of the clock and
 * the person's seed (no emitter bookkeeping), so it is stateless, deterministic and tested (`breathPuff`).
 */
import * as THREE from 'three';
import { puffSprite } from './fxSprites';

/** Seconds between breaths, and how long one puff lives. */
export const BREATH_PERIOD = 3.2, BREATH_LIFE = 1.6;

/** How visible breath is: none above a mild day, full in a hard cold. `cold` 0-1 (season), `night` 0-1 (colder, and the air is clearer against the dark). */
export function breathAmount(cold: number, night = 0): number {
  const k = Math.min(1, Math.max(0, (cold + night * 0.12 - 0.5) / 0.35));
  return k * k * (3 - 2 * k);
}

/** The puff of a person with this seed at time `t`: `age` 0-1 through its life, `on` false between breaths. */
export function breathPuff(t: number, seed: number): { age: number; on: boolean } {
  const ph = ((t + seed * BREATH_PERIOD) % BREATH_PERIOD + BREATH_PERIOD) % BREATH_PERIOD;
  const age = ph / BREATH_LIFE;
  return { age, on: age < 1 };
}

/** One person's mouth: world position, facing (rad, +z is 0), the figure scale. */
export interface Mouth { x: number; y: number; z: number; rot: number; seed: number }

const CAP = 32;

export class BreathFx {
  /** Built on the first visible breath (a warm place never allocates it). */
  points: THREE.Points | null = null;
  private _parent: THREE.Object3D | null = null;
  private _pos!: Float32Array;
  private _a!: Float32Array;
  private _s!: Float32Array;
  private _u!: { uMap: { value: THREE.Texture }; uScale: { value: number }; uTone: { value: THREE.Color } };

  constructor(parent?: THREE.Object3D) { this._parent = parent ?? null; }

  private _build(): THREE.Points {
    this._pos = new Float32Array(CAP * 3); this._a = new Float32Array(CAP); this._s = new Float32Array(CAP);
    this._u = { uMap: { value: puffSprite() }, uScale: { value: 800 }, uTone: { value: new THREE.Color(0.9, 0.93, 1) } };
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this._pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this._a, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this._s, 1).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    const m = new THREE.ShaderMaterial({
      uniforms: this._u, transparent: true, depthWrite: false, fog: false,
      vertexShader: /* glsl */`
        uniform float uScale; attribute float aAlpha; attribute float aSize; varying float vA;
        void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = min(uScale * aSize / -mv.z, 90.0); vA = aAlpha; if (aAlpha < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
      fragmentShader: /* glsl */`
        uniform sampler2D uMap; uniform vec3 uTone; varying float vA;
        void main() { float a = texture2D(uMap, gl_PointCoord).a * vA; if (a < 0.01) discard; gl_FragColor = vec4(uTone, a); }`,
    });
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false; pts.renderOrder = 6; pts.visible = false;
    pts.userData = { type: 'breath', noSSAO: true };
    this._parent?.add(pts);
    return pts;
  }

  /** `amount` from `breathAmount`; `light` 0-1 daylight (the puff goes gray-blue in the dark); `viewportH` px. */
  update(time: number, mouths: readonly Mouth[], amount: number, light: number, viewportH: number): void {
    if (!this.points) { if (amount <= 0.02 || !mouths.length) return; this.points = this._build(); }
    const pts = this.points;
    let n = 0;
    if (amount > 0.02) for (const m of mouths) {
      if (n >= CAP) break;
      const { age, on } = breathPuff(time, m.seed);
      if (!on) continue;
      const d = 0.012 + 0.05 * age, sx = Math.sin(m.rot), cz = Math.cos(m.rot);
      this._pos[n * 3] = m.x + sx * d; this._pos[n * 3 + 1] = m.y + 0.004 * age; this._pos[n * 3 + 2] = m.z + cz * d;
      this._s[n] = 0.012 + 0.03 * Math.sqrt(age);
      this._a[n] = amount * Math.sin(Math.min(1, age) * Math.PI) * 0.8;
      n++;
    }
    for (let i = n; i < CAP; i++) this._a[i] = 0;
    pts.geometry.getAttribute('position').needsUpdate = true;
    pts.geometry.getAttribute('aAlpha').needsUpdate = true;
    pts.geometry.getAttribute('aSize').needsUpdate = true;
    this._u.uScale.value = viewportH * 1.2;
    this._u.uTone.value.setRGB(0.5 + 0.45 * light, 0.55 + 0.42 * light, 0.65 + 0.35 * light);
    pts.visible = n > 0;
  }

  dispose(): void { const p = this.points; if (!p) return; p.parent?.remove(p); p.geometry.dispose(); (p.material as THREE.Material).dispose(); }
}
