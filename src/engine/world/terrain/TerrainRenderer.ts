/**
 * TerrainRenderer — one heightfield mesh for the whole world: a fine grid
 * over the site (the homestead parcel) growing geometrically out to the
 * regional landscape ~2 km away, drawn with UE's regional terrain shader
 * (meadow / dry grass, survey-grid farmland, far forest canopy, alpine
 * scree, rock on steep faces, snow line, shore mud, near-camera grass blades,
 * season tints and lying snow).
 *
 * From UE RegionalTerrainRenderer (mesh + material); roads, rail, farmsteads,
 * coast strip and far trees are separate modules here. Terrain-agnostic: it
 * draws any `TerrainSource`.
 */
import * as THREE from 'three';
import { SOUTH, SOUTH_PARS } from '../sky/southUniform';
import { regionLookFor, type RegionKind, type RegionLook } from './regionalLandscape';
import { CROP_SLOTS, cropSlotsFor, cropTexture } from './cropCalendar';
import { applyEdgeHaze } from './edgeHaze';
import { applySnaps, buildAdaptiveMesh, leafCorners, leafSurface, planLeaves, refreshNormals, retriangulate, vertexAt, type AdaptiveMesh } from './terrainLod';
import { HEIGHT_FOG_GLSL, RUIN_FOG_POST, RUIN_FOG_PRE } from '../fog/heightFog';
import { LAWN_UNIFORM } from '../materials/lawnTexture';
import { applyGroundSkyFill, ensureGroundTextures, groundUniforms } from '../materials/groundTextures';
import { seasonState } from '../season/seasonState';
import { meadowShares, meadowTones, type MeadowTones } from '../season/meadowSeason';
import type { Quality } from '../WorldScene';
import { VEG_NIGHT } from '../trees/treeGeometry';

/** Anything the terrain mesh can draw. */
export interface TerrainSource {
  sample(x: number, z: number): { h: number; forest: number; field: number };
}

export interface TerrainBuildOptions {
  source: TerrainSource;
  kind: RegionKind;
  /** Center and half-size of the fine core (the site plus a margin); per axis or both. */
  cx: number;
  cz: number;
  core: number | { x: number; z: number };
  quality: Quality;
  /** Regional water line (lakes / reservoir) for the shore mud; null = none. */
  waterY?: number | null;
  /** Survey-grid origin for PLSS fields. */
  fieldOrigin?: [number, number];
  /** Survey quarters (numbers from the origin) that never / always lie under a center pivot, where the region has them. */
  quarters?: { home: [number, number]; pivot: [number, number] };
  /** Grass color override (hex). */
  grass?: number;
}

/** Half-size of the modelled world around the center. */
export const R_MAX = 2000;
/** Fine-core cell size per quality (world units; 1 u ≈ 6 m). */
const CORE_CELL: Record<Quality, number> = { high: 0.35, medium: 0.5, low: 0.8 };
/** Cell growth per step outside the core. */
const GROWTH: Record<Quality, number> = { high: 1.055, medium: 1.07, low: 1.1 };
/** Far-field leaf size as a share of its distance from the fine core (terrainLod.ts): the old tensor bands were 5.5 / 7 / 10 % of the distance one way and slivers the other. */
const LOD_TAU: Record<Quality, number> = { high: 0.055, medium: 0.07, low: 0.1 };

/** Axis: uniform `cell` within ±core of c, then cells growing by `growth` out to ±R_MAX. */
export function terrainAxis(c: number, core: number, cell: number, growth: number): number[] {
  const n = Math.ceil(core / cell);
  const out: number[] = [];
  for (let i = -n; i <= n; i++) out.push(c + i * cell);
  let d = n * cell, step = cell;
  const right: number[] = [];
  while (d < R_MAX) {
    step *= growth;
    d = Math.min(R_MAX, d + step);
    right.push(d);
  }
  return [...right.slice().reverse().map(v => c - v), ...out, ...right.map(v => c + v)];
}

const LEAF = [0, 0, 0, 0];

/** 1×1 "no farmland" mask. */
const EMPTY_FARM = new THREE.DataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat, THREE.UnsignedByteType);
EMPTY_FARM.needsUpdate = true;

const TERRAIN_PARS = /* glsl */`
uniform sampler2D uGDetail;
uniform vec3 uGrass;
uniform vec3 uDryGrass;
uniform vec4 uMeadG;
uniform vec4 uMeadS;
uniform vec3 uForest;
uniform vec3 uRock;
uniform vec3 uScree;
uniform vec3 uSnow;
uniform float uSnowNight;
uniform vec3 uFloorDuff;
uniform vec3 uFloorLitter;
uniform vec3 uFloorMoss;
uniform vec3 uFloorK;
uniform float uTreeLine;
uniform float uSnowLine;
${SOUTH_PARS}
uniform float uDry;
uniform float uFarm;
uniform float uFieldSize;
uniform float uStoneWalls;
uniform float uWaterY;
uniform sampler2D uWetTex;
uniform vec4 uWetRect;
uniform float uSeaY;
uniform float uSnowCover;
uniform float uFieldMode;
uniform float uPivot;
uniform float uLongLot;
uniform vec2 uFieldOrigin;
uniform vec4 uQuarters;
uniform vec4 uPondB;
uniform vec3 uRiver;
uniform float uRockSlope;
uniform sampler2D uFarmTex;
uniform vec4 uFarmRect;
uniform vec4 uHoles[4];
uniform vec3 uFarmSt[6];
uniform float uFarmN;
uniform vec4 uPits[4];
uniform vec4 uCutA;
uniform vec4 uCutB;
varying vec3 vRPos;
varying vec3 vRNrm;
varying float vForest;
varying float vField;
float rHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float rNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(rHash(i), rHash(i + vec2(1.0, 0.0)), u.x), mix(rHash(i + vec2(0.0, 1.0)), rHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float rFbm(vec2 p) { return rNoise(p) * 0.55 + rNoise(p * 2.13 + 7.1) * 0.3 + rNoise(p * 4.7 + 3.3) * 0.15; }
// Triplanar sampling: no stretched streaks down steep faces
float rTri(vec3 p, vec3 w, float s) { return rFbm(p.zy * s) * w.x + rFbm(p.xz * s) * w.y + rFbm(p.xy * s) * w.z; }
float rTriN(vec3 p, vec3 w, float s) { return rNoise(p.zy * s) * w.x + rNoise(p.xz * s) * w.y + rNoise(p.xy * s) * w.z; }
// Pebbles: one small round stone per jittered cell (its own size, squash and tone), so grit reads as separate stones, never as the soft dark blobs a thresholded noise gives.
// Returns (coverage, tone 0..1, shade -1..1: lit side up-left, dark side down-right).
vec3 rStone(vec2 p, float dens) {
  vec2 i = floor(p), f = fract(p);
  if (rHash(i + 41.0) > dens) return vec3(0.0);
  vec2 c = 0.28 + 0.44 * vec2(rHash(i + 3.1), rHash(i + 7.7));
  vec2 q = (f - c) * vec2(1.0, 0.7 + 0.8 * rHash(i + 5.3));
  float r = 0.12 + 0.17 * rHash(i + 11.3);
  float d = length(q);
  return vec3(1.0 - smoothstep(r * 0.72, r, d), rHash(i + 19.0), clamp(dot(q, vec2(-0.7, 0.7)) / max(r, 0.01), -1.0, 1.0));
}
#ifdef GROUND_FINE
// Stones on a face of any steepness: laid out in the plane that faces the eye best (side planes for a bank), thinning out where two planes meet, so none is stretched or cut
vec3 rStoneTri(vec3 p, vec3 w, float s, float dens) {
  vec3 a = rStone(p.zy * s + 13.0, dens), b = rStone(p.xz * s, dens), c = rStone(p.xy * s + 29.0, dens);
  a.x *= smoothstep(0.4, 0.6, w.x); b.x *= smoothstep(0.4, 0.6, w.y); c.x *= smoothstep(0.4, 0.6, w.z);
  return a.x > b.x ? (a.x > c.x ? a : c) : (b.x > c.x ? b : c);
}
#endif
// The region's crop mix on today's date (cropCalendar.ts): slot colors + cumulative shares
uniform vec3 uCropC[6];
uniform float uCropT[6];
// how each slot's field is worked (cropCalendar.cropTexture): 0 plain, 1 hay / meadow (mown bands, swath rows), 2 row crop (tramlines, headland), 3 pasture / range (dung patches, scrub, a dry wash), 4 fallow (disc passes)
uniform float uCropK[6];
float rCropK(float h) {
  for (int i = 0; i < 5; i++) if (h < uCropT[i]) return uCropK[i];
  return uCropK[5];
}
vec3 rCrop(float h) {
  for (int i = 0; i < 5; i++) if (h < uCropT[i]) return uCropC[i];
  return uCropC[5];
}
`;

/**
 * Deep South: kudzu blankets the edges of the pine / hardwood woods along
 * roads and old fields (Mississippi / Georgia roadsides) — a smooth sheet of
 * bright yellow-green leaves draped over the edge trees in summer, brown
 * dead vines after the first frost.
 */
function o_kudzu(look: RegionLook): string {
  if (!look.kudzu) return '';
  return /* glsl */`{
          float kEdge = smoothstep(0.12, 0.45, fo) * (1.0 - smoothstep(0.55, 0.9, fo));
          float kPatch = smoothstep(0.45, 0.7, rNoise(xz * 0.018 + 3.7));
          vec3 kCol = mix(vec3(0.27, 0.42, 0.10), vec3(0.36, 0.28, 0.17), clamp(uSeaB.y + uSeaA.y * 0.6, 0.0, 1.0));
          col = mix(col, kCol * (0.85 + 0.3 * nb), kEdge * kPatch * 0.85);
        }`;
}

