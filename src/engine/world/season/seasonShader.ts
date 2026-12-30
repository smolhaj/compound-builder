/**
 * seasonShader — GPU side of the visual seasons (seasonState.ts).
 *
 * ONE set of shared uniform objects (plain {x,y,z,w} objects, so three's
 * cloneUniforms keeps the reference — every material sees the same live
 * values; one write per frame updates the whole world):
 *
 *   uSeaA = (fall, bare, fresh, bloom)      foliage
 *   uSeaB = (snow, dormant, dry, litter)    ground
 *   uSeaC = (ice, blaze, wet, cold)         water / region intensity
 *   uSeaP = cumulative fall palette shares (scarlet, +orange, +gold, 1)
 *   uSeaD = (broadleaf evergreen share, frost, mud, winter rime)   region (live oak / magnolia);
 *           morning frost and mud season (writeSeasonExtras; the game's own calendar)
 *
 * Hooks (no geometry is rebuilt for a season):
 *   • Global surface patch for EVERY MeshStandardMaterial (`season_surface`
 *     chunk, run just before the weather patch in lights_physical_fragment):
 *       – lawns (green-dominant, upward-facing, porous): spring flush, dry tan
 *         late-summer grass, browned dormant winter grass;
 *       – leaf litter on lawns, curbs (SEA_CURB) and road gutters
 *         (SEA_PLOWED_UV: v runs across the carriageway);
 *       – snow multiplier `seaSnowK` read by the weather snow patch:
 *         plowed roads / paths (SEA_PLOWED) stay dark, banks at the edges,
 *         bare deciduous crowns (SEA_DECID) hold little;
 *       – frozen ponds (SEA_FREEZE materials).
 *   • Vegetation vertex code (treeGeometry.createVegetationMaterial and the
 *     regional far trees): per-tree fall color / timing from an instance
 *     position hash, spring flush and blossom, leaf drop to a twig haze.
 *   • Custom water shaders call `seasonIceGlsl()` at their output.
 */
import * as THREE from 'three';
import type { SeasonClimate, SeasonParams } from './seasonState';
import { DOME_DECL, DOME_UNIFORMS } from './domeMask';
import { FIRE_DECL, FIRE_UNIFORMS } from './fireMask';

type V4 = { x: number; y: number; z: number; w: number };
const A: V4 = { x: 0, y: 0, z: 0, w: 0 };
const B: V4 = { x: 0, y: 0, z: 0, w: 0 };
const C: V4 = { x: 0, y: 1, z: 0, w: 0 };
const P: V4 = { x: 0.25, y: 0.5, z: 0.75, w: 1 };
const D: V4 = { x: 0, y: 0, z: 0, w: 0 };
/** uSeaX = (water lock, 0, 0, 0): the ice age's grip on water (1 = every pond and creek frozen solid and still, whitened). */
const X: V4 = { x: 0, y: 0, z: 0, w: 0 };
/** The ruined world's dead foliage (rgb, amount) and dead ground (rgb, amount); both are masked off inside every dome (domeMask.ts). */
const RT: V4 = { x: 0, y: 0, z: 0, w: 0 };
const RG: V4 = { x: 0, y: 0, z: 0, w: 0 };

/** Shared uniform objects (assign into shader.uniforms). */
export const SEASON_UNIFORMS = {
  uSeaA: { value: A },
  uSeaB: { value: B },
  uSeaC: { value: C },
  uSeaP: { value: P },
  uSeaD: { value: D },
  uSeaX: { value: X },
  uRuinT: { value: RT },
  uRuinG: { value: RG },
  // the climate-controlled dome interiors (domeMask.ts): a typed array and a plain object, shared by reference like the vec4s above
  ...DOME_UNIFORMS,
  // a wildfire's line over the ground (fireMask.ts)
  ...FIRE_UNIFORMS,
} as const;

/** Write the eased season into the shared uniforms. */
export function writeSeasonUniforms(p: SeasonParams, c: SeasonClimate): void {
  A.x = p.fall; A.y = p.bare; A.z = p.fresh; A.w = p.bloom;
  B.x = p.snow; B.y = p.dormant; B.z = p.dry; B.w = p.litter;
  C.x = p.ice; C.y = c.blaze; C.z = p.wet; C.w = p.cold;
  const [r, o, y, b] = c.palette;
  const s = r + o + y + b || 1;
  P.x = r / s; P.y = (r + o) / s; P.z = (r + o + y) / s; P.w = 1;
  D.x = c.broadEvergreen;
  // winter rime (seasonState): frosted ground in a region with little lying snow, Dec–Feb
  D.w = Math.min(1, p.rime);
}

/**
 * Morning frost (white rime on grass and roofs, 0–1) and mud season (thawed
 * ground gone to mud on SEA_MUD materials, with water standing in the ruts of
 * SEA_MUD_UV drives, 0–1). Set by the game from its own calendar / clock;
 * writeSeasonUniforms leaves them alone.
 */
export function writeSeasonExtras(frost: number, mud: number): void {
  D.y = Math.max(0, Math.min(1, frost));
  D.z = Math.max(0, Math.min(1, mud));
}

/**
 * The ruined world outside the domes (game/fx/ruinedWorld.ts): the colour the trees' foliage dies to (`tree`, rgb 0..1 linear + amount), the colour the open
 * ground dies to (`ground`), and how much of the mountains' snow cap melts or ashes over (`snowKill`, 0..1). All zero = a living world.
 */
export function writeRuinUniforms(tree: readonly number[], ground: readonly number[], snowKill: number): void {
  const c = (x: number | undefined) => (Number.isFinite(x) ? Math.max(0, Math.min(1, x as number)) : 0);
  RT.x = c(tree[0]); RT.y = c(tree[1]); RT.z = c(tree[2]); RT.w = c(tree[3]);
  RG.x = c(ground[0]); RG.y = c(ground[1]); RG.z = c(ground[2]); RG.w = c(ground[3]);
  X.y = c(snowKill);
}

/** The ice age's grip on water (0-1): the open lead of a fast creek closes and the ice goes white-blue. One value write. */
export function writeWaterLock(lock: number): void {
  X.x = Math.max(0, Math.min(1, Number.isFinite(lock) ? lock : 0));
}

/** Current uniform values (tests / QA). */
export function getSeasonUniformValues(): { a: Readonly<V4>; b: Readonly<V4>; c: Readonly<V4>; p: Readonly<V4>; d: Readonly<V4> } {
  return { a: A, b: B, c: C, p: P, d: D };
}

