/**
 * FireFront: the wildfire's line on the ground, day and night. A view-layer look (no sim state, no save): one narrow, uneven line of flames rooted on the
 * terrain (`engine/world/season/fireMask.ts` says where it runs, and the same answer in the shaders makes the land black behind it, leaves it alive ahead of
 * it, lights the ground and the walls near it and leaves coals in the black), smoke that rises all along it and shears off with the wind, and embers. Three
 * draws (flame cards, smoke puffs, ember specks) and no lights; unaffected by fog so it reads through the smoke at noon and is the brightest thing in the
 * frame at night. The flames cover what is behind them instead of adding to it: hundreds of additive discs summed to a white sheet from above.
 *
 * `firePose` is the line's day by day: it comes nearer through the warning, stands on the hills until the sim says the front has passed over (`fire_front`),
 * runs over the place in half a day and dies out on the land beyond, with a last ember three days after it passed. The rules of the fire are the sim's.
 * The plans and the pose are pure (FireFront.test.ts); the class only holds the buffers.
 */
import * as THREE from 'three';
import { FIRE_HALF, fireLine, firePoint, writeFireMask, type FireLine } from '../../engine/world/season/fireMask';
import { flameSprite, puffSprite, sparkSprite } from '../../engine/world/fx/fxSprites';
import type { GameState } from '../../sim/state';
import { FRONT_LATEST_DAY } from '../../sim/fireResponse';

/** A flame card: `du` across the line from its head, `off` past the line, `w` by `h` units, `tongue` = one tall flame and not a stretch of low ones, `rank` 0-1 = the last to go out. */
export interface FirePoint { du: number; off: number; x: number; z: number; w: number; h: number; phase: number; heat: number; tongue: boolean; rank: number }

/** Bearing in the sky's convention (0 = south, +z; pi = north, -z) to a unit step on the ground. */
export const bearingDir = (az: number): [number, number] => [Math.sin(az), Math.cos(az)];
const FLAT = (): number => 0;
const rand = (seed: number, a: number, b: number) => (i: number): number => { const v = Math.sin((seed + a) * b + i * 12.9898) * 43758.5453; return v - Math.floor(v); };
const lineAt = (seed: number, az: number, cx: number, cz: number, d: number): FireLine => { const [dx, dz] = bearingDir(az); return fireLine(seed, dx, dz, cx, cz, d); };

/** How much there is to burn `du` across the line, 0 (short grass) to 1 (a thicket): the flames stand tall or creep by it. */
export function fuelAt(seed: number, du: number): number {
  const f = 0.5 + 0.27 * Math.sin(du * 0.19 + seed * 1.7) + 0.2 * Math.sin(du * 0.47 + seed * 0.6 + 1) + 0.13 * Math.sin(du * 1.13 + seed * 2.9);
  return Math.max(0, Math.min(1, f));
}

