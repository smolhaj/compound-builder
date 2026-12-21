/**
 * FireFront: the wildfire seen across the hills, day and night. A view-layer look (no sim state, no save): a broken line of flame tongues and
 * glowing embers along an arc in the direction the sky's fire glow lies (`collapseLook.az.fire`), drawn as two additive point layers (two draw
 * calls, no lights), unaffected by fog so it reads through the smoke at noon and is the brightest thing in the frame at night.
 * The plan and the intensity curve are pure (FireFront.test.ts); the class only holds the buffers.
 */
import * as THREE from 'three';
import { puffSprite } from '../../engine/world/fx/fxSprites';

export interface FirePoint { x: number; z: number; h: number; size: number; phase: number; heat: number }

/** Bearing in the sky's convention (0 = south, +z; pi = north, -z) to a unit step on the ground. */
export const bearingDir = (az: number): [number, number] => [Math.sin(az), Math.cos(az)];

/** The tongues of the front: an arc of `n` clusters about `az`, `radius` from the camp, each a few flames tall (deterministic from the seed). */
export function fireFrontPlan(seed: number, az: number, cx: number, cz: number, radius = 44, n = 70): FirePoint[] {
  const r = (i: number) => { const v = Math.sin((seed + 3) * 91.7 + i * 12.9898) * 43758.5453; return v - Math.floor(v); };
  const out: FirePoint[] = [];
  for (let i = 0; i < n; i++) {
    const f = n === 1 ? 0.5 : i / (n - 1);
    const a = az + (f - 0.5) * 1.05 + (r(i) - 0.5) * 0.05;
    const rad = radius * (0.9 + 0.22 * r(i + 40) + 0.12 * Math.sin(f * 6.1 + seed));
    const [dx, dz] = bearingDir(a);
    const body = 0.45 + 0.55 * Math.sin(Math.PI * Math.min(1, Math.max(0, f)));   // the middle of the front burns biggest
    const tongues = 2 + Math.floor(r(i + 80) * 3);
    for (let k = 0; k < tongues; k++) out.push({ x: cx + dx * rad + (r(i * 7 + k) - 0.5) * 2.2, z: cz + dz * rad + (r(i * 5 + k) - 0.5) * 2.2, h: k * 1.1 * body, size: (3.2 - k * 0.7) * (0.6 + 0.6 * body), phase: r(i * 3 + k) * 6.28, heat: 1 - k * 0.22 });
  }
  return out;
}

export interface EmberPoint { x: number; z: number; phase: number; speed: number; reach: number; sway: number }

/** Embers lofted off the front: `n` specks along the arc, each rising and drifting toward the camp on a loop (deterministic from the seed). */
export function emberPlan(seed: number, az: number, cx: number, cz: number, radius = 44, n = 160): EmberPoint[] {
  const r = (i: number) => { const v = Math.sin((seed + 5) * 33.1 + i * 47.77) * 43758.5453; return v - Math.floor(v); };
  const out: EmberPoint[] = [];
  for (let i = 0; i < n; i++) {
    const a = az + (r(i) - 0.5) * 1.1, rad = radius * (0.8 + 0.35 * r(i + 30));
    const [dx, dz] = bearingDir(a);
    out.push({ x: cx + dx * rad, z: cz + dz * rad, phase: r(i + 60), speed: 0.08 + 0.16 * r(i + 90), reach: 4 + 14 * r(i + 120), sway: r(i + 150) * 6.28 });
  }
  return out;
}

/** Where an ember is at time `t` (seconds) and how bright: it climbs, slows and blows toward the camp (the unit vector `toward`), fading as it cools. */
export function emberAt(e: EmberPoint, t: number, toward: [number, number]): { x: number; y: number; z: number; glow: number } {
  const life = (e.phase + t * e.speed) % 1;
  const drift = life * life * e.reach, rise = 0.6 + life * (7 + 0.3 * e.reach);
  return { x: e.x + toward[0] * drift + Math.sin(t * 1.3 + e.sway) * 0.35 * life, y: rise, z: e.z + toward[1] * drift + Math.cos(t * 1.1 + e.sway) * 0.35 * life, glow: Math.min(1, life * 12) * (1 - life) * (0.7 + 0.3 * Math.sin(t * 17 + e.sway * 5)) };
}

export interface SmokePuff { x: number; z: number; rise: number; size: number; shade: number }