// ── Shared GLSL ───────────────────────────────────────────────────────────────

const SEA_DECL = /* glsl */`
uniform vec4 uSeaA;
uniform vec4 uSeaB;
uniform vec4 uSeaC;
uniform vec4 uSeaP;
uniform vec4 uSeaD;
uniform vec4 uSeaX;
uniform vec4 uRuinT;
uniform vec4 uRuinG;
${DOME_DECL}
${FIRE_DECL}
#ifdef SEA_LAWN
uniform sampler2D uSeaLawn;
#endif
`;

/**
 * Per-tree foliage (vertex stage). `h` = four stable per-tree randoms.
 * Linear-space colors; `base` is the tree's summer canopy color.
 */
const SEA_LEAF_FUNCS = /* glsl */`
/** 0-1: how much of the season the dome this tree stands in keeps off (SEA_VEG_TREE sets it from the tree's position; 0 = the open air). */
float seaDomeKv = 0.0;
/** 0-1: a wildfire has been over this tree's ground (SEA_VEG_TREE sets it; 1 = no line is drawn, the ruin is everywhere). */
float seaBurnKv = 1.0;
/** 1: this kind may blossom in spring; 0: it never does (poplars). */
float seaBloomK = 1.0;
vec4 seaTreeHash(vec2 p) {
  return fract(sin(vec4(dot(p, vec2(12.9898, 78.233)), dot(p, vec2(39.346, 11.135)),
                        dot(p, vec2(73.156, 52.235)), dot(p, vec2(26.651, 91.317)))) * 43758.5453);
}
/** 1 for a broadleaf evergreen (live oak, southern magnolia): the region's share (uSeaD.x) of the trees. */
float seaEverFor(vec4 h) { return step(fract(h.y * 5.31 + h.z * 2.17), uSeaD.x); }
/** Per-tree leaf drop (early droppers lead, stragglers hold on; evergreens keep their leaves). */
float seaBareFor(vec4 h) { return clamp((uSeaA * (1.0 - seaDomeKv)).y * 1.35 - h.w * 0.35, 0.0, 1.0) * (1.0 - seaEverFor(h)); }
/** The ruined world's dead foliage: the tree's own lightness, in the dead colour (ash grey, char, frost white, dust), outside the domes only. */
vec3 seaRuinLeaf(vec3 c, vec4 h) {
  float a = uRuinT.w * ( 1.0 - seaDomeKv ) * seaBurnKv;
  if ( a < 0.002 ) return c;
  float k = clamp( dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) / 0.11, 0.55, 1.3 );
  return mix( c, uRuinT.xyz * k * ( 0.7 + 0.6 * h.y ), a );
}
/**
 * A crown's color. "pure" 1: the leaves alone (the near leaf cards and shell, which draw their own bare twigs between the leaves);
 * 0: the crown's average (the mid and far shells: as the leaves thin the twigs show through).
 */
vec3 seaLeafPart(vec3 base, vec4 h, float pure) {
  float lum = dot(base, vec3(0.2126, 0.7152, 0.0722));
  float k = clamp(lum / 0.11, 0.65, 1.4);
  vec3 c = base;
  // Spring flush: new leaves are a light yellow-green
  c = mix(c, vec3(0.16, 0.29, 0.055) * k, (uSeaA * (1.0 - seaDomeKv)).z * 0.55);
  // Blossom on the flowering trees (cherry / crabapple pink, pear / dogwood white)
  float bl = (uSeaA * (1.0 - seaDomeKv)).w * step(h.x, 0.17) * seaBloomK;
  // seasons46: the white crowns read as snow (flat, near-white): both kinds are now a pink to blush-cream with a per-tree depth (darker, warmer
  // pink in the crown), and a share of the leaf green shows through, so a crown is blossom, not a cut-out of snow
  vec3 blC = h.y < 0.55 ? vec3(0.62, 0.30, 0.40) : vec3(0.66, 0.46, 0.46);
  blC *= 0.82 + 0.3 * h.z;
  c = mix(c, blC * (0.6 + 0.4 * k), bl * 0.86);
  // Fall: each tree turns on its own schedule, to its own color; the region
  // caps how far it goes (blaze: New England 1 … SoCal 0.15)
  float ever = seaEverFor(h);
  float t = smoothstep(h.z * 0.72, h.z * 0.72 + 0.45, (uSeaA * (1.0 - seaDomeKv)).x) * uSeaC.y * (1.0 - ever);
  // Evergreen broadleaves stay green through winter: a little duller, darker-olive
  c = mix(c, c * vec3(0.94, 0.92, 0.82), ever * (uSeaC.w * (1.0 - seaDomeKv)) * 0.6);
  float u = fract(h.x * 7.31 + h.y * 3.7);
  vec3 fc = u < uSeaP.x ? vec3(0.46, 0.04, 0.014)
          : u < uSeaP.y ? vec3(0.60, 0.15, 0.012)
          : u < uSeaP.z ? vec3(0.62, 0.38, 0.02)
          : vec3(0.25, 0.10, 0.03);
  fc *= (0.72 + 0.42 * h.y) * k * 0.78;
  c = mix(c, fc, t);
  // Senescence: the last leaves brown, then only the twig haze is left. Not in spring: the few leaves out are new ones, light green
  float b = seaBareFor(h);
  float spring = smoothstep(0.02, 0.2, (uSeaA * (1.0 - seaDomeKv)).z);
  c = mix(c, vec3(0.15, 0.08, 0.03) * k, smoothstep(0.1, 0.6, b) * 0.55 * (1.0 - spring));
  // (a bare crown is gray-brown twigs against the snow and sky, lit through its gaps: the old near-black read as a charred stand)
  vec3 twig = vec3(0.185, 0.145, 0.112) * (0.8 + 0.4 * h.y);
  c = mix(c, twig, smoothstep(mix(0.2, 0.05, spring), 0.95, b) * (1.0 - pure));
  return seaRuinLeaf(c, h);
}
vec3 seaLeaf(vec3 base, vec4 h) { return seaLeafPart(base, h, 0.0); }
`;

/** Vertex declarations for the vegetation material (fragment gets the global ones). */
export const SEA_VEG_VERT_PARS = SEA_DECL + SEA_LEAF_FUNCS + /* glsl */`
varying float vSeaBare;
`;
export const SEA_VEG_FRAG_PARS = /* glsl */`
varying float vSeaBare;
`;

