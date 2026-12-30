/**
 * Weathering on the shared kit materials (GDS §8.1 step 2: "moss, rust,
 * bleaching and stains driven by age"). One shader patch per exterior kit
 * material, read from a per-vertex `aWear` vec4 that each building / run
 * mesh carries (aging.ts packWear), so a 15-year-old barn and a new cabin
 * share every material and draw call. Meshes without the attribute (props,
 * interiors) read the GL default (0, 0, 0, 1): not aged.
 *
 *   wood     silver-gray, board by board; fresh boards after a repair
 *   paint    chalky fade, then peeling to gray wood
 *   metal    the galvanizing dulls, then rust streaks down from the laps
 *            and blotches on the flats
 *   roof     (shingle) graying, moss on the north pitch in wet country
 *   stone    moss low on the stones, grime
 * All exterior classes: splash grime at the foot of the walls.
 */
import * as THREE from 'three';
import type { WearClass } from './aging';
import { BLDG } from '../buildkit/buildingDetail';
import { SOUTH, SOUTH_PARS } from '../../engine/world/sky/southUniform';

/** Exterior kit materials and how they weather (others never age). */
export const WEAR_CLASS: Readonly<Record<string, WearClass>> = {
  metal_roof: 'metal', metal_roof_green: 'metal', metal_roof_grey: 'metal', metal_siding: 'metal', steel: 'metal', chimney_cap: 'metal',
  container_red: 'container', container_blue: 'container', container_green: 'container', container_tan: 'container', container_black: 'container', container_rust: 'container', shell_blue: 'container', shell_rust: 'container', shell_tan: 'container', shell_green: 'container',
  timber_lap: 'wood', board_batten: 'wood', log_wall: 'wood', log_end: 'wood', deck: 'wood', frame: 'wood', wood_mid: 'wood', wood_dark: 'wood',
  lap_sage: 'paint', lap_blue: 'paint', lap_butter: 'paint', lap_red: 'paint', lap_grey: 'paint', trim_dark: 'paint', trim_green: 'paint', trim_red: 'paint', trim_blue: 'paint', door_blue: 'paint', brick: 'stone', metal_roof_red: 'metal',
  lap_white: 'paint', trim: 'paint', door: 'paint', paint_red: 'paint', paint_green: 'paint', vinyl: 'paint',
  shingle: 'roof', shake: 'wood', stucco: 'paint', sod: 'roof',
  fieldstone: 'stone', concrete: 'stone', adobe: 'stone', plaster: 'paint',
};

