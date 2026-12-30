/**
 * NearGrass: real blades of grass right round a walker's feet (ground190). The ground cover's cards stand a few feet apart, so between them an eye-level frame looked
 * down on a painted sheet. This is one more instanced draw of small clumps (curved blades cut from triangles: no texture, no alpha test), within a couple of
 * steps of the lens, only while the lens is low, only at Medium and High. From the air it is off and costs nothing.
 *
 * It is planned in small cached chunks from the same sampler as the rest of the cover (`planNear`), so no blade stands on a path, a floor, a crop or a steep bank.
 */
import * as THREE from 'three';
import { SEASON_UNIFORMS } from '../season/seasonShader';
import { inDomeSeason, SEA_DECL, GRASS_TONE } from './GroundCover';
import { NEAR, NEAR_CHUNK, NEAR_STRIDE, planNear, type CoverSampler, type GroundProfile } from './groundCoverPlan';

/** The lens is a walker's below this height over the ground (units); above `off` the grass is not drawn at all. */
export const NEAR_EYE = { full: 1.0, off: 2.2 } as const;

const VERT = /* glsl */`
vec4 gcBase = vec4(aSpot.xyz, 1.0);
float aRand = aLook.y;
float gcD = length(gcBase.xz - uNgC.xy);
float gcVis = (1.0 - smoothstep(uNgC.z * 0.45, uNgC.z, gcD + aRand * uNgC.z * 0.3)) * uNgC.w;
float gcSnowB = max( uSeaB.x, uFireA.w > 0.5 ? 0.0 : uWx.y );
float gcDor = uSeaB.y;
gcVis *= 1.0 - smoothstep(0.25, 0.7, gcSnowB);
${GRASS_TONE}
// the open ground of the wooded regions is dulled toward olive (TerrainRenderer uFloorK.z), and the blades with it
gcG = mix(gcG, vec3(dot(gcG, vec3(0.3, 0.55, 0.15))) * vec3(1.14, 1.0, 0.7), 0.5 * uNgDull);
gcG = mix(gcG, uRuinG.xyz * (0.6 + 0.8 * aRand), uRuinG.w * ( 1.0 - seDk ) * seaBurntK( gcBase.xyz ) * 0.9);
gcG = mix(gcG, vec3(0.6, 0.64, 0.7), clamp(uSeaD.y * 0.4 + uSeaD.w * 0.35, 0.0, 0.5) * position.y);
float ngC = cos(aSpot.w), ngS = sin(aSpot.w);
vec2 ngP = vec2(position.x * ngC + position.z * ngS, position.z * ngC - position.x * ngS) * (0.75 + 0.5 * aRand);
float ngH = aLook.x * mix(1.0, 0.7, gcDor);
float ngW = (0.06 + 0.5 * uGcWind) * (sin(uGcTime * 1.55 + gcBase.x * 0.9 + gcBase.z * 0.55) * 0.6 + 0.35 + sin(uGcTime * 5.3 + aRand * 40.0) * 0.25 * uGcWind) * 0.35 * position.y * position.y;
vec3 transformed = gcBase.xyz + vec3((ngP.x + 0.95 * ngW * ngH) * gcVis, position.y * ngH * gcVis, (ngP.y + 0.3 * ngW * ngH) * gcVis);
// dark at the root, where the blades shade each other, and light at the tip; each blade its own tone
vNgCol = gcG * (0.5 + 0.8 * position.y) * (0.78 + 0.44 * aBlade);
`;
const PARS = /* glsl */`
attribute vec4 aSpot;
attribute vec2 aLook;
attribute float aBlade;
uniform vec4 uWx;
uniform vec4 uNgC;
uniform float uNgDull;
uniform float uGcTime;
uniform float uGcWind;
uniform float uGcTerrDry;
uniform vec3 uGcGrass;
uniform vec3 uGcDry;
uniform vec4 uGcFlush;
uniform vec4 uGcStraw;
varying vec3 vNgCol;
`;

/** One clump: `blades` curved blades fanned round a foot a couple of inches wide, unit height (scaled per clump), 3 triangles each. */
export function clumpGeometry(blades = 9): THREE.InstancedBufferGeometry {
  const pos: number[] = [], bl: number[] = [], idx: number[] = [];
  const h = (i: number): number => { const s = Math.sin(i * 78.233 + 4.1) * 43758.5453; return s - Math.floor(s); };
  for (let i = 0; i < blades; i++) {
    const a = (i + 0.7 * h(i)) / blades * Math.PI * 2, r0 = 0.012 + 0.03 * h(i + 31), out = 0.012 + 0.036 * h(i + 57), tall = 0.6 + 0.4 * h(i + 83), w = 0.0017 + 0.0011 * h(i + 97);
    const c = Math.cos(a), s = Math.sin(a), t = a + 1.1 + h(i + 11), wx = Math.cos(t) * w, wz = Math.sin(t) * w, b = pos.length / 3;
    const at = (r: number, y: number, k: number): void => { for (const sg of k ? [-1, 1] : [0]) { pos.push(c * r + sg * k * wx, y, s * r + sg * k * wz); bl.push(h(i + 5)); } };
    at(r0, 0, 1); at(r0 + out * 0.35, tall * 0.55, 0.8); at(r0 + out, tall, 0);
    idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 2, b + 3, b + 4);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('aBlade', new THREE.Float32BufferAttribute(bl, 1));
  g.setIndex(idx);
  return g;
}

