/**
 * DistantRidges — the ranges beyond the modelled square. The regional landscape ends ~2 km out (±R_MAX); past it the
 * land used to fade straight into the sky haze. Here a few square rings of ridgeline ribbons stand beyond the edge,
 * their tops taken from the same analytic landscape the terrain is sampled from (so a region's ranges carry on
 * outside the square: Mountain West peaks, rounded chaparral hills, a flat plains horizon), each one hazier than the
 * one in front. Every ring is world-fixed, so they shift against each other when the camera moves (parallax).
 *
 * One merged geometry, one draw call, ~2 triangles per 40 units of ridge. The shader colors a ridge as its rock /
 * forest tint lit by the sky, mixed toward `skyHorizonColor` (the sky dome's own horizon, sun glow included) by the
 * ring's haze, a fade down to the valley mist at its foot, and a distance fade, so it dissolves into the dome and
 * never shows a seam. Seasonal snow caps the highest crests in the regions that have a snow line.
 */
import * as THREE from 'three';
import { SKY_HORIZON_GLSL, skyHorizonUniforms } from '../sky/ProceduralSky';
import { TOWN_Y, type RegionKind, type RegionLook } from './regionalLandscape';
import { seasonState } from '../season/seasonState';
import type { Quality } from '../WorldScene';

export interface RidgeOptions {
  kind: RegionKind;
  look: RegionLook;
  /** World center of the modelled square and its half-size (R_MAX). */
  cx: number; cz: number; half: number;
  /** The analytic landscape height at any (x, z), also beyond the square. */
  height(x: number, z: number): number;
  quality: Quality;
}

/** Rings, segments and the haze of each ring (0 = full color, 1 = the sky) by quality. */
export function ridgePlan(q: Quality): { rings: number; seg: number } {
  return q === 'high' ? { rings: 4, seg: 480 } : q === 'medium' ? { rings: 3, seg: 360 } : { rings: 2, seg: 240 };
}

/**
 * Haze of ring k of n: the nearest is already two thirds veiled, the farthest almost sky. (The nearest ring stands ~2 km out, where the terrain
 * in front of it is already fully faded to the sky color; at the old 0.2 its dark rock showed as a hard-edged brown slab floating over
 * the mist, so even the first ring takes about two thirds of its color from the sky.)
 */
export const ringHaze = (k: number, n: number): number => 0.4 + 0.5 * (n <= 1 ? 0 : k / (n - 1));

/** Extra relief the regions would carry beyond the square (units): large for the high ranges, tiny for a plains horizon. */
export function extraRelief(kind: RegionKind): number {
  switch (kind) {
    case 'mountain': return 150;
    case 'sound': return 120;
    case 'coast': return 70;
    case 'desert': return 42;
    case 'appalachia': case 'north_woods': case 'ozarks': return 30;
    case 'hill_country': case 'drumlin': return 22;
    case 'rust_belt': return 20;
    default: return 8;
  }
}

const hash1 = (n: number): number => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const vnoise = (t: number): number => { const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f); return hash1(i) * (1 - u) + hash1(i + 1) * u; };

/** Point on the square ring of Chebyshev radius D at parameter s in [0, 1). */
export function ringPoint(cx: number, cz: number, D: number, s: number): [number, number] {
  const t = s * 4, side = Math.floor(t) & 3, u = (t - Math.floor(t)) * 2 - 1;
  switch (side) {
    case 0: return [cx + D, cz + u * D];
    case 1: return [cx - u * D, cz + D];
    case 2: return [cx - D, cz - u * D];
    default: return [cx + u * D, cz - D];
  }
}