/** The flames of the line `radius` from the camp: `n` places along it, close enough to join, one card deep, a few spot fires ahead and small ones behind (deterministic from the seed). */
export function fireFrontPlan(seed: number, az: number, cx: number, cz: number, radius = 44, n = 210): FirePoint[] {
  const r = rand(seed, 3, 91.7), l = lineAt(seed, az, cx, cz, radius), out: FirePoint[] = [];
  const put = (du: number, off: number, w: number, h: number, i: number, tongue: boolean, rank: number, heat = 1): void => {
    const p = firePoint(l, du, off, FLAT), end = Math.max(0, 1 - Math.max(0, Math.abs(du) - FIRE_HALF * 0.6) / (FIRE_HALF * 0.4));
    out.push({ du, off, x: p.x, z: p.z, w, h: h * (0.3 + 0.7 * end), phase: r(i + 911), heat, tongue, rank });
  };
  for (let i = 0; i < n; i++) {
    const du = ((i + 0.5 + (r(i) - 0.5) * 0.9) / n - 0.5) * 2 * FIRE_HALF, fuel = fuelAt(seed, du);
    // the low running flames that make the line one line
    put(du, (r(i + 300) - 0.4) * 0.7, 1.3 + 0.9 * r(i + 600), 0.35 + (0.5 + 1.1 * fuel) * fuel * (0.6 + 0.8 * r(i + 900)), i, false, r(i + 1200) * (0.4 + 0.6 * fuel));
    // the tall ones where there is brush or a tree in it
    if (fuel > 0.42 && r(i + 1500) < 0.75 * fuel) put(du + (r(i + 1800) - 0.5) * 0.7, 0.2 + r(i + 2100) * 0.7, 0.8 + 0.6 * r(i + 2400), (1.1 + 2.1 * fuel * fuel) * (0.6 + 0.75 * r(i + 2700)), i + 5000, true, r(i + 3000) * fuel);
  }
  for (let i = 0; i < 9; i++) put((r(i + 3300) - 0.5) * 1.3 * FIRE_HALF, -1.5 - 4.5 * r(i + 3400), 0.6 + 0.5 * r(i + 3500), 0.3 + 0.5 * r(i + 3600), i + 7000, false, 0.5 * r(i + 3700), 0.9);
  for (let i = 0; i < 22; i++) put((r(i + 3800) - 0.5) * 1.6 * FIRE_HALF, 1 + 8 * r(i + 3900) ** 1.6, 0.45 + 0.4 * r(i + 4000), 0.2 + 0.4 * r(i + 4100), i + 8000, false, 0.55 + 0.45 * r(i + 4200), 0.7);
  return out;
}

export interface EmberPoint { du: number; off: number; x: number; z: number; phase: number; speed: number; reach: number; sway: number }

/** Embers lofted off the line: `n` specks along it, each rising and drifting downwind on a loop (deterministic from the seed). */
export function emberPlan(seed: number, az: number, cx: number, cz: number, radius = 44, n = 160): EmberPoint[] {
  const r = rand(seed, 5, 33.1), l = lineAt(seed, az, cx, cz, radius);
  return Array.from({ length: n }, (_, i) => {
    const du = (r(i) - 0.5) * 1.7 * FIRE_HALF, off = (r(i + 30 * 7) - 0.3) * 1.5, p = firePoint(l, du, off, FLAT);
    return { du, off, x: p.x, z: p.z, phase: r(i + 600), speed: 0.08 + 0.16 * r(i + 900), reach: 4 + 14 * r(i + 1200), sway: r(i + 1500) * 6.28 };
  });
}

/** Where an ember is at time `t` (seconds) and how bright: it climbs, slows and blows toward the camp (the unit vector `toward`), fading as it cools. */
export function emberAt(e: EmberPoint, t: number, toward: [number, number]): { x: number; y: number; z: number; glow: number } {
  const life = (e.phase + t * e.speed) % 1;
  const drift = life * life * e.reach, rise = 0.6 + life * (7 + 0.3 * e.reach);
  return { x: e.x + toward[0] * drift + Math.sin(t * 1.3 + e.sway) * 0.35 * life, y: rise, z: e.z + toward[1] * drift + Math.cos(t * 1.1 + e.sway) * 0.35 * life, glow: Math.min(1, life * 12) * (1 - life) * (0.7 + 0.3 * Math.sin(t * 17 + e.sway * 5)) };
}

/** One puff of smoke: it leaves the ground at (fx, fz) and is drawn `shade` of the way through its climb (0 = at the fire, 1 = thinned to nothing), at x, z and `rise` over the ground. */
export interface SmokePuff { du: number; off: number; fx: number; fz: number; x: number; z: number; rise: number; size: number; shade: number; /** How high its column climbs (1 = the usual). */ body: number; /** Part of the low bank between the columns (`smokeBank`). */ bank?: boolean }

/** Smoke climbs fast off the fire and bends over; the wind has the more of it the higher it is. (The same sums are in SMOKE_VERT.) */
const SMOKE_TOP = 25, SMOKE_REACH = 40;
export const smokeRise = (life: number, body: number): number => 0.8 + SMOKE_TOP * body * (1 - Math.pow(1 - life, 1.7));
export const smokeDrift = (life: number): number => SMOKE_REACH * Math.pow(life, 1.55);

