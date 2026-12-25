/**
 * FireFront: the wildfire seen across the hills, day and night. A view-layer look (no sim state, no save): a broken line of flame tongues and
 * glowing embers along an arc in the direction the sky's fire glow lies (`collapseLook.az.fire`), drawn as one flame layer and one ember layer (no
 * lights), unaffected by fog so it reads through the smoke at noon and is the brightest thing in the frame at night. The flames cover what is
 * behind them instead of adding to it: hundreds of additive discs summed to a white sheet whenever the camera looked down on them.
 * The plan and the intensity curve are pure (FireFront.test.ts); the class only holds the buffers.
 */
import * as THREE from 'three';
import { flameSprite, puffSprite, sparkSprite } from '../../engine/world/fx/fxSprites';

export interface FirePoint { x: number; z: number; h: number; size: number; phase: number; heat: number }

/** Bearing in the sky's convention (0 = south, +z; pi = north, -z) to a unit step on the ground. */
export const bearingDir = (az: number): [number, number] => [Math.sin(az), Math.cos(az)];

/** The tongues of the front: an arc of `n` clusters about `az`, `radius` from the camp, each a few flames tall (deterministic from the seed). */
export function fireFrontPlan(seed: number, az: number, cx: number, cz: number, radius = 44, n = 70): FirePoint[] {
  const r = (i: number) => { const v = Math.sin((seed + 3) * 91.7 + i * 12.9898) * 43758.5453; return v - Math.floor(v); };
  const out: FirePoint[] = [];
  for (let i = 0; i < n; i++) {
    const f = n === 1 ? 0.5 : i / (n - 1);
    // (a fire burns in patches: the clusters bunch and thin along the line, run ahead in fingers, and a patch's flames stand tall or creep; evenly spaced they read as rows)
    const patch = 0.5 + 0.5 * Math.sin(f * 17.3 + seed * 1.7) * Math.sin(f * 7.1 + seed * 0.6 + 1);
    const a = az + (f - 0.5) * 1.05 + 0.045 * Math.sin(f * 31 + seed * 2.3) + (r(i) - 0.5) * 0.07;
    const rad = radius * (0.86 + 0.22 * r(i + 40) + 0.12 * Math.sin(f * 6.1 + seed) + 0.13 * Math.sin(f * 21 + seed * 3.1));
    const [dx, dz] = bearingDir(a);
    const body = 0.45 + 0.55 * Math.sin(Math.PI * Math.min(1, Math.max(0, f)));   // the middle of the front burns biggest
    const tongues = 1 + Math.floor(r(i + 80) * 2 + patch * 2.2), tall = 0.4 + 0.95 * patch;
    for (let k = 0; k < tongues; k++) out.push({ x: cx + dx * rad + (r(i * 7 + k) - 0.5) * 2.2, z: cz + dz * rad + (r(i * 5 + k) - 0.5) * 2.2, h: k * 1.1 * body, size: (3.2 - k * 0.7) * (0.6 + 0.6 * body) * tall * (0.6 + 0.8 * r(i * 11 + k * 5 + 7)), phase: r(i * 3 + k) * 6.28, heat: 1 - k * 0.22 });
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

export interface SmokePuff { x: number; z: number; rise: number; size: number; shade: number; /** Part of the low bank between the columns (`smokeBank`): at night it is lit less, or it would whiten the flames in front of it. */ bank?: boolean }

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
        rise: 1.2 + k * 1.5 * body + r(i * 5 + k) * 0.9, size: (8.5 + t * 17) * (0.8 + 0.5 * body) * (0.6 + 0.8 * r(i * 3 + k)), shade: t });
    }
  }
  return out;
}

/**
 * The low bank of smoke that lies along the line between the feet of the columns: wide, thin puffs, torn to rags in the shader, so the dark foot of the front is one
 * uneven curtain and not a row of separate dark balls against the sky (seen from the yard at eye level). `shade` is a little above 0: it is colored as the foot is.
 */
