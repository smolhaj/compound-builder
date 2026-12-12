/**
 * FireFx — flames, embers and a rising smoke plume for up to MAX_FIRES burning (or smoldering) places, in TWO draw calls however many fires
 * there are: one additive Points (flame tongues, flying embers, a ground glow per fire) and one normally-blended Points (the plume). Every
 * particle is animated by the vertex shader from its own phase (no CPU work per particle); a fire is a row of the uSrc / uPar uniform arrays.
 * Procedural sprites, no assets; point-sprite triangles are zero (Points). Hidden (visible=false, zero cost) when nothing burns.
 *
 *   intensity  0-1: how hard it burns (flame height and count follow it)
 *   smolder    0-1: a burned-out ruin: thin grey smoke, a few dull embers, no flame
 *
 * Quality keeps a share of the particles (High all, Medium 60 %, Low 35 %). Scale v2: 1 unit ≈ 6 m.
 */
import * as THREE from 'three';
import { flameSprite, puffSprite } from './fxSprites';

export const MAX_FIRES = 8;
/** People the flames keep clear of (nearest first): a flame sprite drawn over a figure standing behind it is faded, so nobody ghosts through the fire. */
export const MAX_FIGS = 10;
const N_FLAME = 26, N_EMBER = 18, N_GLOW = 1, N_WIN = 14, N_CORE = 3, N_SMOKE = 40;
const PER_FIRE = N_FLAME + N_EMBER + N_GLOW + N_WIN + N_CORE;
/** Particle kinds: 0 roof flame, 1 ember, 2 ground glow, 3 window lick (flame out of the wall), 4 hot core (soft white-yellow bloom on the roof). */
export const FIRE_KINDS = { flame: 0, ember: 1, glow: 2, window: 3, core: 4 } as const;
/** The building's height recovered from a source's `height` (sim/atmosphere/fireSources.ts sets height = h * 0.85 + 0.25). */
export const buildingHeightOf = (flameHeight: number): number => Math.max(0.1, (flameHeight - 0.25) / 0.85);

export interface FireSource {
  /** World position of the seat of the fire (the roofline of a burning building, the ground of a ruin). */
  x: number; y: number; z: number;
  /** Half-width of the burning area (world units). */
  radius: number;
  /** Flame height at full intensity (world units). */
  height: number;
  intensity: number;
  smolder: number;
}

/** Intensity of the fire's flicker light (pure): a burning building's strength 0-1 and how dark it is 0-1. */
export function fireLightIntensity(strength: number, dark: number): number {
  const s = Math.max(0, Math.min(1, strength)), d = Math.max(0, Math.min(1, dark));
  return 175 * s * Math.pow(d, 1.2);
}

/**
 * The fire light's falloff exponent and reach (world units) for a burning place of half-width `radius`. The first light (30 candela, inverse-square, 10-14 units) was
 * only a faint warm tint on the near fence: the yard and the nearer walls stayed moon-dark while the flames blazed. About eight times the intensity with a softer falloff
 * (1.5, not 2) and twice the reach lights a pool of yard about 15 units (300 ft) wide, and the closer ground stays below the flames' own brightness.
 */
export const FIRE_LIGHT_DECAY = 1.5;
/** How far above the flames' middle the light sits (world units): the ground beside the building is at least this far from it, which caps the near-field peak (I / d^1.5). */
export const FIRE_LIGHT_LIFT = 2.4;
export function fireLightReach(radius: number): number { return 2 * (10 + 4 * Math.min(1, Math.max(0, radius) / 3)); }

let _sprite: THREE.Texture | null = null;
function sprite(): THREE.Texture {
  if (_sprite) return _sprite;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.6)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  _sprite = new THREE.CanvasTexture(c);
  return _sprite;
}

const COMMON = /* glsl */`
  uniform vec4 uSrc[${MAX_FIRES}];
  uniform vec4 uPar[${MAX_FIRES}];
  uniform float uTime; uniform float uScale; uniform vec2 uWind; uniform float uKeep; uniform float uDay; uniform vec3 uFig[${MAX_FIGS}]; uniform float uNFig;
  attribute float aFire; attribute float aSeed; attribute float aIdx;
  float h1( float n ) { return fract( sin( n * 12.9898 ) * 43758.5453 ); }
`;

