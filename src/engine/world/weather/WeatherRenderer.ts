/**
 * WeatherRenderer — visual-only weather layer (no game state, no save data).
 *
 *  • Runs the seeded WeatherSim (weatherState.ts) and exposes its smoothed
 *    outputs for CampusScene (overcast sky, dimmer / softer light, fog) and
 *    AgentRenderer (umbrellas).
 *  • Precipitation: one instanced draw call of camera-facing quads that the
 *    VERTEX SHADER animates and wraps inside a box around the view (zero CPU
 *    work per particle). Rain = thin motion-blurred streaks, snow = soft
 *    drifting flakes.
 *  • Surface response for EVERY MeshStandardMaterial in the scene through a
 *    global, define-guarded patch of three's physical lighting chunks:
 *      – wet: darker porous albedo, glossier surfaces, reflective puddles on
 *        flat ground (noise-masked) with animated rain ripples;
 *      – snow: lying snow on upward-facing surfaces (by world normal.y),
 *        noise-broken edges that fill in as the cover builds.
 *    The parameters live in ONE shared uniform object, so the cost is a
 *    uniform branch per fragment when the weather is dry and snow-free.
 *    Low-roughness materials (glass, water, chrome) are left alone.
 *
 * Low tier: no precipitation, no sky/fog changes (CampusCanvas passes 'off').
 */
import { weatherFogAerialScale } from '../fog/aerialFog';
import * as THREE from 'three';
import { SOUTH, SOUTH_PARS } from '../sky/southUniform';
import { WeatherSim, WEATHER_NOW, decayFlash, hash01, snowShownUnderRain, type WeatherMode, type WeatherOutputs } from './weatherState';
import { installSeasonShaderPatch } from '../season/seasonShader';

// ── Global surface patch ──────────────────────────────────────────────────────

/**
 * Shared uniform value: x = wetness, y = snow cover, z = rain (ripples),
 * w = time (s). A PLAIN object (not a Vector4) so three's cloneUniforms keeps
 * the reference — every standard material sees the same live values.
 */
const WX_VALUE = { x: 0, y: 0, z: 0, w: 0 };
/** Shared: how much of the lying cover is ash, not snow (0-1; sim/collapseLook.ts). A plain object, like the above. */
const WX_ASH = { value: 0 };
/** QA: the live surface-patch values (wetness, snow/ash cover, rain, time) and the ash share of the cover. */
export const wxDebug = (): { v: { x: number; y: number; z: number; w: number }; ash: number } => ({ v: { ...WX_VALUE }, ash: WX_ASH.value });
/** Shared: freezing rain's glaze on every surface (0-1; an ice storm). */
const WX_GLAZE = { value: 0 };
/** Shared: heat shimmer on the ground at a distance (0-1; a hot dry midday or a sim heat wave). */
const WX_HEAT = { value: 0 };
let _patched = false;

const PARS = /* glsl */`
#ifdef STANDARD
uniform vec4 uWx;
uniform float uAsh;
${SOUTH_PARS}
uniform float uGlaze;
uniform float uHeatU;
float wxHash( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.x + p3.y ) * p3.z );
}
float wxNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  vec2 u = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( wxHash( i ), wxHash( i + vec2( 1.0, 0.0 ) ), u.x ),
              mix( wxHash( i + vec2( 0.0, 1.0 ) ), wxHash( i + vec2( 1.0, 1.0 ) ), u.x ), u.y );
}
#endif
`;