/**
 * Vertex snippet: per-tree hash + bare amount (`seaH`, `seaBare`, vSeaBare).
 * Place before any use; deciduous materials only (SEA_DECID).
 */
export const SEA_VEG_TREE = /* glsl */`
  vec4 seaH = vec4(0.5);
  #ifdef USE_INSTANCING
    seaH = seaTreeHash(instanceMatrix[3].xz);
    if ( uSeaDomeI.x > 0.5 ) seaDomeKv = seaDomeK( instanceMatrix[3].xyz );
    seaBurnKv = seaBurntLeafK( instanceMatrix[3].xyz );
  #endif
  float seaBare = 0.0;
  #ifdef SEA_DECID
    seaBare = seaBareFor(seaH);
  #else
    seaBare = 1.0 * uRuinT.w * ( 1.0 - seaDomeKv ) * smoothstep( 0.35, 0.6, seaBurnKv );   // (the ruined world: dead conifers lose most of their needles)
  #endif
  vSeaBare = seaBare;
`;

// ── Global surface patch ──────────────────────────────────────────────────────

const SURFACE_PARS = /* glsl */`
#ifdef STANDARD
${SEA_DECL}
float seaHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float seaNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(seaHash(i), seaHash(i + vec2(1.0, 0.0)), u.x),
             mix(seaHash(i + vec2(0.0, 1.0)), seaHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
#ifdef SEA_LAWN
/** Screen-space bump of a height field (the dome lawn's blade height): the view-space normal tilted by the height's screen derivatives. */
vec3 seaLawnBump(vec3 pos, vec3 n, float hgt, float k) {
  vec3 sx = dFdx(pos), sy = dFdy(pos);
  vec3 r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1);
  if (abs(det) < 1e-12) return n;
  vec3 g = sign(det) * (dFdx(hgt) * r1 + dFdy(hgt) * r2) * k;
  return normalize(abs(det) * n - g);
}
#endif
/** Snow multiplier from earlier stages (regional terrain: forest canopy holds less). */
float seaSnowMul = 1.0;
/** How much of its brightness a dormant lawn keeps (the regional terrain lowers it under the far canopy: straw under bare woods read as pale cream patches). */
float seaDorK = 1.0;
/** Fallen-leaf color at a world xz (fine speckle, averaged out with distance). */
vec3 seaLitterColor(vec2 xz, float fw) {
  vec2 cell = floor(xz * 26.0);
  float h = seaHash(cell);
  vec3 c = h < uSeaP.x ? vec3(0.30, 0.03, 0.015)
         : h < uSeaP.y ? vec3(0.42, 0.12, 0.012)
         : h < uSeaP.z ? vec3(0.44, 0.27, 0.02)
         : vec3(0.17, 0.08, 0.025);
  c = mix(c, vec3(0.13, 0.07, 0.025), smoothstep(0.55, 1.0, uSeaA.y) * 0.5 * seaHash(cell + 7.1)); // older leaves brown
  vec3 avg = vec3(0.30, 0.13, 0.025);
  return mix(c * (0.75 + 0.5 * seaHash(cell + 3.3)), avg, smoothstep(0.25, 0.9, fw * 26.0));
}
/** Far forest canopy on the regional terrain: deciduous share turns, then goes gray-brown. */
vec3 seaFarCanopy(vec3 col, float decid, vec2 xz) {
  decid *= 1.0 - uSeaD.x;   // live oak / magnolia stands stay green
  if (decid < 0.002) return col;
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  // Crown-sized speckle (≈ 3–5 units) so stands read as many trees, not bands
  float h = fract(seaNoise(xz * 0.07) * 3.1 + seaNoise(xz * 0.31 + 9.0) * 0.9);
  float h2 = seaNoise(xz * 0.21 + 3.7);
  float h3 = seaNoise(xz * 0.55 + 1.3);
  vec3 fc = h < uSeaP.x ? vec3(0.36, 0.06, 0.02) : h < uSeaP.y ? vec3(0.50, 0.17, 0.02) : h < uSeaP.z ? vec3(0.50, 0.32, 0.03) : vec3(0.24, 0.12, 0.04);
  fc = mix(vec3(dot(fc, vec3(0.3, 0.59, 0.11))), fc, 0.8) * (0.55 + 0.45 * h2);
  float t = smoothstep(h2 * 0.5, h2 * 0.5 + 0.5, uSeaA.x) * uSeaC.y * (0.7 + 0.3 * h3);
  vec3 c = mix(col, fc * clamp(lum / 0.06, 0.4, 1.3), t * decid);
  c = mix(c, vec3(0.125, 0.10, 0.083) * (0.8 + 0.4 * h2), smoothstep(0.3, 0.95, uSeaA.y) * decid);
  c = mix(c, c * vec3(0.95, 1.12, 0.7), uSeaA.z * decid * 0.5);
  return c;
}
#endif
`;