const FIRE_VERT = /* glsl */`
  ${COMMON}
  attribute float aKind;
  varying float vA; varying vec3 vC; varying float vKind; varying float vRot; varying float vSeed; varying float vLife;
  void main() {
    int fi = int( aFire + 0.5 );
    vec4 s = uSrc[fi]; vec4 q = uPar[fi];
    float I = q.y, S = q.z;
    vec3 p = s.xyz;
    float size = 0.0; float a = 0.0; vec3 col = vec3( 1.0 );
    vKind = aKind; vRot = 0.0; vSeed = aSeed; vLife = 0.0;
    bool keep = aIdx < uKeep;
    float bh = max( 0.1, ( q.x - 0.25 ) / 0.85 );   // the building's height (fireSources: height = h * 0.85 + 0.25)
    if ( aKind < 0.5 ) {
      // flame tongue, anchored to the roof: it spawns on the roof surface and eaves (a spread over the whole footprint), its base sits ON
      // the roofline (the sprite is centered, so it is lifted half its own size) and it only grows a flame's length above it, never a floating cone
      float life = fract( aSeed * 7.31 + uTime * ( 0.9 + 0.9 * h1( aSeed * 3.0 ) ) );
      float ang = aSeed * 6.2831 * 13.0;
      float rr = sqrt( fract( aSeed * 17.7 ) ) * s.w * 1.15;
      p.x += cos( ang ) * rr; p.z += sin( ang ) * rr;
      float sz = ( s.w * 0.9 + bh * 0.3 ) * ( 0.55 + 0.8 * h1( aSeed * 7.7 ) ) * ( 0.5 + 0.8 * I ) * ( 0.65 + 0.55 * sin( life * 3.1416 ) );
      p.y += bh * 0.2 * step( 0.05, I ) + sz * 0.42 + life * sz * 0.16;
      p.xz += uWind * life * sz * 2.5 + vec2( sin( uTime * 6.0 + aSeed * 40.0 ), cos( uTime * 5.3 + aSeed * 31.0 ) ) * 0.02 * s.w * 4.0 * life;
      size = sz * 1.45;
      a = smoothstep( 0.0, 0.12, life ) * ( 1.0 - smoothstep( 0.55, 1.0, life ) ) * smoothstep( 0.03, 0.3, I ) * 0.36;   // (stacked additive tongues clipped to white-yellow: fewer, redder)
      col = vec3( 1.0 );
      vSeed = aSeed; vLife = life;
    } else if ( aKind < 1.5 ) {
      // ember: a bright speck that flies up and downwind, flickering
      float life = fract( aSeed * 5.17 + uTime * ( 0.22 + 0.16 * h1( aSeed * 9.0 ) ) );
      float ang = aSeed * 6.2831 * 29.0;
      float rr = sqrt( fract( aSeed * 23.3 ) ) * s.w;
      p.x += cos( ang ) * rr; p.z += sin( ang ) * rr;
      float act = max( smoothstep( 0.12, 0.5, I ), smoothstep( 0.25, 0.7, S ) * 0.45 );
      float rise = ( 0.25 + life * ( q.x * 1.8 + 0.7 ) ) * mix( 0.35, 1.0, smoothstep( 0.1, 0.6, I ) );
      p.y += rise;
      p.xz += uWind * life * life * 14.0 * ( 0.5 + I ) + vec2( sin( uTime * 2.0 + aSeed * 50.0 ), cos( uTime * 1.7 + aSeed * 37.0 ) ) * 0.08 * life;
      size = 0.034;
      a = act * ( 1.0 - life ) * smoothstep( 0.0, 0.05, life ) * ( 0.55 + 0.45 * sin( uTime * 18.0 + aSeed * 90.0 ) );
      col = mix( vec3( 1.0, 0.75, 0.3 ), vec3( 1.0, 0.25, 0.04 ), life ) * 1.6;
    } else if ( aKind > 3.5 ) {
      // hot core: a soft white-yellow bloom in the middle of the roof (the heart of the fire, lights the smoke's foot)
      p.y += bh * 0.5 + 0.05 * sin( uTime * 5.0 + aSeed * 20.0 );
      p.xz += vec2( sin( aSeed * 40.0 ), cos( aSeed * 33.0 ) ) * s.w * 0.5;
      size = s.w * ( 2.4 + 0.6 * sin( uTime * 8.0 + aSeed * 50.0 ) ) * ( 0.7 + 0.5 * I );
      a = smoothstep( 0.2, 0.7, I ) * 0.07 * ( 0.8 + 0.2 * sin( uTime * 13.0 + aSeed * 9.0 ) );
      col = vec3( 1.0, 0.62, 0.2 );
    } else if ( aKind > 2.5 ) {
      // window lick: a tongue of flame out of the wall below the eaves, curling up the face of the building
      float life = fract( aSeed * 3.77 + uTime * ( 0.8 + 0.5 * h1( aSeed * 5.0 ) ) );
      float ang = aSeed * 6.2831 * 9.0;
      float wr = s.w * 1.5;
      p.x += cos( ang ) * ( wr + life * s.w * 0.35 ); p.z += sin( ang ) * ( wr + life * s.w * 0.35 );
      float wsz = s.w * ( 0.55 + 0.4 * ( 1.0 - life ) ) * ( 0.6 + 0.8 * h1( aSeed * 6.1 ) ) * ( 0.7 + 0.5 * I );
      p.y += bh * ( -0.22 + 0.55 * fract( aSeed * 11.3 ) ) + wsz * 0.5 + life * wsz * 0.25;
      vSeed = aSeed; vLife = life;
      float on = smoothstep( 0.35, 0.8, I ) * step( 0.5, h1( aSeed * 21.0 + floor( uTime * 0.7 + aSeed * 5.0 ) ) );
      size = wsz * 1.4;
      a = smoothstep( 0.0, 0.1, life ) * ( 1.0 - smoothstep( 0.5, 1.0, life ) ) * 0.36 * on;
      col = vec3( 1.0 );
    } else {
      // ground glow: one big soft orange pool of light on the ground round the fire
      p.y = s.y - q.x * 0.45;
      size = s.w * 7.0 * ( 0.6 + 0.4 * I );
      a = smoothstep( 0.05, 0.4, I ) * 0.09 * ( 0.8 + 0.2 * sin( uTime * 9.0 + aFire * 3.0 ) + 0.1 * sin( uTime * 23.0 ) ) * ( 0.5 + 1.1 * ( 1.0 - uDay ) );
      col = vec3( 1.0, 0.42, 0.1 );
    }
    if ( ! keep ) a = 0.0;
    vec4 mv = modelViewMatrix * vec4( p, 1.0 );
    // a person standing behind the flames (farther than the sprite, inside its outline) is not drawn through them: the sprite thins over the figure, so the
    // flames are the fire's and the person reads solid and lit by it, not a ghost in a sheet of orange (a person in front of the fire hides it by depth already)
    if ( aKind < 1.0 || aKind > 1.5 ) {
      float ov = 0.0;
      for ( int k = 0; k < ${MAX_FIGS}; k ++ ) {
        if ( float( k ) >= uNFig ) break;
        vec4 fv = viewMatrix * vec4( uFig[k], 1.0 );
        float fz = -fv.z, sz0 = -mv.z;
        if ( fz > sz0 + 0.03 && fz < sz0 + 40.0 ) {
          vec2 dd = fv.xy / fz - mv.xy / sz0;
          float reach = 0.5 * size / sz0 * 0.85 + 0.2 / fz;
          ov = max( ov, 1.0 - smoothstep( reach * 0.55, reach, length( dd * vec2( 1.0, 0.8 ) ) ) );
        }
      }
      a *= 1.0 - 0.8 * ov;
    }
    gl_Position = projectionMatrix * mv;
    gl_PointSize = min( max( uScale * size / -mv.z, aKind > 0.5 && aKind < 1.5 ? 2.0 : 0.0 ), 230.0 );
    vA = a; vC = col;
    if ( a < 0.002 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
  }
`;