/** The smoke off the line: `plumes` uneven columns along it, each `puffs` puffs that climb, widen and shear downwind (`wind`, a unit step; away from the camp when nobody says). */
export function smokePlan(seed: number, az: number, cx: number, cz: number, radius = 44, plumes = 9, puffs = 34, wind: readonly [number, number] = bearingDir(az)): SmokePuff[] {
  const r = rand(seed, 11, 61.3), l = lineAt(seed, az, cx, cz, radius), out: SmokePuff[] = [];
  for (let i = 0; i < plumes; i++) {
    const at = ((i + 0.5 + (r(i) - 0.5) * 0.7) / plumes - 0.5) * 1.75 * FIRE_HALF, body = 0.45 + 0.35 * fuelAt(seed, at) + 0.45 * r(i + 60);
    for (let k = 0; k < puffs; k++) {
      const shade = k / (puffs - 1), du = at + (r(i * 97 + k + 200) - 0.5) * 1.9 * FIRE_HALF / plumes * 2, off = 0.5 + r(i * 97 + k + 1200) * 2.5, p = firePoint(l, du, off, FLAT), b = body * (0.8 + 0.4 * r(i * 97 + k + 2200)), drift = smokeDrift(shade);
      out.push({ du, off, fx: p.x, fz: p.z, x: p.x + wind[0] * drift, z: p.z + wind[1] * drift, rise: smokeRise(shade, b), size: 0.7 + 0.6 * r(i * 97 + k + 3200), shade, body: b });
    }
  }
  return out;
}

/** The low bank of smoke along the line between the feet of the columns: one uneven curtain and not a row of separate dark balls. `shade` stays near 0: it never gets off the ground. */
export function smokeBank(seed: number, az: number, cx: number, cz: number, radius = 44, n = 54): SmokePuff[] {
  const r = rand(seed, 23, 47.9), l = lineAt(seed, az, cx, cz, radius);
  return Array.from({ length: n }, (_, i) => {
    const du = ((i + 0.5) / n - 0.5) * 2 * FIRE_HALF, off = 0.6 + 1.6 * r(i + 70), p = firePoint(l, du, off, FLAT);
    return { du, off, fx: p.x, fz: p.z, x: p.x, z: p.z, rise: 1 + 2.2 * r(i + 140), size: 5.5 + 4.5 * r(i + 210), shade: 0.05 + 0.2 * r(i + 280), body: 0.5, bank: true };
  });
}

/** Days after it passed over that the last flame is out, and how long it takes to cross the place. */
export const EMBER_LAST = 3, FRONT_CROSS = 0.45;
export interface FirePose { /** The head's distance from the camp toward the bearing it came from (negative once it is past). */ d: number; /** 0-1: how strongly it burns. */ level: number; /** 0-1: how far the place itself has burned over. */ over: number }

/**
 * The line `days` after the hit (negative before it): `warnDays` of warning, and the day it passed over the place (null: it has not yet). It is a glow far
 * off through the warning, the full line until it has passed, and dies on the far side; nothing burns `EMBER_LAST` days after it passed.
 */
export function firePose(days: number, warnDays = 14, passed: number | null = FRONT_LATEST_DAY): FirePose {
  const near = (t: number): number => 52 - 9 * Math.min(1, Math.max(0, t) / 3);
  if (days < -warnDays) return { d: 84, level: 0, over: 0 };
  if (days < 0) { const f = 1 + days / warnDays; return { d: 84 - 32 * f, level: (0.3 + 0.35 * f) * Math.min(1, f * 8), over: 0 }; }
  const p = passed === null ? -1 : days - passed;
  if (p < 0) return { d: near(days), level: 1, over: 0 };
  const c = Math.min(1, p / FRONT_CROSS), from = near(passed ?? 0);
  return { d: from + (-44 - from) * c - 12 * Math.min(EMBER_LAST, Math.max(0, p - FRONT_CROSS)), level: Math.max(0, Math.min(1, 1 - (p - 0.8) / (EMBER_LAST - 0.8))), over: c };
}
/** How strong the front is (`firePose`). */
export const fireFrontLevel = (days: number, warnDays = 14, passed: number | null = FRONT_LATEST_DAY): number => firePose(days, warnDays, passed).level;