const SURFACE = /* glsl */`
float seaSnowK = 1.0;
/** 0-1: how much of the world's season the dome this fragment is inside keeps off (domeMask.ts); the weather patch reads it too. */
float seaDomeM = 0.0;
vec3 seaSnowTint = vec3( 1.0 );
#ifdef STANDARD
  seaSnowK = seaSnowMul;
  if ( uSeaDomeI.x > 0.5 ) seaDomeM = seaDomeK( cameraPosition + ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz );
#ifdef SEA_CURB
  seaSnowTint = vec3( 0.78, 0.76, 0.72 ); // grit + spray along the curb
#endif
#ifdef SEA_DECID
  seaSnowK = 0.42;
#endif
#ifdef SEA_PLOWED
  seaSnowK = 0.12;
#endif
#if defined( SEA_PLOWED_UV ) && defined( USE_MAP )
  {
    // Plowed carriageway: dark tire tracks in each lane, packed snow
    // between and along the crown, dirty gray banks at the curbs
    float seV = vMapUv.y;
    float seTr = 0.0;
    for ( int i = 0; i < 4; i++ ) {
      float c = i == 0 ? 0.17 : i == 1 ? 0.33 : i == 2 ? 0.67 : 0.83;
      seTr = max( seTr, smoothstep( 0.055, 0.02, abs( seV - c ) ) );
    }
    float seEdgeB = smoothstep( 0.14, 0.03, min( seV, 1.0 - seV ) );
    seaSnowK = mix( mix( 0.5, 0.04, seTr ), 1.25, seEdgeB );
    seaSnowTint = mix( vec3( 0.80, 0.79, 0.76 ), vec3( 0.62, 0.58, 0.52 ), seEdgeB );
  }
#endif
#ifndef SEA_VEG
if ( uSeaB.x + uSeaB.y + uSeaB.z + uSeaB.w + uSeaA.z + uSeaC.x + uSeaD.y + uSeaD.z + uSeaD.w + uSeaDomeI.y + uRuinG.w > 0.003 ) {
  vec3 seN = normalize( ( vec4( normal, 0.0 ) * viewMatrix ).xyz );
  vec3 seP = cameraPosition + ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz;
  float seUp = smoothstep( 0.6, 0.9, seN.y );
  float seFw = length( fwidth( seP.xz ) );
  vec3 seC = diffuseColor.rgb;
  float seLum = dot( seC, vec3( 0.2126, 0.7152, 0.0722 ) );
  // the dome's own season inside a protected footprint (domeMask.ts): no snow, ice, frost, mud, rime, fall color or scorch; the lawn dormant by its own band
  vec4 seLA = uSeaA * ( 1.0 - seaDomeM );
  vec4 seLB = vec4( uSeaB.x * ( 1.0 - seaDomeM ), mix( uSeaB.y, uSeaDomeI.y, seaDomeM ), uSeaB.z * ( 1.0 - seaDomeM ), uSeaB.w * ( 1.0 - seaDomeM ) );
  vec4 seLC = vec4( uSeaC.x * ( 1.0 - seaDomeM ), uSeaC.y, uSeaC.z * ( 1.0 - seaDomeM ), uSeaC.w * ( 1.0 - seaDomeM ) );
  vec4 seLD = vec4( uSeaD.x, uSeaD.yzw * ( 1.0 - seaDomeM ) );
  float seN1 = seaNoise( seP.xz * 0.17 ) * 0.62 + seaNoise( seP.xz * 1.1 + 5.3 ) * 0.38;
#ifdef SEA_FREEZE
  // Frozen pond: matte gray-white ice with darker clear patches + cracks
  if ( seLC.x > 0.002 ) {
    float seCr = smoothstep( 0.035, 0.0, abs( seaNoise( seP.xz * 2.3 ) - 0.5 ) );
    vec3 seIce = mix( vec3( 0.36, 0.42, 0.47 ), vec3( 0.58, 0.62, 0.66 ), smoothstep( 0.3, 0.75, seN1 ) ) * ( 1.0 - 0.25 * seCr );
    diffuseColor.rgb = mix( diffuseColor.rgb, seIce, seLC.x );
    roughnessFactor = mix( roughnessFactor, 0.42, seLC.x );
    metalnessFactor *= 1.0 - seLC.x;
  }
#else
  float seGreen = smoothstep( 0.004, 0.025, seC.g - max( seC.r, seC.b ) ) * seUp * smoothstep( 0.18, 0.38, roughnessFactor );
  if ( seGreen > 0.001 ) {
    float seK = clamp( seLum / 0.09, 0.6, 1.1 );   // (1.5 let a bright green cure to cream under ACES: the cured sward keeps its own value)
    vec3 seT = seC;
    // Spring flush: lawns green up bright
    seT = mix( seT, seT * vec3( 0.92, 1.16, 0.6 ), seLA.z * 0.6 );
    // Late-summer dry grass: patchy tan, the patches spreading as it dries
    // (r16: watered lawns — SEA_IRRIGATED, the SoCal yards — stay green)
#ifndef SEA_IRRIGATED
    float seDry = seLB.z * smoothstep( 0.25, 0.65, seN1 + seLB.z * 0.35 );
    seT = mix( seT, vec3( 0.24, 0.185, 0.085 ) * seK * ( 0.85 + 0.3 * seN1 ), seDry * 0.85 );
#endif
    // Dormant winter lawns: an even olive-straw, greener in places. (A hard
    // threshold on the large-scale noise read as dark brown camo blotches
    // ~40 m across from the overview.)
    float seDor = seLB.y * ( 0.5 + 0.3 * smoothstep( 0.15, 0.85, seN1 ) );
    seT = mix( seT, vec3( 0.22, 0.19, 0.115 ) * seK * ( 0.93 + 0.14 * seN1 ) * seaDorK, seDor );
    diffuseColor.rgb = mix( diffuseColor.rgb, seT, seGreen );
    // a maintained lawn under a climate-held dome: a richer, brighter green (the ice-age light outside the shell is dim and blue, and read as dark slate)
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.12, 0.30, 0.05 ) * ( 0.85 + 0.3 * seN1 ) * ( 1.0 - 0.6 * seLB.y ), seGreen * seaDomeM * 0.9 );
#if defined( SEA_MUD ) && !defined( SEA_MUD_UV )
    // (the regional ground itself, whatever its season-time albedo: a maintained lawn inside the dome)
    // blade-scale grain and patches of a worn, sun-bleached sward, faded with distance so it never shimmers from the air
    float seBF = 1.0 - smoothstep( 5.0, 28.0, length( vViewPosition ) );
    float seBlade = 1.0 + seBF * ( ( seaNoise( seP.xz * 15.0 ) - 0.5 ) * 0.55 + ( seaNoise( seP.xz * 53.0 + 2.1 ) - 0.5 ) * 0.4 );
    float sePatch = smoothstep( 0.55, 0.85, seaNoise( seP.xz * 0.9 + 11.7 ) );
#ifdef SEA_LAWN
    // the textured dome lawn (materials/lawnTexture): two rotated samples of the shared grass sheet, patchy mowed and unmowed areas, faint mowing stripes, dry patches,
    // a blade bump on the normal and a roughness that follows the blade height (near the camera only; the mips carry it further out)
    vec2 seQ = seP.xz;
    vec4 seT1 = texture2D( uSeaLawn, seQ * 0.42 ), seT2 = texture2D( uSeaLawn, vec2( seQ.x * 0.8 - seQ.y * 0.6, seQ.x * 0.6 + seQ.y * 0.8 ) * 0.131 + 0.37 );
    // a finer third layer (a different scale, rotated again, fading out by 14 units) so close up the grass is blades, not texels: it adds fine detail and blends the coarse layer's steps away
    vec4 seT3 = texture2D( uSeaLawn, vec2( seQ.x * 0.6 + seQ.y * 0.8, - seQ.x * 0.8 + seQ.y * 0.6 ) * 1.9 + 0.21 );
    float seFine = 1.0 - smoothstep( 2.0, 14.0, length( vViewPosition ) );
    vec3 seLawn = mix( seT1.rgb, seT2.rgb, 0.42 );
    seLawn = mix( seLawn, seLawn * ( seT3.rgb / max( vec3( 0.04 ), vec3( 0.09, 0.16, 0.045 ) ) ) * 0.7 + seLawn * 0.3, 0.55 * seFine );
    // right at the camera the sheet's texels would show as blocks: a finer, unaligned grain breaks the grid up (fades out by 6 units), and the green is pulled toward the arcology's olive
    seLawn *= 1.0 + 0.16 * seFine * ( 1.0 - smoothstep( 2.0, 6.0, length( vViewPosition ) ) ) * ( seaNoise( seP.xz * 173.0 + 5.3 ) - 0.5 ) * ( 1.0 - smoothstep( 0.12, 0.4, seFw * 173.0 ) ) + 0.06 * seFine * ( seaNoise( seP.xz * 61.0 + 1.7 ) - 0.5 ) * ( 1.0 - smoothstep( 0.2, 0.6, seFw * 61.0 ) );   // (each octave fades once its cell is under ~3 pixels, so it never aliases into texel noise)
    seLawn = mix( seLawn, vec3( dot( seLawn, vec3( 0.3, 0.55, 0.15 ) ) ) * vec3( 1.06, 1.0, 0.8 ), 0.26 + 0.2 * uRuinG.w ) * 0.94;   // (under a ruined sky the sunlit green reads lime beside the grey: a little more olive and less lift then)
    float seMow = smoothstep( 0.4, 0.62, seaNoise( seP.xz * 0.23 + 3.1 ) );
    seLawn *= mix( vec3( 0.84, 0.92, 0.8 ), vec3( 1.08, 1.06, 0.96 ), seMow );
    seLawn *= 1.0 + 0.05 * seMow * ( sin( dot( seP.xz, vec2( 0.8, 0.6 ) ) * 5.2 ) );
    float seDryP = smoothstep( 0.66, 0.8, seaNoise( seP.xz * 0.19 + 9.7 ) * 0.7 + seaNoise( seP.xz * 0.8 + 1.3 ) * 0.3 );
    seLawn = mix( seLawn, vec3( 0.24, 0.17, 0.07 ) * ( 0.8 + 0.4 * seT1.a ), seDryP * 0.4 );
    seLawn = mix( seLawn, vec3( 0.19, 0.17, 0.09 ) * ( 0.9 + 0.2 * seN1 ), seLB.y * 0.55 );   // dormant band: straw
    float seHL = mix( mix( seT1.a, seT2.a, 0.42 ), seT3.a, 0.45 * seFine );
    float seBumpK = 1.0 - smoothstep( 3.0, 20.0, length( vViewPosition ) );
    seBumpK *= 0.0;   // (off: the bump from a bilinear texture's screen derivatives is constant per texel, so it read as speckle at every distance and left a hard edge where it faded; the albedo and roughness carry the blades)
    //   // (screen derivatives of a magnified bilinear texture are constant per texel: the bump read as blocky texel noise within about 4 units, so it only applies once a pixel covers a texel or more)
    if ( seBumpK > 0.01 && seUp * seaDomeM > 0.5 ) normal = seaLawnBump( - vViewPosition, normal, seHL, 0.9 * seBumpK );
    roughnessFactor = mix( roughnessFactor, 0.97 - 0.2 * seHL + 0.08 * seDryP, seUp * seaDomeM );
    diffuseColor.rgb = mix( diffuseColor.rgb, seLawn * ( 1.14 - 0.14 * uRuinG.w + 0.24 * seN1 ), seUp * seaDomeM * 0.97 );
    totalEmissiveRadiance += vec3( 0.006, 0.018, 0.004 ) * ( 1.0 + 1.2 * uRuinG.w ) * ( 0.8 + 0.4 * seN1 ) * ( 1.0 - 0.6 * seLB.y ) * seUp * seaDomeM * uSeaDomeI.w;
#else
    vec3 seLawn = mix( vec3( 0.05, 0.27, 0.02 ), vec3( 0.17, 0.30, 0.06 ), sePatch * 0.7 );
    diffuseColor.rgb = mix( diffuseColor.rgb, seLawn * ( 0.85 + 0.3 * seN1 ) * seBlade * ( 1.0 - 0.6 * seLB.y ), seUp * seaDomeM * 0.95 );
    totalEmissiveRadiance += vec3( 0.008, 0.05, 0.004 ) * ( 0.8 + 0.4 * seN1 ) * ( 1.0 - 0.6 * seLB.y ) * seUp * seaDomeM * uSeaDomeI.w;
#endif   // (by daylight, so a night interior is dark; keeps the grass green under the cold grade)
#endif
  }
  // the ruined world: living green ground (lawns, yards, fields outside the domes) dies to the world's dead colour (ash, char, frost, dust)
  if ( uRuinG.w > 0.002 ) {
    float seRk = clamp( uRuinG.w * 1.06, 0.0, 1.0 ) * ( 1.0 - seaDomeM ) * seaBurntK( seP );   // (all open ground, green or bare, goes to the dead colour: the old green-only mask left the bare-ground cells standing out as brick-red blocks from the air)
#ifndef SEA_MUD
    // (that is the ground's color, not the color of what stands on it: with no mask every tent, shed, wall and woodpile was painted the same charcoal and stood as a black cut-out.
    // Things keep their own paint under a film of the fall: thick on flat tops, a trace on walls. Green flat things that are not the terrain, a turf roof or a plot, still die)
    seRk *= max( seGreen, 0.1 + 0.32 * seUp );
#endif
    vec3 seRg = uRuinG.xyz * ( 0.8 + 0.4 * seN1 );
#if defined( SEA_MUD ) && !defined( SEA_MUD_UV )
    // burnt or ash-covered earth close up (it was one smooth brown): black burned patches, gray ash lying in the hollows between them, and char grit. Each scale fades out once its cell is under about three pixels; pale ground (frost) keeps its own look
    float seRd = ( 1.0 - smoothstep( 0.2, 0.45, uRuinG.y ) ) * seUp;
    if ( seRd > 0.01 ) {
      float seF0 = 1.0 - smoothstep( 0.1, 0.35, seFw * 0.9 ), seF1 = 1.0 - smoothstep( 0.12, 0.4, seFw * 5.1 ), seF2 = 1.0 - smoothstep( 0.12, 0.4, seFw * 19.0 ), seF3 = 1.0 - smoothstep( 0.12, 0.4, seFw * 58.0 );
      float seR1 = seaNoise( seP.xz * 0.62 + 3.3 ) * 0.62 + mix( 0.5, seaNoise( seP.xz * 2.3 + 8.1 ), seF1 ) * 0.38;
      float seR2 = seaNoise( seP.xz * 0.9 + 21.7 ) * 0.62 + mix( 0.5, seaNoise( seP.xz * 5.1 + 1.9 ), seF1 ) * 0.38;
      seRg *= mix( 1.0, 0.45, smoothstep( 0.46, 0.74, seR1 ) * seRd * seF0 );
      seRg = mix( seRg, vec3( 0.17, 0.162, 0.152 ), smoothstep( 0.46, 0.84, seR2 ) * 0.6 * seRd * ( 0.35 + 0.65 * seF1 ) * seF0 );
      seRg *= 1.0 + seRd * ( ( seaNoise( seP.xz * 19.0 + 4.7 ) - 0.5 ) * 0.7 * seF2 + ( seaNoise( seP.xz * 58.0 + 0.6 ) - 0.5 ) * 0.8 * seF3 );
    }
#endif
    diffuseColor.rgb = mix( diffuseColor.rgb, seRg, seRk );
  }
  // Fallen leaves: drifts on lawns, along curbs and in road gutters
  if ( seLB.w > 0.003 ) {
    float seLm = seGreen;
#ifdef SEA_CURB
    seLm = max( seLm, seUp * 0.9 );
#endif
#if defined( SEA_PLOWED_UV ) && defined( USE_MAP )
    float seEdge = smoothstep( 0.16, 0.02, min( vMapUv.y, 1.0 - vMapUv.y ) );
    seLm = max( seLm, seEdge * seUp );
#endif
    if ( seLm > 0.001 ) {
      float seDrift = seaNoise( seP.xz * 0.8 + 11.0 ) * 0.6 + seaNoise( seP.xz * 4.0 ) * 0.4;
      // Lawns: scattered drifts (most of the lawn stays green); curbs / gutters: dense
      float seCov = mix( 0.55, 1.0, max( seLm - seGreen, 0.0 ) );
      float seL = smoothstep( 0.7, 0.52, seDrift - seLB.w * 0.18 ) * seLB.w * seLm * seCov;
      // each litter cell holds one leaf: a small jittered ellipse, not a filled
      // square (filled cells read as a pixel mosaic at eye level)
      vec2 seLc = seP.xz * 26.0, seCi = floor( seLc );
      vec2 seCf = fract( seLc ) - 0.5 - ( vec2( seaHash( seCi + 2.3 ), seaHash( seCi + 5.9 ) ) - 0.5 ) * 0.36;
      float seAng = seaHash( seCi + 9.1 ) * 3.1416;
      vec2 seRot = vec2( cos( seAng ) * seCf.x + sin( seAng ) * seCf.y, -sin( seAng ) * seCf.x + cos( seAng ) * seCf.y );
      float seLeaf = 1.0 - smoothstep( 0.24, 0.32, length( seRot * vec2( 1.0, 1.7 ) ) );
      seL *= mix( step( 0.3, seaHash( seCi + 1.7 ) ) * seLeaf, 0.4, smoothstep( 0.25, 0.9, seFw * 26.0 ) );
      diffuseColor.rgb = mix( diffuseColor.rgb, seaLitterColor( seP.xz, seFw ), seL );
      roughnessFactor = max( roughnessFactor, mix( roughnessFactor, 0.8, seL ) );
    }
  }
#ifdef SEA_MUD
  // Mud season: the thawed ground goes to dark wet mud in patches (bare ground
  // more than sod), glossy where water stands; drives hold water in their ruts
  if ( seLD.z > 0.003 ) {
    float seMn = seaNoise( seP.xz * 0.9 + 3.1 ) * 0.6 + seaNoise( seP.xz * 3.7 ) * 0.4;
    // sod only darkens a little (wet grass); bare ground goes to real mud. Wide soft edges, and the patchiness fades with distance
    // (the fine octaves read as camouflage from the air), so a spring lot is green earth rather than brown blotches on green.
    float seFar = smoothstep( 0.05, 0.3, seFw );
    seMn = mix( seMn, 0.5, 0.6 * seFar );
    float seMud = seLD.z * seUp * smoothstep( 0.5 - seLD.z * 0.25, 0.95 - seLD.z * 0.25, seMn + ( 1.0 - seGreen ) * 0.2 );
    seMud *= mix( 1.0, 0.4, seGreen );
#if defined( SEA_MUD_UV ) && defined( USE_MAP )
    float seRut = max( smoothstep( 0.075, 0.03, abs( vMapUv.x - 0.27 ) ), smoothstep( 0.075, 0.03, abs( vMapUv.x - 0.73 ) ) );
    seMud = max( seMud, seLD.z * ( 0.55 + 0.45 * seRut ) );
#else
    float seRut = 0.0;
#endif
    vec3 seMudC = mix( vec3( 0.075, 0.056, 0.038 ), diffuseColor.rgb * vec3( 0.62, 0.55, 0.42 ), 0.55 * seGreen ) * ( 0.85 + 0.3 * seaNoise( seP.xz * 11.0 ) );
    diffuseColor.rgb = mix( diffuseColor.rgb, seMudC, clamp( seMud * 0.85, 0.0, 1.0 ) );
    float sePool = max( seMud * smoothstep( 0.78, 0.92, seMn ), seRut * seLD.z );
    diffuseColor.rgb *= 1.0 - 0.35 * sePool;
    roughnessFactor = mix( mix( roughnessFactor, 0.62, seMud ), 0.12, sePool );
  }
#endif
  // Morning frost: a fine white rime on up-facing porous surfaces, thickest on grass
  if ( seLD.y > 0.003 ) {
    float seFr = seLD.y * seUp * smoothstep( 0.3, 0.6, roughnessFactor ) * ( 0.6 + 0.4 * seGreen );
    float seSp = seaHash( floor( seP.xz * 140.0 ) );
    float seFm = seFr * ( 0.5 + 0.3 * seN1 + 0.2 * seSp );
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.6, 0.64, 0.7 ), clamp( seFm, 0.0, 0.85 ) );
    roughnessFactor = max( roughnessFactor, mix( roughnessFactor, 0.9, seFr ) );
  }
  // Winter rime (regions with little lying snow): every open blade is lightly frosted, and a thin, broken snow lies over it in patches. (gfx144: one
  // coarse noise with a soft edge drew big blurred white blobs that read as cloud shadow from the air; the patch edge is now broken up by finer noise
  // down to a stride across, each octave gone once it is under a few pixels, and the grass between is frosted too, so the step is small.)
  if ( seLD.w > 0.003 ) {
    float seRf1 = 1.0 - smoothstep( 0.25, 0.8, seFw * 1.4 ), seRf2 = 1.0 - smoothstep( 0.25, 0.8, seFw * 5.0 );
    float seRn = seaNoise( seP.xz * 0.085 + 21.0 ) * 0.34 + seaNoise( seP.xz * 0.37 + 4.0 ) * 0.3
      + mix( 0.5, seaNoise( seP.xz * 1.4 + 8.0 ), seRf1 ) * 0.21 + mix( 0.5, seaNoise( seP.xz * 5.0 + 1.0 ), seRf2 ) * 0.15;
    float seRb = seLD.w * seUp * smoothstep( 0.3, 0.6, roughnessFactor ) * ( 0.7 + 0.3 * seGreen );
    float seRm = seRb * ( 0.24 + 1.05 * smoothstep( 0.6 - seLD.w * 0.18, 0.7 - seLD.w * 0.18, seRn ) );
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.58, 0.61, 0.64 ) * ( 0.9 + 0.16 * seN1 ), clamp( seRm * 0.8, 0.0, 0.72 ) );
    roughnessFactor = max( roughnessFactor, mix( roughnessFactor, 0.85, seRm ) );
  }
#endif
}
#endif
  // a lit greenhouse: while the dome runs (seaDomeM follows its protection) everything under the shell keeps a warm light that the cold blue outside lacks,
  // day and night: a warm albedo cast plus a small warm self-light (no new light, pass or uniform)
  if ( seaDomeM > 0.002 ) {
    diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 1.05, 0.99, 0.89 ), seaDomeM );   // (subtle: the stronger cast blew wood, canvas and steel out flat orange in daylight)
    // (upright faces take a third of it: on a dark steel gate the orange self-light was most of what showed, and read as brown planks)
    totalEmissiveRadiance += ( diffuseColor.rgb * vec3( 1.0, 0.5, 0.14 ) * 0.14 + vec3( 0.03, 0.015, 0.004 ) ) * seaDomeM * uSeaDomeI.w * mix( 0.3, 1.0, smoothstep( 0.6, 0.9, normalize( ( vec4( normal, 0.0 ) * viewMatrix ).xyz ).y ) );   // (the warm self-light follows daylight: at night the inside is lit only by its lamps and windows)
  }
  // a wildfire's light on what stands near its line, and the coals it leaves in the black just behind it
  if ( uFireB.z + uFireB.w > 0.002 ) {
    vec3 fiP = cameraPosition + ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz, fiN = normalize( ( vec4( normal, 0.0 ) * viewMatrix ).xyz );
    totalEmissiveRadiance += ( min( diffuseColor.rgb, vec3( 0.2 ) ) + 0.02 ) * seaFireLight( fiP, fiN ) * ( 1.0 - seaDomeM );
#if defined( SEA_MUD ) && !defined( SEA_MUD_UV )
    float fiS = seaFireS( fiP );
    if ( fiS > -0.5 && fiS < 9.0 ) {
      float fiF = length( fwidth( fiP.xz ) ), fiC = seaNoise( fiP.xz * 2.1 + 5.0 ) * 0.55 + mix( 0.5, seaNoise( fiP.xz * 7.3 + 1.7 ), 1.0 - smoothstep( 0.1, 0.3, fiF ) ) * 0.45;
      float fiK = smoothstep( 0.5, 0.78, fiC + 0.34 * exp( - 1.6 * fiS * fiS ) ) * smoothstep( -0.5, 0.0, fiS ) * exp( -0.42 * max( fiS, 0.0 ) );
      totalEmissiveRadiance += vec3( 1.0, 0.2, 0.012 ) * fiK * uFireB.w * ( 1.0 - seaDomeM );
    }
#endif
  }
#endif
`;