const FIRE_FRAG = /* glsl */`
  uniform sampler2D uMap; uniform sampler2D uFlame; uniform float uTime;
  varying float vA; varying vec3 vC; varying float vKind; varying float vRot; varying float vSeed; varying float vLife;
  float fh( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
  float fn( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( fh( i ), fh( i + vec2( 1.0, 0.0 ) ), f.x ), mix( fh( i + vec2( 0.0, 1.0 ) ), fh( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }
  void main() {
    vec3 col = vC;
    float t;
    if ( vKind < 0.5 || ( vKind > 2.5 && vKind < 3.5 ) ) {
      // a flame: the sprite (tip up; point coords run down, so flip) with its outline torn by scrolling noise, so no two tongues match:
      // the sides sway more toward the tip, the tip licks and flickers on its own clock, each tongue has its own width
      vec2 uv = vec2( gl_PointCoord.x, 1.0 - gl_PointCoord.y );
      float v = uv.y, sd = vSeed * 91.0;
      float n1 = fn( vec2( v * 3.2 - uTime * ( 2.2 + 1.5 * fh( vec2( sd, 1.0 ) ) ), sd ) );
      float n2 = fn( vec2( v * 8.0 - uTime * 4.1, sd * 1.7 + 5.0 ) );
      uv.x = 0.5 + ( uv.x - 0.5 ) * ( 0.75 + 0.55 * fh( vec2( sd, 2.0 ) ) ) + ( ( n1 - 0.5 ) * 0.5 + ( n2 - 0.5 ) * 0.2 ) * ( 0.25 + v );
      uv.y *= 1.0 + ( fn( vec2( uv.x * 5.0 + sd, uTime * 3.0 + sd ) ) - 0.5 ) * 0.35 * v;
      t = texture2D( uFlame, uv ).a;
      // heat: hottest low in the middle; white-yellow base -> orange -> dark red at the tip and rim
      float heat = clamp( t * ( 1.15 - v * 0.9 ) + ( n1 - 0.5 ) * 0.2, 0.0, 1.0 );
      col = mix( vec3( 0.62, 0.06, 0.01 ), vec3( 1.0, 0.42, 0.05 ), smoothstep( 0.1, 0.55, heat ) );
      col = mix( col, vec3( 1.0, 0.8, 0.38 ), smoothstep( 0.8, 1.0, heat ) );
      t = pow( t, 0.8 );
    } else {
      t = texture2D( uMap, gl_PointCoord ).a;
      if ( vKind < 1.5 ) t = t * t;
      if ( vKind > 3.5 ) t = t * t;
    }
    float a = t * vA;
    if ( a < 0.004 ) discard;
    col *= vKind < 0.5 ? 0.82 : 1.0;   // (stacked additive tongues over a hot core summed to white: a little under unity keeps the tongues orange)
    gl_FragColor = vec4( col * a, a );
  }
`;