/**
 * The day after the hit the front passed over, as far as the save knows (null: it has not). The sim marks that it did (`fire_front`) and dates it only when
 * something burned; otherwise the day the page first `seen` it stands in, and for a save opened later the earliest day it can have been.
 */
export function frontPassed(g: Pick<GameState, 'disaster' | 'clock'>, seen: number | null = null): number | null {
  const d = g.disaster;
  if (d.kind !== 'wildfire' || !d.done?.includes('fire_front')) return null;
  const am = d.fx?.aftermath as { day0?: number; src?: string } | undefined;
  if (am?.src === 'wildfire' && Number.isFinite(am.day0)) return Math.max(0, Math.min(FRONT_LATEST_DAY, (am.day0 as number) - d.hitAt));
  return Math.max(0, Math.min(FRONT_LATEST_DAY, seen ?? 0));
}

/** The hottest colors a flame may take, core to rim (linear). The layer is drawn over, never summed, so this is also the brightest the front gets however many tongues overlap. */
export const FLAME_RAMP = { core: [1, 0.58, 0.05], body: [0.95, 0.23, 0.01], rim: [0.42, 0.03, 0.004] } as const;
const v3 = (c: readonly number[]): string => `vec3( ${c.map(v => v.toFixed(4)).join(', ')} )`;
const NOISE = /* glsl */`
  float h2( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5 ); }
  float vn( vec2 q ) { vec2 i = floor( q ), f = fract( q ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h2( i ), h2( i + vec2( 1.0, 0.0 ) ), f.x ), mix( h2( i + vec2( 0.0, 1.0 ) ), h2( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }
`;