let _installed = false;

/**
 * Install the global season surface patch (idempotent). Must run before any
 * MeshStandardMaterial compiles. The weather patch (WeatherRenderer) includes
 * the `season_surface` chunk and multiplies its lying snow by `seaSnowK`.
 */
export function installSeasonShaderPatch(): void {
  if (_installed) return;
  _installed = true;
  const SC = THREE.ShaderChunk as unknown as Record<string, string>;
  SC.season_surface = SURFACE;
  SC.lights_physical_pars_fragment = SURFACE_PARS + SC.lights_physical_pars_fragment;
  for (const id of ['standard', 'physical'] as const) {
    const lib = THREE.ShaderLib[id];
    Object.assign(lib.uniforms as Record<string, THREE.IUniform>, SEASON_UNIFORMS);
  }
}

/**
 * Ice over a custom water shader: call at the very end of its output, where
 * `outgoingLight`, `reflectedLight` and `diffuseColor` are in scope. Re-lights
 * a matte ice albedo with the water's own diffuse irradiance.
 * `worldPos` is the GLSL expression of the fragment's world position;
 * `openWater` (GLSL float 0..1) keeps e.g. a fast river channel open.
 * `iceExpr` (GLSL float) replaces the season's ice amount where the game knows better (the sim's lake ice).
 */