const SMOKE_VERT = /* glsl */`
  ${COMMON}
  varying float vA; varying vec3 vC; varying float vRot; varying float vNear;
  void main() {
    int fi = int( aFire + 0.5 );
    vec4 s = uSrc[fi]; vec4 q = uPar[fi];
    float I = q.y, S = q.z;
    float bh = max( 0.1, ( q.x - 0.25 ) / 0.85 );
    float life = fract( aSeed + uTime * ( 0.07 + 0.03 * I ) );
    float cap = max( I, S * 0.5 );
    float rise = life * ( q.x * 3.6 + 2.2 + 3.4 * I ) * ( 0.85 + 0.3 * h1( aSeed * 5.0 ) );
    vec3 p = s.xyz;
    float ang = aSeed * 6.2831 * 11.0;
    p.x += cos( ang ) * s.w * 0.7 * ( 1.0 - life * 0.5 ); p.z += sin( ang ) * s.w * 0.7 * ( 1.0 - life * 0.5 );
    p.y += bh * 0.45 * step( 0.05, I ) + rise;
    // a column that bends over downwind as it climbs, billowing wider with height
    p.xz += uWind * life * life * ( 24.0 + 22.0 * I ) + vec2( sin( life * 8.0 + aSeed * 30.0 ), cos( life * 6.0 + aSeed * 20.0 ) ) * 0.14 * life;
    float size = ( s.w * 1.7 + life * ( s.w * 4.2 + 0.7 + 1.0 * I ) );
    vec4 mv = modelViewMatrix * vec4( p, 1.0 );
    gl_Position = projectionMatrix * mv;
    gl_PointSize = min( uScale * size / -mv.z, 200.0 );
    float near = smoothstep( 1.5, 8.0, -mv.z );
    vNear = near;   // (a puff close to the lens thins out instead of filling the frame with a smudge)
    float live = aIdx < uKeep ? 1.0 : 0.0;
    vRot = aSeed * 37.0 + life * ( h1( aSeed * 3.1 ) - 0.5 ) * 2.4;
    vA = near * cap * live * smoothstep( 0.0, 0.06, life ) * ( 1.0 - smoothstep( 0.3, 1.0, life ) ) * mix( 0.45, 0.8, I ) * step( 0.02, cap );
    // soot-dark where it burns, a light grey for a smolder; by day lit by the sky, at night a slate body (so the column reads against the stars)
    // with the fire's orange under its foot and a cool rim light high up
    float night = 1.0 - uDay;
    vec3 base = mix( vec3( 0.44, 0.43, 0.42 ), vec3( 0.16, 0.15, 0.145 ), smoothstep( 0.1, 0.7, I ) );
    vec3 lit = base * ( 0.2 + 0.8 * uDay ) + vec3( 0.075, 0.085, 0.115 ) * night * ( 0.5 + life );
    float under = pow( 1.0 - life, 1.8 ) * I;
    vC = lit + vec3( 0.95, 0.38, 0.08 ) * under * ( 0.3 + 0.9 * night );
    if ( vA < 0.002 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
  }
`;