/** A card stands on the ground and turns to the camera about its foot; seen from above it leans back, so the line keeps its flames and they stay where they burn. */
const FLAME_VERT = /* glsl */`
  attribute vec3 iFoot; attribute vec4 iCard; attribute vec3 iBurn;
  uniform float uLevel; uniform vec4 uGap; uniform vec2 uWind; varying vec2 vQ; varying float vSeed; varying float vW; varying float vH; varying float vTongue; varying float vHeat;
  void main() {
    vec3 to = cameraPosition - iFoot; float flat_ = max( 1e-3, length( to.xz ) ), look = to.y / length( to );
    vec3 back = vec3( to.x / flat_, 0.0, to.z / flat_ ), right = vec3( back.z, 0.0, -back.x );
    // a dying line breaks up: the lowest ranks go out first, and what is left burns lower; no flame stands between the houses
    float on = smoothstep( 0.0, 0.12, iBurn.z - ( 1.0 - uLevel ) * 1.05 + 0.06 ) * smoothstep( uGap.z, uGap.z + 4.0, distance( iFoot.xz, uGap.xy ) );
    float h = iCard.y * ( 0.4 + 0.6 * uLevel ) * on;
    vec3 up = normalize( vec3( 0.0, 1.0, 0.0 ) - back * 0.85 * look * max( look, 0.0 ) );
    vec3 p = iFoot + back * 0.12 + right * position.x * iCard.x * ( 0.4 + 0.6 * on ) + up * ( position.y * h - 0.06 ) + vec3( uWind.x, 0.0, uWind.y ) * 0.32 * h * position.y * position.y;
    vQ = vec2( position.x + 0.5, position.y ); vSeed = iCard.z; vHeat = iCard.w; vW = iCard.x; vH = h; vTongue = iBurn.x;
    gl_Position = on < 0.01 ? vec4( 2.0, 2.0, 2.0, 1.0 ) : projectionMatrix * viewMatrix * vec4( p, 1.0 );
  }
`;
const FLAME_FRAG = /* glsl */`
  uniform sampler2D uFlame; uniform float uTime; uniform float uNight;
  varying vec2 vQ; varying float vSeed; varying float vW; varying float vH; varying float vTongue; varying float vHeat;
  ${NOISE}
  void main() {
    float sd = vSeed * 91.0, v = vQ.y, t, a;
    float n1 = vn( vec2( v * 3.0 - uTime * ( 1.6 + 1.2 * h2( vec2( sd, 1.0 ) ) ), sd ) ), n2 = vn( vec2( v * 8.0 - uTime * 3.6, sd * 1.7 + 5.0 ) );
    if ( vTongue > 0.5 ) {
      // a tall flame: the shared sprite, its sides torn by scrolling noise that grows toward the tip, so no two match
      vec2 uv = vec2( 0.5 + ( vQ.x - 0.5 ) * 1.1 + ( ( n1 - 0.5 ) * 0.6 + ( n2 - 0.5 ) * 0.28 ) * ( 0.1 + v ), v * ( 1.0 + ( vn( vec2( vQ.x * 5.0 + sd, uTime * 2.4 + sd ) ) - 0.5 ) * 0.5 * v ) );
      t = texture2D( uFlame, uv ).a * step( 0.0, uv.x ) * step( uv.x, 1.0 ) * step( uv.y, 1.0 );
    } else {
      // a stretch of low flames: one foot on the ground, many licking tips whose heights run up and down
      float x = vQ.x * vW * 2.6 + sd + ( vn( vec2( vQ.x * 4.0 + sd, v * 2.5 * vH - uTime * 2.3 ) ) - 0.5 ) * 1.3 * v;
      float tip = 0.2 + 0.55 * vn( vec2( x, uTime * 1.5 + sd ) ) + 0.35 * vn( vec2( x * 2.7, uTime * 2.7 ) );
      tip *= smoothstep( 0.0, 0.3, vQ.x ) * smoothstep( 1.0, 0.7, vQ.x );
      t = smoothstep( 0.0, 0.45, tip - v ) * ( 0.65 + 0.5 * vn( vec2( x * 1.6, v * 4.0 * vH - uTime * 3.1 ) ) );
    }
    float heat = clamp( t * ( 1.2 - v * 1.05 ) * ( 0.6 + 0.5 * vHeat ) + ( n2 - 0.5 ) * 0.3, 0.0, 1.0 );
    vec3 col = mix( ${v3(FLAME_RAMP.rim)}, ${v3(FLAME_RAMP.body)}, smoothstep( 0.08, 0.5, heat ) );
    col = mix( col, ${v3(FLAME_RAMP.core)}, smoothstep( 0.62, 1.0, heat ) );
    a = smoothstep( 0.04, 0.45, t ) * ( 1.0 - 0.45 * v ) * 0.94;
    if ( a < 0.004 ) discard;
    col *= mix( vec3( 1.0 ), vec3( 1.45, 1.65, 0.5 ), uNight );   // (the night grade cools and flattens: brighter and more yellow going in, it comes out as fire and not as pink paper)
    gl_FragColor = vec4( col, a );
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** A puff's climb runs in the shader (`smokeRise`, `smokeDrift`), so the smoke moves up its columns; soot-dark at the fire, lit orange from under, ash gray and thin above. */
const SMOKE_VERT = /* glsl */`
  attribute vec4 aPuff; attribute float aBank;
  uniform float uScale; uniform float uTime; uniform float uNight; uniform float uLevel; uniform vec2 uWind;
  varying vec3 vC; varying float vRot; varying float vK; varying float vFoot;
  void main() {
    float life = aBank > 0.5 ? aPuff.x : fract( aPuff.x + uTime * 0.011 ), body = aPuff.y, lump = 0.75 + 0.5 * fract( aPuff.w * 7.13 );
    float rise = aBank > 0.5 ? aPuff.y : 0.8 + ${SMOKE_TOP.toFixed(1)} * body * ( 1.0 - pow( 1.0 - life, 1.7 ) ), sway = sin( uTime * 0.35 + aPuff.w * 9.0 );
    vec3 p = position + vec3( uWind.x, 0.0, uWind.y ) * ( ${SMOKE_REACH.toFixed(1)} * pow( life, 1.55 ) * ( 1.0 - aBank ) + 0.5 * sway * ( life + 0.3 * aBank ) ); p.y += rise;
    vRot = aPuff.w; vFoot = 1.0 - 0.65 * smoothstep( 0.1, 0.5, life );
    vK = mix( smoothstep( 0.0, 0.05, life ) * pow( 1.0 - life, 1.25 ), 0.42, aBank );
    vec3 day = mix( vec3( 0.05, 0.042, 0.037 ), vec3( 0.40, 0.355, 0.315 ), smoothstep( 0.04, 0.7, life ) ), dark = mix( vec3( 0.03, 0.021, 0.016 ), vec3( 0.075, 0.05, 0.04 ), life );
    float under = pow( 1.0 - life, 5.0 ) * mix( 0.13, 0.5 * ( 1.0 - 0.55 * aBank ), uNight ) * uLevel;
    vC = mix( day, dark, uNight ) * lump + vec3( 1.0, 0.38, 0.06 ) * under + vec3( 1.0, 0.4, 0.13 ) * 0.09 * uNight * uLevel * exp( -3.0 * life );
    vec4 mv = modelViewMatrix * vec4( p, 1.0 );
    gl_PointSize = min( 620.0, aPuff.z * mix( 5.5 + 19.0 * life, 1.0, aBank ) * uScale * 1.15 / max( 0.5, -mv.z ) );
    gl_Position = projectionMatrix * mv;
  }