const VERT_PARS = /* glsl */`
attribute vec4 aWear;
varying vec4 vWear;
varying vec3 vWearL;
varying vec3 vWearW;
varying vec3 vWearN;
varying vec2 vBdO;
`;
const VERT = /* glsl */`
  vWear = aWear;
  vWearL = transformed;
  vWearW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
  vWearN = normalize( mat3( modelMatrix ) * objectNormal );
  vBdO = vec2( modelMatrix[3].x, modelMatrix[3].z );
`;
const FRAG_PARS = /* glsl */`
varying vec4 vWear;
varying vec3 vWearL;
varying vec3 vWearW;
varying vec3 vWearN;
varying vec2 vBdO;
uniform vec4 uBd;
${SOUTH_PARS}
float wearHash( vec2 p ) { vec3 p3 = fract( vec3( p.xyx ) * 0.1031 ); p3 += dot( p3, p3.yzx + 33.33 ); return fract( ( p3.x + p3.y ) * p3.z ); }
float wearNoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p ), u = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( wearHash( i ), wearHash( i + vec2( 1.0, 0.0 ) ), u.x ), mix( wearHash( i + vec2( 0.0, 1.0 ) ), wearHash( i + vec2( 1.0, 1.0 ) ), u.x ), u.y );
}
`;
const FRAG = /* glsl */`
{
  float wGi = floor( vWear.x * 0.5 + 1e-4 );
  float wRust = clamp( vWear.x - wGi * 2.0, 0.0, 1.0 );
  float wGrime = wGi * 0.1;
  float wGray = vWear.y;
  float wPatch = floor( vWear.z + 1e-4 ) * 0.1;
  float wMoss = vWear.z - floor( vWear.z + 1e-4 );
  float wPeel = 1.0 - vWear.w;
  if ( wRust + wGrime + wGray + wMoss + wPeel + wPatch > 0.003 ) {
    vec3 wP = vWearW;
    vec3 wN = normalize( vWearN );
    float wUp = wN.y;
    float wAlong = abs( wN.x ) > abs( wN.z ) ? wP.z : wP.x;
    float wLy = vWearL.y;
    vec3 wC = diffuseColor.rgb;
    float wLum = dot( wC, vec3( 0.2126, 0.7152, 0.0722 ) );
    // boards (lap ≈ 0.03 tall, ≈ 0.5 long): the unit of graying and of repairs
#ifdef WEAR_VBOARD
    // vertical boards (board-and-batten, 1/16 u wide, running the full wall height): graying is per column, with a stagger on repairs
    vec2 wBoard = vec2( floor( wAlong * 16.0 ), floor( wLy / 0.6 ) * 0.5 );
#else
    vec2 wBoard = vec2( floor( wAlong * 2.0 + floor( wLy / 0.03 ) * 0.37 ), floor( wLy / 0.03 ) );
#endif
    float wFresh = step( wearHash( wBoard + 0.7 ), wPatch );
#ifdef WEAR_WOOD
    float wG = clamp( wGray * ( 0.72 + 0.5 * wearHash( wBoard + 3.1 ) ), 0.0, 1.0 ) * ( 1.0 - wFresh );
#ifdef WEAR_VBOARD
    vec3 wSilver = vec3( 0.30, 0.265, 0.23 ) * ( 0.78 + 0.44 * wearNoise( vec2( wAlong * 150.0, wLy * 9.0 ) ) );   // grain runs up the board
    wG *= 0.7 * ( 0.55 + 0.45 * smoothstep( 0.0, 1.0, wearNoise( vec2( wAlong * 16.0, wLy * 1.4 ) ) + wLy * 0.2 ) );   // weather bites each board unevenly; a red barn fades toward silver, it does not turn slate
#else
    vec3 wSilver = vec3( 0.25, 0.245, 0.23 ) * ( 0.78 + 0.44 * wearNoise( vec2( wAlong * 30.0, wLy * 120.0 ) ) );
#endif
    wC = mix( wC, mix( vec3( wLum ), wSilver, 0.75 ), wG * 0.88 );
    wC = mix( wC, wC * vec3( 1.18, 1.06, 0.86 ), wFresh * 0.7 );
    roughnessFactor = mix( roughnessFactor, 0.96, wG * 0.6 );
#endif
#if defined( WEAR_PAINT ) || defined( WEAR_CONTAINER )
    {
      // flakes lie along the boards (long and thin, not round blobs); a few boards lose far more paint than their neighbors
      float wPn = wearNoise( vec2( wAlong * 5.0, wLy * 34.0 + wP.y * 2.0 ) ) * 0.6 + wearNoise( vec2( wAlong * 23.0, wLy * 110.0 ) ) * 0.4;
      wPn += ( wearHash( wBoard + 5.3 ) - 0.5 ) * 0.22;
      float wFade = wPeel * ( 1.0 - wFresh );
      wC = mix( wC, mix( vec3( wLum ), wC, 0.5 ) * 1.05 + 0.012, wFade * 0.65 );
#ifdef WEAR_PAINT
      // a fully weathered wall still keeps most of its paint: peeling tops out near a fifth of the surface (firstlook174: it was over a quarter, near-black on
      // white lap, and the farmhouse a new game opens on read as camouflage; the bare board under the paint is a lighter weathered gray now)
      float wPeelM = smoothstep( 0.84 - wPeel * 0.22, 0.9 - wPeel * 0.22, wPn ) * smoothstep( 0.2, 0.4, wPeel ) * ( 1.0 - wFresh ) * 0.85;
      wC = mix( wC, vec3( 0.27, 0.25, 0.22 ) * ( 0.8 + 0.4 * wPn ), wPeelM );
#endif
      wC = mix( wC, wC * vec3( 1.08, 1.08, 1.12 ), wFresh * 0.5 );
      roughnessFactor = mix( roughnessFactor, 0.93, wFade * 0.5 );
    }
#endif
#if defined( WEAR_METAL ) || defined( WEAR_CONTAINER )
    {
      // streaks: thin, vertical, from the laps / top rail down
      float wSx = wearNoise( vec2( wAlong * 26.0, wP.y * 1.2 ) ) * 0.75 + wearNoise( vec2( wAlong * 70.0, wP.y * 3.0 ) ) * 0.25;
      float wStreak = smoothstep( 0.6, 0.86, wSx ) * ( 1.0 - smoothstep( 0.2, 0.7, wUp ) );
      // blotches on the flats and along panel edges
      float wBl = wearNoise( wP.xz * 6.0 + wP.y * 2.7 ) * 0.65 + wearNoise( wP.xz * 21.0 + wP.y * 9.0 ) * 0.35;
      float wBlot = smoothstep( 0.66 - wRust * 0.22, 0.8 - wRust * 0.22, wBl );
      float wR = clamp( ( wStreak * 0.95 + wBlot ) * smoothstep( 0.02, 0.4, wRust ), 0.0, 1.0 ) * ( 0.35 + 0.65 * wRust );
      // (a brown stain a little darker than the paint, not an orange spill: cutscene frames from the yard read saturated rust as paint)
      vec3 wRustC = mix( vec3( 0.14, 0.075, 0.05 ), vec3( 0.26, 0.15, 0.1 ), wearNoise( wP.xz * 37.0 + wP.y * 19.0 ) );
#ifdef WEAR_PANELS
      {
        // standing-seam sheets run down the slope, three ribs wide: each is its own batch of paint and its own age (a replaced sheet is brighter)
        float wPan = floor( wAlong / 0.21 );
        float wPh = wearHash( vec2( wPan, 3.7 ) );
        wC *= 0.82 + 0.32 * wPh;
        wC *= 0.9 + 0.2 * wearNoise( wP.xz * 2.3 + wP.y * 0.7 );                                   // sun-bleached and dirty areas run across the sheets
        wC = mix( wC, wC * vec3( 1.06, 0.98, 0.9 ), step( 0.86, wPh ) * 0.8 );
        float wSheetLap = floor( ( wP.y + wP.x * 0.0 ) / 0.31 );
        wC *= 0.96 + 0.07 * wearHash( vec2( wPan, wSheetLap + 11.0 ) );
        roughnessFactor = mix( roughnessFactor, 0.35, step( 0.9, wPh ) * 0.5 );
      }
#endif
#ifdef WEAR_METAL
      wC = mix( wC, vec3( wLum ) * 0.82, smoothstep( 0.0, 0.5, wRust ) * 0.55 );     // the zinc goes dull gray
#endif
      wC = mix( wC, wRustC, wR * 0.7 );
      roughnessFactor = mix( roughnessFactor, 0.9, max( wR, wRust * 0.4 ) );
      metalnessFactor = mix( metalnessFactor, 0.04, max( wR, wRust * 0.5 ) );
    }
#endif
#ifdef WEAR_ROOF
    wC = mix( wC, vec3( wLum ) * 0.95, wGray * 0.6 );
#endif
    // moss: on north-facing pitches (true north: southUniform.ts), thickest in the shade; on stone low down
    {
      float wNorth = 0.3 + 0.7 * smoothstep( -0.05, 0.45, northOf( wN ) );
      float wMn = wearNoise( wP.xz * 5.0 + wP.y ) * 0.6 + wearNoise( wP.xz * 19.0 - wP.y * 3.0 ) * 0.4;
      float wFace = smoothstep( 0.2, 0.5, wUp ) * wNorth;
#ifdef WEAR_STONE
      wFace = max( wFace, ( 1.0 - smoothstep( 0.02, 0.18, wLy ) ) * 0.8 );
#endif
      float wMm = wMoss * wFace * smoothstep( 0.62 - wMoss * 0.3, 0.74 - wMoss * 0.3, wMn );
      wC = mix( wC, vec3( 0.045, 0.07, 0.018 ) * ( 0.75 + 0.5 * wMn ), clamp( wMm, 0.0, 0.92 ) );
      roughnessFactor = mix( roughnessFactor, 1.0, wMm );
    }
    // splash grime at the foot of the walls
    float wGr = wGrime * ( 1.0 - smoothstep( 0.0, 0.15, wLy ) ) * ( 1.0 - smoothstep( 0.4, 0.8, abs( wUp ) ) ) * ( 0.55 + 0.45 * wearNoise( vec2( wAlong * 9.0, wLy * 25.0 ) ) );
    wC = mix( wC, vec3( 0.07, 0.055, 0.04 ), wGr * 0.5 );
    // soot (grime past 1): a building that burned goes charcoal, blackest above the openings and up under the eaves
    float wCh = clamp( wGrime - 1.0, 0.0, 1.0 );
    if ( wCh > 0.0 ) {
      float wSn = wearNoise( vec2( wAlong * 14.0, wLy * 9.0 ) ) * 0.6 + wearNoise( vec2( wAlong * 41.0, wP.y * 31.0 ) ) * 0.4;
      float wSoot = clamp( wCh * ( 0.5 + 0.5 * smoothstep( 0.0, 0.6, wLy ) ) + ( wSn - 0.5 ) * 0.5 * wCh, 0.0, 1.0 );
      wC = mix( wC, vec3( 0.025, 0.022, 0.02 ) * ( 0.6 + 0.8 * wSn ), wSoot * 0.92 );
      roughnessFactor = mix( roughnessFactor, 0.95, wSoot );
      metalnessFactor *= 1.0 - wSoot;
    }
    diffuseColor.rgb = wC;
  }
}
`;

