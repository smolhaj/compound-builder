/**
 * DustTrailFx — the dust a vehicle kicks up on a dry gravel road: soft tan puffs that spawn behind a moving vehicle, billow, drift with the wind
 * and thin out in a second or two. One Points draw, a CPU ring buffer of puffs (a few dozen). Movers are matched frame to frame by nearest
 * position (no ids needed), so the same code serves the fleet, the delivery truck and the county traffic. Nothing in wet weather or snow, and
 * nothing for a vehicle that is parked or crawling. Pure rules (`dustRate`, `dustAlpha`) are exported for tests.
 */
import * as THREE from 'three';
import { puffSprite } from './fxSprites';

/** Puffs per second for a vehicle at `speed` (world units per second) on ground that is `wet` 0-1 (rain, mud, snow). */
export function dustRate(speed: number, wet: number): number {
  const k = Math.min(1, Math.max(0, (speed - 0.12) / 0.5));
  return k * k * (3 - 2 * k) * 9 * (1 - Math.min(1, Math.max(0, wet)));
}
/** Opacity of a puff `u` (0-1) of the way through its life: a quick rise, a long thinning. */
export function dustAlpha(u: number): number {
  if (u <= 0 || u >= 1) return 0;
  return Math.min(1, u / 0.12) * Math.pow(1 - u, 1.6);
}

export interface DustMover { x: number; y: number; z: number }

const CAP = 96, LIFE = 1.9;
interface Track { x: number; z: number; acc: number }

export class DustTrailFx {
  /** Built when the first vehicle drives (a place with nothing moving never allocates it). */
  points: THREE.Points | null = null;
  private _parent: THREE.Object3D | null = null;
  private _p!: Float32Array;
  private _a!: Float32Array;
  private _s!: Float32Array;
  private _r!: Float32Array;
  private _age!: Float32Array;
  private _vel!: Float32Array;
  private _size0!: Float32Array;
  private _next = 0;
  private _tracks: Track[] = [];
  private _seed = 1;
  private _u!: { uMap: { value: THREE.Texture }; uScale: { value: number }; uTone: { value: THREE.Color } };

  constructor(parent?: THREE.Object3D) { this._parent = parent ?? null; }

  private _build(): THREE.Points {
    this._p = new Float32Array(CAP * 3); this._a = new Float32Array(CAP); this._s = new Float32Array(CAP); this._r = new Float32Array(CAP);
    this._age = new Float32Array(CAP).fill(LIFE + 1); this._vel = new Float32Array(CAP * 3); this._size0 = new Float32Array(CAP);
    this._u = { uMap: { value: puffSprite() }, uScale: { value: 800 }, uTone: { value: new THREE.Color(0.66, 0.58, 0.44) } };
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this._p, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this._a, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this._s, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aRot', new THREE.BufferAttribute(this._r, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    const m = new THREE.ShaderMaterial({
      uniforms: this._u, transparent: true, depthWrite: false, fog: false,
      vertexShader: /* glsl */`
        uniform float uScale; attribute float aAlpha; attribute float aSize; attribute float aRot; varying float vA; varying float vR;
        void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = min(uScale * aSize / -mv.z, 160.0); vA = aAlpha; vR = aRot; if (aAlpha < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
      fragmentShader: /* glsl */`
        uniform sampler2D uMap; uniform vec3 uTone; varying float vA; varying float vR;
        void main() {
          vec2 q = gl_PointCoord - 0.5; float c = cos(vR), s = sin(vR); q = vec2(q.x * c - q.y * s, q.x * s + q.y * c) + 0.5;
          float t = texture2D(uMap, q).a; float a = t * vA; if (a < 0.01) discard;
          gl_FragColor = vec4(uTone * mix(1.08, 0.86, smoothstep(0.2, 0.9, t)), a);
        }`,
    });
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false; pts.renderOrder = 5; pts.visible = false;
    pts.userData = { type: 'dust_trail', noSSAO: true };
    this._parent?.add(pts);
    return pts;
  }

  private _rnd(): number { this._seed = (Math.imul(this._seed, 1664525) + 1013904223) >>> 0; return this._seed / 4294967296; }

  /** `movers`: where each moving vehicle is now; `wet` 0-1; `light` 0-1 daylight; wind in world units per second; `viewportH` px. */
  update(dt: number, movers: readonly DustMover[], wet: number, light: number, windX: number, windZ: number, viewportH: number): void {
    if (!this.points) { if (!movers.length) return; this.points = this._build(); }
    const pts = this.points;
    const prev = this._tracks, next: Track[] = [];
    for (const m of movers) {
      let best = -1, bd = 0.6 * 0.6;
      for (let i = 0; i < prev.length; i++) { const d = (prev[i].x - m.x) ** 2 + (prev[i].z - m.z) ** 2; if (d < bd) { bd = d; best = i; } }
      const t: Track = best >= 0 ? prev.splice(best, 1)[0] : { x: m.x, z: m.z, acc: 0 };
      const dx = m.x - t.x, dz = m.z - t.z, dist = Math.hypot(dx, dz), speed = dt > 0 ? dist / dt : 0;
      t.acc += dustRate(speed, wet) * dt;
      while (t.acc >= 1 && dist > 1e-4) {
        t.acc -= 1;
        const i = this._next++ % CAP, ux = dx / dist, uz = dz / dist;
        this._p[i * 3] = m.x - ux * 0.17 + (this._rnd() - 0.5) * 0.08; this._p[i * 3 + 1] = m.y + 0.02; this._p[i * 3 + 2] = m.z - uz * 0.17 + (this._rnd() - 0.5) * 0.08;
        this._vel[i * 3] = -ux * 0.05 + (this._rnd() - 0.5) * 0.06; this._vel[i * 3 + 1] = 0.04 + this._rnd() * 0.05; this._vel[i * 3 + 2] = -uz * 0.05 + (this._rnd() - 0.5) * 0.06;
        this._age[i] = 0; this._size0[i] = 0.08 + this._rnd() * 0.04; this._r[i] = this._rnd() * 6.283;
      }
      t.x = m.x; t.z = m.z; next.push(t);
    }
    this._tracks = next;
    let live = 0;
    for (let i = 0; i < CAP; i++) {
      if (this._age[i] > LIFE) { this._a[i] = 0; continue; }
      this._age[i] += dt; const u = this._age[i] / LIFE;
      this._p[i * 3] += (this._vel[i * 3] + windX * 0.6) * dt; this._p[i * 3 + 1] += this._vel[i * 3 + 1] * dt * (1 - u); this._p[i * 3 + 2] += (this._vel[i * 3 + 2] + windZ * 0.6) * dt;
      this._s[i] = this._size0[i] + 0.3 * Math.sqrt(u);
      this._a[i] = dustAlpha(u) * 0.8; if (this._a[i] > 0.01) live++;
    }
    pts.geometry.getAttribute('position').needsUpdate = true;
    pts.geometry.getAttribute('aAlpha').needsUpdate = true;
    pts.geometry.getAttribute('aSize').needsUpdate = true;
    this._u.uScale.value = viewportH * 1.2;
    this._u.uTone.value.setRGB(0.18 + 0.62 * light, 0.16 + 0.54 * light, 0.12 + 0.4 * light);
    pts.visible = live > 0;
  }

  dispose(): void { const p = this.points; if (!p) return; p.parent?.remove(p); p.geometry.dispose(); (p.material as THREE.Material).dispose(); }
}