const VERT = /* glsl */`
attribute vec3 aRidge;   // x: 0 at the foot, 1 at the crest; y: ring haze; z: crest height above the datum for the snow cap
varying vec3 vWPos; varying vec3 vRidge;
void main() {
  vRidge = aRidge;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWPos = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
  // the corners of the square rings stand past the camera's far plane (2,600 units): cut by it, a range ended in a sheer vertical step with bare sky
  // beside it. Held just inside the plane, the whole ring draws; the rings are drawn from the farthest to the nearest, so the near one still covers the far.
  gl_Position.z = min(gl_Position.z, gl_Position.w * 0.999999);
}`;
const FRAG = /* glsl */`
uniform vec3 uBody; uniform vec3 uBodyHi; uniform float uSnow; uniform float uSnowLine; uniform float uFogD; uniform float uDark;
varying vec3 vWPos; varying vec3 vRidge;
${SKY_HORIZON_GLSL}
float rH(float n) { return fract(sin(n * 127.1 + 311.7) * 43758.5453); }
float rN(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f); return mix(mix(rH(i.x + i.y * 57.0), rH(i.x + 1.0 + i.y * 57.0), u.x), mix(rH(i.x + (i.y + 1.0) * 57.0), rH(i.x + 1.0 + (i.y + 1.0) * 57.0), u.x), u.y); }
void main() {
  vec3 dir = normalize(vWPos - cameraPosition);
  vec3 sky = skyHorizonColor(dir);
  float lum = dot(sky, vec3(0.3, 0.55, 0.15));
  // lit by the sky: dark against a bright horizon at dusk, never black
  float lit = clamp(0.1 + lum * 0.85, 0.0, 1.0);
  // along the range: a coordinate that runs with the ridge (the ring's own length), so streaks and gullies stay put as the camera moves
  float along = vWPos.x * 0.7 + vWPos.z * 0.7;
  // gullies and spurs: vertical streaks (stretched across the ridge) in two scales, deeper toward the foot, so a range is not one flat slab
  // (noise in the ridge's own plane, along the range and up the slope at the same scale: no vertical curtains)
  vec2 pl = vec2(along, vWPos.y * 1.4);
  float gul = rN(pl * 0.05 + vec2(0.0, 3.0)) * 0.6 + rN(pl * 0.19 + 7.0) * 0.4;
  vec3 body = mix(uBody, uBodyHi, smoothstep(0.35, 1.0, vRidge.x));
  body *= 0.55 + 0.9 * gul;
  // lit and shaded faces: the lower slopes fall into shade, the upper ones catch the sky
  body *= 0.72 + 0.5 * smoothstep(0.1, 0.9, vRidge.x);
  // the snow line wanders: it climbs the sunny spurs and drops in the gullies and with the wind-loaded lee, and a high crest carries more
  float wander = (gul - 0.5) * 46.0 + (rN(vec2(along * 0.012, 3.0)) - 0.5) * 30.0;
  float snow = uSnow * smoothstep(uSnowLine - 14.0 + wander, uSnowLine + 20.0 + wander, vWPos.y) * smoothstep(0.4, 0.8, vRidge.x);
  // snow lies in the gullies and thins on the bare spurs: broken, not a white cap
  snow *= 0.2 + 0.8 * smoothstep(0.38, 0.62, 1.0 - gul + 0.3 * vRidge.x);
  vec3 snowCol = mix(vec3(0.74, 0.79, 0.88), vec3(0.93, 0.95, 0.98), gul);
  body = mix(body, snowCol, snow * 0.92);
  // (at night the eye sees no color that far off: the rock takes the sky's own hue, a dark hill and not a brown band)
  body = mix(dot(body, vec3(0.3, 0.55, 0.15)) * sky / max(lum, 0.002), body, smoothstep(0.04, 0.3, lum));
  body *= lit;
  // rain and storm: the snow caps and the rock sink toward the deck's gray, so the far range is not a pale jagged band against a dark sky
  body = mix(body, sky * 0.85, uDark * (0.35 + 0.55 * snow));
  // rim light: the crest edge catches the sun, strongest looking toward it (a backlit ridge), a thin warm line at dusk
  vec2 sxz = normalize(uSkySunDir.xz + vec2(1e-5)), dxz = normalize(dir.xz + vec2(1e-5));
  float toSun = max(dot(dxz, sxz), 0.0);
  float rim = smoothstep(0.86, 1.0, vRidge.x) * (0.25 + 0.75 * toSun * toSun) * clamp(uSkySunDir.y * 3.0 + 0.15, 0.0, 1.0);
  body += uSkySunColor * rim * (0.35 + 0.5 * snow) * (0.6 + 0.4 * gul);
  float dist = length(vWPos - cameraPosition);
  float foot = 1.0 - smoothstep(0.0, 0.5, vRidge.x);
  float haze = clamp(vRidge.y + foot * 0.6 + smoothstep(2250.0, 2900.0, dist), 0.0, 1.0);
  // the weather's air (the scene's exponential fog: rain, storm, snow and fog days) hides the rock as it hides the terrain in front of it,
  // so a storm does not leave a brown slab standing in clear air behind a fogged valley
  float fogK = 1.0 - exp( - uFogD * uFogD * dist * dist );
  haze = 1.0 - ( 1.0 - haze ) * ( 1.0 - fogK );
  // (a thinner veil over the rim and the sunlit snow: the range keeps its form through the haze)
  haze *= 1.0 - 0.28 * (rim + snow * 0.5) * (1.0 - fogK);
  haze *= 1.0 - 0.4 * uDark;   // (a storm's ridge keeps more of its own dark body and less of the pale horizon band)
  gl_FragColor = vec4(mix(body, sky * (1.0 - 0.18 * uDark), haze), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** The clear day's own fog density (WorldScene's `_fogConfig`): the rings already carry that much haze in their ring colours, so only the weather's excess veils them more. */
export const CLEAR_FOG_DENSITY = 0.0019;
export const fogExcess = (density: number): number => Math.sqrt(Math.max(0, density * density - CLEAR_FOG_DENSITY * CLEAR_FOG_DENSITY));

export class DistantRidges {
  private readonly _scene: THREE.Scene;
  private _mesh: THREE.Mesh | null = null;
  private _u: Record<string, THREE.IUniform> | null = null;
  private _snowLine = 1e9;
  private _snowWinter = 1e9;

  constructor(scene: THREE.Scene) { this._scene = scene; }
  get mesh(): THREE.Mesh | null { return this._mesh; }

  build(o: RidgeOptions): void {
    this.dispose();
    const { rings, seg } = ridgePlan(o.quality);
    const per = seg + 1;
    const pos = new Float32Array(rings * per * 2 * 3), att = new Float32Array(rings * per * 2 * 3);
    const idx: number[] = [];
    const relief = extraRelief(o.kind);
    const base = TOWN_Y - 40;
    for (let k = rings - 1; k >= 0; k--) {
      const D = o.half + 70 + k * 85;
      const haze = ringHaze(k, rings);
      for (let n = 0; n < per; n++) {
        const s = (n % seg) / seg;
        const [x, z] = ringPoint(o.cx, o.cz, D, s);
        // the landscape's own height here, a long-wave swell and a little per-ring crest noise, never below the datum
        const hh = o.height(x, z);
        const swell = vnoise(s * 9 + k * 17.3) * 0.65 + vnoise(s * 31 + k * 5.1) * 0.35;
        const crest = Math.max(0, hh - TOWN_Y) * (1.05 + 0.12 * k) + relief * (0.25 + 0.75 * swell) * (0.8 + 0.12 * k);
        const top = TOWN_Y + 4 + crest;
        const v = (k * per + n) * 2;
        pos.set([x, base, z], v * 3); pos.set([x, top, z], (v + 1) * 3);
        att.set([0, haze, 0], v * 3); att.set([1, haze, top], (v + 1) * 3);
        if (n < seg) { const a = v, b = v + 1, c = v + 2, d = v + 3; idx.push(a, c, b, b, c, d); }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aRidge', new THREE.BufferAttribute(att, 3));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    const body = new THREE.Color(o.look.rock).multiplyScalar(0.42).lerp(new THREE.Color(o.look.forest), 0.45 * o.look.evergreen + 0.2);
    const hi = new THREE.Color(o.look.rock).multiplyScalar(0.85);
    this._u = {
      uBody: { value: body }, uBodyHi: { value: hi }, uSnow: { value: 0 }, uSnowLine: { value: 1e9 }, uFogD: { value: 0 }, uDark: { value: 0 },
    };
    const sky = skyHorizonUniforms() ?? {};
    const mat = new THREE.ShaderMaterial({ uniforms: { ...this._u, ...sky }, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, fog: false, depthWrite: true });
    mat.customProgramCacheKey = () => 'distant_ridges_v9_' + (skyHorizonUniforms() ? '1' : '0');
    this._snowLine = Math.min(o.look.snowLine, 4000);
    this._snowWinter = Math.min(o.look.snowLineWinter, 4000);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'distant_ridges';
    mesh.userData = { type: 'distant_ridges', noSSAO: true };
    mesh.frustumCulled = false;
    mesh.renderOrder = -1;
    this._scene.add(mesh);
    this._mesh = mesh;
    this.update();
  }

  /** Per frame: the snow line follows the season like the terrain's, and the weather's fog density (per unit) veils the rock. */
  update(fogDensity = 0, dark = 0): void {
    const u = this._u;
    if (!u) return;
    u['uDark'].value = dark;
    u['uFogD'].value = fogExcess(fogDensity);
    const p = seasonState.params;
    u['uSnowLine'].value = this._snowLine + (this._snowWinter - this._snowLine) * p.cold;
    u['uSnow'].value = this._snowLine < 1e8 || this._snowWinter < 1e8 ? 1 : 0;
  }

  dispose(): void {
    if (this._mesh) {
      this._scene.remove(this._mesh);
      this._mesh.geometry.dispose();
      (this._mesh.material as THREE.Material).dispose();
      this._mesh = null;
    }
    this._u = null;
  }
}

/** The share of a ridge's own colour the air leaves at `dist` (mirrors the shader's fog term, for tests): 1 in clear air, 0 in a dense fog. */
export const ridgeVeil = (density: number, dist: number): number => Math.exp(-density * density * dist * dist);