/**
 * Building detail (the second block): per-building tint, sun-fade on the south and west faces, algae streaks down shaded
 * north walls and dirt runs under sills and eaves (both scaled by the wear's moss and grime), wet runs and sheen while it
 * rains, and rime speckle in a cold dawn. `uBd` = (detail on, rain, roof snow, rime); all of it is off on the Low tier.
 */
const FRAG_DETAIL = /* glsl */`
if ( uBd.x > 0.5 ) {
  vec3 bP = vWearW;
  vec3 bN = normalize( vWearN );
  float bWall = 1.0 - smoothstep( 0.3, 0.65, abs( bN.y ) );
  float bUp = clamp( bN.y, 0.0, 1.0 );
  vec2 bO = floor( vBdO * 4.0 );
  float bh1 = wearHash( bO + 1.3 ), bh2 = wearHash( bO + 9.1 );
  vec3 bC = diffuseColor.rgb;
  // one building: its own brightness and a little warm / cool drift
  bC *= ( 0.92 + 0.16 * bh1 ) * mix( vec3( 1.045, 1.0, 0.955 ), vec3( 0.96, 1.0, 1.04 ), bh2 );
  float bLum = dot( bC, vec3( 0.2126, 0.7152, 0.0722 ) );
  // sun fade: south and west walls (by the true compass) and the roofs bleach with age
  float bAge = clamp( vWear.y * 0.5 + ( 1.0 - vWear.w ) * 0.7, 0.0, 1.0 );
  float bSun = max( clamp( -0.55 * northOf( bN ) + 0.35 * westOf( bN ) + 0.1, 0.0, 1.0 ) * bWall, bUp * 0.6 );
  bC = mix( bC, vec3( bLum ) * 1.1 + 0.015, bSun * bAge * 0.3 );
  float bAlong = abs( bN.x ) > abs( bN.z ) ? bP.z : bP.x;
  float bS = wearNoise( vec2( bAlong * 36.0, bP.y * 1.5 ) ) * 0.65 + wearNoise( vec2( bAlong * 91.0, bP.y * 3.7 + 4.0 ) ) * 0.35;
  float bRun = smoothstep( 0.5, 0.8, bS ) * bWall;
  float bMoss = vWear.z - floor( vWear.z + 1e-4 );
  float bGrime = floor( vWear.x * 0.5 + 1e-4 ) * 0.1;
  float bNorth = smoothstep( 0.05, 0.7, northOf( bN ) );
  float bLow = 1.0 - smoothstep( 0.05, 0.55, vWearL.y );
  bC = mix( bC, vec3( 0.085, 0.12, 0.06 ) * ( 0.8 + 0.4 * bS ), bRun * bNorth * bMoss * ( 0.4 + 0.5 * bLow ) * 0.65 );
  bC *= 1.0 - 0.22 * bGrime * bRun;
  // rain: the runs darken and shine
  bC *= 1.0 - 0.12 * uBd.y * bRun;
  roughnessFactor = mix( roughnessFactor, roughnessFactor * 0.62, uBd.y * bRun * 0.8 );
  // a cold dawn: a dusting of rime, most on what faces up. Both how much of a surface it takes and how white it is follow the frost (firstlook174: the
  // whiteness did not, so the lightest April frost printed full-white dots over a fifth of every wall and roof), and each grain fades out before it is under
  // about three pixels, so from the air a frosted roof pales evenly instead of glittering
  if ( uBd.w > 0.01 ) {
    float bFw = length( fwidth( bP ) );
    float bR = mix( 0.5, wearNoise( bP.xz * 55.0 + bP.y * 31.0 ), 1.0 - smoothstep( 0.2, 0.7, bFw * 55.0 ) ) * 0.6
      + mix( 0.5, wearNoise( bP.xz * 140.0 - bP.y * 70.0 ), 1.0 - smoothstep( 0.2, 0.7, bFw * 140.0 ) ) * 0.4;
    float bRm = smoothstep( 0.62 - uBd.w * 0.35, 0.78 - uBd.w * 0.3, bR ) * ( 0.45 + 0.55 * max( bUp, 0.5 * bWall ) ) * smoothstep( 0.0, 0.5, uBd.w );
    bC = mix( bC, vec3( 0.86, 0.91, 0.97 ), bRm * 0.8 );
    roughnessFactor = mix( roughnessFactor, 0.55, bRm * 0.5 );
  }
  diffuseColor.rgb = bC;
}
`;