export function makeTerrainMaterial(look: RegionLook, waterY: number | null, quality: Quality = 'medium'): { mat: THREE.MeshStandardMaterial; u: Record<string, THREE.IUniform> } {
  const lin = (hex: number) => new THREE.Color(hex);
  const u: Record<string, THREE.IUniform> = {
    uGrass: { value: lin(0x557a3a) },
    uDryGrass: { value: lin(look.dryGrass ?? 0x8c8152) },
    // the meadow's season (meadowSeason.ts): spring green (rgb, share) and cured straw (rgb, share), whatever the region's summer hue
    uMeadG: { value: new THREE.Vector4(0, 0, 0, 0) },
    uMeadS: { value: new THREE.Vector4(0, 0, 0, 0) },
    uForest: { value: lin(look.forest) },
    uRock: { value: lin(look.rock) },
    uScree: { value: lin(0x9a948a) },
    uSnow: { value: new THREE.Color(0.77, 0.82, 0.89) },
    uSnowNight: VEG_NIGHT,   // (the shared night weight, 0 by day: a snow field or a volcano's cap is the palest thing in the scene, so at night its albedo drops to about half and it stops outshining the sky)
    // forest floor (regionalLandscape RegionLook.floor): x litter share, y moss share, z open-meadow dulling; all 0 = this region has none
    uFloorDuff: { value: lin(look.floor?.duff ?? 0x3a3020) },
    uFloorLitter: { value: lin(look.floor?.litter ?? 0x5a4630) },
    uFloorMoss: { value: lin(look.floor?.moss ?? 0x4a6030) },
    uFloorK: { value: new THREE.Vector3(look.floor?.litterK ?? 0, look.floor?.mossK ?? 0, look.floor?.meadow ?? 0) },
    uTreeLine: { value: look.treeLine },
    uSnowLine: { value: look.snowLine },
    uSouth: SOUTH,
    uDry: { value: look.dry },
    uFarm: { value: look.farm },
    uFieldSize: { value: look.fieldSize },
    uStoneWalls: { value: look.stoneWalls ? 1 : 0 },
    uWaterY: { value: waterY ?? -1e6 },
    // a creek's signed-depth raster (StreamRenderer): the bank above the waterline goes damp, then wet mud (rect.z = 0: none)
    uWetTex: { value: null as THREE.Texture | null },
    uWetRect: { value: new THREE.Vector4(0, 0, 0, 0) },
    uSeaY: { value: -1e6 },
    uSnowCover: { value: 0 },
    uFieldMode: { value: look.fieldMode === 'plss' ? 0 : look.fieldMode === 'irregular' ? 1 : 2 },
    uPivot: { value: look.pivots ? 1 : 0 },
    uLongLot: { value: look.longLots ? 1 : 0 },
    uFieldOrigin: { value: new THREE.Vector2(0, 0) },
    // a farm pond: center x, z, radius, water level (radius 0: none)
    uPondB: { value: new THREE.Vector4(0, 0, 0, 0) },
    uQuarters: { value: new THREE.Vector4(-1e6, -1e6, -1e6, -1e6) },
    uRiver: { value: new THREE.Vector3(0, 0, 0) },
    uRockSlope: { value: look.rockSlope },
    uFarmTex: { value: EMPTY_FARM },
    uFarmRect: { value: new THREE.Vector4(0, 0, 1, 0) },
    // openings cut clean through the ground (a floor hatch's stairwell under a house): x0, z0, x1, z1 in world units, up to four
    uFarmSt: { value: Array.from({ length: 6 }, () => new THREE.Vector3(0, 0, 0)) },
    uFarmN: { value: 0 },
    uHoles: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 0, 0)) },
    // round pits cut through the ground (a dome's crater, or the moat around its skirt): centre x, z, outer radius, inner radius; up to four
    uPits: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 0, 0)) },
    // a straight slab cut away for a section: centre x, z, axis x, z (toward the viewer) / half width, length, on (1)
    uCutA: { value: new THREE.Vector4(0, 0, 0, 1) },
    uCutB: { value: new THREE.Vector4(0, 0, 0, 0) },
    uCropC: { value: Array.from({ length: CROP_SLOTS }, () => new THREE.Vector3(0.3, 0.4, 0.15)) },
    uCropT: { value: Array.from({ length: CROP_SLOTS }, (_, i) => (i + 1) / CROP_SLOTS) },
    uCropK: { value: Array.from({ length: CROP_SLOTS }, () => 0) },
  };
  ensureGroundTextures(); // r15: the shared grass-blade texture (sampled near the camera)
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, metalness: 0 });
  // the thawed ground goes to mud in mud season (season patch, uSeaD.z)
  mat.defines = { ...mat.defines, SEA_MUD: '', SEA_LAWN: '' };
  // the fine near ground (true-size blades, stones in the banks, joints in the rock): not on Low, whose ground shader stays the cheap one
  if (quality !== 'low') mat.defines.GROUND_FINE = '';
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.uniforms.uGDetail = groundUniforms.uGDetail;
    sh.uniforms.uSeaLawn = LAWN_UNIFORM;   // the dome lawn's shared grass sheet (null until a dome stands: ensureLawnTexture)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aForest;\nattribute float aField;\nvarying vec3 vRPos;\nvarying vec3 vRNrm;\nvarying float vForest;\nvarying float vField;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvRPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvRNrm = normalize(mat3(modelMatrix) * objectNormal);\nvForest = aForest;\nvField = aField;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + TERRAIN_PARS)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
        for (int hi = 0; hi < 4; hi++) { vec4 hh = uHoles[hi]; if (hh.z > hh.x && vRPos.x > hh.x && vRPos.x < hh.z && vRPos.z > hh.y && vRPos.z < hh.w) discard; }
        for (int pi = 0; pi < 4; pi++) { vec4 pp = uPits[pi]; if (pp.z > 0.0) { float pd = length(vRPos.xz - pp.xy); if (pd < pp.z && pd >= pp.w) discard; } }
        if (uCutB.z > 0.5) { vec2 cd = vRPos.xz - uCutA.xy; float ca = dot(cd, uCutA.zw); float cw = abs(dot(cd, vec2(-uCutA.w, uCutA.z))); if (ca > 0.0 && ca < uCutB.y && cw < uCutB.x) discard; }
        vec3 N = normalize(vRNrm);
        float slope = 1.0 - N.y;
        float alt = vRPos.y;
        vec2 xz = vRPos.xz;
        vec3 tw = pow(abs(N), vec3(4.0));
        tw /= tw.x + tw.y + tw.z;
        float na = rTri(vRPos, tw, 0.021);
        float nb = rTri(vRPos, tw, 0.11);
        float nc = rTriN(vRPos, tw, 0.6);
        // Meadow: mottled location green, golden dry grass on SoCal-style slopes
        // (the green patches among the cured grass were 15% darker and grayer than it, with a short edge: from the air they read as dark puddles across the meadow, so the green keeps more of
        // the field's brightness and the cured share never falls fully away inside it)
        vec3 col = uGrass * (0.88 + 0.26 * na) * (0.94 + 0.12 * nb);
        float dry = uDry * smoothstep(0.15, 0.9, na * 0.8 + min(slope, 0.12 + 0.6 * uDry) * 1.4 + 0.15 * nb);   // (in green country a steep bank does not cure to gold: that was an ochre rim round every wash)
        col = mix(col, uDryGrass * (0.88 + 0.22 * nb), mix(dry, 1.0, 0.22 * uDry));
        // Macro patchwork the finer noise above cannot give (it repeats every few dozen yards, so a wide meadow read as one even sheet from the air): lush swales and wet hollows,
        // sun-cured knolls and the pale streaks of old drainage, at the size of a parcel and a pasture
        {
          float ma = rNoise(xz * 0.0042 + 91.0) * 0.6 + rNoise(xz * 0.0091 + 23.0) * 0.4, mb = rNoise(xz * 0.0185 + 13.0), mc = rNoise(vec2(xz.x * 0.05 + xz.y * 0.012, xz.y * 0.0075 - xz.x * 0.004) + 5.0);
          // (lush swales stay as bright as the meadow around them, only a touch greener, and the edge is a long ramp: a darker, crisper green read as puddles from the air)
          col = mix(col, col * vec3(0.93, 1.05, 0.85), smoothstep(0.46, 0.86, mb * 0.55 + ma * 0.45) * 0.5);
          col = mix(col, mix(col, uDryGrass * (0.88 + 0.22 * nb), 0.7) * vec3(1.06, 1.0, 0.9), smoothstep(0.6, 0.82, ma + 0.18 * (na - 0.5)) * (0.25 + 0.5 * uDry));
          col *= 1.0 - 0.06 * smoothstep(0.66, 0.92, mc);
          // dry country is never one hue: cured knolls swing warm gold-brown, sheltered swales and drainages stay cooler and greener (scaled by the region's dryness, nothing on green regions)
          col *= mix(vec3(1.0), mix(vec3(1.07, 0.98, 0.84), vec3(0.93, 1.03, 0.95), smoothstep(0.3, 0.7, mb * 0.5 + ma * 0.5)), uDry);
        }
        // Wooded regions: the open ground is not a clean lawn either. Dull the green
        // toward the olive of old grass, and let leaf litter, duff and moss patch it.
        if (uFloorK.z > 0.0) {
          float mp = rTri(vRPos, tw, 0.3), mq = rTri(vRPos, tw, 1.1);
          float lg = dot(col, vec3(0.3, 0.55, 0.15));
          col = mix(col, vec3(lg) * vec3(1.14, 1.0, 0.7), 0.5 * uFloorK.z);
          col = mix(col, uFloorLitter * (0.8 + 0.4 * mq), smoothstep(0.46, 0.62, mp + (mq - 0.5) * 0.3) * 0.4 * uFloorK.z * uFloorK.x);
          col = mix(col, uFloorMoss * (0.8 + 0.4 * nb), smoothstep(0.6, 0.74, mq * 0.6 + mp * 0.5) * 0.4 * uFloorK.z * uFloorK.y);
        }
        // The meadow's season: the sward greens up in spring and cures to straw under the turning woods. Done here, on the region's own ground, because the
        // global season patch only reaches green-dominant surfaces (khaki Plains and Rust Belt ground never passed its test) and has no fall term.
        if (uMeadG.w + uMeadS.w > 0.002) {
          float mdO = uSeaDomeI.x > 0.5 ? 1.0 - seaDomeK(vRPos) : 1.0;
          float mdP = rNoise(xz * 0.021 + 47.0) * 0.45 + nb * 0.35 + na * 0.2;                 // knolls cure first, hollows hold their green
          float mdL = clamp(dot(col, vec3(0.2126, 0.7152, 0.0722)) / max(1e-3, dot(mix(uGrass, uDryGrass, 0.5 * uDry), vec3(0.2126, 0.7152, 0.0722))), 0.72, 1.25);   // keeps the ground's own light and dark
          col = mix(col, uMeadG.rgb * mdL, uMeadG.w * mdO * mix(1.12, 0.8, smoothstep(0.35, 0.65, mdP)));
          col = mix(col, uMeadS.rgb * mdL, clamp(uMeadS.w * mix(0.8, 1.16, smoothstep(0.35, 0.65, mdP)), 0.0, 1.0) * mdO);
        }
        // Close-range ground texture (the town ground is this surface too, so
        // no flat untextured sheet shows near the camera): grass clumps, bare
        // soil patches and — on semi-arid ground — dark scrub / chaparral dots
        {
          float camG = length(vRPos - cameraPosition);
          float nearG = 1.0 - smoothstep(70.0, 260.0, camG);
          float flatG = 1.0 - smoothstep(0.25, 0.45, slope);
          if (nearG > 0.0) {
            float g1 = rTri(vRPos, tw, 1.4), g2 = rTri(vRPos, tw, 0.37);
            col *= mix(1.0, 0.8 + 0.34 * g1, nearG);
            // eye-level grain (a walker's foot sees ground at 3 ft and 10 in scale, which the clumps above are too coarse to give): two cheap noise octaves, each faded out
            // once its cell shrinks under about 3 pixels so they never shimmer from the air
            float fwG = length(fwidth(vRPos.xz));
            float grainK = (1.0 - smoothstep(0.045, 0.14, fwG)) * (1.0 - smoothstep(6.0, 28.0, camG));
            if (grainK > 0.0) {
              float g3 = rTriN(vRPos, tw, 7.0), g4 = rTriN(vRPos, tw, 23.0) * (1.0 - smoothstep(0.014, 0.043, fwG));
              col *= 1.0 + grainK * ((g3 - 0.5) * 0.34 + (g4 - 0.5) * 0.42);
              // pebbles and bare grit: separate small stones (two sizes) of their own gray-tan tones with a lit and a shaded side, more of them on dry ground and the bare patches; not under the timber, where litter lies
              float stoneD = (0.11 + 0.17 * uDry) * (1.0 - 0.7 * smoothstep(0.2, 0.6, vForest)) * flatG;
              vec3 st1 = rStone(xz * 26.0, stoneD * 1.2) * (1.0 - smoothstep(0.012, 0.03, fwG));
              vec3 st2 = rStone(xz * 71.0 + 9.0, stoneD * 1.5) * (1.0 - smoothstep(0.004, 0.011, fwG));
              vec3 stn = mix(vec3(0.17, 0.16, 0.135), vec3(0.3, 0.275, 0.235), st1.y) * (0.8 + 0.35 * st1.z);
              stn = mix(stn, col * (0.85 + 0.5 * st1.y), 0.45);   // (a stone carries the ground's own tint: a flat gray disc read as a hole or a coin on wet grass)
              col = mix(col, stn, grainK * st1.x * 0.55 * (1.0 - 0.7 * uSnowCover));   // (dark stones read as holes in wet grass: lighter tones, softer weight, and fewer on snow)
              vec3 stm = mix(vec3(0.15, 0.14, 0.12), vec3(0.27, 0.245, 0.21), st2.y) * (0.8 + 0.35 * st2.z);
              stm = mix(stm, col * (0.85 + 0.5 * st2.y), 0.45);
              col = mix(col, stm, grainK * st2.x * 0.45);
            }
            // bare-soil patches: the ground's own colour a little darker and warmer, softly edged and gone by about 140 units (the brown flat-edged version, drawn out to 260, was the far dark 'puddle' blobs across a dry meadow)
            col = mix(col, col * vec3(0.9, 0.84, 0.74) * (0.9 + 0.2 * g1), smoothstep(0.6, 0.9, g2) * 0.45 * nearG * flatG * (0.2 + 0.8 * uDry) * (1.0 - smoothstep(30.0, 140.0, camG)) * (1.0 - smoothstep(0.1, 0.5, uSnowCover)));
          }
          // (soft-edged and weaker: a hard threshold made dark teal puddles across the meadow from the air, and under 90% snow they showed through as gray footprints)
          // (the patch is the ground's own colour a little deeper, not the forest's dark green, and it is gone for good once snow lies: 90% cover let a tenth of it through as gray-blue footprints)
          float sd = smoothstep(0.55, 0.9, rTri(vRPos, tw, 0.28) * 0.75 + rTri(vRPos, tw, 0.9) * 0.25) * (1.0 - smoothstep(0.1, 0.5, uSnowCover));
          col = mix(col, col * vec3(0.86, 0.92, 0.8), sd * uDry * 0.35 * flatG * (1.0 - smoothstep(250.0, 700.0, camG)));
        }
        // Farmland. The layout follows the region's real survey / field pattern:
        //   0 PLSS: N–S / E–W square-mile sections on the town grid, quarter
        //     sections split into 80 / 40-acre fields (center pivots in the West)
        //   1 irregular jittered fields (stone walls / hedgerows), long lots by the river
        //   2 valley orchards and row crops
        // v45: the town apron outside the built town is farmland too
        float fieldK = vField;
        if (uFarmRect.w > 0.5) {
          vec2 fuv = (xz - uFarmRect.xy) * uFarmRect.z;
          if (fuv.x > 0.0 && fuv.y > 0.0 && fuv.x < 1.0 && fuv.y < 1.0) fieldK = max(fieldK, texture2D(uFarmTex, fuv).r);
        }
        if (fieldK > 0.02 && uFarm > 0.0) {
          float camF = length(vRPos - cameraPosition);
          float rowsK = 1.0 - smoothstep(150.0, 520.0, camF);
          vec3 crop; float border; float rowC = 0.0; float hsh; float scrubK = 0.0; float eg = 30.0; float pivR = -1.0;
          vec3 bcol = mix(vec3(0.12, 0.2, 0.08), vec3(0.23, 0.225, 0.2), uStoneWalls);
          if (uFieldMode < 0.5) {
            vec2 p = xz - uFieldOrigin;
            vec2 qi = floor(p / 135.0);
            vec2 qf = p - qi * 135.0;
            float hq = rHash(qi + 17.3);
            vec2 sn = hq < 0.3 ? vec2(1.0) : hq < 0.55 ? vec2(2.0, 1.0) : hq < 0.8 ? vec2(1.0, 2.0) : vec2(2.0);
            vec2 cl = 135.0 / sn;
            vec2 ci = floor(qf / cl);
            vec2 cf = qf - ci * cl;
            hsh = rHash(qi * 3.1 + ci + 5.0);
            crop = rCrop(hsh);
            rowC = cl.x >= cl.y ? cf.y : cf.x;
            float e = min(min(cf.x, cl.x - cf.x), min(cf.y, cl.y - cf.y));
            border = 1.0 - smoothstep(0.25, 0.8, e);
            eg = e;
            bcol = vec3(0.26, 0.31, 0.15);
            vec2 qh = abs(qi - uQuarters.xy), qp = abs(qi - uQuarters.zw);
            if (uPivot > 0.5 && max(qh.x, qh.y) > 0.5 && (rHash(qi + 3.7) < 0.5 || max(qp.x, qp.y) < 0.5)) {
              float rr = length(qf - 67.5);
              float inC = 1.0 - smoothstep(63.0, 64.5, rr);
              vec3 pc = rCrop(rHash(qi + 9.1)) * (0.94 + 0.06 * sin(rr * 0.9) * rowsK);
              // region paint 79: a pivot circle was one flat saturated green. Wedges the arm has watered unevenly, a fresh-cut and a rank sector, soft blotches, and warmth toward the dry grass in dry regions.
              {
                float pa = atan(qf.y - 67.5, qf.x - 67.5);
                float wedge = rNoise(vec2(cos(pa), sin(pa)) * 2.6 + qi * 7.3 + rr * 0.03);   // soft sectors that drift outward
                float blot = rNoise((qf + qi * 135.0) * 0.05 + 3.0);
                pc *= (0.7 + 0.5 * wedge) * (0.82 + 0.36 * blot);
                pc *= mix(vec3(1.0), mix(vec3(1.0), vec3(0.88, 0.93, 0.84), smoothstep(0.0, 0.08, pc.g - max(pc.r, pc.b))), 1.0 - uDry);   // region regions112: a corn or bean canopy in July is a deep blue-green, not lawn green
                pc = mix(pc, uDryGrass * (0.8 + 0.25 * blot), (0.2 + 0.3 * uDry) * smoothstep(0.25, 0.8, wedge));
              }
              crop = mix(uDryGrass * (0.8 + 0.2 * nb), pc, inC);
              border = 0.6 * (1.0 - smoothstep(0.3, 1.0, abs(rr - 64.0)));
              rowC = 0.0;
              pivR = rr; eg = 64.0 - rr; hsh = rHash(qi + 9.1);
            }
          } else if (uFieldMode < 1.5) {
            vec2 p = xz / uFieldSize;
            vec2 ip = floor(p), fp = fract(p);
            float d1 = 8.0, d2 = 8.0; vec2 id = ip;
            for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
              vec2 g = vec2(float(i), float(j));
              vec2 o = 0.15 + 0.7 * vec2(rHash(ip + g), rHash(ip + g + 31.7));
              vec2 r = g + o - fp;
              float d = dot(r, r);
              if (d < d1) { d2 = d1; d1 = d; id = ip + g; } else if (d < d2) { d2 = d; }
            }
            hsh = rHash(id);
            // the region's crop mix (hay / pasture are part of it, cropCalendar.ts)
            crop = rCrop(hsh);
            float e = (sqrt(d2) - sqrt(d1)) * 0.5 * uFieldSize;
            border = 1.0 - smoothstep(0.3, 0.9, e);
            eg = e;
            if (uStoneWalls > 0.5) {
              // New England: an old field wall is fallen stone under a strip of rank grass and brush, so from any height the line reads as growth, darker than the hay on either side.
              // (ground190: the stones were painted as a flat gray band here, and from the air it was a chalk line drawn over the meadow)
              border = 0.0;
              float gapW = smoothstep(0.3, 0.55, rNoise(xz * 0.16 + 9.0));
              scrubK = (1.0 - smoothstep(0.1, 0.35 + 0.75 * rNoise(xz * 0.9 + 3.0), e)) * (0.35 + 0.65 * rNoise(xz * 2.3)) * gapW;
            }
            float ang = hsh * 6.2832;
            rowC = dot(xz, vec2(cos(ang), sin(ang)));
            if (uLongLot > 0.5) {
              float rx = uRiver.x + uRiver.y * sin((xz.y - uRiver.z) / 300.0);
              float dr = abs(xz.x - rx);
              float ll = smoothstep(45.0, 60.0, dr) * (1.0 - smoothstep(220.0, 250.0, dr));
              if (ll > 0.0) {
                float sid = floor(xz.y / 10.0);
                float sf = xz.y - sid * 10.0;
                float hl = rHash(vec2(sid, sign(xz.x - rx) + 7.0));
                float lb = 1.0 - smoothstep(0.2, 0.6, min(sf, 10.0 - sf));
                crop = mix(crop, rCrop(hl), ll);
                border = mix(border, lb, ll);
                rowC = mix(rowC, sf * 0.9, ll);
              }
            }
          } else {
            vec2 sz = vec2(uFieldSize, uFieldSize * 0.7);
            vec2 ci = floor(xz / sz);
            vec2 cf = xz - ci * sz;
            hsh = rHash(ci + 2.0);
            float e = min(min(cf.x, sz.x - cf.x), min(cf.y, sz.y - cf.y));
            border = 1.0 - smoothstep(0.35, 0.9, e);
            eg = e;
            bcol = vec3(0.42, 0.36, 0.26);
            if (hsh < 0.55) {
              // citrus / avocado orchard: tree rows on bare soil
              vec2 g = fract(xz / 1.5) - 0.5;
              float dotv = 1.0 - smoothstep(0.24, 0.38, length(g));
              vec3 soil = vec3(0.42, 0.35, 0.23);
              crop = mix(soil, vec3(0.14, 0.22, 0.09), mix(0.62, dotv, rowsK));
            } else {
              crop = rCrop(hsh);
              rowC = cf.x;
            }
          }
          // Farmland 83: field-level variation. One flat colour per field read as a billiard cloth from the air; now every field carries a tint of its own, soft patches, and the marks of how it is worked (all fade out beyond the rows range, none touch the borders).
          {
            float ck = uFieldMode < 1.5 || hsh >= 0.55 ? rCropK(hsh) : 0.0;
            float fh1 = rHash(vec2(hsh * 91.7, 3.3)), fh2 = rHash(vec2(hsh * 37.1, 8.9));
            vec2 wp = vRPos.xz;
            float pn = rNoise(wp * 0.03 + hsh * 40.0), pn2 = rNoise(wp * 0.11 + 7.0 + hsh * 9.0);
            crop *= vec3(0.93 + 0.14 * fh1, 0.96 + 0.08 * fh2, 0.92 + 0.12 * (1.0 - fh1));
            crop *= 0.88 + 0.24 * pn + 0.08 * (pn2 - 0.5);
            float nearK = rowsK * rowsK;
            float inside = smoothstep(0.6, 1.6, eg);
            if (ck > 0.5 && ck < 1.5) {
              // hay / meadow: wide mown bands (alternate passes lie light and dark), a narrow swath row down every second pass
              float band = floor(rowC / 1.9 + fh1 * 5.0);
              float bh = rHash(vec2(band, hsh * 13.0));
              crop *= 1.0 + (bh - 0.5) * 0.26 * rowsK;
              float sw = abs(fract(rowC / 1.9 + fh1 * 5.0) - 0.5);
              float swath = (1.0 - smoothstep(0.03, 0.12, sw)) * step(0.5, fract(band * 0.5 + 0.25));
              crop = mix(crop, crop * vec3(1.14, 1.07, 0.8), swath * 0.55 * nearK * inside);
            } else if (ck > 1.5 && ck < 2.5) {
              // row crop: headland turn strip (lighter, trodden, a little dry), tramlines every 12 units, a wet low corner
              float hd = (1.0 - smoothstep(1.3, 3.4, eg)) * inside * rowsK;
              crop = mix(crop, crop * vec3(1.1, 1.0, 0.82) + vec3(0.02, 0.015, 0.0), hd * 0.55);
              float tl = abs(fract(rowC / 12.0 + fh1) - 0.5);
              crop *= 1.0 - 0.2 * (1.0 - smoothstep(0.006, 0.02, tl)) * nearK * inside;
              crop *= 1.0 - 0.14 * smoothstep(0.62, 0.9, pn2) * rowsK;
            } else if (ck > 2.5 && ck < 3.5) {
              // pasture and range: dung / worn patches, bare scuffs near the edge, scrub dots in dry country and a dry wash
              float dung = smoothstep(0.7, 0.88, rNoise(wp * 0.22 + hsh * 5.0));
              crop = mix(crop, crop * vec3(0.8, 0.9, 0.7), dung * 0.5 * rowsK);
              float scuff = (1.0 - smoothstep(0.4, 2.6, eg)) * smoothstep(0.45, 0.75, pn2);
              crop = mix(crop, crop * vec3(1.15, 1.0, 0.8) + 0.02, scuff * 0.5 * rowsK * inside);
              if (uDry > 0.35) {
                vec2 sc = wp / 2.6;
                vec2 si = floor(sc), sf = fract(sc) - 0.5;
                float sh = rHash(si + 61.0);
                vec2 so = (vec2(rHash(si + 3.0), rHash(si + 9.0)) - 0.5) * 0.5;
                float dot_ = (1.0 - smoothstep(0.12, 0.3, length(sf - so))) * step(0.72, sh) * rowsK;
                crop = mix(crop, vec3(0.2, 0.22, 0.11) * (0.8 + 0.4 * sh), dot_ * 0.75 * uDry);
                float gr = step(0.93, rHash(floor(wp * 5.0)));
                crop *= 1.0 + 0.1 * gr * nearK;
                float wsh = wp.x * 0.7 + wp.y * 0.7;
                float wc = abs(rNoise(vec2(wsh * 0.013 + hsh * 11.0, 4.0)) - 0.5) * 2.0 + (rNoise(wp * 0.15) - 0.5) * 0.06;
                float wash = 1.0 - smoothstep(0.05, 0.12, wc);
                float wedge = (1.0 - smoothstep(0.12, 0.22, wc)) - wash;
                crop = mix(crop, vec3(0.62, 0.54, 0.4) * (0.9 + 0.2 * pn2), wash * 0.55 * uDry * inside);
                crop *= 1.0 - 0.15 * wedge * uDry;
              }
            } else if (ck > 3.5) {
              // fallow: disc passes in bands and dry crusted patches
              float band = floor(rowC / 2.4 + fh1 * 7.0);
              crop *= 1.0 + (rHash(vec2(band, hsh * 7.0)) - 0.5) * 0.18 * rowsK;
              crop = mix(crop, crop * vec3(1.18, 1.1, 0.95), smoothstep(0.6, 0.85, pn2) * 0.4);
            }
            if (pivR > 0.0 && pivR < 64.0) {
              // pivot: the tower wheel tracks (rings at the tower spacing) and the half-arm bright sector the end gun overlaps
              float tr = abs(fract(pivR / 16.0) - 0.5);
              crop *= 1.0 - 0.08 * (1.0 - smoothstep(0.012, 0.04, tr)) * rowsK * step(6.0, pivR);
            }
          }
          // (a field at the fence is not neon: a green canopy seen from near keeps more of the shade between its leaves)
          float cgN = 1.0 - smoothstep(260.0, 700.0, camF), cgL = smoothstep(0.14, 0.38, dot(crop, vec3(0.3, 0.55, 0.15))) * cgN;
          crop *= mix(vec3(1.0), vec3(0.62, 0.6, 0.5), smoothstep(-0.03, 0.06, crop.g - max(crop.r, crop.b)) * cgL) * (1.0 - 0.1 * cgL);
          crop *= 0.82 + 0.24 * nb;
          crop *= 1.0 - 0.08 * rowsK * step(0.001, abs(rowC)) * (0.5 + 0.5 * sin(rowC * 4.0));
          crop = mix(crop, vec3(0.14, 0.2, 0.09) * (0.8 + 0.4 * nb), scrubK * 0.7);
          crop = mix(crop, bcol * (0.75 + 0.5 * nb), border * 0.85);
          col = mix(col, crop, fieldK * uFarm * (1.0 - smoothstep(0.08, 0.2, slope)));
        }
        // Farmland 83: where the region draws no crop fields (the desert) the ground around each farmstead still carries what a ranchette has: a trodden yard, an irrigated alfalfa strip with its head ditch, and a dry wash of pale gravel across the flat (frames match regionalFarmsteads.fieldDress).
        if (uFarmN > 0.5) {
          for (int fi = 0; fi < 6; fi++) {
            if (float(fi) >= uFarmN) break;
            vec3 fs = uFarmSt[fi];
            vec2 dd = xz - fs.xy;
            float fc = cos(fs.z), fsn = sin(fs.z);
            vec2 lp = vec2(dd.x * fc - dd.y * fsn, dd.x * fsn + dd.y * fc);
            if (abs(lp.x) > 45.0 || lp.y < -12.0 || lp.y > 32.0) continue;
            float flatF = 1.0 - smoothstep(0.08, 0.2, slope);
            float yardK = (1.0 - smoothstep(7.8, 10.0, max(abs(lp.x), abs(lp.y - 1.0)))) * flatF;
            col *= mix(vec3(1.0), vec3(1.04, 0.97, 0.88) * (0.9 + 0.2 * nb), yardK * (uFarm >= 0.01 ? 0.5 : 0.8));
            float flatD = 1.0 - smoothstep(0.16, 0.36, slope);
            if (uFarm >= 0.01) {
              // regions with crop fields: the home paddock inside the farm's fence (x +-18, z -2 to 24) is hay and pasture, mown in bands with a worn strip along the wire and a rank headland outside it
              float fkd = 1.0 - smoothstep(120.0, 420.0, length(vRPos - cameraPosition));
              float inX = 1.0 - smoothstep(17.4, 18.0, abs(lp.x));
              float inZ = smoothstep(-2.6, -2.0, lp.y) * (1.0 - smoothstep(23.4, 24.0, lp.y));
              float inP = inX * inZ * flatD;
              float pband = floor(lp.y / 1.9);
              float pb = rHash(vec2(pband, fs.x * 0.01 + fs.y * 0.013));
              vec3 pcol = col * vec3(1.05, 1.04, 0.9) * (0.93 + 0.14 * rNoise(xz * 0.05 + 3.0));
              pcol *= 1.0 + (pb - 0.5) * 0.2 * fkd;
              float dmx = min(18.0 - abs(lp.x), min(lp.y + 2.0, 24.0 - lp.y));
              pcol = mix(pcol, pcol * vec3(1.12, 1.0, 0.8), (1.0 - smoothstep(0.2, 1.4, dmx)) * 0.5);
              col = mix(col, pcol, inP * 0.85);
              float outer = (1.0 - smoothstep(0.0, 3.5, -dmx)) * (1.0 - inP) * smoothstep(-8.0, -2.0, lp.y) * (1.0 - smoothstep(27.0, 30.0, lp.y)) * (1.0 - smoothstep(21.0, 24.0, abs(lp.x))) * flatD;
              col *= 1.0 - 0.09 * outer * (0.6 + 0.4 * rNoise(xz * 0.4));
            }
            if (uFarm >= 0.01) continue;
            vec2 sp = lp - vec2(15.0, 5.0);
            float stripK = (1.0 - smoothstep(3.4, 3.9, abs(sp.x))) * (1.0 - smoothstep(4.4, 4.9, abs(sp.y))) * flatF;
            vec3 alf = vec3(0.12, 0.23, 0.06) * (0.82 + 0.3 * rNoise(xz * 0.9)) * (0.9 + 0.1 * sin(sp.x * 5.2));
            col = mix(col, alf, stripK * 0.92);
            float ditch = (1.0 - smoothstep(0.25, 0.5, abs(lp.x - 10.6))) * (1.0 - smoothstep(4.4, 4.9, abs(sp.y))) * flatF;
            col = mix(col, vec3(0.34, 0.26, 0.16), ditch * 0.7);
            float wz = 21.0 + 3.2 * sin(lp.x * 0.21) + 1.2 * sin(lp.x * 0.53);
            float wcd = abs(lp.y - wz) / (1.4 + 0.5 * sin(lp.x * 0.8));
            float endK = 1.0 - smoothstep(30.0, 38.0, abs(lp.x));
            float wash = (1.0 - smoothstep(0.7, 1.0, wcd)) * endK * flatF;
            float rim = (1.0 - smoothstep(1.0, 1.35, wcd)) * endK - wash;
            col = mix(col, col * vec3(1.26, 1.2, 1.08) * (0.88 + 0.24 * rNoise(xz * 1.7)), wash * 0.85);
            col *= 1.0 - 0.2 * rim * flatF;
          }
        }
        // r15: the campus lawn's grass-blade texture at eye level (two scales,
        // rotated against tiling) so the town ground never reads as a flat
        // painted sheet up close; fades out long before it could alias
        {
          float camB = length(vRPos - cameraPosition);
          float nearB = (1.0 - smoothstep(18.0, 70.0, camB)) * (1.0 - smoothstep(0.3, 0.5, slope));
          if (uFloorK.z > 0.0) nearB *= 1.0 - 0.9 * smoothstep(0.22, 0.55, vForest);   // under the trees it is duff and litter, not lawn
          if (nearB > 0.0) {
            vec4 bd1 = texture2D(uGDetail, xz * 0.23);
            vec4 bd2 = texture2D(uGDetail, vec2(xz.x * 0.8 - xz.y * 0.6, xz.x * 0.6 + xz.y * 0.8) * 0.089 + 0.5);
            vec3 bdet = mix(bd1.rgb, bd2.rgb, 0.5) * 2.0;
            // sweep-gfx: 0.75 read as diagonal brushed streaks on dry ground at eye level; 0.5 keeps the blade grain without the swirl
            col *= mix(vec3(1.0), bdet, 0.5 * nearB);
#ifdef GROUND_FINE
            // at a walker's feet the sheet above is magnified past its own texels and blurs to a carpet: the same blades again at their true size (about 3 in long), standing
            // over darker thatch and soil that shows in the gaps between them, gone before a blade is under a pixel
            float nearT = (1.0 - smoothstep(3.0, 11.0, camB)) * (1.0 - smoothstep(0.003, 0.009, length(fwidth(xz)))) * (1.0 - smoothstep(0.3, 0.5, slope)) * (1.0 - 0.8 * smoothstep(0.22, 0.55, vForest)) * (1.0 - smoothstep(0.1, 0.5, uSnowCover));
            if (nearT > 0.01) {
              vec4 bd3 = texture2D(uGDetail, vec2(xz.x * 0.28 + xz.y * 0.96, -xz.x * 0.96 + xz.y * 0.28) * 1.9);
              float thin = smoothstep(0.42, 0.7, rNoise(xz * 1.9 + 17.0) * 0.6 + rNoise(xz * 5.3) * 0.4 + 0.22 * uDry);   // where the sward is open
              float gapT = (1.0 - smoothstep(0.2, 0.42, bd3.a)) * (0.3 + 0.7 * thin);
              vec3 soilT = mix(vec3(0.075, 0.056, 0.036), uDryGrass * 0.5, 0.25 + 0.5 * uDry);
              vec3 bl = col * (0.5 + 1.12 * bd3.g) * mix(vec3(1.0), vec3(1.12, 1.0, 0.78), smoothstep(0.55, 0.75, bd3.r));
              col = mix(col, mix(bl, soilT * (0.8 + 0.5 * bd3.g), gapT * 0.62), nearT);
            }
#endif
          }
        }
        // Forest canopy as seen from afar (the instanced trees stand on it nearer in)
        float fo = smoothstep(0.3, 0.65, vForest + (nb - 0.5) * 0.35);
        // Near in, the instanced trees are the canopy and this is the forest
        // floor under them: an even, darker ground with only a subtle seasonal
        // shift — the speckled far-canopy colors there read as camouflage
        // blotches across the hillside (QA, Mega Campus by the station)
        float camDcF = length(vRPos - cameraPosition);
        float nearFo = 1.0 - smoothstep(110.0, 340.0, camDcF);
        // region paint 79: the mask is wider than the planted crowns, so near and mid range the hard dark oval (Hill Country on open ground, the desert's olive stains under mesquite)
        // is only a weak shade with a tighter edge; the trees themselves carry the wood. Far away the full canopy tint stays.
        // Only dry regions (look.dry above 0.5: Hill Country, Desert Southwest, coast) where woodland stands scattered; dense-forest regions keep the full dark mass (frames showed New England losing it).
        float foNear = nearFo * ${look.dry > 0.5 ? '1.0' : '0.0'};
        float foPaint = fo * mix(1.0, 0.42 + 0.16 * (1.0 - uDry), foNear) * mix(1.0, smoothstep(0.42, 0.78, vForest + (nb - 0.5) * 0.35), 0.65 * foNear);
        col = mix(col, uForest * mix((0.7 + 0.55 * nc) * (0.85 + 0.3 * na), 0.8 + 0.12 * nb, nearFo), foPaint);
        // Far field (beyond the planted trees and the fine noise): the wood reads as a canopy of crowns lit from the sun side, not a flat tint,
        // and open ground gets large-scale patches so it is never a clean sheet. Both fade out where a pixel spans several crowns (no shimmer).
        {
          float farG = smoothstep(150.0, 480.0, camDcF);
          if (farG > 0.0) {
            float pxF = clamp(camDcF * 0.0012, 0.05, 4.0);                 // world units per pixel, roughly
            float crownF = 1.0 - smoothstep(0.35, 1.1, pxF / 3.2);          // crowns (~3 u) resolve until ~1.5 px
            if (fo > 0.02 && crownF > 0.0) {
              vec2 cq = xz / 3.4;
              float c0 = rNoise(cq) * 0.6 + rNoise(cq * 2.1 + 5.3) * 0.4;
              float c1 = rNoise(cq + vec2(0.45, 0.3)) * 0.6 + rNoise((cq + vec2(0.45, 0.3)) * 2.1 + 5.3) * 0.4;
              float crown = clamp(0.5 + (c0 - 0.5) * 1.5 + (c0 - c1) * 2.2, 0.0, 1.0);
              col = mix(col, col * (0.62 + 0.8 * crown), fo * farG * crownF * 0.8);
            }
            float patch1 = rFbm(xz * 0.0075 + 31.0), patch2 = rNoise(xz * 0.021 + 7.0);
            col *= mix(1.0, 0.86 + 0.3 * patch1 + 0.1 * (patch2 - 0.5), farG * (1.0 - fo * 0.5) * (1.0 - smoothstep(0.35, 0.6, slope)));
          }
        }
        // Forest floor under the near canopy (Appalachia / PNW / north woods): brown duff with
        // drifts of leaf litter and needles, moss on the damp patches and over stones, fine speckle up close
        if (uFloorK.z > 0.0) {
          float f1 = rTri(vRPos, tw, 0.75), f2 = rTri(vRPos, tw, 2.3), f3 = mix(rTri(vRPos, tw, 9.0), 0.5, smoothstep(25.0, 90.0, length(vRPos - cameraPosition)));
          vec3 fl = mix(uFloorDuff * (0.6 + 0.9 * f2), col * 0.8, 0.3);
          fl = mix(fl, uFloorLitter * (0.55 + 0.9 * f3), smoothstep(0.34, 0.58, f1 + (f2 - 0.5) * 0.35) * uFloorK.x * (0.55 + 0.45 * f3));
          fl = mix(fl, uFloorMoss * (0.6 + 0.8 * f2), smoothstep(0.5, 0.68, f2 * 0.55 + f1 * 0.5 + slope * 0.4) * uFloorK.y);
          col = mix(col, fl, smoothstep(0.22, 0.55, vForest + (nb - 0.5) * 0.2) * 0.9 * (0.3 + 0.7 * nearFo));
        }
        // Seasons: the deciduous share of the far canopy turns, then goes bare
        float decidFo = fo * ${(1 - look.evergreen).toFixed(3)};
        ${o_kudzu(look)}
        col = seaFarCanopy(col, decidFo * (1.0 - 0.85 * nearFo), xz);
        col *= mix(vec3(1.0), vec3(1.07, 0.97, 0.84), decidFo * nearFo * uSeaA.x * uSeaC.y * 0.6);
        // Lying snow mostly falls through the canopy: woods stay dark on white fields
        seaSnowMul = 1.0 - 0.8 * fo;
        // (palette85: the straw of a dormant lawn under a bare far canopy read as pale olive-cream patches among the woods from the air; under the stand it is darker and browner)
        seaDorK = 1.0 - 0.42 * fo;
        // Alpine: scree and tundra above the tree line
        float alpine = smoothstep(uTreeLine - 25.0, uTreeLine + 25.0, alt + (na - 0.5) * 60.0);
        vec3 tundra = mix(vec3(0.20, 0.21, 0.12), uScree * 0.75, smoothstep(0.35, 0.7, na));
        col = mix(col, tundra * (0.8 + 0.3 * nb), alpine);
        // Rock on steep faces (and more of it up high)
        float rk = smoothstep(uRockSlope - 0.12 * alpine, uRockSlope + 0.15 - 0.12 * alpine, slope + (nb - 0.5) * 0.18);
        float camDc = length(vRPos - cameraPosition);
        // near the camera the edge of the rock is a ragged, wider one with bare soil showing through the thin grass around it: a steep patch under a graded
        // pad's wall came out as two smooth gray lobes with a clean strip of pale grass between, which read as a hole
        float closeK = 1.0 - smoothstep(60.0, 130.0, camDc);
        if (closeK > 0.0 && slope > uRockSlope - 0.28) {
          float rg = rTriN(vRPos, tw, 1.3) * 0.6 + rTriN(vRPos, tw, 4.1) * 0.4;
          float sR = slope + (nb - 0.5) * 0.1 + (rg - 0.5) * 0.34 - uRockSlope + 0.12 * alpine;
          rk = mix(rk, smoothstep(0.0, 0.3, sR), closeK);
          // The bare bank (ground190): earth the color of earth (the rock's own tone, dulled, except in red-rock country), showing between torn sods, never a half-mix of grass and soil:
          // green and brown averaged is ochre, and it lay as a soft yellow smear round every wash. All of it is laid from the side (tw), so nothing is drawn out down the face.
          vec3 soilC = mix(vec3(dot(uRock, vec3(0.3, 0.55, 0.15))) * vec3(1.1, 0.98, 0.82), uRock, 0.25 + 0.75 * smoothstep(0.85, 0.95, uDry)) * vec3(0.5, 0.46, 0.41);
          float g1b = rTriN(vRPos, tw, 2.6), g2b = rTriN(vRPos, tw, 9.0);
          soilC *= 0.68 + 0.36 * rg + 0.3 * g1b * g2b + 0.1 * nb;
          float sod = smoothstep(-0.2, -0.02, sR + (g1b - 0.5) * 0.16 + (g2b - 0.5) * 0.07);
#ifdef GROUND_FINE
          float bpx = length(fwidth(vRPos));
          // beds in the cut earth (level, as a bank shows them), then the stones it holds, fist to bucket, more of them toward the rock
          soilC *= 1.0 + 0.16 * (rNoise(vec2(vRPos.y * 9.0 + 1.5 * rg, dot(xz, vec2(0.23, 0.19)))) - 0.5);
          float grit = rTriN(vRPos, tw, 34.0);
          soilC *= 1.0 + 0.4 * (grit - 0.5) * (1.0 - smoothstep(0.012, 0.03, bpx));
          vec3 sb1 = rStoneTri(vRPos, tw, 6.5, 0.3 + 0.4 * smoothstep(-0.05, 0.2, sR)), sb2 = rStoneTri(vRPos, tw, 17.0, 0.45);
          float k1 = sb1.x * (1.0 - smoothstep(0.05, 0.12, bpx)), k2 = sb2.x * (1.0 - smoothstep(0.018, 0.045, bpx));
          vec3 stC = mix(vec3(dot(uRock, vec3(0.33))), uRock, 0.5);
          soilC = mix(soilC, stC * (0.5 + 0.45 * sb2.y) * (0.85 + 0.35 * sb2.z), k2 * 0.8);
          soilC = mix(soilC, stC * (0.48 + 0.5 * sb1.y) * (0.82 + 0.4 * sb1.z) * (0.85 + 0.3 * g2b), k1 * 0.9);
#endif
          col = mix(col, soilC, closeK * 0.92 * sod);
        }
        // rock: mottled, with faint bedding following the altitude
        float nearK = 1.0 - smoothstep(250.0, 500.0, camDc);   // fine detail only where it resolves
        vec3 rockC = uRock * (0.68 + 0.5 * na) * (0.85 + 0.3 * mix(0.5, nc, nearK)) * (1.0 + nearK * 0.1 * sin(alt * 0.55 + na * 7.0));
        // Rock face detail (the cliff band is a few units tall, far finer than the ranges' own noise): sedimentary strata that warp and pinch out,
        // warm ochre / cool grey tints between them, rust-and-dark water streaks down the face, and lichen on the ledges and flats. Procedural, no extra draws.
        if (rk > 0.01) {
          float fineK = 1.0 - smoothstep(70.0, 330.0, camDc);
          float warp = rNoise(vRPos.xz * 0.35 + vRPos.y * 0.2) * 1.6 + rNoise(vRPos.xz * 1.3) * 0.4;
          float sPh = alt * 2.1 + warp * 2.0;
          float strata = 0.5 + 0.5 * sin(sPh * 3.14159) * (0.6 + 0.4 * sin(sPh * 0.53 + 1.3));
          float bandId = floor(sPh);
          float bandT = rHash(vec2(bandId, 17.0));
          vec3 warmT = vec3(1.18, 1.02, 0.80), coolT = vec3(0.86, 0.92, 1.0);
          vec3 tint = mix(coolT, warmT, bandT);
          float grain = rTriN(vRPos, tw, 1.7) * 0.6 + rTriN(vRPos, tw, 5.3) * 0.4;
          // a sheer face (slope past ~1) loses its horizontal bedding (that reads as terraces) and gets vertical striations: fluted columns and darker cracks
          float sheer = smoothstep(0.3, 0.55, slope);
          // (across the face, whichever way it looks: along x + z the flutes ran at 45 degrees over the plan, and a cliff facing one way read from the air as a slanting smear; they also break up down the face)
          vec2 fw = vec2(tw.x, tw.z) / max(1e-3, tw.x + tw.z);
          float flY = vRPos.y * 2.7 + 1.3 * rNoise(vRPos.xz * 0.8);
          float col1 = rNoise(vec2(vRPos.z * 3.4, flY + 3.0)) * fw.x + rNoise(vec2(vRPos.x * 3.4, flY + 3.0)) * fw.y, col2 = rNoise(vec2(vRPos.z * 7.0, flY * 1.9)) * fw.x + rNoise(vec2(vRPos.x * 7.0, flY * 1.9)) * fw.y;
          vec3 detail = tint * (0.9 + 0.2 * mix(strata, 0.5, sheer * 0.5)) * (0.72 + 0.56 * grain) * (1.0 + sheer * (0.42 * (col1 - 0.5) - 0.26 * smoothstep(0.58, 0.78, col2)));
          rockC = mix(rockC, vec3(dot(rockC, vec3(0.33))) * vec3(1.0, 0.98, 0.95), max(0.4 * sheer, 0.55 * (1.0 - smoothstep(0.85, 0.95, uDry))));   // (a sheer face is grey-brown rock, not warm clay)
          rockC *= mix(vec3(1.0), detail, fineK * 0.85);
#ifdef GROUND_FINE
          // blocks: near-level beds of uneven thickness, broken across by near-vertical joints that do not run on from one bed to the next. Each block stands out or lies back
          // (its own tone), its top edge catches the light, its foot is in the shade of the crack, and the cracks open, close and stop. All straight lines, laid from the side the face looks to.
          // (ground190: with only the flutes and streaks a steep face was drawn-out grain, and joints cut from a noise's level lines were jigsaw pieces)
          {
            float bpx2 = length(fwidth(vRPos)), blockK = smoothstep(0.2, 0.4, slope);
            vec2 js = tw.x > tw.z ? vRPos.zy : vRPos.xy;
            js.y += js.x * 0.07 + (rNoise(vec2(js.x * 0.22, 5.0)) - 0.5) * 0.7;   // (the beds dip a little)
            for (int lv = 0; lv < 2; lv++) {
              float sc = lv == 0 ? 1.0 : 2.9, wt = (lv == 0 ? 1.0 : 0.6) * blockK * (1.0 - smoothstep(0.06 / sc, 0.24 / sc, bpx2));
              if (wt < 0.01) continue;
              float by = js.y * 1.7 * sc; by += 0.36 * sin(by * 1.9 + float(lv) * 2.0);
              float br = floor(by), bt = fract(by), bh = rHash(vec2(br, 7.0 + float(lv)));
              float bx = (js.x + js.y * 0.22 * (bh - 0.5)) * (0.7 + 0.9 * bh) * sc + bh * 19.0; bx += 0.34 * sin(bx * 1.7 + bh * 6.0);
              float bc = floor(bx), bu = fract(bx), out0 = rHash(vec2(bc, br + float(lv) * 31.0)), wob = rNoise(js * 7.0 * sc);
              float open = smoothstep(0.35, 0.7, rNoise(js * 0.8 * sc + 13.0));                  // where the rock has come apart
              float foot = 1.0 - smoothstep(0.0, 0.05 + 0.2 * out0 * wob, bt), top = smoothstep(0.8 + 0.12 * wob, 1.0, bt);
              float jn = step(0.3, rHash(vec2(bc + 3.0, br))) * (1.0 - smoothstep(0.0, 0.02 + 0.09 * wob * out0, bu));
              rockC *= mix(1.0, (0.8 + 0.4 * out0) * (1.0 + 0.4 * top * (0.4 + out0)) * (1.0 - 0.6 * max(foot * (0.45 + 0.55 * open), jn * open)), wt);
            }
          }
#endif
          // vertical streaks where water runs
          float stY = alt * 1.8 + rNoise(vRPos.xz * 0.7) * 0.8, streak = rNoise(vec2(vRPos.z * 2.6, stY)) * fw.x + rNoise(vec2(vRPos.x * 2.6, stY)) * fw.y;
          rockC *= 1.0 - 0.2 * smoothstep(0.55, 0.85, streak) * fineK * smoothstep(0.1, 0.35, slope);
          // lichen: yellow-green crust on the flatter ledges, patchy
          float lich = smoothstep(0.58, 0.74, rNoise(vRPos.xz * 1.1 + vRPos.y * 1.4) * 0.65 + rNoise(vRPos.xz * 4.0 + vRPos.y * 3.0) * 0.35);
          lich *= (1.0 - smoothstep(0.35, 0.8, slope)) * 0.8 + 0.2 * smoothstep(0.55, 0.7, grain);
          lich *= 1.0 - 0.8 * smoothstep(0.3, 0.55, slope);   // (no pale crust on a sheer face)
          rockC = mix(rockC, vec3(0.30, 0.32, 0.20) * (0.8 + 0.4 * grain), lich * 0.35 * fineK);   // (gray-green: the yellow of it stood out as streaks at sunrise)
          // a little lift so a shaded face keeps its colour in grey light
          rockC = rockC * 1.3 + vec3(0.02, 0.019, 0.02);
        }
        #if NUM_DIR_LIGHTS > 0
        {
          // a face turned from the sun by day is lit by the sky and by the bright ground in front of it: without that second light it was near black, and blue (ground190)
          float awayS = 1.0 - smoothstep(-0.1, 0.25, dot(normalize((viewMatrix * vec4(N, 0.0)).xyz), directionalLights[0].direction));
          rockC *= mix(vec3(1.0), vec3(2.05, 1.85, 1.55), awayS * smoothstep(0.12, 0.35, slope) * (1.0 - clamp(uSnowNight, 0.0, 1.0)));
        }
        #endif
        col = mix(col, rockC, rk);
        // Snow: above the snow line, sticking to all but the steepest faces
        // (lower on shaded north faces, patchy along its edge, shed only by near-vertical rock)
        // gullies / couloirs hold snow lower than the open faces
        // Continuous snowfields: a low-frequency snow line (no speckle), bare
        // rock only where the face is too steep to hold snow, and soft
        // fingers of snow running down gullies (elongated down-slope noise).
        float nlow = rFbm(xz * 0.004);
        float sl = uSnowLine + (nlow - 0.5) * 70.0 - 25.0 * max(0.0, northOf(N));
        // a continuous blanket above the line; rock shows only on faces steeper than ~45°
        // far away the coarse grid exaggerates steepness: let snow hold on steeper faces there
        float sThr = mix(0.36, 0.62, smoothstep(500.0, 1300.0, camDc));
        float snow = smoothstep(sl - 30.0, sl + 30.0, alt) * (1.0 - smoothstep(sThr, sThr + 0.14, slope));
        snow = max(snow, uSnowCover * (1.0 - smoothstep(0.25, 0.55, slope)) * (1.0 - 0.8 * fo) * (1.0 - 0.45 * smoothstep(0.22, 0.55, vForest)));
        if ( uSeaDomeI.x > 0.5 ) snow *= 1.0 - seaDomeK( vRPos );   // a climate-controlled dome's ground is never snow-covered (season/domeMask.ts)
        // the ruined world (season/seasonShader writeRuinUniforms): the mountains' snow melts or ashes over, and the open ground dies to the world's dead colour (not inside a dome)
        float ruinOut = 1.0;
        if ( uSeaDomeI.x > 0.5 ) ruinOut = 1.0 - seaDomeK( vRPos );
        ruinOut *= seaBurntK( vRPos );   // (a wildfire: only behind its line)
        snow *= 1.0 - uSeaX.y * ruinOut;
        col = mix(col, uSnow * (0.9 + 0.1 * nb), snow);
        {
          // snow with form: broad drifts and wind rills darken the hollows, slopes and north faces turn cooler and darker (shade tint), and the open sheet stays under about 235
          vec2 sdq = vRPos.xz;
          float sdr = rNoise(sdq * 0.045 + 3.1) * 0.6 + rNoise(sdq * 0.16 + 9.7) * 0.4;
          float srl = rNoise(vec2(sdq.x * 0.5 + sdq.y * 0.17, sdq.y * 2.4 - sdq.x * 0.8) + 5.0);
          float sdist = 1.0 - smoothstep(60.0, 320.0, length(vRPos - cameraPosition));
          float lee = smoothstep(0.0, 0.5, northOf(N)) * smoothstep(0.02, 0.2, slope);
          float shd = clamp(smoothstep(0.03, 0.3, slope) * 0.6 + lee * 0.5 + (1.0 - smoothstep(0.3, 0.7, sdr)) * 0.45, 0.0, 1.0);
          float sbr = 0.84 + 0.26 * sdr - 0.07 * smoothstep(0.62, 0.9, srl) * (0.4 + 0.6 * sdist);
          vec3 snowShade = col * sbr * mix(vec3(1.0), vec3(0.78, 0.86, 1.0) * 0.86, shd);
          col = mix(col, snowShade, snow);
          col *= 1.0 - 0.5 * uSnowNight * snow;
        }
        // The weather's lying-snow patch (weather/WeatherRenderer.ts) runs on this ground too, and it carries its own mottle: cool gray-blue hollows (-20% bright) and wind-stretched
        // sastrugi streaks. Laid over the ground's own white they were the gray-blue 'footprint' blobs at eye level and the parallel streaks from the air. Where this shader has already
        // laid snow the patch keeps a sixth of its weight (it still thickens snow on bare ground in a fall, and ash is another matter: snow is 0 there).
        seaSnowMul *= 1.0 - 0.85 * snow;
        col = mix(col, uRuinG.xyz * (0.88 + 0.24 * nb), clamp(uRuinG.w * 1.1, 0.0, 1.0) * ruinOut * (1.0 - snow * 0.7));   // (all of it: the 8% of the live colour left under the old 0.92 showed the crop-field cells as blocks from the air on a dark ground)
        {
          // the dead ground is not one smooth tint: drifts of pale ash and char-black patches at the scale of a yard, then (within a walker's reach) grain, ash flecks, cinders and
          // cracked-earth lines, each octave faded out once its cell is under about 3 pixels so nothing shimmers from the air
          float rrK = clamp(uRuinG.w * 1.1, 0.0, 1.0) * ruinOut * (1.0 - snow * 0.7);
          if (rrK > 0.01) {
            float rcam = length(vRPos - cameraPosition), rfw = length(fwidth(vRPos.xz));
            float rp = rTri(vRPos, tw, 0.045), rq = rTri(vRPos, tw, 0.31);
            float rdr = rp * 0.6 + rq * 0.4;
            col *= 1.0 + rrK * (rdr - 0.5) * 0.9;
            col = mix(col, col * vec3(0.5, 0.47, 0.45), rrK * smoothstep(0.58, 0.74, rq * 0.7 + rp * 0.3) * 0.65);
            col = mix(col, col * vec3(1.4, 1.36, 1.3) + 0.008, rrK * smoothstep(0.6, 0.78, rp) * 0.4);
            float rnear = (1.0 - smoothstep(0.045, 0.16, rfw)) * (1.0 - smoothstep(8.0, 34.0, rcam));
            if (rnear > 0.0) {
              float r1 = rTriN(vRPos, tw, 5.0), r2 = rTriN(vRPos, tw, 17.0) * (1.0 - smoothstep(0.016, 0.05, rfw)), r3 = rTriN(vRPos, tw, 61.0) * (1.0 - smoothstep(0.005, 0.016, rfw));
              col *= 1.0 + rrK * rnear * ((r1 - 0.5) * 0.55 + (r2 - 0.5) * 0.5 + (r3 - 0.5) * 0.35);
              col = mix(col, col * vec3(1.6, 1.55, 1.48) + 0.012, rrK * rnear * smoothstep(0.74, 0.84, r2) * 0.5);
              col = mix(col, col * 0.32, rrK * rnear * smoothstep(0.7, 0.8, r3) * 0.7);
              float crk = smoothstep(0.03, 0.0, abs(rNoise(vRPos.xz * 3.2 + 7.0) - 0.5)) * (1.0 - smoothstep(0.0, 0.3, slope));
              col *= 1.0 - 0.45 * crk * rrK * rnear;
            }
          }
        }
        {
          // snow lying at a walker's feet: wind crust, grit and dirt specks, so a white or blue-white sheet is not one flat tone
          float sK = snow * (1.0 - smoothstep(4.0, 40.0, length(vRPos - cameraPosition)));
          if (sK > 0.01) {
            float sfw = length(fwidth(vRPos.xz));
            float s1 = rTriN(vRPos, tw, 2.6), s2 = rTriN(vRPos, tw, 13.0) * (1.0 - smoothstep(0.02, 0.06, sfw)), s3 = rTriN(vRPos, tw, 47.0) * (1.0 - smoothstep(0.006, 0.02, sfw));
            col *= 1.0 + sK * ((s1 - 0.5) * 0.3 + (s2 - 0.5) * 0.26);
            // grit and dirt: a few separate dark specks (stones and leaf bits through the crust), not blobs
            vec3 sg = rStone(xz * 23.0 + 4.0, 0.12) * (1.0 - smoothstep(0.012, 0.035, sfw));
            // (a grid of one speck per 4 cm cell read as rows of holes at a walker's eye; now thinned to a third of the cells, paler, gone beyond a few strides and at grazing view angles)
            float gUp = smoothstep(0.35, 0.75, normalize(cameraPosition - vRPos).y);
            col = mix(col, vec3(0.42, 0.41, 0.4) * (0.8 + 0.5 * sg.y), sK * sg.x * step(0.66, sg.y) * 0.4 * gUp * (1.0 - smoothstep(1.5, 5.0, length(vRPos - cameraPosition))));
            col = mix(col, col * vec3(0.9, 0.94, 1.0), sK * smoothstep(0.7, 0.8, s3) * 0.25);
          }
        }
        {
          // moonlit ground (night, every tier; Low has no shadow pass): broad drifts of lighter and darker ground and a few cold glints, so the dark is not one wash
          float gN = 1.0 - clamp(uSeaDomeI.w, 0.0, 1.0);
          if (gN > 0.02) {
            float mvv = rTri(vRPos, tw, 0.05) * 0.55 + rTri(vRPos, tw, 0.4) * 0.45;
            float ncam = length(vRPos - cameraPosition);
            col *= 1.0 + gN * (mvv - 0.5) * (1.05 + 0.5 * (1.0 - smoothstep(10.0, 60.0, ncam))) * (1.0 - 0.45 * smoothstep(30.0, 130.0, ncam));
            col = mix(col, col * vec3(0.86, 0.95, 1.2) + vec3(0.004, 0.007, 0.012), gN * smoothstep(0.55, 0.72, rTri(vRPos, tw, 0.17)) * 0.5);
          }
        }
        // a farm pond's bank: bare, trodden and damp where the stock comes down, ragged at its top
        if (uPondB.z > 0.0) {
          float pbd = length(xz - uPondB.xy);
          float pbk = 1.0 - smoothstep(uPondB.z - 0.2, uPondB.z + 1.9, pbd + (nb - 0.5) * 3.0 + (rNoise(xz * 0.9) - 0.5) * 1.2);
          if (pbk > 0.0) { float pbh = alt - uPondB.w + (nb - 0.5) * 0.22; col = mix(col, mix(vec3(0.13, 0.11, 0.075), vec3(0.185, 0.155, 0.1), smoothstep(0.0, 0.16, pbh)) * (0.85 + 0.3 * nc), (1.0 - smoothstep(0.1, 0.32, pbh)) * 0.85 * pbk); }
        }
        // Damp shore and wet mud just above the water line
        float shore = 1.0 - smoothstep(0.0, 0.25, alt - uWaterY);
        col = mix(col, vec3(0.20, 0.19, 0.14), shore * 0.6);
        {
          // a beach on the gentle shore: dry sand a few feet up from the waterline, a darker wet band at the edge (and sand showing in the shallows under the water)
          float dh = alt - uWaterY;
          float flatK = 1.0 - smoothstep(0.08, 0.22, slope);
          float sandB = (1.0 - smoothstep(0.03, 0.1, dh)) * smoothstep(-0.14, -0.02, dh);
          float wetB = (1.0 - smoothstep(0.0, 0.03, dh)) * smoothstep(-0.3, 0.0, dh);
          vec3 sandC = mix(vec3(0.6, 0.53, 0.38), vec3(0.5, 0.44, 0.31), nb);
          col = mix(col, sandC, sandB * flatK * 0.75);
          col = mix(col, sandC * vec3(0.46, 0.43, 0.38), wetB * flatK * 0.85);
        }
        // Creek bank: a darker, wetter band just above the waterline (damp → mud → dark wet sand at the edge), nothing under water
        if (uWetRect.z > 0.0) {
          vec2 wuv = (vRPos.xz - uWetRect.xy) * uWetRect.zw;
          if (wuv.x > 0.0 && wuv.x < 1.0 && wuv.y > 0.0 && wuv.y < 1.0) {
            float wsd = texture2D(uWetTex, wuv).r * 3.0 - 1.0;      // + under water, − above (units)
            float damp = 1.0 - smoothstep(0.0, 0.34, -wsd);
            float mud = 1.0 - smoothstep(0.0, 0.11, -wsd);
            vec3 wetC = mix(vec3(0.17, 0.155, 0.11), vec3(0.30, 0.27, 0.19), smoothstep(0.02, 0.08, -wsd) * (0.5 + 0.5 * nb));
            col *= 1.0 - 0.38 * damp;
            col = mix(col, wetC, mud * 0.85);
          }
        }
        // Seabed (coastal maps): the ground under the ocean is sand fading to
        // dark sediment with depth — never fields or meadow showing through
        // the clear shallow water (eye test: lawn / field "slabs" in the SoCal sea)
        float subSea = smoothstep(uSeaY - 0.3, uSeaY - 1.5, alt);
        vec3 seabed = mix(vec3(0.52, 0.47, 0.36), vec3(0.16, 0.2, 0.22), smoothstep(uSeaY - 1.5, uSeaY - 9.0, alt)) * (0.85 + 0.25 * nb);
        col = mix(col, seabed, subSea);
        {
          // night: the palest ground (a stubble or hay field, dry benches) comes down toward the meadow's own value; at its day albedo one field stood out as a lit sheet with a ruled edge (snow has its own night dim)
          float nyl = dot(col, vec3(0.2126, 0.7152, 0.0722));
          col *= mix(1.0, pow(min(1.0, 0.1 / max(nyl, 1e-4)), 0.7), smoothstep(0.2, 0.8, uSnowNight) * (1.0 - snow));
        }
        diffuseColor.rgb = col;`)
      // (raids119: a lamp or headlight pool on the meadow at night read as a silver, rippled sheet of water with an edge: the grazing Fresnel of full strength on a matte ground, broken up by the bump below. Ground is not a mirror at a low angle: the grazing term is cut to a third)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularF90 = 0.3;')
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
        {
          // Micro-relief the coarse far grid cannot carry: gullies, buttresses
          // and talus texture on steep ground, gentle undulation elsewhere.
          float camD = length(vRPos - cameraPosition);
          float bk = (0.25 + 1.6 * smoothstep(0.2, 0.5, slope)) * (1.0 - smoothstep(350.0, 900.0, camD)) * (1.0 - 0.85 * snow);
          float e = 1.6;
          #define RH(q) (rTri(q, tw, 0.045) + 0.4 * rTriN(q, tw, 0.17))
          float h0 = RH(vRPos);
          vec3 grad = vec3(RH(vRPos + vec3(e, 0.0, 0.0)) - h0, RH(vRPos + vec3(0.0, e, 0.0)) - h0, RH(vRPos + vec3(0.0, 0.0, e)) - h0) / e;
          vec3 bump = -(grad - N * dot(grad, N)) * bk * 5.0;
          normal = normalize(normal + (viewMatrix * vec4(bump, 0.0)).xyz);
          // eye-level relief on open ground (clods and tussock crumbs a few inches across, within a walker's reach only); each octave's cell is about a foot (0.05 unit) or less, and the
          // fade keeps it off the aerial views. (The first cut used cells of 0.18 unit, about 3.5 ft, so every low bump read as a dark-rimmed puddle or footprint stamped on the ground.)
          float ek = (1.0 - smoothstep(3.0, 14.0, camD)) * (1.0 - smoothstep(0.006, 0.02, length(fwidth(vRPos.xz)))) * (1.0 - 0.9 * snow);
          if (ek > 0.02) {
            float e3 = 0.012;
            #define RE(q) (0.65 * rTriN(q, tw, 19.0) + 0.35 * rTriN(q, tw, 51.0))
            float k0 = RE(vRPos);
            vec3 gk = vec3(RE(vRPos + vec3(e3, 0.0, 0.0)) - k0, RE(vRPos + vec3(0.0, e3, 0.0)) - k0, RE(vRPos + vec3(0.0, 0.0, e3)) - k0) / e3;
            vec3 b3 = -(gk - N * dot(gk, N)) * ek * 0.011;
            normal = normalize(normal + (viewMatrix * vec4(b3, 0.0)).xyz);
          }
          // rock face: strata ledges and chipped grain (finer than the grid above carries), near the camera only
          float rkn = max(rk, 0.6 * smoothstep(uRockSlope - 0.15, uRockSlope + 0.05, slope)) * (1.0 - snow) * (1.0 - smoothstep(60.0, 260.0, camD));
          if (rkn > 0.02) {
            float e2 = 0.1;
            #define RF(q) (0.3 * (1.0 - smoothstep(0.3, 0.55, slope)) * sin(((q).y * 2.1 + rNoise((q).xz * 0.35 + (q).y * 0.2) * 3.2) * 6.2832) + 0.45 * smoothstep(0.3, 0.55, slope) * sin(((q).x + (q).z) * 5.0 + rNoise(vec2((q).x + (q).z, (q).y * 0.9)) * 4.0) + 1.1 * rTriN((q), tw, 3.1) + 0.4 * rTriN((q), tw, 9.0))
            float f0 = RF(vRPos);
            vec3 g2 = vec3(RF(vRPos + vec3(e2, 0.0, 0.0)) - f0, RF(vRPos + vec3(0.0, e2, 0.0)) - f0, RF(vRPos + vec3(0.0, 0.0, e2)) - f0) / e2;
            vec3 b2 = -(g2 - N * dot(g2, N)) * rkn * 0.03;
            normal = normalize(normal + (viewMatrix * vec4(b2, 0.0)).xyz);
          }
        }`)
      .replace('#include <fog_fragment>', /* glsl */`#ifdef USE_FOG
          ${RUIN_FOG_PRE}
          // Aerial perspective: thinner fog with distance so the ranges stay legible
          float rk2 = mix(1.0, 0.1, smoothstep(80.0, 420.0, vFogDepth));
          rk2 *= mix(1.0, 0.45, smoothstep(60.0, 300.0, vRPos.y)); // thinner air up high
          float rFog = 1.0 - exp(- fogDensity * fogDensity * rk2 * vFogDepth * vFogDepth);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, rFog);
          ${HEIGHT_FOG_GLSL}
          ${RUIN_FOG_POST}
        #endif`);
  };
  mat.customProgramCacheKey = () => 'regional_terrain_v14_' + look.evergreen + (look.floor ? 'f' : '') + (look.kudzu ? 'k' : '');
  applyGroundSkyFill(mat); // r15 dusk
  return { mat, u };
}