export function seasonIceGlsl(worldPos: string, openWater = '0.0', iceExpr = 'uSeaC.x'): string {
  return /* glsl */`
  #ifdef STANDARD
  vec3 icP = (${worldPos});
  float icDk = uSeaDomeI.x > 0.5 ? seaDomeK( icP ) : 0.0;   // (a pond inside a dome stays open water)
  float icAmt = ( ${iceExpr} ) * ( 1.0 - icDk );
  if ( icAmt > 0.002 ) {
    vec2 icXZ = icP.xz;
    float icN = seaNoise( icXZ * 0.17 ) * 0.6 + seaNoise( icXZ * 1.3 + 2.1 ) * 0.4;
    float icCr = smoothstep( 0.035, 0.0, abs( seaNoise( icXZ * 2.3 ) - 0.5 ) );
    vec3 icAlb = mix( vec3( 0.36, 0.42, 0.47 ), vec3( 0.62, 0.66, 0.70 ), smoothstep( 0.3, 0.75, icN ) ) * ( 1.0 - 0.25 * icCr );
    // Snow lying on the ice (weather cover)
    // Snow lies in wind-blown drifts on the ice; skating-clear gray ice shows between
    float icDr = seaNoise( icXZ * 0.35 + 5.1 ) * 0.7 + seaNoise( icXZ * 2.2 ) * 0.3;
    icAlb = mix( icAlb, vec3( 0.80, 0.83, 0.88 ), clamp( uSeaB.x * ( 1.0 - icDk ) * smoothstep( 0.5, 0.72, icDr ), 0.0, 0.9 ) );
    // an ice age's ice is deep, white-blue and still
    icAlb = mix( icAlb, vec3( 0.74, 0.82, 0.92 ), 0.55 * uSeaX.x * ( 1.0 - icDk ) );
    vec3 icIrr = ( reflectedLight.directDiffuse + reflectedLight.indirectDiffuse ) / max( diffuseColor.rgb, vec3( 1e-3 ) );
    vec3 icCol = icIrr * icAlb + reflectedLight.directSpecular * 0.05;
    float icOpen = clamp( ${openWater}, 0.0, 1.0 ) * ( 1.0 - uSeaX.x * ( 1.0 - icDk ) );
    float icK = smoothstep( 0.0, 0.3, icAmt ) * icAmt * ( 1.0 - icOpen );
    outgoingLight = mix( outgoingLight, icCol, clamp( icK * 1.2, 0.0, 1.0 ) );
  }
  #endif
  `;
}