const _patched = new WeakSet<THREE.Material>();

/** Add the weathering patch to a shared kit material (idempotent). */
export function patchWear(m: THREE.MeshStandardMaterial, cls: WearClass): void {
  if (_patched.has(m)) return;
  _patched.add(m);
  // the wear shader reads position, normal and `aWear` only, never `uv`: a plain-colored wear material lets a merged mesh drop its UV set (engine/world/geometry/compactGeometry)
  if (m.onBeforeCompile === THREE.Material.prototype.onBeforeCompile) m.userData.uvFree = true;
  const vb = m.name === 'kit_board_batten', pn = m.name.startsWith('kit_metal_roof');
  m.defines = { ...(m.defines ?? {}), WEAR: '', [`WEAR_${cls.toUpperCase()}`]: '', ...(vb ? { WEAR_VBOARD: '' } : {}), ...(pn ? { WEAR_PANELS: '' } : {}) };
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_PARS)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + FRAG + FRAG_DETAIL);
    sh.uniforms.uBd = BLDG.uBd;
    sh.uniforms.uSouth = SOUTH;
  };
  m.customProgramCacheKey = () => `wear:${cls}${vb ? ':v' : ''}${pn ? ':p' : ''}`;
}

/**
 * The per-source table of the building batches (one float `aSrc` a vertex indexes it): two RGBA float texels per baked source mesh, the packed wear (texel 2s) and the
 * origin x, z and pad y of its building (texel 2s + 1). It replaces 28 bytes a vertex (a vec4 + a vec3) with 4. One texture shared by every batch material.
 */