const SURFACE = /* glsl */`
#ifdef STANDARD
// Living vegetation (lawns, grass cards, crowns, shrubs) is judged on the
// summer albedo, before the season patch browns a dormant lawn: a Deep South
// winter lawn is straw-olive but still grass, and must not turn into glossy
// paving with puddles when it rains.
float wxVeg = smoothstep( 1.04, 1.22, diffuseColor.g / max( max( diffuseColor.r, diffuseColor.b ), 1e-4 ) );
#if defined( SEA_VEG ) || defined( WX_LAWN )
wxVeg = 1.0;
#endif
#endif
#include <season_surface>
#ifdef STANDARD
float wxSheen = 0.0;
if ( uWx.x + uWx.y + uGlaze + uHeatU > 0.002 ) {
  // World-space normal (after normal maps) and position, from view space.
  vec3 wxN = normalize( ( vec4( normal, 0.0 ) * viewMatrix ).xyz );
  vec3 wxP = cameraPosition + ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz;
  float wxUp = clamp( wxN.y, 0.0, 1.0 );
  // Glass, water and polished metal stay as they are.
  float wxPorous = smoothstep( 0.18, 0.38, roughnessFactor );
  float wxNz = wxNoise( wxP.xz * 0.32 ) * 0.62 + wxNoise( wxP.xz * 1.9 + 17.3 ) * 0.38;

  // ── Wet surfaces ─────────────────────────────────────────────────────────
  float wxW = uWx.x * wxPorous * ( 1.0 - seaDomeM );   // (rain and its puddles stay off the ground under a sealed dome)
  if ( wxW > 0.001 ) {
    float wxFace = 0.45 + 0.55 * wxUp;              // walls get less wet than roofs / ground
    // Wet grass and leaves: darker and a touch more saturated, with at most a
    // soft sheen (roughness stays >= 0.62). A glossy blade normal under the
    // sun read as white per-pixel glitter -- frost / snow on a rainy lawn.
    vec3 wxDark = diffuseColor.rgb * ( 1.0 - 0.38 * wxW * wxFace );
    vec3 wxVegD = diffuseColor.rgb * ( 1.0 - 0.3 * wxW * wxFace );
    vec3 wxVegC = mix( vec3( dot( wxVegD, vec3( 0.2126, 0.7152, 0.0722 ) ) ), wxVegD, 1.0 + 0.25 * wxW );
    diffuseColor.rgb = mix( wxDark, max( wxVegC, vec3( 0.0 ) ), wxVeg );
    float wxVegR = 0.62;
#ifdef SEA_VEG
    wxVegR = 0.74;   // leaves / blades: a soft wet sheen only, no glossy crowns
#endif
    float wxRough = mix( mix( roughnessFactor, 0.34, wxW * wxUp * 0.85 ), max( mix( roughnessFactor, wxVegR, wxW * 0.7 ), wxVegR ), wxVeg );
    roughnessFactor = min( roughnessFactor, wxRough );
    // Puddles: flat ground only, noise-masked, spreading as it gets wetter.
    float wxFlat = smoothstep( 0.965, 0.995, wxN.y );
    // (a wide soft edge on the broad noise only, so wet ground is a sheen that comes and goes, not hard dark blobs)
    float wxPudN = wxNoise( wxP.xz * 0.12 ) * 0.7 + wxNoise( wxP.xz * 0.37 + 9.1 ) * 0.3;
    float wxPud = wxFlat * smoothstep( 0.52, 0.95, wxPudN + uWx.x * 0.22 - 0.08 ) * smoothstep( 0.35, 0.85, uWx.x ) * wxPorous * ( 1.0 - wxVeg );
    if ( wxPud > 0.001 ) {
      diffuseColor.rgb *= 1.0 - 0.2 * wxPud;
      roughnessFactor = mix( roughnessFactor, 0.5, wxPud );
      metalnessFactor *= 1.0 - wxPud;
      // Rain ripples: one expanding ring per 0.7-unit cell, random phase.
      if ( uWx.z > 0.01 ) {
        vec2 wxC = wxP.xz / 0.7;
        vec2 wxI = floor( wxC );
        vec2 wxF = fract( wxC ) - 0.5 - ( vec2( wxHash( wxI + 3.1 ), wxHash( wxI + 7.7 ) ) - 0.5 ) * 0.4;
        float wxT = fract( uWx.w * 1.3 + wxHash( wxI ) );
        float wxR = length( wxF );
        float wxRing = smoothstep( 0.05, 0.0, abs( wxR - wxT * 0.45 ) ) * ( 1.0 - wxT ) * step( wxHash( wxI + 1.9 ), uWx.z );
        vec3 wxDir = normalize( vec3( wxF.x, 0.0, wxF.y ) + 1e-4 );
        vec3 wxNv = normalize( ( viewMatrix * vec4( wxDir, 0.0 ) ).xyz );
        normal = normalize( normal + wxNv * wxRing * 0.55 * wxPud );
      }
      wxSheen = wxPud;
    }
  }

  // ── Glaze (freezing rain) ────────────────────────────────────────────────
  // A clear coat of ice on everything that is not already glass: slightly cooler and darker albedo, a hard low roughness,
  // thickest on tops and on the broad-noise patches (it builds in streaks and fills in as the storm goes on), and the sky
  // mirrored in it (the same sheen boost the puddles use). No new light, no extra pass.
  float wxGl = uGlaze * wxPorous * ( 1.0 - seaDomeM ) * ( 1.0 - 0.55 * wxVeg );
  if ( wxGl > 0.002 ) {
    float wxGm = ( 0.7 + 0.3 * smoothstep( 0.25, 0.7, wxNoise( wxP.xz * 0.32 ) + uGlaze * 0.3 ) ) * ( 0.6 + 0.4 * wxUp );   // (broad patches only: the fine noise speckled a red wall gray)
    float wxGk = wxGl * wxGm;
    diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.93, 0.97, 1.0 ) + vec3( 0.02, 0.03, 0.045 ), wxGk * 0.55 );
    // (a low roughness on a wall lets its normal map sparkle in the sky mirror: white speckle like a rash. Tops get the hard glaze, walls an even, soft frost sheen)
    roughnessFactor = mix( roughnessFactor, 0.2, wxGk * 0.85 * smoothstep( 0.8, 0.97, wxUp ) );
    metalnessFactor *= 1.0 - wxGk * 0.6;
    wxSheen = max( wxSheen, wxGk * 0.45 * smoothstep( 0.55, 0.95, wxUp ) );
  }

  // ── Heat shimmer ─────────────────────────────────────────────────────────
  // Mirage: far flat ground wavers into pale, glassy pools that crawl sideways and shimmer (no refraction pass, no extra draw): they start
  // a stride or two out and thicken toward the horizon, like the silver sheet on a hot road.
  if ( uHeatU > 0.01 ) {
    float wxHd = length( vViewPosition );
    float wxHk = smoothstep( 12.0, 55.0, wxHd ) * ( 1.0 - smoothstep( 3.0, 9.0, cameraPosition.y - wxP.y ) ) * smoothstep( 0.93, 0.99, wxUp ) * wxPorous * ( 1.0 - seaDomeM );
    float wxHw = wxNoise( vec2( wxP.x * 0.35 + sin( wxP.z * 1.1 + uWx.w * 1.9 ) * 0.5, wxP.z * 0.09 + uWx.w * 0.12 ) ) * 0.6 + wxNoise( vec2( wxP.x * 1.3 + uWx.w * 0.7, wxP.z * 0.3 ) ) * 0.4;
    float wxHm = smoothstep( 0.46, 0.7, wxHw ) * wxHk * uHeatU;
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.92, 0.94, 0.95 ), wxHm * 0.6 );
    roughnessFactor = mix( roughnessFactor, 0.12, wxHm * 0.8 );
    wxSheen = max( wxSheen, wxHm );
  }

  // ── Lying snow ───────────────────────────────────────────────────────────
  // seaSnowK (season patch): plowed roads / paths, bare crowns, snowbanks
  // seaDomeM (season patch): a climate-controlled dome interior keeps lying snow and ash off its ground, roofs, paths and crowns
  float wxS = uWx.y * wxPorous * smoothstep( 0.42, 0.8, wxUp ) * seaSnowK * ( 1.0 - seaDomeM );
  if ( uAsh > 0.01 && uFireA.w > 0.5 ) wxS *= mix( 1.0, seaBurntK( wxP ), uAsh );   // (a wildfire's char lies behind its line only)
  // Plowed roads: dark, unsaturated surfaces only keep slushy patches
  float wxLum = dot( diffuseColor.rgb, vec3( 0.3, 0.55, 0.15 ) );
  float wxSat = max( diffuseColor.r, max( diffuseColor.g, diffuseColor.b ) ) - min( diffuseColor.r, min( diffuseColor.g, diffuseColor.b ) );
  wxS *= 1.0 - 0.6 * ( 1.0 - smoothstep( 0.03, 0.08, wxSat ) ) * ( 1.0 - smoothstep( 0.1, 0.2, wxLum ) );
  if ( wxS > 0.001 ) {
    float wxT = 1.0 - wxS * 1.12;
    // Partial cover (light snow, sheltered ground) is a soft, low-frequency blanket: the fine noise
    // octave fades out where a pixel spans more than its wavelength (it aliased into a pixel mosaic
    // from the air), and the threshold edge widens as cover thins
    float wxFwS = length( fwidth( wxP.xz ) );
    float wxHiK = 1.0 - smoothstep( 0.08, 0.45, wxFwS * 1.9 );
    float wxNzS = wxNoise( wxP.xz * 0.32 ) * 0.62 + mix( 0.5, wxNoise( wxP.xz * 1.9 + 17.3 ), wxHiK ) * 0.38;
    float wxWd = 0.07 + 0.2 * ( 1.0 - smoothstep( 0.55, 1.0, wxS ) );
    // ash is not a snow blanket: a fall of ash thins and thickens in broad soft drifts. The snow's lattice noise (3-unit cells, a hard threshold) read from the air as a
    // brick-red mosaic of square patches on burnt earth, so ash takes three differently rotated octaves (no shared grid axes), a wide edge and no fine detail
    if ( uAsh > 0.01 ) {
      mat2 wxR1 = mat2( 0.8, - 0.6, 0.6, 0.8 ), wxR2 = mat2( 0.35, 0.94, - 0.94, 0.35 ), wxR3 = mat2( - 0.67, 0.74, - 0.74, - 0.67 );
      float wxNzA = wxNoise( wxR1 * wxP.xz * 0.045 + 2.0 ) * 0.5 + wxNoise( wxR2 * wxP.xz * 0.13 + 9.0 ) * 0.3 + mix( 0.5, wxNoise( wxR3 * wxP.xz * 0.4 + 4.0 ), wxHiK ) * 0.2;
      wxNzS = mix( wxNzS, wxNzA, uAsh );
      wxWd = mix( wxWd, 0.42, uAsh );
    }
    float wxM = smoothstep( wxT - wxWd, wxT + wxWd, wxNzS * 0.8 + wxUp * 0.2 );
#ifdef SEA_VEG
    // Foliage: crown-sized clumps with a soft edge (not whole tiers of flat
    // white card), never quite covering the green
    float wxNv = wxNoise( wxP.xz * 2.7 + wxP.y * 1.9 ) * 0.6 + wxNoise( wxP.xz * 7.1 - wxP.y * 3.3 ) * 0.4;
    wxM = smoothstep( wxT - 0.22, wxT + 0.22, wxNv * 0.75 + wxUp * 0.25 ) * 0.88;
#ifdef VEG_SHED_SNOW
    wxM *= 1.0 - 0.85 * vSeaBare;   // (a bare willow's twig dome sheds it: the cream cap with holes was snow on a smooth shell)
#endif
#endif
    // Snowfields are not flat white: low-frequency drift brightness, wind
    // sastrugi (stretched along the prevailing wind), cool blue-gray in
    // hollows / on tilted lee faces (sky-lit), albedo kept below clipping;
    // seaSnowTint (season patch) grays plow banks and curbs.
    float wxLo = wxNoise( wxP.xz * 0.06 + 1.3 ) * 0.55 + wxNoise( wxP.xz * 0.21 + 7.9 ) * 0.45;
    float wxSa = wxNoise( vec2( wxP.x * 0.35 + wxP.z * 0.12, wxP.z * 2.6 - wxP.x * 0.9 ) );
    wxSa = mix( wxSa, wxNoise( wxP.xz * 0.8 + 5.1 ), uAsh );   // (ash has no wind sastrugi: the stretched streaks read from the air as motion smear on the ground)
    float wxDr = wxLo * 0.55 + wxSa * 0.25 + wxNoise( wxP.xz * 4.0 ) * 0.2;
    float wxCool = clamp( ( 1.0 - smoothstep( 0.35, 0.8, wxDr ) ) * 0.7 + ( 1.0 - smoothstep( 0.9, 0.995, wxN.y ) ) * 0.6, 0.0, 1.0 );
    vec3 wxSnow = mix( vec3( 0.64, 0.69, 0.76 ), vec3( 0.50, 0.58, 0.72 ), wxCool ) * ( 0.9 + 0.12 * wxSa ) * ( 0.7 + 0.5 * wxDr ) * seaSnowTint;   // (the drift field also mottles the lying snow, so an aerial at night is not one flat blue sheet)
    // form: slopes and north-facing ground fall into cool shade, the broad hollows between drifts run darker, wind rills score the open sheet (lying snow on the ground and on slabs alike)
    { float wxSl = min( 1.0 - smoothstep( 0.9, 0.999, wxN.y ), 0.5 ), wxLee = smoothstep( 0.0, 0.45, northOf( wxN ) ) * wxSl;
      float wxRl = smoothstep( 0.62, 0.9, wxNoise( vec2( wxP.x * 0.55 + wxP.z * 0.2, wxP.z * 2.2 - wxP.x * 0.7 ) + 11.0 ) );
      float wxSh = clamp( wxSl * 0.75 + wxLee * 0.5 + ( 1.0 - smoothstep( 0.25, 0.6, wxLo ) ) * 0.4, 0.0, 1.0 );
      wxSnow *= mix( vec3( 1.0 ), vec3( 0.66, 0.76, 0.95 ), wxSh ) * ( 1.0 - 0.14 * wxRl ) * ( 1.0 - 0.2 * wxSl ); }
    // crust and wind-pack grain at a walker's scale (3 ft and 10 in cells), each octave faded out before it is under ~3 pixels, and out of reach of the air
    { float wxFg = length( fwidth( wxP.xz ) ), wxGk = 1.0 - smoothstep( 6.0, 26.0, length( vViewPosition ) );
      float wxG1 = wxNoise( wxP.xz * 6.0 + 3.7 ) * ( 1.0 - smoothstep( 0.045, 0.14, wxFg ) ), wxG2 = wxNoise( wxP.xz * 22.0 + 1.1 ) * ( 1.0 - smoothstep( 0.014, 0.045, wxFg ) );
      wxSnow *= 1.0 + wxGk * ( ( wxG1 - 0.5 ) * 0.4 + ( wxG2 - 0.5 ) * 0.3 ) * ( 1.0 - uAsh );
      wxSnow = mix( wxSnow, wxSnow * vec3( 0.5, 0.47, 0.45 ), wxGk * smoothstep( 0.72, 0.82, wxG2 ) * 0.6 * ( 1.0 - uAsh ) ); }   // (grit and pebbles showing through the crust)
    // ash, not snow: a grey-brown, matte blanket (an eruption, a fire)
    // (scorched earth, not snow: near-black charcoal with warm brown burnt patches, albedo well under 0.15; the earlier 0.2 grey, lit by the moon or a fire, read as pale snow)
    vec3 wxAshC = mix( vec3( 0.05, 0.047, 0.044 ), vec3( 0.105, 0.082, 0.06 ), smoothstep( 0.3, 0.8, wxLo ) ) * ( 0.75 + 0.5 * wxSa );
    wxSnow = mix( wxSnow, wxAshC, uAsh );
    // Drift relief: tilt the normal along the drift field so low sun shades it
    if ( wxM > 0.5 ) {
      float wxE = 0.6;
      vec2 wxG = vec2( wxNoise( ( wxP.xz + vec2( wxE, 0.0 ) ) * 0.21 + 7.9 ), wxNoise( ( wxP.xz + vec2( 0.0, wxE ) ) * 0.21 + 7.9 ) ) - wxNoise( wxP.xz * 0.21 + 7.9 );
      vec3 wxBn = normalize( vec3( -wxG.x, 0.35, -wxG.y ) );
      normal = normalize( mix( normal, normalize( ( viewMatrix * vec4( wxBn, 0.0 ) ).xyz ), 0.35 * wxUp * ( wxM - 0.5 ) * 2.0 * ( 1.0 - 0.85 * uAsh ) ) );   // (ash has no drift relief: the tilt caught the light on a roof as a pale cap)
    }
    // lying snow fills the ground's own dimples: the lawn normal map's pits otherwise show through as rows of dark ovals across a snowfield
    normal = normalize( mix( normal, normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ), 0.8 * wxM * smoothstep( 0.9, 0.99, wxUp ) * ( 1.0 - uAsh ) ) );
    diffuseColor.rgb = mix( diffuseColor.rgb, wxSnow, wxM );
    roughnessFactor = mix( roughnessFactor, 0.82, wxM );
    metalnessFactor *= 1.0 - wxM;
    wxSheen *= 1.0 - wxM;
  }
}
#endif
`;