/**
 * The smoke column over the front (what reads from the air, where the flame points are a few pixels): nine separate columns along the arc (gaps of clear sky between the towers), each a stack of
 * soft puffs that climb, widen and lean downwind (away from the camp, along the bearing). Deterministic from the seed.
 */
export function smokePlan(seed: number, az: number, cx: number, cz: number, radius = 44, plumes = 9, puffs = 34): SmokePuff[] {
  const r = (i: number) => { const v = Math.sin((seed + 11) * 61.3 + i * 78.233) * 43758.5453; return v - Math.floor(v); };
  const out: SmokePuff[] = [];
  const [bx, bz] = bearingDir(az);
  for (let i = 0; i < plumes; i++) {
    const f = plumes === 1 ? 0.5 : i / (plumes - 1), a = az + (f - 0.5) * 1.0 + (r(i) - 0.5) * 0.05, rad = radius * (0.95 + 0.14 * r(i + 20));
    const [dx, dz] = bearingDir(a), body = (0.55 + 0.45 * Math.sin(Math.PI * f)) * (0.55 + 0.9 * r(i + 60)), lean = 0.9 + r(i + 40) * 0.9;   // (each column its own height, so the smoke is a row of towers and not one dome)
    for (let k = 0; k < puffs; k++) {
      const t = k / (puffs - 1);
      out.push({ x: cx + dx * rad + bx * lean * k * 0.75 + (r(i * 9 + k) - 0.5) * 6.5, z: cz + dz * rad + bz * lean * k * 0.75 + (r(i * 7 + k) - 0.5) * 6.5,
        rise: 1.2 + k * 1.5 * body + r(i * 5 + k) * 0.9, size: (5.5 + t * 20) * (0.8 + 0.5 * body) * (0.6 + 0.8 * r(i * 3 + k)), shade: t });
    }
  }
  return out;
}

/**
 * How strong the front is: smoke and a far glow through the warning, the full line on the hit and the days after, then a fading burn scar with
 * a few smoldering lines. `days` = clock days since the hit (negative before it); `warnDays` = how many days before the hit the warning began.
 */
export function fireFrontLevel(days: number, warnDays = 14): number {
  if (days < -warnDays) return 0;
  if (days < 0) return 0.3 + 0.35 * (1 + days / warnDays);
  if (days < 4) return 1;
  return Math.max(0, 1 - (days - 4) / 20) * 0.9;
}

const spriteTex = (): THREE.Texture => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.7)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
};

const SMOKE_VERT = /* glsl */`
  attribute float aSz; attribute float aRot; attribute float aFade; attribute vec3 color;
  uniform float uScale; varying vec3 vC; varying float vRot; varying float vK;
  void main() {
    vC = color; vRot = aRot; vK = aFade;
    vec4 mv = modelViewMatrix * vec4( position, 1.0 );
    gl_PointSize = min( 700.0, aSz * uScale * 1.15 / max( 0.5, -mv.z ) );
    gl_Position = projectionMatrix * mv;
  }
`;
const SMOKE_FRAG = /* glsl */`
  uniform sampler2D uPuff; uniform float uOp; varying vec3 vC; varying float vRot; varying float vK;
  float h2( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5 ); }
  float vn( vec2 q ) { vec2 i = floor( q ), f = fract( q ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h2( i ), h2( i + vec2( 1.0, 0.0 ) ), f.x ), mix( h2( i + vec2( 0.0, 1.0 ) ), h2( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }
  void main() {
    vec2 q = gl_PointCoord - 0.5; float c = cos( vRot ), s = sin( vRot );
    vec2 r = vec2( c * q.x - s * q.y, s * q.x + c * q.y ) + 0.5;
    float t = texture2D( uPuff, r ).a;
    // a torn edge: two octaves of per-puff value noise erode the sprite's alpha (the outline breaks into wisps and the body is mottled), so the billows are ragged, not soft discs
    float nz = 0.62 * vn( r * 4.0 + vC.rg * 37.0 ) + 0.38 * vn( r * 11.0 + vC.gb * 53.0 );
    t *= 0.38 + 1.05 * nz;   // (multiplied, not thresholded: a hard cut printed the disc rims)
    float a = pow( t, 1.5 ) * uOp * vK;   // (soft edges and heavy overlap: the billows merge into one rising column that thins with height)
    if ( a < 0.01 ) discard;
    // lit from above: the top of each billow is lighter, its underside and thick middle darker
    float lit = mix( 1.3, 0.75, smoothstep( 0.1, 0.9, gl_PointCoord.y ) ) * mix( 1.1, 0.8, smoothstep( 0.35, 1.0, t ) );
    gl_FragColor = vec4( vC * lit, a );
  }
`;