export class TerrainRenderer {
  private readonly _scene: THREE.Scene;
  private _mesh: THREE.Mesh | null = null;
  /** Counts up whenever the drawn ground changed (built, or a rect of it re-sampled): whatever was draped on it at the old height is stale. */
  version = 0;
  private _u: Record<string, THREE.IUniform> | null = null;
  private _look: RegionLook | null = null;
  private _kind: RegionKind = 'mountain';
  private _mead: MeadowTones = meadowTones('mountain');
  private _meadDoy = NaN;
  private _cropDoy = -1;
  private _cropEase = 0;
  private _gx: number[] = [];
  private _gz: number[] = [];
  private _am: AdaptiveMesh | null = null;

  constructor(scene: THREE.Scene) {
    this._scene = scene;
  }

  get mesh(): THREE.Mesh | null { return this._mesh; }
  private _holes: Array<[number, number, number, number]> = [];
  /** Cut openings clean through the ground (world rects, at most four): you look down a floor hatch's stairwell through the house's floor. */
  /** The creek's signed-depth raster (rect: x0, z0, 1/w, 1/h) for the damp bank band; null clears it. */
  setWetBank(tex: THREE.Texture | null, rect: THREE.Vector4 | null): void {
    const u = this._u;
    if (!u) return;
    u['uWetTex'].value = tex;
    (u['uWetRect'].value as THREE.Vector4).copy(rect ?? new THREE.Vector4(0, 0, 0, 0));
  }