const SHEEN = /* glsl */`
#if defined( STANDARD ) && defined( RE_IndirectSpecular )
// Puddles mirror the sky: boost the (deliberately subtle) scene IBL there.
radiance *= 1.0 + wxSheen * 1.5;
#endif
`;

/** Install the global surface patch (idempotent). Must run before materials compile. */
export function installWeatherShaderPatch(): void {
  if (_patched) return;
  _patched = true;
  // Season patch first: it registers the season_surface chunk SURFACE includes
  installSeasonShaderPatch();
  const SC = THREE.ShaderChunk as unknown as Record<string, string>;
  SC.lights_physical_pars_fragment = PARS + SC.lights_physical_pars_fragment;
  SC.lights_physical_fragment = SURFACE + SC.lights_physical_fragment;
  SC.lights_fragment_end = SHEEN + SC.lights_fragment_end;
  for (const id of ['standard', 'physical'] as const) {
    const lib = THREE.ShaderLib[id];
    (lib.uniforms as Record<string, THREE.IUniform>).uWx = { value: WX_VALUE };
    (lib.uniforms as Record<string, THREE.IUniform>).uAsh = WX_ASH;
    (lib.uniforms as Record<string, THREE.IUniform>).uSouth = SOUTH;
    (lib.uniforms as Record<string, THREE.IUniform>).uGlaze = WX_GLAZE;
    (lib.uniforms as Record<string, THREE.IUniform>).uHeatU = WX_HEAT;
  }
}