const SMOKE_FRAG = /* glsl */`
  uniform sampler2D uPuff;
  varying float vA; varying vec3 vC; varying float vRot; varying float vNear;
  void main() {
    // each puff turns as it rises, so the lumps never line up into a column
    vec2 q0 = gl_PointCoord - 0.5; float cr = cos( vRot ), sr = sin( vRot );
    // (vNear is 0 at the lens and 1 from about 8 units out, and the discs that read as bokeh are the mid-distance puffs at the frame's top corners) every puff is stretched into an irregular ellipse (a different way per puff) and a second, smaller lobe is laid beside it, so a puff at the
    // top corner of the frame is a ragged billow, not one soft disc
    q0.y *= 1.0 + 0.6 * fract( vRot * 1.7 );
    vec2 q = vec2( q0.x * cr - q0.y * sr, q0.x * sr + q0.y * cr ) + 0.5;
    float tex = texture2D( uPuff, q ).a;
    {
      float c2 = cos( vRot * 2.3 + 1.3 ), s2 = sin( vRot * 2.3 + 1.3 );
      vec2 r2 = ( gl_PointCoord - 0.5 + vec2( 0.14 * s2, -0.12 * c2 ) ) * 1.45;
      vec2 q2 = vec2( r2.x * c2 - r2.y * s2, r2.x * s2 + r2.y * c2 ) + 0.5;
      tex = max( tex, texture2D( uPuff, q2 ).a * 0.7 );
    }
    // a torn edge: value noise per puff eats into the round outline (the billows read as discs, a string of bokeh, without it)
    vec2 nq = q * 5.0 + vec2( vRot * 3.7, vRot * 1.3 ); vec2 ni = floor( nq ), nf = fract( nq ); nf = nf * nf * ( 3.0 - 2.0 * nf );
    float nz = mix( mix( fract( sin( dot( ni, vec2( 127.1, 311.7 ) ) ) * 43758.5 ), fract( sin( dot( ni + vec2( 1.0, 0.0 ), vec2( 127.1, 311.7 ) ) ) * 43758.5 ), nf.x ), mix( fract( sin( dot( ni + vec2( 0.0, 1.0 ), vec2( 127.1, 311.7 ) ) ) * 43758.5 ), fract( sin( dot( ni + vec2( 1.0, 1.0 ), vec2( 127.1, 311.7 ) ) ) * 43758.5 ), nf.x ), nf.y );
    tex *= 0.38 + 1.2 * nz;
    float a = pow( tex, mix( 2.1, 1.3, vNear ) ) * vA;   // (close to the lens the puff is a feathered smudge: its torn outline read as a round bokeh ring)
      // (between the old pow 1.7, which blurred the billows together, and a hard smoothstep, which showed each one as a bead)   // (a soft falloff: a plain disc read as a row of purple coins from above)
    if ( a < 0.004 ) discard;
    // the thick middle of a puff is darker, the thin rim lighter (self-shadowing)
    gl_FragColor = vec4( vC * mix( 1.0, mix( 1.07, 0.88, smoothstep( 0.2, 0.9, tex ) ), vNear ), a );
  }
`;