`;
const SMOKE_FRAG = /* glsl */`
  uniform sampler2D uPuff; uniform float uOp; uniform float uTime; varying vec3 vC; varying float vRot; varying float vK; varying float vFoot;
  ${NOISE}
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
    float nz = 0.62 * vn( r * 4.0 + vec2( vRot * 3.7, vRot * 1.9 ) ) + 0.38 * vn( r * 11.0 + vec2( vRot * 5.3, vRot * 2.3 ) );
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

/** The wind every column of smoke in the game leans with (Atmosphere's drift), bent toward the place: a fire comes down the wind. */
const GAME_WIND: [number, number] = [0.966, 0.258];
export function fireWind(dx: number, dz: number): [number, number] {
  const x = GAME_WIND[0] - 0.3 * dx, z = GAME_WIND[1] - 0.3 * dz, n = Math.hypot(x, z) || 1;
  return [x / n, z / n];
}

export class FireFront {
  readonly group = new THREE.Group();
  private readonly flame: THREE.Mesh;
  private readonly smoke: THREE.Points;
  private readonly u: Record<string, THREE.IUniform>;
  private readonly embers: THREE.Points;
  private emb: EmberPoint[] = [];
  private feet: Float32Array = new Float32Array(0);
  private pts: FirePoint[] = [];
  private puffs: SmokePuff[] = [];
  private key = '';
  private laid = '';
  private seen: number | null = null;
  private seenOf = '';
  private readonly wind = new THREE.Vector2(1, 0);