  /** The water level of a lake on a lot (shore mud on the parcel's own ground); null = the region's. */
  setShoreY(y: number | null, fallback: number | null): void {
    const u = this._u;
    if (u) u['uWaterY'].value = y ?? fallback ?? -1e6;
  }

  /** The farm pond's bank (null: no pond). */
  setPond(p: { x: number; z: number; r: number; y: number } | null): void {
    const u = this._u;
    if (u) (u['uPondB'].value as THREE.Vector4).set(p?.x ?? 0, p?.z ?? 0, p?.r ?? 0, p?.y ?? 0);
  }

  setHoles(rects: ReadonlyArray<readonly [number, number, number, number]>): void {
    this._holes = rects.slice(0, 4).map(r => [r[0], r[1], r[2], r[3]]);
    this._applyHoles();
  }
  private _farmSt: Array<[number, number, number]> = [];
  /** Farmstead frames (x, z, rotation; at most six) for the ground marks around a farmstead where the region draws no crop fields (the desert's irrigated strip, dry wash and trodden yard). */
  setFarmsteads(list: ReadonlyArray<readonly [number, number, number]>): void {
    this._farmSt = list.slice(0, 6).map(r => [r[0], r[1], r[2]]);
    this._applyFarmsteads();
  }
  private _applyFarmsteads(): void {
    const u = this._u;
    if (!u?.['uFarmSt']) return;
    const v = u['uFarmSt'].value as THREE.Vector3[];
    v.forEach((q, i) => { const r = this._farmSt[i]; if (r) q.set(r[0], r[1], r[2]); else q.set(0, 0, 0); });
    u['uFarmN'].value = this._farmSt.length;
  }
  private _applyHoles(): void {
    const v = this._u?.['uHoles']?.value as THREE.Vector4[] | undefined;
    if (!v) return;
    v.forEach((q, i) => { const r = this._holes[i]; if (r) q.set(r[0], r[1], r[2], r[3]); else q.set(0, 0, 0, 0); });
  }
  private _pits: Array<[number, number, number, number]> = [];
  private _cut: [number, number, number, number, number, number, number] | null = null;
  /** Round pits cut clean through the ground (centre x, z, outer radius, inner radius; at most four): a dome's crater, or the moat around its buried skirt. */
  setPits(circles: ReadonlyArray<readonly [number, number, number, number]>): void {
    this._pits = circles.slice(0, 4).map(c => [c[0], c[1], c[2], c[3]]);
    this._applyPits();
  }
  private _applyPits(): void {
    const u = this._u;
    if (!u) return;
    (u['uPits'].value as THREE.Vector4[]).forEach((q, i) => { const c = this._pits[i]; if (c) q.set(c[0], c[1], c[2], c[3]); else q.set(0, 0, 0, 0); });
    const c = this._cut, a = u['uCutA'].value as THREE.Vector4, b = u['uCutB'].value as THREE.Vector4;
    if (c) { a.set(c[0], c[1], c[2], c[3]); b.set(c[4], c[5], 1, 0); } else { a.set(0, 0, 0, 1); b.set(0, 0, 0, 0); }
  }
  /** A straight slab of ground cut away (a section): from the centre out toward (ax, az) for `len`, `half` either side; null puts the ground back. */
  setCut(cx: number, cz: number, ax: number, az: number, half: number, len: number): void { this._cut = [cx, cz, ax, az, half, len, 1]; this._applyPits(); }
  clearCut(): void { this._cut = null; this._applyPits(); }
  private _opacity = 1;
  /** See-through ground (1 = solid): the underground view looks down through it. */
  setOpacity(k: number): void {
    this._opacity = k;
    const m = this._mesh?.material as THREE.MeshStandardMaterial | undefined;
    if (!m) return;
    const see = k < 0.999;
    if (m.transparent !== see) { m.transparent = see; m.needsUpdate = true; }
    m.opacity = k;
    m.depthWrite = !see;
    this._mesh!.receiveShadow = !see;
    this._mesh!.castShadow = false;
    this._mesh!.renderOrder = see ? 2 : 0;
  }