/**
 * Season patch for simple vertex-colored instanced trees (regional far
 * trees): leaf vertices (white vertex color) of deciduous sets take the
 * per-tree seasonal color. Call from the material's onBeforeCompile.
 */
export function applySeasonToFarTrees(shader: { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string }, deciduous: boolean, bloom = true): void {
  if (!deciduous) {
    // evergreen far trees keep their colour through the seasons, but the ruined world kills them too (uRuinT)
    Object.assign(shader.uniforms, SEASON_UNIFORMS);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vRuinK;\n' + SEA_DECL + SEA_LEAF_FUNCS)
      .replace('#include <color_vertex>', /* glsl */`#include <color_vertex>
        vRuinK = 1.0;
        #if defined( USE_INSTANCING )
          { float ruA = uRuinT.w * seaBurntK( instanceMatrix[3].xyz ); vec3 ruC = vColor.rgb; float ruL = clamp( dot( ruC, vec3( 0.2126, 0.7152, 0.0722 ) ) / 0.11, 0.5, 1.3 );
            vColor.rgb = mix( ruC, uRuinT.xyz * ruL * ( 0.8 + 0.4 * seaTreeHash( instanceMatrix[3].xz ).y ), ruA );
            // (the ruined world: a dead far conifer is mostly gone, ragged patches of its crown dropping out; the hash is per vertex, so whole facets go)
            vRuinK = fract( sin( dot( position.xyz * 37.0 + vec3( instanceMatrix[3].x, 0.0, instanceMatrix[3].z ) * 0.13, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 ) - 0.9 * ruA; }
        #endif`);
    shader.fragmentShader = 'varying float vRuinK;\n' + shader.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n        if ( vRuinK < 0.0 ) discard;');
    return;
  }
  Object.assign(shader.uniforms, SEASON_UNIFORMS);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec4 vFarBare;\nuniform float uFarBloom;\n' + SEA_DECL + SEA_LEAF_FUNCS)
    .replace('#include <color_vertex>', /* glsl */`#include <color_vertex>
      vFarBare = vec4( 0.0 );
      seaBloomK = uFarBloom;
      #if defined( USE_INSTANCING_COLOR ) && defined( USE_INSTANCING )
        if (color.r > 0.5) {
          vec4 farH = seaTreeHash(instanceMatrix[3].xz);
          seaBurnKv = seaBurntLeafK( instanceMatrix[3].xyz );
          vColor.rgb = color.rgb * seaLeaf(instanceColor.rgb, farH);
          vFarBare = vec4( position * mat3( length( instanceMatrix[0].xyz ), 0.0, 0.0, 0.0, length( instanceMatrix[1].xyz ), 0.0, 0.0, 0.0, length( instanceMatrix[2].xyz ) ) * 4.0, seaBareFor(farH) );
        }
      #endif`);
  // trees165: a crown short of leaves opens up (soft-edged specks of sky, not a smooth gray capsule); where a speck is under a pixel or two the crown stays whole, so far woods never shimmer
  shader.uniforms['uFarBloom'] = { value: bloom ? 1 : 0 };
  shader.fragmentShader = `varying vec4 vFarBare;
float farClump = 1.0;
float farHash( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
float farNoise( vec3 x ) {
  vec3 i = floor( x ), f = fract( x ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( farHash( i ), farHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( farHash( i + vec3( 0, 1, 0 ) ), farHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
              mix( mix( farHash( i + vec3( 0, 0, 1 ) ), farHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( farHash( i + vec3( 0, 1, 1 ) ), farHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
}
` + shader.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      { float farK = smoothstep( 0.0, 0.7, vFarBare.w ) * ( 1.0 - smoothstep( 0.45, 1.1, length( fwidth( vFarBare.xyz ) ) ) );
        if ( farK > 0.01 && farNoise( vFarBare.xyz ) < 0.47 * farK ) discard;
        // trees171: in leaf the rim is broken by leaf clumps and the clumps are shaded, so a far crown is not a clean ball from the air
        float farC = 1.0 - smoothstep( 0.6, 1.5, length( fwidth( vFarBare.xyz ) ) );
        if ( farC > 0.01 && dot( vFarBare.xyz, vFarBare.xyz ) > 0.0 ) {
          float farN = farNoise( vFarBare.xyz + 4.0 ) * 0.65 + farNoise( vFarBare.xyz * 2.3 ) * 0.35;
          farClump = mix( 1.0, mix( 0.7, 1.14, smoothstep( 0.34, 0.62, farN ) ), farC );
          if ( farN > 0.32 + abs( dot( normalize( vNormal ), normalize( vViewPosition ) ) ) * 0.6 + ( 1.0 - farC ) ) discard;
        } }`).replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb *= farClump;`);
}