  constructor() {
    // the smoke is drawn first and normally blended (it darkens the sky behind the fire); the flames cover it
    const sz = new THREE.Vector2();
    this.u = { uPuff: { value: puffSprite() }, uFlame: { value: flameSprite() }, uScale: { value: 400 }, uOp: { value: 0.92 }, uTime: { value: 0 }, uLevel: { value: 0 }, uNight: { value: 0 }, uWind: { value: this.wind }, uGap: { value: new THREE.Vector4(0, 0, 13, 0) } };
    const mat = (vertexShader: string, fragmentShader: string, use: string[]): THREE.ShaderMaterial => new THREE.ShaderMaterial({ uniforms: Object.fromEntries(use.map(k => [k, this.u[k]])), vertexShader, fragmentShader, transparent: true, depthWrite: false, fog: false });
    this.smoke = new THREE.Points(new THREE.BufferGeometry(), mat(SMOKE_VERT, SMOKE_FRAG, ['uPuff', 'uScale', 'uOp', 'uTime', 'uLevel', 'uNight', 'uWind']));
    this.smoke.onBeforeRender = r => { const t = r.getRenderTarget(); if (t) sz.set(t.height, t.height); else r.getDrawingBufferSize(sz); this.u.uScale.value = sz.y * 0.5; };
    this.smoke.frustumCulled = false; this.smoke.renderOrder = 7; this.group.add(this.smoke);
    this.flame = new THREE.Mesh(new THREE.InstancedBufferGeometry(), mat(FLAME_VERT, FLAME_FRAG, ['uFlame', 'uTime', 'uLevel', 'uNight', 'uWind', 'uGap']));
    (this.flame.material as THREE.ShaderMaterial).side = THREE.DoubleSide;
    this.flame.frustumCulled = false; this.flame.renderOrder = 8; this.group.add(this.flame);
    this.embers = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ map: sparkSprite(), size: 0.22, sizeAttenuation: true, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.embers.frustumCulled = false; this.embers.renderOrder = 8; this.group.add(this.embers);
    this.group.visible = false;
  }

  /** The line for this game now. Watches the front pass over, for the games whose save does not date it. */
  pose(g: Pick<GameState, 'disaster' | 'clock' | 'seed'>): FirePose {
    const d = g.disaster;
    if (d.kind !== 'wildfire') return { d: 84, level: 0, over: 0 };
    const days = g.clock.t - d.hitAt, of = `${g.seed}|${d.hitAt}`, done = !!d.done?.includes('fire_front');
    if (this.seenOf !== of || !done) { this.seenOf = of; this.seen = done ? 0 : days; } else if (this.seen !== null && this.seen > days) this.seen = 0;   // (the last look at it before it passed)
    return firePose(days, Math.max(1, d.hitAt - d.warnAt), frontPassed(g, this.seen));
  }