/** Current shared surface uniform (tests / QA). */
export function getWeatherSurfaceUniform(): Readonly<typeof WX_VALUE> {
  return WX_VALUE;
}

// ── Precipitation ─────────────────────────────────────────────────────────────

const PRECIP_VERT = /* glsl */`
  attribute vec3 aSeed;
  uniform vec3 uCenter;
  uniform vec3 uBox;
  uniform float uTime;
  uniform float uSnow;
  uniform float uSize;
  uniform float uDrift;
  uniform vec2 uWind;
  uniform float uSleet;
  uniform float uNear;
  varying vec2 vUv;
  varying float vFade;
  #include <fog_pars_vertex>
  void main() {
    float spd = mix( 14.0, 0.7 * uDrift, uSnow ) * ( 0.8 + 0.4 * fract( aSeed.x * 37.1 ) ) * ( 1.0 - 0.3 * uSleet );   // 1 unit ≈ 6 m
    vec3 p = aSeed * uBox;
    p.y -= uTime * spd;
    p.xz += uWind * uTime * mix( 1.0, 0.7, uSnow );
    // Snow flutters sideways
    float ph = aSeed.z * 40.0;
    p.x += uSnow * sin( uTime * 1.1 + ph ) * 0.15;
    p.z += uSnow * cos( uTime * 0.9 + ph * 1.3 ) * 0.15;
    // Wrap into the box around the view (stable in world space)
    vec3 base = uCenter - uBox * 0.5;
    p = base + mod( p - base, uBox );

    vec3 toCam = cameraPosition - p;
    float dist = length( toCam );
    vec3 viewDir = toCam / max( dist, 1e-3 );
    vec3 vel = normalize( vec3( uWind.x, -spd, uWind.y ) );
    vec3 offs;
    if ( uSnow < 0.5 ) {
      // Rain streak: length along the fall direction, thin across it
      vec3 side = normalize( cross( vel, viewDir ) + 1e-5 );
      offs = vel * ( position.y - 0.5 ) * mix( 0.5, 0.26, uSleet ) + side * position.x * mix( 0.012, 0.016, uSleet );   // (freezing rain: shorter, fatter, slower)
    } else {
      // Snow flake: small camera-facing disc
      vec3 right = vec3( viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0] );
      vec3 up = vec3( viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1] );
      float sz = ( 0.014 + 0.012 * fract( aSeed.y * 51.3 ) ) * uSize * min( 1.0, 0.35 + dist / 7.0 );   // (near flakes were big soft discs at the lens: bokeh blobs)
      offs = ( right * position.x + up * ( position.y - 0.5 ) ) * sz * 2.0;
    }
    vec3 wp = p + offs;
    vUv = vec2( position.x + 0.5, position.y );
    // Fade very close to the lens, near the box walls (wrap seams) and far off
    vec3 q = abs( p - uCenter ) / ( uBox * 0.5 );
    float edge = 1.0 - smoothstep( 0.75, 1.0, max( q.x, max( q.y, q.z ) ) );
    vFade = smoothstep( mix( 1.5, 2.5, uSnow ) * ( 1.0 - 0.7 * uNear ), mix( 6.0, 9.0, uSnow ) * ( 1.0 - 0.55 * uNear ), dist ) * edge;   // (a blizzard fills the air right up to the lens)
    vec4 mvPosition = viewMatrix * vec4( wp, 1.0 );
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const PRECIP_FRAG = /* glsl */`
  uniform float uSnow;
  uniform float uOpacity;
  uniform vec3 uColor;
  varying vec2 vUv;
  varying float vFade;
  #include <fog_pars_fragment>
  void main() {
    float a;
    if ( uSnow < 0.5 ) {
      float across = 1.0 - abs( vUv.x * 2.0 - 1.0 );
      a = across * across * smoothstep( 0.0, 0.35, vUv.y ) * smoothstep( 1.0, 0.6, vUv.y );
    } else {
      vec2 d = vUv - 0.5;
      a = smoothstep( 0.25, 0.08, dot( d, d ) );
    }
    a *= vFade * uOpacity;
    if ( a < 0.004 ) discard;
    gl_FragColor = vec4( uColor, a );
    #include <fog_fragment>
  }