export function smokeBank(seed: number, az: number, cx: number, cz: number, radius = 44, n = 54): SmokePuff[] {
  const r = (i: number) => { const v = Math.sin((seed + 23) * 47.9 + i * 37.719) * 43758.5453; return v - Math.floor(v); };
  return Array.from({ length: n }, (_, i) => {
    const a = az + ((i + 0.5) / n - 0.5) * 1.16 + (r(i) - 0.5) * 0.04, rad = radius * (0.96 + 0.2 * r(i + 70)), [dx, dz] = bearingDir(a), end = Math.min(1, 4 * Math.min((i + 0.5) / n, 1 - (i + 0.5) / n));
    return { x: cx + dx * rad, z: cz + dz * rad, rise: 1 + 4.5 * r(i + 140) * (0.4 + 0.6 * end), size: (9 + 9 * r(i + 210)) * (0.6 + 0.4 * end), shade: 0.05 + 0.2 * r(i + 280), bank: true };
  });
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

/** The hottest colors a flame may take, core to rim (linear). The layer is drawn over, never summed, so this is also the brightest the front gets however many tongues overlap. */
export const FLAME_RAMP = { core: [1, 0.58, 0.05], body: [0.95, 0.23, 0.01], rim: [0.42, 0.03, 0.004] } as const;
/** A tongue's height in world units for a plan size of 1 (the biggest stand about 70 ft, twice the trees). */
const FLAME_H = 1;
const v3 = (c: readonly number[]): string => `vec3( ${c.map(v => v.toFixed(4)).join(', ')} )`;

const FLAME_VERT = /* glsl */`
  attribute float aSz; attribute float aSeed; attribute float aKind; attribute float aHeat;
  uniform float uScale; uniform float uLevel; varying float vSeed; varying float vKind; varying float vHeat;
  void main() {
    vSeed = aSeed; vKind = aKind; vHeat = aHeat;
    vec4 mv = modelViewMatrix * vec4( position, 1.0 );
    gl_PointSize = min( 420.0, aSz * uScale * projectionMatrix[1][1] * ( 0.5 + 0.5 * uLevel ) / max( 0.5, -mv.z ) );
    gl_Position = projectionMatrix * mv;
  }
`;
const FLAME_FRAG = /* glsl */`
  uniform sampler2D uFlame; uniform float uTime; uniform float uLevel; uniform float uNight; varying float vSeed; varying float vKind; varying float vHeat;
  float h2( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5 ); }
  float vn( vec2 q ) { vec2 i = floor( q ), f = fract( q ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h2( i ), h2( i + vec2( 1.0, 0.0 ) ), f.x ), mix( h2( i + vec2( 0.0, 1.0 ) ), h2( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }
  void main() {
    float sd = vSeed * 91.0; vec3 col; float a;
    if ( vKind > 0.5 ) {
      // the light the fire throws on its own smoke and ground: a wide, thin, ragged red-orange haze
      vec2 q = gl_PointCoord - 0.5; float d = length( q ) * 2.0;
      a = pow( max( 0.0, 1.0 - d ), 1.6 ) * ( 0.35 + 0.9 * vn( gl_PointCoord * 5.0 + sd + vec2( 0.0, uTime * 0.4 ) ) ) * 0.11 * uLevel * vHeat;
      col = ${v3(FLAME_RAMP.body)} * 0.75;
    } else {
      // a tongue: the shared flame sprite, its sides torn by scrolling noise that grows toward the tip, so no two match and none is a disc
      vec2 uv = vec2( gl_PointCoord.x, 1.0 - gl_PointCoord.y ); float v = uv.y;
      float n1 = vn( vec2( v * 3.0 - uTime * ( 1.6 + 1.2 * h2( vec2( sd, 1.0 ) ) ), sd ) ), n2 = vn( vec2( v * 8.0 - uTime * 3.6, sd * 1.7 + 5.0 ) );
      uv.x = 0.5 + ( uv.x - 0.5 ) * ( 0.8 + 0.7 * h2( vec2( sd, 2.0 ) ) ) + ( ( n1 - 0.5 ) * 0.55 + ( n2 - 0.5 ) * 0.25 ) * ( 0.2 + v );
      uv.y *= 1.0 + ( vn( vec2( uv.x * 5.0 + sd, uTime * 2.4 + sd ) ) - 0.5 ) * 0.5 * v;
      float t = texture2D( uFlame, uv ).a * step( 0.0, uv.x ) * step( uv.x, 1.0 ) * step( uv.y, 1.0 );
      float heat = clamp( t * ( 1.2 - v * 1.05 ) * ( 0.6 + 0.5 * vHeat ) + ( n2 - 0.5 ) * 0.3, 0.0, 1.0 );
      col = mix( ${v3(FLAME_RAMP.rim)}, ${v3(FLAME_RAMP.body)}, smoothstep( 0.08, 0.5, heat ) );
      col = mix( col, ${v3(FLAME_RAMP.core)}, smoothstep( 0.62, 1.0, heat ) );
      a = smoothstep( 0.04, 0.45, t ) * ( 1.0 - 0.45 * v ) * min( 1.0, 0.25 + 0.75 * uLevel ) * 0.92;
    }
    if ( a < 0.004 ) discard;
    col *= mix( vec3( 1.0 ), vec3( 1.45, 1.65, 0.5 ), uNight );   // (the night grade cools and flattens: brighter and more yellow going in, it comes out as fire and not as pink paper)
    gl_FragColor = vec4( col, a );
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const SMOKE_VERT = /* glsl */`
  attribute float aSz; attribute float aRot; attribute float aFade; attribute float aFoot; attribute vec3 color;
  uniform float uScale; varying vec3 vC; varying float vRot; varying float vK; varying float vFoot;
  void main() {
    vC = color; vRot = aRot; vK = aFade; vFoot = aFoot;
    vec4 mv = modelViewMatrix * vec4( position, 1.0 );
    gl_PointSize = min( 700.0, aSz * uScale * 1.15 / max( 0.5, -mv.z ) );
    gl_Position = projectionMatrix * mv;
  }
`;
const SMOKE_FRAG = /* glsl */`
  uniform sampler2D uPuff; uniform float uOp; uniform float uTime; varying vec3 vC; varying float vRot; varying float vK; varying float vFoot;
  float h2( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5 ); }
  float vn( vec2 q ) { vec2 i = floor( q ), f = fract( q ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h2( i ), h2( i + vec2( 1.0, 0.0 ) ), f.x ), mix( h2( i + vec2( 0.0, 1.0 ) ), h2( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }
  void main() {
    vec2 q = gl_PointCoord - 0.5; float c = cos( vRot ), s = sin( vRot );
    vec2 r = vec2( c * q.x - s * q.y, s * q.x + c * q.y ) + 0.5;
    // near the ground the smoke is torn by the fire's own wind: the puff's outline is pushed about by slow noise that climbs with it, so no round shape is left
    vec2 sd = vec2( vRot * 7.3, vRot * 3.1 ), up = vec2( 0.0, uTime * 0.12 );
    vec2 w = vec2( vn( gl_PointCoord * 3.2 + sd + up ), vn( gl_PointCoord * 3.2 + sd.yx + up + 17.0 ) ) - 0.5, w2 = vec2( vn( gl_PointCoord * 7.5 + sd + up * 2.0 ), vn( gl_PointCoord * 7.5 + sd.yx + up * 2.0 + 9.0 ) ) - 0.5;
    vec2 push = ( w * 0.75 + w2 * 0.3 ) * vFoot;
    r += push; q += push;
    vec2 edge = smoothstep( vec2( 0.0 ), vec2( 0.16 ), gl_PointCoord ) * smoothstep( vec2( 0.0 ), vec2( 0.16 ), 1.0 - gl_PointCoord );   // (the pushed outline fades before the sprite's square ends)
    float t = texture2D( uPuff, clamp( r, 0.0, 1.0 ) ).a * mix( 1.0, edge.x * edge.y, vFoot );
    // a torn edge: two octaves of per-puff value noise erode the sprite's alpha (the outline breaks into wisps and the body is mottled), so the billows are ragged, not soft discs
    float nz = 0.62 * vn( r * 4.0 + vC.rg * 37.0 ) + 0.38 * vn( r * 11.0 + vC.gb * 53.0 );
    t *= smoothstep( 1.0, 0.25, length( q ) * 2.0 );   // (from above the puffs at the foot stand apart: with the sprite's own rim they read as balls)
    t *= mix( 0.38 + 1.05 * nz, 1.5 * smoothstep( 0.2, 0.8, nz ), vFoot * 0.8 );   // (multiplied, not thresholded: a hard cut printed the disc rims)
    float a = pow( t, 1.5 ) * uOp * vK;   // (soft edges and heavy overlap: the billows merge into one rising column that thins with height)
    if ( a < 0.01 ) discard;
    // lit from above: the top of each billow is lighter, its underside and thick middle darker
    float lit = mix( 1.3, 0.75, smoothstep( 0.1, 0.9, gl_PointCoord.y ) ) * mix( 1.1, 0.8, smoothstep( 0.35, 1.0, t ) );
    lit = mix( lit, 1.0, vFoot * 0.75 );   // (a shaded ball is what a torn rag must not be)
    gl_FragColor = vec4( vC * lit, a );
  }
`;

export class FireFront {
  readonly group = new THREE.Group();
  private readonly flame: THREE.Points;
  private readonly smoke: THREE.Points;
  private readonly smokeU: Record<string, THREE.IUniform>;
  private readonly flameU: Record<string, THREE.IUniform>;
  private readonly embers: THREE.Points;
  private emb: EmberPoint[] = [];
  private pts: FirePoint[] = [];
  private puffs: SmokePuff[] = [];
  private key = '';

  constructor() {
    // the smoke is drawn first and normally blended (it darkens the sky behind the fire); the flames cover it
    // (own shader: each puff has its own world size and a turn, so the column is a stack of lumpy billows with a defined edge, lit from above, not one soft blob)
    this.smokeU = { uPuff: { value: puffSprite() }, uScale: { value: 400 }, uOp: { value: 0.92 }, uTime: { value: 0 } };
    this.smoke = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ uniforms: this.smokeU, vertexShader: SMOKE_VERT, fragmentShader: SMOKE_FRAG, transparent: true, depthWrite: false, fog: false }));
    const sz = new THREE.Vector2();
    this.smoke.onBeforeRender = r => { const t = r.getRenderTarget(); if (t) sz.set(t.height, t.height); else r.getDrawingBufferSize(sz); this.smokeU.uScale.value = sz.y * 0.5; };
    this.smoke.frustumCulled = false; this.smoke.renderOrder = 7; this.group.add(this.smoke);
    this.flameU = { uFlame: { value: flameSprite() }, uScale: this.smokeU.uScale, uTime: { value: 0 }, uLevel: { value: 0 }, uNight: { value: 0 } };
    this.flame = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ uniforms: this.flameU, vertexShader: FLAME_VERT, fragmentShader: FLAME_FRAG, transparent: true, depthWrite: false, fog: false }));
    this.flame.frustumCulled = false; this.flame.renderOrder = 8; this.group.add(this.flame);
    this.embers = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ map: sparkSprite(), size: 0.22, sizeAttenuation: true, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.embers.frustumCulled = false; this.embers.renderOrder = 8; this.group.add(this.embers);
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
      this.pts = [...fireFrontPlan(seed, az, cx, cz), ...far, ...near]; this.puffs = [...smokeBank(seed, az, cx, cz), ...smokePlan(seed, az, cx, cz)]; this.emb = emberPlan(seed, az, cx, cz);
      this.embers.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.emb.length * 3), 3)); this.embers.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.emb.length * 3), 3));
      this.smoke.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.puffs.length * 3), 3)); this.smoke.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.puffs.length * 3), 3));
      this.smoke.geometry.setAttribute('aSz', new THREE.BufferAttribute(Float32Array.from(this.puffs, q => q.size), 1)); this.smoke.geometry.setAttribute('aFade', new THREE.BufferAttribute(Float32Array.from(this.puffs, q => (0.3 + 0.7 * Math.min(1, q.shade * 2.5)) * (1 - 0.5 * Math.pow(q.shade, 1.4))), 1)); this.smoke.geometry.setAttribute('aFoot', new THREE.BufferAttribute(Float32Array.from(this.puffs, q => 1 - 0.65 * Math.min(1, Math.max(0, (q.shade - 0.12) / 0.4))), 1)); this.smoke.geometry.setAttribute('aRot', new THREE.BufferAttribute(Float32Array.from(this.puffs, (_, i) => (i * 2.399) % 6.2832), 1));
      // one draw: the haze points first (they lie under), then the tongues from the far line to the near one
      const n = this.pts.length, order = this.pts.map((_, i) => i).sort((a, b) => Math.hypot(this.pts[b].x - cx, this.pts[b].z - cz) - Math.hypot(this.pts[a].x - cx, this.pts[a].z - cz));
      this.pts = order.map(i => this.pts[i]);
      const f = this.flame.geometry, put = (k: string, v: (i: number, haze: boolean) => number) => f.setAttribute(k, new THREE.BufferAttribute(Float32Array.from({ length: 2 * n }, (_, i) => v(i % n, i < n)), 1));
      f.setAttribute('position', new THREE.BufferAttribute(new Float32Array(2 * n * 3), 3));
      put('aSz', (i, haze) => (haze ? 5.5 : this.pts[i].size * FLAME_H)); put('aSeed', i => (this.pts[i].phase / 6.28 + i * 0.6180) % 1); put('aKind', (_, haze) => (haze ? 1 : 0)); put('aHeat', i => this.pts[i].heat);
      f.setDrawRange(0, 2 * n);
    }
    const n = this.pts.length, fp = this.flame.geometry.getAttribute('position') as THREE.BufferAttribute;
    this.flameU.uTime.value = this.smokeU.uTime.value = time % 1000; this.flameU.uLevel.value = level; this.flameU.uNight.value = night;
    for (let i = 0; i < n; i++) {
      const p = this.pts[i], y = ground(p.x, p.z), h = p.size * FLAME_H;
      fp.setXYZ(i, p.x, y + 1.2 + p.h, p.z);
      fp.setXYZ(n + i, p.x, y + p.h * 0.7 + h * (0.45 + 0.04 * Math.sin(time * 5 + p.phase)), p.z);   // (the sprite's foot is on the ground)
    }
    fp.needsUpdate = true;
    // embers: bright specks that climb off the line and blow toward the camp, the nearest the biggest points of light in the frame at night
    const ep = this.embers.geometry.getAttribute('position') as THREE.BufferAttribute, ec = this.embers.geometry.getAttribute('color') as THREE.BufferAttribute;
    const [tx, tz] = bearingDir(az + Math.PI);
    for (let i = 0; i < this.emb.length; i++) {
      const e = emberAt(this.emb[i], time, [tx, tz]), g = e.glow * level * (0.9 + night * 0.3);
      ep.setXYZ(i, e.x, ground(e.x, e.z) + e.y, e.z); ec.setXYZ(i, 1.0 * g, (0.62 - 0.25 * (1 - e.glow)) * g, 0.14 * g);
    }
    ep.needsUpdate = ec.needsUpdate = true; this.embers.geometry.setDrawRange(0, this.emb.length);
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
      const under = (1 - s) * (1 - s) * (0.14 + night * (q.bank ? 0.3 : 0.85)) * level, sun = crown * 0.8 * (1 - night * 0.9) * level, glowUp = crown * night * 0.2 * level * lump;
      sc.setXYZ(i, body * 1.12 + under + sun * 1.0 + glowUp * 1.0, body * 1.0 + under * (0.36 + 0.06 * night) + sun * 0.72 + glowUp * 0.4, body * 0.86 + under * 0.05 + sun * 0.5 + glowUp * 0.12);
    }
    sp.needsUpdate = true; sc.needsUpdate = true; this.smoke.geometry.setDrawRange(0, m);
  }

  dispose(): void {
    for (const p of [this.flame, this.smoke, this.embers]) { p.geometry.dispose(); (p.material as THREE.Material).dispose(); }   // (the sprites are shared: fxSprites keeps them)
  }
}