export class NearGrass {
  private readonly _mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshStandardMaterial>;
  private readonly _spot: THREE.InstancedBufferAttribute;
  private readonly _look: THREE.InstancedBufferAttribute;
  private readonly _cache = new Map<string, Float32Array>();
  private readonly _built = new THREE.Vector2(1e9, 1e9);
  private readonly _c = new THREE.Vector4(1e9, 1e9, 1, 0);
  private readonly _r: number;
  private readonly _scene: THREE.Scene;
  private readonly _q: 'medium' | 'high';
  private readonly _profile: GroundProfile;
  private readonly _sampler: CoverSampler;

  constructor(scene: THREE.Scene, q: 'medium' | 'high', profile: GroundProfile, sampler: CoverSampler, shared: Record<string, THREE.IUniform>, dull: number) {
    this._scene = scene; this._q = q; this._profile = profile; this._sampler = sampler;
    const n = NEAR[q], geo = clumpGeometry();
    this._r = n.reach;
    this._spot = new THREE.InstancedBufferAttribute(new Float32Array(n.max * 4), 4); this._look = new THREE.InstancedBufferAttribute(new Float32Array(n.max * 2), 2);
    this._spot.setUsage(THREE.DynamicDrawUsage); this._look.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aSpot', this._spot); geo.setAttribute('aLook', this._look);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
    const own = { uNgC: { value: this._c }, uNgDull: { value: dull } };
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, shared, SEASON_UNIFORMS, own);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + SEA_DECL + PARS).replace('#include <begin_vertex>', inDomeSeason(VERT));
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vNgCol;')
        .replace('#include <map_fragment>', 'diffuseColor.rgb = vNgCol;')
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);');
    };
    mat.customProgramCacheKey = () => 'near_grass';
    const m = this._mesh = new THREE.Mesh(geo, mat);
    geo.instanceCount = 0; m.visible = false; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true;
    m.name = 'near_grass'; m.userData = { type: 'ground_cover' };
    scene.add(m);
  }

  get count(): number { return this._mesh.visible ? this._mesh.geometry.instanceCount : 0; }
  get triangles(): number { return this.count * (this._mesh.geometry.index!.count / 3); }

  /** The place changed: plan again. */
  invalidate(): void { this._cache.clear(); this._built.set(1e9, 1e9); }

  hide(): void { this._mesh.visible = false; }

  /** `h`: the lens over the ground; (dx, dz): the unit way it looks. */
  update(x: number, z: number, h: number, dx: number, dz: number, amount: number): void {
    const k = 1 - THREE.MathUtils.smoothstep(h, NEAR_EYE.full, NEAR_EYE.off);
    this._mesh.visible = k > 0.01 && amount > 0;
    if (!this._mesh.visible) return;
    const cx = x + dx * this._r * 0.62, cz = z + dz * this._r * 0.62;
    this._c.set(cx, cz, this._r, k);
    if (Math.hypot(cx - this._built.x, cz - this._built.y) < 0.35) return;
    this._built.set(cx, cz);
    const R = this._r + 0.4, C = NEAR_CHUNK, max = NEAR[this._q].max, S = this._spot.array as Float32Array, L = this._look.array as Float32Array;
    let n = 0;
    for (let j = Math.floor((cz - R) / C); j <= Math.floor((cz + R) / C); j++) for (let i = Math.floor((cx - R) / C); i <= Math.floor((cx + R) / C); i++) {
      const key = i + ',' + j;
      let p = this._cache.get(key);
      if (!p) {
        p = planNear(i, j, this._profile, this._q, this._sampler, amount);
        this._cache.set(key, p);
        if (this._cache.size > 60) this._cache.delete(this._cache.keys().next().value!);
      }
      for (let o = 0; o < p.length && n < max; o += NEAR_STRIDE) {
        const ex = p[o] - cx, ez = p[o + 2] - cz;
        if (ex * ex + ez * ez > R * R) continue;
        S.set(p.subarray(o, o + 4), n * 4); L[n * 2] = p[o + 4]; L[n * 2 + 1] = p[o + 5];
        n++;
      }
    }
    this._mesh.geometry.instanceCount = n;
    this._spot.needsUpdate = this._look.needsUpdate = true;
  }

  dispose(): void { this._scene.remove(this._mesh); this._mesh.geometry.dispose(); this._mesh.material.dispose(); }
}
