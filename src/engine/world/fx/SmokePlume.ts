/**
 * SmokePlume — wood smoke from a chimney: soft billboard puffs that rise,
 * swell, drift downwind and fade. One Points draw per plume; the vertex
 * shader animates every puff from its own phase, so there is no CPU work per
 * frame beyond a few uniforms. Procedural sprite (no assets).
 */
import * as THREE from 'three';
import { puffSprite } from './fxSprites';

const N = 48;

export class SmokePlume {
  readonly points: THREE.Points;
  private readonly _u = {
    uTime: { value: 0 },
    uWind: { value: new THREE.Vector2(0.25, 0.1) },
    uAmount: { value: 1 },
    uColor: { value: new THREE.Color(0.78, 0.78, 0.8) },
    uMap: { value: puffSprite() },
    uScale: { value: 400 },
    uRise: { value: 2.2 },
    uSize: { value: 0.55 },
  };
  private readonly _tint: THREE.Color;
  private readonly _baseSize: number;

  /** `opts`: rise (world units, ≈ 13 m chimney smoke), puff size, base color (a generator's exhaust is small and gray-brown). */
  constructor(at: THREE.Vector3, opts: { rise?: number; size?: number; color?: number } = {}) {
    this._u.uRise.value = opts.rise ?? 2.2;
    this._baseSize = opts.size ?? 0.55;
    this._u.uSize.value = this._baseSize;
    this._tint = opts.color !== undefined ? new THREE.Color(opts.color) : new THREE.Color().setRGB(0.78, 0.78, 0.8);
    const geo = new THREE.BufferGeometry();
    const phase = new Float32Array(N), seed = new Float32Array(N);
    for (let i = 0; i < N; i++) { phase[i] = i / N; seed[i] = Math.random(); }
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.5, 0), 4);
    const mat = new THREE.ShaderMaterial({
      uniforms: this._u,
      transparent: true,
      depthWrite: false,
      fog: false,
      vertexShader: /* glsl */`
        uniform float uTime; uniform vec2 uWind; uniform float uAmount; uniform float uScale; uniform float uRise; uniform float uSize;
        attribute float aPhase; attribute float aSeed;
        varying float vA; varying float vRot;
        void main() {
          float life = fract(aPhase + uTime * 0.07);           // ~14 s from the stack to gone
          float rise = life * uRise * (0.8 + 0.4 * aSeed);
          vec3 p = position + vec3(uWind.x, 0.0, uWind.y) * life * 6.0 * (uRise / 2.2);
          p.y += rise;
          p.x += (sin(life * 9.0 + aSeed * 6.0) * 0.08 + sin(life * 3.0 + aSeed * 11.0) * 0.1) * life;
          p.z += (cos(life * 7.0 + aSeed * 4.0) * 0.08 + cos(life * 2.6 + aSeed * 9.0) * 0.1) * life;
          vRot = aSeed * 31.0 + life * (fract(aSeed * 7.7) - 0.5) * 2.0;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float size = 0.06 * uSize / 0.55 + life * uSize * 1.25;
          gl_PointSize = min(uScale * size / -mv.z, 220.0);
          vA = uAmount * smoothstep(0.0, 0.06, life) * (1.0 - smoothstep(0.35, 1.0, life)) * 0.55;
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D uMap; uniform vec3 uColor;
        varying float vA; varying float vRot;
        void main() {
          vec2 q = gl_PointCoord - 0.5; float cr = cos(vRot), sr = sin(vRot);
          q = vec2(q.x * cr - q.y * sr, q.x * sr + q.y * cr) + 0.5;
          float t = texture2D(uMap, q).a;
          // a torn edge (value noise per puff, as in FireFx smoke): a string of round puffs read as white discs at night
          vec2 nq = q * 5.0 + vec2(vRot * 3.7, vRot * 1.3); vec2 ni = floor(nq), nf = fract(nq); nf = nf * nf * (3.0 - 2.0 * nf);
          float n00 = fract(sin(dot(ni, vec2(127.1, 311.7))) * 43758.5), n10 = fract(sin(dot(ni + vec2(1.0, 0.0), vec2(127.1, 311.7))) * 43758.5);
          float n01 = fract(sin(dot(ni + vec2(0.0, 1.0), vec2(127.1, 311.7))) * 43758.5), n11 = fract(sin(dot(ni + vec2(1.0, 1.0), vec2(127.1, 311.7))) * 43758.5);
          t *= 0.55 + 0.9 * mix(mix(n00, n10, nf.x), mix(n01, n11, nf.x), nf.y);
          t = min(t, 1.0);
          float a = t * vA * 1.35;
          if (a < 0.01) discard;
          gl_FragColor = vec4(uColor * mix(1.1, 0.8, smoothstep(0.2, 0.9, t)), a);
        }`,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.position.copy(at);
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    this.points.userData = { type: 'smoke', noSSAO: true };
  }

  /**
   * `amount` 0..1 (fire lit); `wind` world units/s on x/z; `light` scales the
   * smoke color with the daylight (gray-blue at night); `viewportH` for size.
   */
  update(time: number, amount: number, windX: number, windZ: number, light: number, viewportH: number): void {
    const u = this._u;
    u.uTime.value = time;
    u.uAmount.value = amount;
    u.uWind.value.set(windX, windZ);
    // a strong wind stretches the plume downwind and leaves 48 puffs far apart (a string of round beads in a storm): the puffs swell with the wind so they stay one smear of smoke
    u.uSize.value = this._baseSize * (1 + 0.9 * Math.min(1, Math.max(0, Math.hypot(windX, windZ) - 0.15) / 0.4));
    u.uColor.value.copy(this._tint).multiplyScalar(0.14 + 0.86 * light);
    // (at night a pale puff against the dark trees read as a white disc: a slate body and a thinner veil)
    u.uAmount.value = amount * (0.6 + 0.4 * light);
    u.uScale.value = viewportH * 1.2;   // ≈ H / (2 tan(fov / 2)) at the 45° view
    this.points.visible = amount > 0.01;
  }

  dispose(): void {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}