export class FireFront {
  readonly group = new THREE.Group();
  private readonly tex = spriteTex();
  private readonly glow: THREE.Points;
  private readonly flame: THREE.Points;
  private readonly smoke: THREE.Points;
  private readonly smokeU: Record<string, THREE.IUniform>;
  private readonly embers: THREE.Points;
  private emb: EmberPoint[] = [];
  private pts: FirePoint[] = [];
  private puffs: SmokePuff[] = [];
  private key = '';

  constructor() {
    const mk = (size: number, opacity: number) => {
      const g = new THREE.BufferGeometry();
      const m = new THREE.PointsMaterial({ map: this.tex, size, sizeAttenuation: true, vertexColors: true, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
      const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 8; this.group.add(p); return p;
    };
    // the smoke is drawn first and normally blended (it darkens the sky behind the fire); the flame points are additive on top of it
    // (own shader: each puff has its own world size and a turn, so the column is a stack of lumpy billows with a defined edge, lit from above, not one soft blob)
    this.smokeU = { uPuff: { value: puffSprite() }, uScale: { value: 400 }, uOp: { value: 0.92 } };
    this.smoke = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ uniforms: this.smokeU, vertexShader: SMOKE_VERT, fragmentShader: SMOKE_FRAG, transparent: true, depthWrite: false, fog: false }));
    const sz = new THREE.Vector2();
    this.smoke.onBeforeRender = r => { const t = r.getRenderTarget(); if (t) sz.set(t.height, t.height); else r.getDrawingBufferSize(sz); this.smokeU.uScale.value = sz.y * 0.5; };
    this.smoke.frustumCulled = false; this.smoke.renderOrder = 7; this.group.add(this.smoke);
    this.glow = mk(10, 0.7);
    this.flame = mk(5, 1);
    this.embers = mk(0.22, 1);
    this.group.visible = false;
  }

  /** Lay the front out (only when the seed, bearing or camp change) and light it for this frame. `level` 0..1, `time` seconds, `ground` the terrain height. */
  update(seed: number, az: number, cx: number, cz: number, level: number, time: number, ground: (x: number, z: number) => number, night = 0): void {
    this.group.visible = level > 0.02;
    if (!this.group.visible) return;
    const key = `${seed}|${az.toFixed(3)}|${Math.round(cx)}|${Math.round(cz)}`;
    if (key !== this.key) {
      this.key = key;
      // three depths: the main line, a far ridge of bigger, hazier fires, and a few near tongues on the close slope
      const far = fireFrontPlan(seed + 31, az, cx, cz, 74, 38).map(p => ({ ...p, size: p.size * 1.5, h: p.h * 1.4, heat: p.heat * 0.8 }));
      const near = fireFrontPlan(seed + 17, az, cx, cz, 30, 18).map(p => ({ ...p, size: p.size * 0.7, h: p.h * 0.7 }));
      this.pts = [...fireFrontPlan(seed, az, cx, cz), ...far, ...near]; this.puffs = smokePlan(seed, az, cx, cz); this.emb = emberPlan(seed, az, cx, cz);
      this.embers.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.emb.length * 3), 3)); this.embers.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.emb.length * 3), 3));
      this.smoke.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.puffs.length * 3), 3)); this.smoke.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.puffs.length * 3), 3));
      this.smoke.geometry.setAttribute('aSz', new THREE.BufferAttribute(Float32Array.from(this.puffs, q => q.size), 1)); this.smoke.geometry.setAttribute('aFade', new THREE.BufferAttribute(Float32Array.from(this.puffs, q => 1 - 0.5 * Math.pow(q.shade, 1.4)), 1)); this.smoke.geometry.setAttribute('aRot', new THREE.BufferAttribute(Float32Array.from(this.puffs, (_, i) => (i * 2.399) % 6.2832), 1));
      for (const p of [this.glow, this.flame]) { p.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pts.length * 3), 3)); p.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.pts.length * 3), 3)); }
    }
    const n = this.pts.length;
    const gp = this.glow.geometry.getAttribute('position') as THREE.BufferAttribute, gc = this.glow.geometry.getAttribute('color') as THREE.BufferAttribute;
    const fp = this.flame.geometry.getAttribute('position') as THREE.BufferAttribute, fc = this.flame.geometry.getAttribute('color') as THREE.BufferAttribute;
    for (let i = 0; i < n; i++) {
      const p = this.pts[i], fl = 0.75 + 0.25 * Math.sin(time * 7.3 + p.phase) * Math.sin(time * 3.1 + p.phase * 2.1);
      const y = ground(p.x, p.z) + 0.6 + p.h * (0.9 + 0.15 * Math.sin(time * 5 + p.phase));
      gp.setXYZ(i, p.x, y + 1.2, p.z); fp.setXYZ(i, p.x, y, p.z);
      const g = level * 0.3 * fl, f = level * p.heat * fl;
      gc.setXYZ(i, 1.0 * g, 0.34 * g, 0.06 * g);
      fc.setXYZ(i, 1.0 * f, (0.45 + 0.4 * p.heat) * f, (0.08 + 0.25 * p.heat * p.heat) * f);
    }
    for (const a of [gp, gc, fp, fc]) a.needsUpdate = true;
    // embers: bright specks that climb off the line and blow toward the camp, the nearest the biggest points of light in the frame at night
    const ep = this.embers.geometry.getAttribute('position') as THREE.BufferAttribute, ec = this.embers.geometry.getAttribute('color') as THREE.BufferAttribute;
    const [tx, tz] = bearingDir(az + Math.PI);
    for (let i = 0; i < this.emb.length; i++) {
      const e = emberAt(this.emb[i], time, [tx, tz]), g = e.glow * level * (1.1 + night * 0.9);
      ep.setXYZ(i, e.x, ground(e.x, e.z) + e.y, e.z); ec.setXYZ(i, 1.0 * g, (0.62 - 0.25 * (1 - e.glow)) * g, 0.14 * g);
    }
    ep.needsUpdate = ec.needsUpdate = true; this.embers.geometry.setDrawRange(0, this.emb.length);
    this.glow.geometry.setDrawRange(0, n); this.flame.geometry.setDrawRange(0, n);
    // the column: dark and orange-lit at its foot (the fire under it), a lighter ash grey higher up so it reads against the red-brown smoke sky; by night a dark shape, orange at the base
    const sp = this.smoke.geometry.getAttribute('position') as THREE.BufferAttribute, sc = this.smoke.geometry.getAttribute('color') as THREE.BufferAttribute;
    const m = this.puffs.length, dayK = 1 - night * 0.8;
    for (let i = 0; i < m; i++) {
      const q = this.puffs[i], sway = Math.sin(time * 0.35 + i * 1.7) * 0.5 * q.shade;
      sp.setXYZ(i, q.x + sway, ground(q.x, q.z) + q.rise, q.z);
      // a heavy plume: a near-black, brown-grey body (soot), an orange-lit foot (the fire under it) and a crown that catches the light: by day the sun
      // (a warm tan lit top above the soot), by night the glow of the fire scattered up into it (never a blue or cyan: blue stays under red in every term)
      const lump = 0.7 + 0.6 * (0.5 + 0.5 * Math.sin(i * 12.9898 + q.x * 0.37)), s = q.shade, crown = Math.pow(Math.max(0, (s - 0.45) / 0.55), 1.4);
      const body = (0.05 + 0.1 * s) * lump * dayK * (0.55 + 0.45 * level) + 0.012 * night * lump;
      const under = (1 - s) * (1 - s) * (0.14 + night * 0.38) * level, sun = crown * 0.8 * (1 - night * 0.9) * level, glowUp = crown * night * 0.2 * level * lump;
      sc.setXYZ(i, body * 1.12 + under + sun * 1.0 + glowUp * 1.0, body * 1.0 + under * 0.36 + sun * 0.72 + glowUp * 0.4, body * 0.86 + under * 0.05 + sun * 0.5 + glowUp * 0.12);
    }
    sp.needsUpdate = true; sc.needsUpdate = true; this.smoke.geometry.setDrawRange(0, m);
  }

  dispose(): void {
    this.glow.geometry.dispose(); this.flame.geometry.dispose(); this.smoke.geometry.dispose(); (this.smoke.material as THREE.Material).dispose(); this.embers.geometry.dispose(); (this.embers.material as THREE.Material).dispose();
    (this.glow.material as THREE.Material).dispose(); (this.flame.material as THREE.Material).dispose(); this.tex.dispose();
  }
}