export const BATCH_TABLE_W = 1024;
function makeBatchTable(rows: number): THREE.DataTexture {
  const t = new THREE.DataTexture(new Float32Array(BATCH_TABLE_W * rows * 4), BATCH_TABLE_W, rows, THREE.RGBAFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
}
export const BATCH_TABLE = { value: makeBatchTable(1) };
/** Make sure the table holds `texels` texels (grows by doubling, keeps what is there); returns its data. */
export function batchTableEnsure(texels: number): Float32Array {
  const rows = Math.ceil(texels / BATCH_TABLE_W);
  const cur = BATCH_TABLE.value;
  if (cur.image.height >= rows) return cur.image.data as Float32Array;
  let h = cur.image.height; while (h < rows) h *= 2;
  const t = makeBatchTable(h);
  (t.image.data as Float32Array).set(cur.image.data as Float32Array);
  BATCH_TABLE.value = t; cur.dispose();
  return t.image.data as Float32Array;
}
export function batchTableTouch(): void { BATCH_TABLE.value.needsUpdate = true; }

const _batchOf = new WeakMap<THREE.Material, THREE.Material>();
const _batchPairs: Array<[THREE.MeshStandardMaterial, THREE.MeshStandardMaterial]> = [];
/**
 * The copy of a wear material that a building batch draws (game/buildkit/buildingBatch.ts): many buildings baked into one world-space mesh, so the two
 * things the wear shader reads from the object (its height above its pad and its origin, `vWearL.y` and `vBdO`) come from a lookup (`aSrc` into
 * `BATCH_TABLE`: origin x, z, pad y) instead, and the look is the same pixel for pixel. The wear comes from the same table (one value per source mesh).
 */
export function batchMaterialOf(m: THREE.Material): THREE.Material {
  let c = _batchOf.get(m);
  if (c) return c;
  const src = m as THREE.MeshStandardMaterial;
  c = src.clone();
  (c as THREE.MeshStandardMaterial).defines = { ...(src.defines ?? {}), WEAR_BATCH: '' };
  c.userData = { ...src.userData };
  c.name = src.name + '_batch';
  const prev = src.onBeforeCompile;
  c.onBeforeCompile = (sh, r) => {
    prev.call(src, sh, r);
    sh.uniforms.tBatchTable = BATCH_TABLE;
    sh.vertexShader = sh.vertexShader
      .replace('attribute vec4 aWear;', 'attribute float aSrc;\nuniform highp sampler2D tBatchTable;')
      .replace('vWear = aWear;', `int bt = int( aSrc + 0.5 ) * 2;
  vWear = texelFetch( tBatchTable, ivec2( bt % ${BATCH_TABLE_W}, bt / ${BATCH_TABLE_W} ), 0 );
  vec3 aBd = texelFetch( tBatchTable, ivec2( ( bt + 1 ) % ${BATCH_TABLE_W}, ( bt + 1 ) / ${BATCH_TABLE_W} ), 0 ).xyz;`)
      .replace('vWearL = transformed;', 'vWearL = vec3( transformed.x, transformed.y - aBd.z, transformed.z );')
      .replace('vBdO = vec2( modelMatrix[3].x, modelMatrix[3].z );', 'vBdO = aBd.xy;');
  };
  const key = src.customProgramCacheKey;
  c.customProgramCacheKey = () => key.call(src) + ':batch';
  _batchOf.set(m, c);
  _batchPairs.push([src, c as THREE.MeshStandardMaterial]);
  return c;
}

/**
 * Copy what the world changes on a kit material while it runs (the night dim of the roofs and trim, the wet roughness, the glow) onto its batch copy: the copy is a clone, so it
 * does not see those writes. Cheap (a few dozen materials); the batches call it every frame.
 */
export function syncBatchMaterials(): void {
  for (const [s, c] of _batchPairs) {
    c.color.copy(s.color); c.emissive.copy(s.emissive); c.emissiveIntensity = s.emissiveIntensity;
    c.roughness = s.roughness; c.metalness = s.metalness; c.opacity = s.opacity; c.envMapIntensity = s.envMapIntensity; c.visible = s.visible;
  }
}

/** The winter roof's snow slabs: their top face drops toward the roof as the snow thins (`aLift`: the slab's up times its depth, w = 1 on the top face; `uIce.x` the snow). */
export function patchSnowSlab(m: THREE.MeshStandardMaterial): void {
  m.onBeforeCompile = sh => {
    sh.uniforms.uIce = BLDG.uIce;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aLift;\nuniform vec4 uIce;\nvarying float vSlabTop;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSlabTop = aLift.w;\ntransformed -= aLift.xyz * aLift.w * ( 1.0 - mix( 0.3, 1.0, uIce.x ) );');
    // the slab's cut edge (its side faces) is wet, packed and blue-gray: the roof reads as a slab of snow with a rim, not one white sheet; the top is a touch cooler than paper white
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vSlabTop;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix( vec3( 0.50, 0.56, 0.64 ), vec3( 0.98, 0.99, 1.0 ), smoothstep( 0.3, 0.7, vSlabTop ) );');
  };
  m.customProgramCacheKey = () => 'snowslab';
}

/**
 * Set a mesh's wear (packed, aging.packWear): one value for the whole mesh. It is kept as ONE vec4 read with a divisor of 1
 * (an InstancedBufferAttribute of one element: a non-instanced draw is instance 0, so every vertex reads it), not a copy per vertex
 * (that was 16 bytes a vertex, 3.6 MB of the mountain's heap).
 */
export function setMeshWear(mesh: THREE.Mesh, v: readonly [number, number, number, number]): void {
  const g = mesh.geometry;
  if (!g.getAttribute('position')?.count) return;
  let a = g.getAttribute('aWear') as THREE.BufferAttribute | undefined;
  if (!a || !(a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute) { a = new THREE.InstancedBufferAttribute(new Float32Array(4), 4, false, 1); g.setAttribute('aWear', a); }
  const arr = a.array as Float32Array;
  if (arr[0] === v[0] && arr[1] === v[1] && arr[2] === v[2] && arr[3] === v[3]) return;
  arr[0] = v[0]; arr[1] = v[1]; arr[2] = v[2]; arr[3] = v[3];
  a.needsUpdate = true;
}

/** The kit material id of a building mesh (its shared base material's name, `kit_<id>`). */
export function kitIdOf(mesh: THREE.Mesh): string | null {
  const m = (mesh.userData.baseMat as THREE.Material | undefined) ?? (mesh.material as THREE.Material);
  return m?.name?.startsWith('kit_') ? m.name.slice(4) : null;
}