  /** Plan it (when the seed or the bearing change), root it on the ground (when the line moves) and light it for this frame. `ground` = the terrain height, `burnt` = the land it leaves is still black, 0-1. */
  update(seed: number, az: number, cx: number, cz: number, pose: FirePose, time: number, ground: (x: number, z: number) => number, night = 0, burnt = 1): void {
    const level = pose.level, on = level > 0.02;
    this.group.visible = on;
    if (!on && burnt <= 0.01) { writeFireMask(null); return; }
    const [dx, dz] = bearingDir(az), d = Math.round(pose.d * 10) / 10, line = fireLine(seed, dx, dz, cx, cz, d, ground(cx, cz));
    const flick = 0.9 + 0.06 * Math.sin(time * 7.3) + 0.04 * Math.sin(time * 17.9 + 1);
    writeFireMask(line, on ? level * (0.22 + 0.78 * night) * flick : 0, on ? Math.min(1, level * 1.4) * (0.5 + 0.5 * night) : 0);
    if (!on) return;
    const key = `${seed}|${az.toFixed(3)}`;
    if (key !== this.key) {
      this.key = key; this.laid = '';
      const [wx, wz] = fireWind(dx, dz); this.wind.set(wx, wz);
      this.pts = fireFrontPlan(seed, az, cx, cz); this.puffs = [...smokeBank(seed, az, cx, cz), ...smokePlan(seed, az, cx, cz, 44, 14, 22, [wx, wz])]; this.emb = emberPlan(seed, az, cx, cz); this.feet = new Float32Array(this.emb.length * 3);
      const attr = (n: number, k: number, v: (i: number) => number[]): THREE.BufferAttribute => { const a = new Float32Array(n * k); for (let i = 0; i < n; i++) a.set(v(i), i * k); return new THREE.BufferAttribute(a, k); };
      const inst = (k: number, v: (i: number) => number[]): THREE.InstancedBufferAttribute => new THREE.InstancedBufferAttribute(attr(this.pts.length, k, v).array, k);
      const f = this.flame.geometry as THREE.InstancedBufferGeometry;
      f.dispose(); f.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3)); f.setIndex([0, 1, 2, 0, 2, 3]);
      f.setAttribute('iFoot', inst(3, () => [0, 0, 0]));
      f.setAttribute('iCard', inst(4, i => { const p = this.pts[i]; return [p.w, p.h, p.phase, p.heat]; })); f.setAttribute('iBurn', inst(3, i => { const p = this.pts[i]; return [p.tongue ? 1 : 0, 0, p.rank]; }));
      f.instanceCount = this.pts.length;
      const s = this.smoke.geometry, n = this.puffs.length;
      s.dispose(); s.setAttribute('position', attr(n, 3, () => [0, 0, 0])); s.setAttribute('aPuff', attr(n, 4, i => { const q = this.puffs[i]; return [Math.min(0.999, q.shade), q.bank ? q.rise : q.body, q.size, (i * 2.399) % 6.2832]; })); s.setAttribute('aBank', attr(n, 1, i => [this.puffs[i].bank ? 1 : 0]));
      const e = this.embers.geometry;
      e.dispose(); e.setAttribute('position', attr(this.emb.length, 3, () => [0, 0, 0])); e.setAttribute('color', attr(this.emb.length, 3, () => [0, 0, 0]));
    }
    // (the ground is asked once for each place, when the line moves, and again now and then: a camp's grading or a late chunk of ground may have moved under it)
    const laid = `${Math.round(cx)}|${Math.round(cz)}|${d}|${Math.floor(time / 5)}`;
    if (laid !== this.laid) {
      this.laid = laid;
      const root = (a: Float32Array | THREE.BufferAttribute | THREE.InterleavedBufferAttribute, list: ReadonlyArray<{ du: number; off: number }>): void => {
        list.forEach((q, i) => { const p = firePoint(line, q.du, q.off, ground); if (a instanceof Float32Array) { a[i * 3] = p.x; a[i * 3 + 1] = p.y; a[i * 3 + 2] = p.z; } else a.setXYZ(i, p.x, p.y, p.z); });
        if (!(a instanceof Float32Array)) (a as THREE.BufferAttribute).needsUpdate = true;
      };
      root(this.flame.geometry.getAttribute('iFoot'), this.pts); root(this.smoke.geometry.getAttribute('position'), this.puffs); root(this.feet, this.emb);
    }
    this.u.uTime.value = time % 1000; this.u.uLevel.value = level; this.u.uNight.value = night; this.u.uOp.value = 0.92 * Math.min(1, 0.15 + level * 1.4);
    (this.u.uGap.value as THREE.Vector4).set(cx, cz, 13, 0);
    // embers: bright specks that climb off the line and blow downwind, the nearest the biggest points of light in the frame at night
    const ep = this.embers.geometry.getAttribute('position') as THREE.BufferAttribute, ec = this.embers.geometry.getAttribute('color') as THREE.BufferAttribute;
    for (let i = 0; i < this.emb.length; i++) {
      const q = this.emb[i], e = emberAt({ ...q, x: this.feet[i * 3], z: this.feet[i * 3 + 2] }, time, [this.wind.x, this.wind.y]), g = e.glow * level * (0.9 + night * 0.3);
      ep.setXYZ(i, e.x, this.feet[i * 3 + 1] + e.y, e.z); ec.setXYZ(i, 1.0 * g, (0.62 - 0.25 * (1 - e.glow)) * g, 0.14 * g);
    }
    ep.needsUpdate = ec.needsUpdate = true;
  }

  dispose(): void {
    writeFireMask(null);
    for (const p of [this.flame, this.smoke, this.embers]) { p.geometry.dispose(); (p.material as THREE.Material).dispose(); }   // (the sprites are shared: fxSprites keeps them)
  }
}