  /** Pre-warm: run `fn` (a shader compile) with the ground see-through, so the underground view's terrain program is linked before it is first used; the ground is put back as it was. */
  withSeeThrough(fn: () => void): void {
    if (!this._mesh || this._opacity < 0.999) return;
    try { this.setOpacity(0.3); fn(); } finally { this.setOpacity(1); }
  }

  build(o: TerrainBuildOptions): void {
    this.dispose();
    const look = regionLookFor(o.kind);
    this._look = look;
    this._kind = o.kind;
    this._mead = meadowTones(o.kind);
    this._meadDoy = NaN;
    this._cropDoy = -1;
    const core = typeof o.core === 'number' ? { x: o.core, z: o.core } : o.core;
    const xs = terrainAxis(o.cx, core.x, CORE_CELL[o.quality], GROWTH[o.quality]);
    const zs = terrainAxis(o.cz, core.z, CORE_CELL[o.quality], GROWTH[o.quality]);
    const NX = xs.length, NZ = zs.length;
    const nodeH = new Float32Array(NX * NZ), nodeF = new Float32Array(NX * NZ), nodeD = new Float32Array(NX * NZ);
    for (let j = 0; j < NZ; j++) {
      for (let i = 0; i < NX; i++) {
        const s = o.source.sample(xs[i], zs[j]);
        const k = j * NX + i;
        nodeH[k] = s.h; nodeF[k] = s.forest; nodeD[k] = s.field;
      }
    }
    this._gx = xs; this._gz = zs;
    // the fine core keeps every cell; outside it the grid is tiled in leaves about tau x their distance wide
    const focus = { x0: o.cx - core.x, x1: o.cx + core.x, z0: o.cz - core.z, z1: o.cz + core.z };
    const hOut: { out: Float32Array | null } = { out: null };
    const am = buildAdaptiveMesh(xs, zs, planLeaves(xs, zs, focus, LOD_TAU[o.quality], CORE_CELL[o.quality] * 1.01), nodeH, hOut);
    const nv = am.nodeOf.length;
    // cover shares are 0..1, so one byte each (normalized) is plenty and saves about 1.6 MB of heap over two float arrays
    const pos = new Float32Array(nv * 3), aF = new Uint8Array(nv), aD = new Uint8Array(nv);
    for (let v = 0; v < nv; v++) {
      const k = am.nodeOf[v], i = k % NX, j = (k - i) / NX;
      pos[v * 3] = xs[i]; pos[v * 3 + 1] = hOut.out![v]; pos[v * 3 + 2] = zs[j];
      aF[v] = Math.round(Math.min(1, Math.max(0, nodeF[k])) * 255); aD[v] = Math.round(Math.min(1, Math.max(0, nodeD[k])) * 255);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aForest', new THREE.BufferAttribute(aF, 1, true));
    geo.setAttribute('aField', new THREE.BufferAttribute(aD, 1, true));
    // 16-bit indices when the mesh has under 65,536 vertices (half the bytes, same triangles); the 32-bit copy the adaptive mesh holds is released.
    // The adaptive mesh and the geometry SHARE this array: `refresh` re-chooses the diagonals in it. (gfx144: it was swapped for an empty array here, so after any grading the drawn triangles kept
    // their old diagonals while `surfaceAt` read the new ones, and paths, patches and props draped on the ground sank under it or hung over it in places.)
    if (nv < 65535) am.index = new Uint16Array(am.index);
    geo.setIndex(new THREE.BufferAttribute(am.index, 1));
    // (only what the height function and `refresh` read: the build's own node tables go)
    this._am = { leaf: am.leaf, cellLeaf: am.cellLeaf, snaps: am.snaps, index: am.index };
    geo.computeVertexNormals();
    // 16-bit normals, half the bytes: a step is a 600th of a degree
    const nf = (geo.getAttribute('normal') as THREE.BufferAttribute).array as Float32Array, nq = new Int16Array(nf.length);
    for (let i = 0; i < nf.length; i++) nq[i] = Math.round(nf[i] * 32767);
    geo.setAttribute('normal', new THREE.BufferAttribute(nq, 3, true));
    geo.computeBoundingSphere();
    const { mat, u } = makeTerrainMaterial(look, o.waterY ?? null, o.quality);
    const [fox, foz] = o.fieldOrigin ?? [o.cx, o.cz];
    (u['uFieldOrigin'].value as THREE.Vector2).set(fox, foz);
    if (o.quarters) (u['uQuarters'].value as THREE.Vector4).set(...o.quarters.home, ...o.quarters.pivot);
    this._u = u;
    this._applyHoles();
    this._applyPits();
    this._applyFarmsteads();
    const g = (u['uGrass'].value as THREE.Color).setHex(o.grass ?? look.grass ?? 0x557a3a);
    const gray = (g.r + g.g + g.b) / 3;
    g.lerp(new THREE.Color(gray, gray, gray), 0.18).multiplyScalar(0.8);
    applyEdgeHaze(mat, [o.cx, o.cz], R_MAX * 0.72, R_MAX * 0.995);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'terrain';
    mesh.userData = { type: 'terrain' };
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this._scene.add(mesh);
    this._mesh = mesh;
    this.version++;
    if (this._opacity < 1) this.setOpacity(this._opacity);
    this.update();
  }

  /**
   * Re-sample the mesh inside a world rect (after the ground was graded under
   * a new building): positions, cover attributes, normals and surfaceAt.
   */
  refresh(source: TerrainSource, x0: number, z0: number, x1: number, z1: number): void {
    const mesh = this._mesh, am = this._am;
    if (!mesh || !am) return;
    const geo = mesh.geometry;
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const aF = geo.getAttribute('aForest') as THREE.BufferAttribute;
    const aD = geo.getAttribute('aField') as THREE.BufferAttribute;
    const xs = this._gx, zs = this._gz, NX = xs.length;
    const ys = pos.array as Float32Array, moved = new Uint8Array(pos.count), dirty = new Uint8Array(pos.count);
    const i0 = Math.max(0, xs.findIndex(v => v >= x0) - 1), i1 = xs.findIndex(v => v > x1);
    const j0 = Math.max(0, zs.findIndex(v => v >= z0) - 1), j1 = zs.findIndex(v => v > z1);
    for (let j = j0; j <= (j1 < 0 ? zs.length - 1 : j1); j++) {
      for (let i = i0; i <= (i1 < 0 ? NX - 1 : i1); i++) {
        const v = vertexAt(am, i, j, NX, zs.length);
        if (v < 0) continue;
        const sm = source.sample(xs[i], zs[j]);
        const was = ys[v * 3 + 1];
        pos.setY(v, sm.h);
        if (ys[v * 3 + 1] !== was) moved[v] = 1;
        aF.setX(v, sm.forest); aD.setX(v, sm.field);
      }
    }
    // snapped T-junction vertices follow the (possibly changed) corners of the edge they sit on
    const hv = new Float32Array(pos.count);
    for (let v = 0; v < hv.length; v++) hv[v] = ys[v * 3 + 1];
    applySnaps(hv, am.snaps);
    for (let k = 0; k < am.snaps.v.length; k++) { const v = am.snaps.v[k]; if (ys[v * 3 + 1] !== hv[v]) { ys[v * 3 + 1] = hv[v]; moved[v] = 1; } }
    // the diagonals follow the corner heights: choose them again where the grading changed them, so the drawn triangles are the ones surfaceAt reads
    if (retriangulate(am, hv, i0, i1 < 0 ? NX - 1 : i1, j0, j1 < 0 ? zs.length - 1 : j1, NX, dirty)) { const ix = geo.getIndex(); if (ix) ix.needsUpdate = true; }
    pos.needsUpdate = aF.needsUpdate = aD.needsUpdate = true;
    // (only the normals the change can reach: the whole mesh's took longer than the grading itself)
    const nor = geo.getAttribute('normal') as THREE.BufferAttribute;
    const nf = new Float32Array(nor.array.length), nq = nor.array as Int16Array;
    refreshNormals(geo.getIndex()!.array, ys, nf, moved, dirty);
    for (let v = 0; v < dirty.length; v++) if (dirty[v]) for (let q = v * 3; q < v * 3 + 3; q++) nq[q] = Math.round(nf[q] * 32767);
    nor.needsUpdate = true;
    this.version++;
  }

  /** The ground's live grass colors (the ground cover tints from these same objects) and its dry share. */
  groundColors(): { grass: THREE.Color; dryGrass: THREE.Color; dry: number; dull: number; flush: THREE.Vector4; straw: THREE.Vector4 } | null {
    if (!this._u || !this._look) return null;
    return { grass: this._u['uGrass'].value as THREE.Color, dryGrass: this._u['uDryGrass'].value as THREE.Color, dry: this._look.dry, dull: this._look.floor?.meadow ?? 0, flush: this._u['uMeadG'].value as THREE.Vector4, straw: this._u['uMeadS'].value as THREE.Vector4 };
  }

  /**
   * Forest and farmland shares (0..1) of the drawn ground at (x, z): the nearest corner of the leaf that covers it.
   * (ground190: the vertices are in leaf order since the adaptive mesh, and this read them by grid-node number, so it gave some other place's share.)
   */
  coverAt(x: number, z: number): { forest: number; field: number } {
    const mesh = this._mesh, am = this._am, xs = this._gx, zs = this._gz;
    if (!mesh || !am || xs.length < 2) return { forest: 0, field: 0 };
    const cell = (a: number[], v: number): number => {
      let lo = 0, hi = a.length - 2;
      while (lo < hi) { const m = (lo + hi + 1) >> 1; if (a[m] <= v) lo = m; else hi = m - 1; }
      return lo;
    };
    const k = am.cellLeaf[cell(zs, z) * (xs.length - 1) + cell(xs, x)], q = k * 4, lf = am.leaf;
    const right = x - xs[lf[q]] > xs[lf[q + 1]] - x, low = z - zs[lf[q + 2]] > zs[lf[q + 3]] - z;
    const v = leafCorners(am.index, k, LEAF)[(low ? 2 : 0) + (right ? 1 : 0)];
    return { forest: (mesh.geometry.getAttribute('aForest') as THREE.BufferAttribute).getX(v), field: (mesh.geometry.getAttribute('aField') as THREE.BufferAttribute).getX(v) };
  }

  /**
   * Height of the drawn surface at (x, z): the same two triangles per cell
   * the mesh uses, so anything draped on it sits exactly on the ground.
   */
  surfaceAt(x: number, z: number): number {
    const xs = this._gx, zs = this._gz, am = this._am, mesh = this._mesh;
    if (!am || !mesh || xs.length < 2) return 0;
    const p = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const ys = p.array as Float32Array;
    return leafSurface(xs, zs, am, x, z, v => ys[v * 3 + 1]);
  }

  /**
   * Seasons (seasonState, eased per frame): the snow line drops toward the
   * winter line as it gets cold, open ground takes the season's snow cover
   * where the region gets lying snow, and crops follow the crop calendar.
   */
  update(): void {
    const u = this._u, look = this._look;
    if (!u || !look) return;
    const p = seasonState.params;
    const hi = Math.min(look.snowLine, 2000);
    const lo = Math.min(look.snowLineWinter, 2000);
    u['uSnowLine'].value = hi + (lo - hi) * p.cold;
    // (crownfix80: a thin pack is a patchwork where the dormant olive ground showed through and read cream; the cover curve lifts the low end: 0.3 -> 0.55, 0.4 -> 0.71, 0.88 -> 0.9, capped at 0.9 as before)
    u['uSnowCover'].value = look.snowLineWinter < 60 ? Math.min(0.9, 1 - Math.pow(1 - p.snow, 2.4)) : 0;
    // the meadow's own tones (the other season parameters are already eased; the calendar day behind the flush is eased here so an override never snaps)
    const jump = seasonState.doy - this._meadDoy;
    this._meadDoy = Number.isFinite(this._meadDoy) && Math.abs(jump) < 200 ? this._meadDoy + jump * 0.15 : seasonState.doy;
    const mt = this._mead, ms = meadowShares(mt, p, seasonState.climate, this._meadDoy);
    (u['uMeadG'].value as THREE.Vector4).set(...mt.flush, ms.flush);
    (u['uMeadS'].value as THREE.Vector4).set(...mt.straw, ms.straw);
    const doy = Math.round(seasonState.doy);
    const cc = u['uCropC'].value as THREE.Vector3[], ct = u['uCropT'].value as number[];
    if (doy !== this._cropDoy || this._cropEase > 0) {
      const snap = this._cropDoy < 0;
      if (doy !== this._cropDoy) this._cropEase = 40;
      this._cropDoy = doy;
      this._cropEase--;
      const slots = cropSlotsFor(this._kind, doy);
      const k = snap ? 1 : 0.12;
      for (let i = 0; i < CROP_SLOTS; i++) {
        const [r, g, b] = slots.colors[i];
        cc[i].x += (r - cc[i].x) * k; cc[i].y += (g - cc[i].y) * k; cc[i].z += (b - cc[i].z) * k;
        ct[i] = slots.cum[i];
        (u['uCropK'].value as number[])[i] = cropTexture(slots.crops[i]);
      }
    }
  }

  dispose(): void {
    if (this._mesh) {
      this._scene.remove(this._mesh);
      this._mesh.geometry.dispose();
      (this._mesh.material as THREE.Material).dispose();
      this._mesh = null;
    }
    this._u = null;
    this._am = null;
  }
}