export class FireFx {
  readonly fire: THREE.Points;
  readonly smoke: THREE.Points;
  private readonly _u: Record<string, THREE.IUniform>;
  private readonly _src = Array.from({ length: MAX_FIRES }, () => new THREE.Vector4());
  private readonly _par = Array.from({ length: MAX_FIRES }, () => new THREE.Vector4());
  private _keep = 1;
  private _q: 'high' | 'medium' | 'low' = 'medium';
  /** One warm flicker light on the hardest-burning building, so a fire at dusk or night lights the yard, the walls and the people round it
   * (not only a sprite). It is in the scene only while something burns in dim light (a changing light count recompiles lit materials once)
   * and never at Low. Never casts shadows. */
  readonly light = new THREE.PointLight(0xff8a3c, 0, 20, FIRE_LIGHT_DECAY);

  constructor() {
    this.light.castShadow = false; this.light.visible = false; this.light.name = 'fire_light';
    this._u = {
      uSrc: { value: this._src }, uPar: { value: this._par },
      uTime: { value: 0 }, uScale: { value: 800 }, uWind: { value: new THREE.Vector2() }, uKeep: { value: 1 }, uDay: { value: 1 }, uFig: { value: Array.from({ length: MAX_FIGS }, () => new THREE.Vector3()) }, uNFig: { value: 0 },
      uMap: { value: sprite() }, uFlame: { value: flameSprite() }, uPuff: { value: puffSprite() },
    };
    const nF = MAX_FIRES * PER_FIRE;
    const fa = new Float32Array(nF), sd = new Float32Array(nF), ix = new Float32Array(nF), kd = new Float32Array(nF);
    for (let f = 0; f < MAX_FIRES; f++) for (let i = 0; i < PER_FIRE; i++) {
      const k = f * PER_FIRE + i;
      fa[k] = f; sd[k] = (i * 0.61803 + f * 0.37) % 1 + 0.0001; kd[k] = i < N_FLAME ? 0 : i < N_FLAME + N_EMBER ? 1 : i < N_FLAME + N_EMBER + N_GLOW ? 2 : i < N_FLAME + N_EMBER + N_GLOW + N_WIN ? 3 : 4;
      // (the share kept at a lower tier: spread evenly through each kind)
      ix[k] = kd[k] === 0 ? (i + 0.5) / N_FLAME : kd[k] === 1 ? (i - N_FLAME + 0.5) / N_EMBER : kd[k] === 3 ? (i - N_FLAME - N_EMBER - N_GLOW + 0.5) / N_WIN : 0;
    }
    const gf = new THREE.BufferGeometry();
    gf.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nF * 3), 3));
    gf.setAttribute('aFire', new THREE.BufferAttribute(fa, 1));
    gf.setAttribute('aSeed', new THREE.BufferAttribute(sd, 1));
    gf.setAttribute('aIdx', new THREE.BufferAttribute(ix, 1));
    gf.setAttribute('aKind', new THREE.BufferAttribute(kd, 1));
    const nS = MAX_FIRES * N_SMOKE;
    const sf = new Float32Array(nS), ss = new Float32Array(nS), si = new Float32Array(nS);
    for (let f = 0; f < MAX_FIRES; f++) for (let i = 0; i < N_SMOKE; i++) { const k = f * N_SMOKE + i; sf[k] = f; ss[k] = (i + 0.37 * f) / N_SMOKE % 1 + 0.0001; si[k] = (i + 0.5) / N_SMOKE; }
    const gs = new THREE.BufferGeometry();
    gs.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nS * 3), 3));
    gs.setAttribute('aFire', new THREE.BufferAttribute(sf, 1));
    gs.setAttribute('aSeed', new THREE.BufferAttribute(ss, 1));
    gs.setAttribute('aIdx', new THREE.BufferAttribute(si, 1));
    const mk = (g: THREE.BufferGeometry, v: string, fr: string, additive: boolean, order: number, type: string): THREE.Points => {
      const m = new THREE.ShaderMaterial({
        uniforms: this._u, vertexShader: v, fragmentShader: fr, transparent: true, depthWrite: false, fog: false,
        blending: additive ? THREE.CustomBlending : THREE.NormalBlending,
        ...(additive ? { blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } : {}),
      });
      const p = new THREE.Points(g, m);
      p.frustumCulled = false; p.renderOrder = order; p.visible = false;
      p.userData = { type, noSSAO: true };
      return p;
    };
    this.smoke = mk(gs, SMOKE_VERT, SMOKE_FRAG, false, 4, 'fire_smoke');
    this.fire = mk(gf, FIRE_VERT, FIRE_FRAG, true, 5, 'fire_flames');
  }

  /** The people near the fires (world chest positions): flame sprites fade over any that stand behind them. Pass [] when nobody is near. */
  setFigures(list: ReadonlyArray<{ x: number; y: number; z: number }>): void {
    const n = Math.min(MAX_FIGS, list.length), a = this._u.uFig.value as THREE.Vector3[];
    for (let i = 0; i < n; i++) a[i].set(list[i].x, list[i].y, list[i].z);
    this._u.uNFig.value = n;
  }

  setQuality(q: 'high' | 'medium' | 'low'): void { this._q = q; this._keep = q === 'high' ? 1 : q === 'medium' ? 0.6 : 0.35; }

  /** Add both draws to a scene / group. */
  addTo(parent: THREE.Object3D): void { parent.add(this.smoke, this.fire, this.light); }

  /** `wind`: world units/s on x, z (the smoke plume's). `daylight` 0 (night) – 1. */
  update(time: number, sources: readonly FireSource[], windX: number, windZ: number, daylight: number, viewportH: number): void {
    const n = Math.min(MAX_FIRES, sources.length);
    for (let i = 0; i < MAX_FIRES; i++) {
      const s = sources[i];
      if (i < n && s) { this._src[i].set(s.x, s.y, s.z, Math.max(0.05, s.radius)); this._par[i].set(Math.max(0.1, s.height), s.intensity, s.smolder, 0); }
      else { this._src[i].set(0, -1e4, 0, 0.05); this._par[i].set(0.1, 0, 0, 0); }
    }
    const u = this._u;
    u.uTime.value = time;
    (u.uWind.value as THREE.Vector2).set(windX, windZ);
    u.uKeep.value = this._keep;
    u.uDay.value = Math.max(0, Math.min(1, daylight));
    u.uScale.value = viewportH * 1.2;
    this.fire.visible = this.smoke.visible = n > 0;
    this._updateLight(time, sources, n, u.uDay.value as number);
  }

  private _updateLight(time: number, sources: readonly FireSource[], n: number, day: number): void {
    const L = this.light;
    let best: FireSource | null = null, bw = 0.12;
    for (let i = 0; i < n; i++) { const s = sources[i]; const w = s.intensity * (1 - s.smolder); if (w > bw) { bw = w; best = s; } }
    const on = !!best && this._q !== 'low' && day < 0.92;
    if (L.visible !== on) L.visible = on;
    if (!on || !best) { L.intensity = 0; return; }
    const f = 0.8 + 0.2 * Math.sin(time * 11.3) * Math.sin(time * 5.7 + 1.3) + 0.08 * Math.sin(time * 27);
    L.position.set(best.x, best.y + best.height * 0.35 + FIRE_LIGHT_LIFT, best.z);   // (up in the flames, not at the foot: a light a yard above the ground blew a pale hot patch out of the grass beside the building; lifted a unit more so the nearest ground sits farther from the point and keeps its texture)
    L.distance = fireLightReach(best.radius);
    // strongest in the dark, a thin touch at the edge of daylight
    L.intensity = fireLightIntensity(bw, 1 - day) * f;
  }

  dispose(): void {
    this.light.parent?.remove(this.light);
    for (const p of [this.fire, this.smoke]) { p.parent?.remove(p); p.geometry.dispose(); (p.material as THREE.Material).dispose(); }
  }
}