`;

// ── Fog banks ─────────────────────────────────────────────────────────────────
// Five stacked horizontal sheets of drifting noise just above the ground: from
// the air a fog bank lying over the campus and the water, from eye level a
// gray wall that thickens toward the horizon. One draw call, hidden unless
// the fog is up. Fades around the camera so it never reads as a slab when the
// eye sits inside a layer.
const BANK_VERT = /* glsl */`
  attribute float aGround;   // the ground's height under the vertex (ground-hugging fog; 0 for a valley bank's flat lid)
  attribute float aFade;     // 0 where the ground stands up through a valley bank's lid, 1 in the open
  varying vec3 vW;
  varying float vLayer;
  varying float vFade;
  #include <fog_pars_vertex>
  void main() {
    vLayer = position.y;
    vFade = aFade;
    vec4 wp = modelMatrix * vec4(position.x, position.y * 0.55 + 0.25 + aGround, position.z, 1.0);
    vW = wp.xyz;
    vec4 mvPosition = viewMatrix * wp;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;
const BANK_FRAG = /* glsl */`
  uniform float uBank;
  uniform float uTime;
  uniform vec3 uColor;
  uniform vec3 uCenter;
  uniform float uRadius;
  varying vec3 vW;
  varying float vLayer;
  varying float vFade;
  float bh( vec2 p ) { vec3 p3 = fract( vec3( p.xyx ) * 0.1031 ); p3 += dot( p3, p3.yzx + 33.33 ); return fract( ( p3.x + p3.y ) * p3.z ); }
  float bn( vec2 p ) { vec2 i = floor( p ); vec2 f = fract( p ); vec2 u = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( bh( i ), bh( i + vec2( 1.0, 0.0 ) ), u.x ), mix( bh( i + vec2( 0.0, 1.0 ) ), bh( i + vec2( 1.0, 1.0 ) ), u.x ), u.y ); }
  void main() {
    vec2 q = vW.xz * 0.045 + vec2( uTime * 0.012, uTime * 0.005 ) + vLayer * 3.7;
    float n = bn( q ) * 0.55 + bn( q * 2.3 + 5.1 ) * 0.3 + bn( q * 5.9 - 2.7 ) * 0.15;
    float a = smoothstep( 0.32, 0.78, n ) * uBank * ( 0.26 - vLayer * 0.035 );
    // Thin out toward the edge of the sheet (a long smooth tail, squared: no visible rim from far away) and right around the eye
    float r = length( vW.xz - uCenter.xz ) / uRadius;
    float edge = 1.0 - smoothstep( 0.2, 1.0, r );
    a *= edge * edge * vFade;
    vec3 toP = vW - cameraPosition;
    float e = length( toP );
    a *= smoothstep( 2.0, 9.0, e );
    // seen edge-on the stacked sheets would read as stripes: they thin out as the view goes flat
    a *= smoothstep( 0.04, 0.3, abs( toP.y ) / max( e, 0.001 ) );
    if ( a < 0.003 ) discard;
    gl_FragColor = vec4( uColor, a );
  }
`;

/** The fog sheets: 260 units square in BANK_N cells a side, snapped to the cell grid as the view moves (the noise is in world coordinates, so nothing visibly jumps). */
const BANK_SIZE = 260, BANK_N = 24, BANK_CELL = BANK_SIZE / BANK_N;

/** Max precipitation particles per quality tier (instance count scales with intensity). */
const PRECIP_MAX: Record<'high' | 'medium' | 'low', number> = { high: 5000, medium: 2800, low: 0 };

export interface WeatherFrameInput {
  /** Real seconds since last frame. */
  dt: number;
  /** Game speed multiplier (weather spells advance with the visual day). */
  speed: number;
  season: string;
  /** Visual hour of day 0–24. */
  hour: number;
  mode: WeatherMode;
  /** Event-driven wetness from CampusScene (storm notifications etc.). */
  eventWetness: number;
  /** 0 = day … 1 = night (precipitation tint). */
  night: number;
  camera: THREE.PerspectiveCamera;
  /** Point the camera orbits (precipitation box sits between it and the camera). */
  focus: { x: number; z: number };
  /** Falling ash or dust over the sky (0-1) and its colour: drawn as grey flakes, whatever the weather (sim/collapseLook.ts). */
  ash?: number;
  ashColor?: readonly number[];
  /** Ash lying on the ground (0-1): the surface patch lays a grey blanket in place of snow. */
  ashCover?: number;
  /** Seasonal lying snow (season/seasonState) — the floor under the weather's own cover. */
  snowBase?: number;
  /** Share of the weather's own snow cover that lies (region climate; 0 = never). */
  snowAllow?: number;
  /** Campus region (location id): regional spell weights (weatherState REGION_WEATHER). */
  region?: string;
  /** 0-1: how far the camera is under a roof the weather cannot reach (a dome's shell): rain, snow, fog banks and wet ground fade out, the sky keeps its clouds. */
  sheltered?: number;
  /** Fog-bank strength for the site (PNW sound / river valleys thicker). Default 1. */
  fogBankScale?: number;
  /** The sim's valley bank (fog/ValleyFog.ts): sheets of drifting mist ride its top (world Y) at this opacity 0–1, instead of lying on the ground. */
  valleyBank?: { y: number; amount: number } | null;
  /** The ground's height at (x, z): the fog of the weather (not a valley bank's lid) lies along it, instead of on the flat datum where a rise cuts it in a hard line. */
  ground?: (x: number, z: number) => number;
  /** 0-1: the camera stands in the valley bank or the low cloud (fog/ValleyFog.nearMist): fine mist droplets drift past the lens. */
  mist?: number;
  /** 0-1 ice glaze on every surface (a sim ice storm; game/atmosphere/threatLook.ts). */
  glaze?: number;
  /** 0-1 floor for the wind output (a sim blizzard or windstorm). */
  windFloor?: number;
  /** 0-1 hot, shimmering air (a dry summer midday or a sim heat wave): mirage pools on the far ground. */
  heat?: number;
}

export class WeatherRenderer {
  readonly sim: WeatherSim;
  private readonly _scene: THREE.Scene;
  private _quality: 'high' | 'medium' | 'low' = 'high';
  private _time = 0;
  private readonly _geo: THREE.InstancedBufferGeometry;
  private readonly _mat: THREE.ShaderMaterial;
  private readonly _mesh: THREE.Mesh;
  private readonly _center = new THREE.Vector3();
  private readonly _tmp = new THREE.Vector3();
  /** Lightning flash level (0–1), decays quickly — lights the whole scene (strikes near by). */
  private _flash = 0;
  private _nextFlash = 6;
  private _flashSeq = 0;
  private _glaze = 0;
  private _heat = 0;
  /** Ice on every surface now (0-1; eased). */
  get glaze(): number { return this._glaze; }
  /** Sky-only lightning: in-cloud flicker and visible bolts (near or in a distant cell). */
  private _skyFlash = 0;
  private _bolt = 0;
  private _boltAz = 0;
  private _boltSeed = 0;
  private _boltT = 0;
  private _nextDistant = 4;
  /** Fog bank sheets (one draw call). */
  private readonly _bankGeo: THREE.BufferGeometry;
  private readonly _bankMat: THREE.ShaderMaterial;
  private readonly _bankGround: Float32Array;
  private readonly _bankFade: Float32Array;
  private _bankLid = NaN;
  private _bankSnap: [number, number] = [NaN, NaN];
  private _bankGroundAt = 0;
  private readonly _bank: THREE.Mesh;

  // Each session draws its own weather (visual only; tests seed WeatherSim directly)
  constructor(scene: THREE.Scene, seed = (Math.random() * 0x7fffffff) | 0) {
    installWeatherShaderPatch();
    this._scene = scene;
    this.sim = new WeatherSim(seed);

    const n = PRECIP_MAX.high;
    const quad = new THREE.PlaneGeometry(1, 1);
    quad.translate(0, 0.5, 0);  // x ∈ [-0.5, 0.5], y ∈ [0, 1]
    this._geo = new THREE.InstancedBufferGeometry();
    this._geo.index = quad.index;
    this._geo.setAttribute('position', quad.getAttribute('position'));
    const seeds = new Float32Array(n * 3);
    let s = 0x2545f491;
    for (let i = 0; i < seeds.length; i++) {
      s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
      seeds[i] = ((s >>> 0) % 100000) / 100000;
    }
    this._geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 3));
    this._geo.instanceCount = 0;

    this._mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          uCenter: { value: new THREE.Vector3() },
          uBox: { value: new THREE.Vector3(32, 18, 32) },
          uTime: { value: 0 },
          uSnow: { value: 0 },
          uSize: { value: 1 },
          uDrift: { value: 1 },
          uWind: { value: new THREE.Vector2(2.2, 0.9) },
          uSleet: { value: 0 },
          uNear: { value: 0 },
          uOpacity: { value: 0 },
          uColor: { value: new THREE.Color(0.75, 0.8, 0.88) },
        },
      ]),
      vertexShader: PRECIP_VERT,
      fragmentShader: PRECIP_FRAG,
      transparent: true,
      depthWrite: false,
      fog: true,
    });
    this._mesh = new THREE.Mesh(this._geo, this._mat);
    this._mesh.frustumCulled = false;
    this._mesh.visible = false;
    this._mesh.renderOrder = 10;
    this._mesh.userData = { type: 'weather_precip', noSSAO: true, sim: this.sim };
    scene.add(this._mesh);

    // Fog banks: 5 sheets 260 × 260 (y = layer index, remapped in the shader)
    const sheets: THREE.BufferGeometry[] = [];
    for (let l = 0; l < 5; l++) {
      const g = new THREE.PlaneGeometry(BANK_SIZE, BANK_SIZE, BANK_N, BANK_N);
      g.rotateX(-Math.PI / 2);
      g.translate(0, l, 0);
      sheets.push(g);
    }
    const pos: number[] = [];
    const idx: number[] = [];
    for (const g of sheets) {
      const base = pos.length / 3;
      pos.push(...(g.getAttribute('position').array as Float32Array));
      for (const i of g.index!.array as Uint16Array) idx.push(base + i);
      g.dispose();
    }
    this._bankGeo = new THREE.BufferGeometry();
    this._bankGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this._bankGeo.setIndex(idx);
    this._bankGround = new Float32Array(pos.length / 3);
    this._bankGeo.setAttribute('aGround', new THREE.BufferAttribute(this._bankGround, 1));
    this._bankFade = new Float32Array(pos.length / 3).fill(1);
    this._bankGeo.setAttribute('aFade', new THREE.BufferAttribute(this._bankFade, 1));
    this._bankMat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          uBank: { value: 0 }, uTime: { value: 0 }, uColor: { value: new THREE.Color(0.7, 0.72, 0.75) },
          uCenter: { value: new THREE.Vector3() }, uRadius: { value: 130 },
        },
      ]),
      vertexShader: BANK_VERT,
      fragmentShader: BANK_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    this._bank = new THREE.Mesh(this._bankGeo, this._bankMat);
    this._bank.frustumCulled = false;
    this._bank.visible = false;
    this._bank.renderOrder = 9;
    this._bank.userData = { type: 'weather_fogbank', noSSAO: true };
    scene.add(this._bank);
  }

  /** Sky-only lightning for the sky dome (CampusScene.setWeather's third argument). */
  get skyLightning(): { flash: number; bolt: number; boltAz: number; boltSeed: number; stormAz: number } {
    return { flash: this._skyFlash, bolt: this._bolt, boltAz: this._boltAz, boltSeed: this._boltSeed, stormAz: this.sim.stormAz };
  }

  setQuality(q: 'high' | 'medium' | 'low'): void {
    this._quality = q;
  }

  /** Current smoothed weather. */
  get outputs(): WeatherOutputs { return this.sim.out; }
  /** Lightning flash level 0–1. */
  get flash(): number { return this._flash; }

  update(f: WeatherFrameInput): WeatherOutputs {
    const low = this._quality === 'low';
    const mode: WeatherMode = low ? 'off' : f.mode;
    const vdt = f.dt * Math.max(1, f.speed || 1);
    if (f.region !== undefined) this.sim.region = f.region;
    const o = this.sim.update(vdt, f.season, f.hour, mode);
    const sh = Math.max(0, Math.min(1, f.sheltered ?? 0)), open = 1 - sh;
    if (f.windFloor) o.wind = Math.max(o.wind, Math.min(1, f.windFloor));
    // a blizzard (strong wind in a snow spell) is a whiteout: the air itself goes white, the far field disappears
    if ((f.windFloor ?? 0) > 0.6 && o.snow > 0.3) o.fog = Math.max(o.fog, 0.95 * Math.min(1, o.snow / 0.6));
    // glaze builds and melts slowly (about a minute of drawn time), never an instant swap
    this._glaze += (Math.min(1, f.glaze ?? 0) - this._glaze) * (1 - Math.exp(-vdt / 40));
    WX_GLAZE.value = this._glaze * open;
    this._heat += (Math.min(1, f.heat ?? 0) - this._heat) * (1 - Math.exp(-vdt / 30));
    WX_HEAT.value = low ? 0 : this._heat * open;
    this._time = (this._time + f.dt) % 3600;
    WEATHER_NOW.kind = mode === 'off' ? 'clear' : mode === 'auto' ? this.sim.kind : mode;
    WEATHER_NOW.mode = mode;

    // ── Surface uniform ──────────────────────────────────────────────────────
    WX_VALUE.x = Math.min(1, Math.max(o.wetness, f.eventWetness * 0.75, this._glaze * 0.9)) * open;
    // Rain washes lying snow off: a rainy scene never shows snow
    const cover = low ? 0 : f.ashCover ?? 0;
    const snowCover = snowShownUnderRain(Math.max(o.snowCover * (f.snowAllow ?? 1), f.snowBase ?? 0), o.rain, mode, this._glaze);
    WX_VALUE.y = Math.max(snowCover, cover) * open;
    // (ash wins where it lies thicker than the snow; a winter's snow under it still shows as grey ash)
    WX_ASH.value = cover > 0 ? cover / Math.max(cover, snowCover, 1e-3) : 0;
    WX_VALUE.z = o.rain * open;
    WX_VALUE.w = this._time;

    // ── Lightning ────────────────────────────────────────────────────────────
    // Near strikes (storm overhead) flash the whole scene and draw a bolt;
    // a distant cell flickers inside its anvil with the odd bolt under it.
    this._flash = decayFlash(this._flash, f.dt, 4.5);
    this._skyFlash = decayFlash(this._skyFlash, f.dt, 5);
    this._boltT -= f.dt;
    // the bolt flickers (return strokes) for ~0.35 s
    this._bolt = this._boltT > 0 ? (Math.sin(this._boltT * 60) > -0.3 ? 1 : 0.25) * Math.min(1, this._boltT / 0.1) : 0;
    if (this.qaHoldFlash > 0) { this._flash = this._skyFlash = this.qaHoldFlash; this._boltT = Math.max(this._boltT, 0.12); this._bolt = 1; }   // (QA: a held strike, so a screenshot can catch it)
    if (!low && o.storm > 0.6 && o.rain > 0.6) {
      this._nextFlash -= f.dt;
      if (this._nextFlash <= 0) {
        this._flashSeq++;
        const r = hash01(this._flashSeq, 91);
        this._flash = 0.7 + 0.3 * r;
        this._skyFlash = 1;
        if (r < 0.6) this._strike(this.sim.stormAz + (hash01(this._flashSeq, 7) - 0.5) * 4.5);
        this._nextFlash = 4 + r * 10;
      }
    }
    if (!low && o.distantStorm > 0.25) {
      this._nextDistant -= f.dt;
      if (this._nextDistant <= 0) {
        this._flashSeq++;
        const r = hash01(this._flashSeq, 33);
        this._skyFlash = Math.max(this._skyFlash, 0.5 + 0.5 * r);
        if (r < 0.35) this._strike(this.sim.stormAz + (hash01(this._flashSeq, 13) - 0.5) * 0.3);
        // flickers come in bursts: often a quick second flash
        this._nextDistant = r < 0.4 ? 0.25 + r : 2.5 + r * 7 / Math.max(0.4, o.distantStorm);
      }
    }

    // ── Fog banks ────────────────────────────────────────────────────────────
    const vb = f.valleyBank;
    const bank = low ? 0 : vb ? vb.amount : Math.max(0, Math.min(1, (o.fog - 0.2) / 0.6)) * (f.fogBankScale ?? 1) * (0.25 + 0.75 * weatherFogAerialScale(f.camera.position.y)) * open;
    this._bank.visible = bank > 0.01;
    if (this._bank.visible) {
      const bu = this._bankMat.uniforms;
      bu.uBank.value = bank;
      bu.uTime.value = this._time;
      const fog = this._scene.fog as THREE.FogExp2 | null;
      if (fog) (bu.uColor.value as THREE.Color).copy(fog.color).multiplyScalar(1.08);
      if (!f.ground) { this._bank.position.set(f.focus.x, vb ? vb.y - 0.9 : 0, f.focus.z); }
      else this._layBank(f.focus.x, f.focus.z, f.ground, vb ? vb.y - 0.9 : null);
      (bu.uCenter.value as THREE.Vector3).set(f.focus.x, 0, f.focus.z);
    }

    // ── Precipitation particles ──────────────────────────────────────────────
    const ash = low ? 0 : f.ash ?? 0;
    const precip = Math.max(mode === 'snow' ? o.snow : mode === 'rain' ? o.rain : Math.max(o.rain, o.snow), ash) * open;
    // mist: where there is no rain or snow, a fog the camera stands in sends fine droplets drifting past (the snow-flake draw, a third the size, hardly falling)
    const mist = low ? 0 : (f.mist ?? 0), misty = mist > 0.05 && precip < 0.05;
    const amount = misty ? mist * 0.3 : precip;
    const max = PRECIP_MAX[this._quality];
    const count = Math.floor(max * Math.min(1, amount * 1.15 + o.wind * (mode === 'snow' || o.snow > o.rain ? 0.3 : 0.1)));   // (a blizzard's wind fills the air with flakes)
    if (count < 30 || low) {
      this._mesh.visible = false;
      return sh > 0.01 ? this._sheltered(o, sh) : o;
    }
    // A forced Settings mode decides the particle type outright: while the
    // sim eases from a previous rain spell into forced snow (or the season
    // isn't winter) the lingering rain must not win and draw rain streaks.
    const snowy = misty || ash > Math.max(o.rain, o.snow) ? true : mode === 'snow' ? true : mode === 'rain' ? false : o.snow > o.rain;
    const u = this._mat.uniforms;
    u.uTime.value = this._time;
    u.uSnow.value = snowy ? 1 : 0;
    u.uSleet.value = snowy ? 0 : this._glaze;
    const ac = ash > Math.max(o.rain, o.snow) ? f.ashColor ?? [0.52, 0.5, 0.48] : null;
    // blown dust (tan) is a fine, dull grit streaming sideways; ash (grey) keeps its big soft flakes. Big bright tan dots read as snow.
    const grit = !!ac && ac[0] > ac[2] * 1.5;
    const blizzard = (f.windFloor ?? 0) > 0.6 && snowy && !ac && !misty;
    u.uSize.value = misty ? 0.4 : grit ? 0.75 : ac ? 1.7 : blizzard ? 1.6 : 1;
    u.uNear.value = blizzard ? 1 : 0;
    (u.uBox.value as THREE.Vector3).set(blizzard ? 16 : 32, blizzard ? 10 : 18, blizzard ? 16 : 32);   // (a smaller box for the same flakes: a blizzard's air is thick with them)
    u.uDrift.value = misty ? 0.25 : 1;
    u.uOpacity.value = misty ? 0.35 : grit ? 0.6 : snowy ? 0.9 : 0.36 + 0.24 * o.rain;   // (rain was a thin scatter of faint streaks at the eye)
    // Light level: precipitation is lit by the (dim, overcast) sky
    const lit = 1 - 0.62 * f.night;   // (rain and snow at night still catch the window light and the sky glow: at 0.8 the streaks vanished)
    const dim = grit ? 0.75 : 1;
    const ic = snowy ? 0 : this._glaze;   // freezing rain is paler and bluer than rain
    (u.uColor.value as THREE.Color).setRGB(
      (ac ? ac[0] * dim : snowy ? 0.95 : 0.70 + 0.14 * ic) * lit + this._flash * 0.6,
      (ac ? ac[1] * dim : snowy ? 0.96 : 0.75 + 0.13 * ic) * lit + this._flash * 0.6,
      (ac ? ac[2] * dim : snowy ? 1.0 : 0.84 + 0.1 * ic) * lit + this._flash * 0.6,
    );
    // Wind: rain slants in a gust front; snow squalls drive the flakes sideways
    (u.uWind.value as THREE.Vector2).set(snowy ? 0.3 + o.wind * 2.6 : 1.1 + o.rain * 1.2 + o.wind * 1.6, snowy ? 0.15 + o.wind * 0.8 : 0.5 + o.wind * 0.5);
    // Box between the camera and what it looks at, so the near view fills
    const cam = f.camera;
    const dist = cam.position.distanceTo(this._tmp.set(f.focus.x, 0, f.focus.z));
    const along = Math.min(dist * 0.45, 18);
    cam.getWorldDirection(this._center).multiplyScalar(along).add(cam.position);
    (u.uCenter.value as THREE.Vector3).copy(this._center);
    this._geo.instanceCount = count;
    this._mesh.visible = true;
    return sh > 0.01 ? this._sheltered(o, sh) : o;
  }

  private readonly _shelOut = {} as WeatherOutputs;
  /** The outputs as seen from under a roof: a copy (the sim keeps easing its own), with the wet things scaled down. */
  private _sheltered(o: WeatherOutputs, sh: number): WeatherOutputs {
    const r = Object.assign(this._shelOut, o), k = 1 - sh;
    r.rain *= k; r.snow *= k; r.fog *= k; r.storm *= k; r.wetness *= k; r.snowCover *= k;
    return r;
  }

  /** QA: fire a near strike now (full scene flash, sky flash and a visible bolt), so a screenshot can catch it. */
  qaStrike(az = this.sim.stormAz, hold = 0): void { this._flash = 1; this._skyFlash = 1; this.qaHoldFlash = hold; this._strike(az); }
  /** QA: 0-1, a flash held at this level every frame until set back to 0 (qaStrike(az, level) sets it). */
  qaHoldFlash = 0;

  /** Start a visible lightning bolt at an azimuth (radians). */
  private _strike(az: number): void {
    this._boltT = 0.35;
    this._boltAz = az;
    this._boltSeed = (this._boltSeed + 17.3) % 997;
  }

  /**
   * The sheets and the ground. Fog of the weather lies along the land: the sheets' vertices follow the ground (the highest of a vertex and its four
   * neighbours, so a rise between two vertices does not poke through). A valley bank's sheets ride its flat lid instead and fade out where the
   * ground stands up through it. Either way the mesh sits on the cell grid under the view, so a hillside meets the fog in a soft fade instead of
   * cutting it along a hard line. Redone when the view crosses a cell, the lid moves or every ten seconds (the ground is graded as the game goes).
   */
  private _layBank(fx: number, fz: number, ground: (x: number, z: number) => number, lid: number | null): void {
    const sx = Math.round(fx / BANK_CELL) * BANK_CELL, sz = Math.round(fz / BANK_CELL) * BANK_CELL;
    this._bank.position.set(sx, lid ?? 0, sz);
    const lidKey = lid ?? -1e9;
    if (sx === this._bankSnap[0] && sz === this._bankSnap[1] && this._time - this._bankGroundAt < 10 && Math.abs(lidKey - this._bankLid) < 0.05) return;
    this._bankSnap = [sx, sz]; this._bankGroundAt = this._time; this._bankLid = lidKey;
    const n1 = BANK_N + 1, h = new Float32Array(n1 * n1), half = BANK_SIZE / 2, per = n1 * n1;
    for (let j = 0; j < n1; j++) for (let i = 0; i < n1; i++) h[j * n1 + i] = ground(sx - half + i * BANK_CELL, sz - half + j * BANK_CELL);
    for (let j = 0; j < n1; j++) for (let i = 0; i < n1; i++) {
      let m = h[j * n1 + i];
      if (i > 0) m = Math.max(m, h[j * n1 + i - 1]);
      if (i < BANK_N) m = Math.max(m, h[j * n1 + i + 1]);
      if (j > 0) m = Math.max(m, h[(j - 1) * n1 + i]);
      if (j < BANK_N) m = Math.max(m, h[(j + 1) * n1 + i]);
      for (let l = 0; l < 5; l++) {
        const k = l * per + j * n1 + i;
        if (lid === null) { this._bankGround[k] = m; this._bankFade[k] = 1; }
        else {
          // the lid is the sheet's own height (layer l stands 0.25 + 0.55 l above it): fade as the ground comes within a couple of units of it
          this._bankGround[k] = 0;
          const clear = lid + 0.25 + 0.55 * l - h[j * n1 + i];
          this._bankFade[k] = Math.min(1, Math.max(0, (clear - 0.2) / 2.2));
        }
      }
    }
    (this._bankGeo.getAttribute('aGround') as THREE.BufferAttribute).needsUpdate = true;
    (this._bankGeo.getAttribute('aFade') as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this._scene.remove(this._bank);
    this._bankGeo.dispose();
    this._bankMat.dispose();
    this._scene.remove(this._mesh);
    this._geo.dispose();
    this._mat.dispose();
    WX_VALUE.x = WX_VALUE.y = WX_VALUE.z = 0; WX_ASH.value = 0; WX_GLAZE.value = 0; WX_HEAT.value = 0;
  }
}
