/**
 * fireMask — where a wildfire's line runs over the ground, the one answer for the CPU and the shaders. The line crosses the place along a bearing: everything
 * on its far side (`fireS` > 0) is burned, everything ahead of it still lives. It is uneven (long bows, fingers, small jags), its wings lag behind its head and
 * it runs ahead on high ground, as a fire does. `game/fx/FireFront.ts` roots the flames on it; every surface that dies in a ruined world asks `seaBurntK`, and
 * the ground, the trees and the walls near the line take its light from `seaFireLight` (a few sums in the shared surface patch: no lamp, no pass, no memory).
 * Off (`uFireA.w` = 0) nothing is masked: every other ruined world is ruined everywhere.
 */
type V4 = { x: number; y: number; z: number; w: number };
/** uFireA = (bearing x, bearing z, offset, 0 = off or 1 + the ash falling ahead of it); uFireB = (the head's place across the line, seed phase, light 0..1, coals 0..1). */
const A: V4 = { x: 0, y: -1, z: 0, w: 0 };
const B: V4 = { x: 0, y: 0, z: 0, w: 0 };
export const FIRE_UNIFORMS = { uFireA: { value: A }, uFireB: { value: B } } as const;

/** How far the line runs ahead on higher ground (units per unit of height), how fast its wings fall back, where they stop doing so, and how far from its head flames stand. */
export const FIRE_CLIMB = 0.8, FIRE_WING = 0.0026, FIRE_WING_MAX = 60, FIRE_HALF = 58;
/** The line's own unevenness: amplitude, frequency and phase (times the seed's) of each wave. */
const WAVES = [[2.6, 0.093, 1], [1.7, 0.214, 2.3], [0.9, 0.51, 3.7], [0.4, 1.27, 5.1], [0.16, 2.33, 7.9], [0.1, 4.1, 9.7], [0.05, 6.7, 11.3]] as const;

export interface FireLine { dx: number; dz: number; /** The head's distance along the bearing from the camp, camp height included. */ c: number; u0: number; ph: number }

/** The line `d` units from the camp (cx, cz; its ground at cy) along the bearing (dx, dz); negative once it has passed over. */
export function fireLine(seed: number, dx: number, dz: number, cx: number, cz: number, d: number, cy = 0): FireLine {
  return { dx, dz, c: cx * dx + cz * dz + d + FIRE_CLIMB * cy, u0: cz * dx - cx * dz, ph: (Math.abs(seed) * 0.731) % 6.2832 };
}
/** How far the line lies behind its head `du` units across. */
export function fireLag(ph: number, du: number): number {
  const w = Math.min(Math.abs(du), FIRE_WING_MAX);
  let v = FIRE_WING * w * w;
  for (const [a, f, p] of WAVES) v += a * Math.sin(du * f + ph * p);
  return v;
}
/** Signed distance past the line (> 0 burned, < 0 still ahead of it). */
export const fireS = (l: FireLine, x: number, y: number, z: number): number => x * l.dx + z * l.dz + FIRE_CLIMB * y - l.c - fireLag(l.ph, z * l.dx - x * l.dz - l.u0);

/** The point of the line `du` across from its head, `off` units past it, on the ground. */
export function firePoint(l: FireLine, du: number, off: number, ground: (x: number, z: number) => number): { x: number; y: number; z: number } {
  const u = l.u0 + du, want = l.c + fireLag(l.ph, du) + off;
  let v = want, x = 0, z = 0, y = 0;
  for (let i = 0; i < 6; i++) {   // (the ground moves the line and the line moves over the ground: half steps settle it)
    x = l.dx * v - l.dz * u; z = l.dz * v + l.dx * u; y = ground(x, z);
    v += (want - FIRE_CLIMB * y - v) * (i ? 0.6 : 1);
  }
  x = l.dx * v - l.dz * u; z = l.dz * v + l.dx * u;
  return { x, y: ground(x, z), z };
}

/** Once a frame: the line now (null = no mask), how much ash its smoke drops on the land ahead of it (0..1), the light it throws (0..1) and how much of it still glows as coals. */
export function writeFireMask(l: FireLine | null, ash = 0, light = 0, coals = 0): void {
  if (!l) { A.w = 0; B.z = B.w = 0; return; }
  A.x = l.dx; A.y = l.dz; A.z = l.c; A.w = 1 + Math.max(0, Math.min(1, ash));
  B.x = l.u0; B.y = l.ph; B.z = light; B.w = coals;
}

const f = (n: number): string => n.toFixed(4);
/** The same line in GLSL (both stages; goes with the shared season uniforms). */
export const FIRE_DECL = /* glsl */`
uniform vec4 uFireA;
uniform vec4 uFireB;
float seaFireS( vec3 p ) {
  float du = p.z * uFireA.x - p.x * uFireA.y - uFireB.x, w = min( abs( du ), ${f(FIRE_WING_MAX)} );
  return dot( p.xz, uFireA.xy ) + ${f(FIRE_CLIMB)} * p.y - uFireA.z - ${f(FIRE_WING)} * w * w${WAVES.map(([a, q, p]) => ` - ${f(a)} * sin( du * ${f(q)} + uFireB.y * ${f(p)} )`).join('')};
}
/** 0-1: the fire has been over this ground (1 everywhere when no line is drawn). */
float seaBurntK( vec3 p ) { return uFireA.w < 0.5 ? 1.0 : smoothstep( -0.35, 0.5, seaFireS( p ) ); }
/** The same for a crown: ahead of the line the leaves still take the dust of its smoke (a clean summer green under that sky read as lime). */
float seaBurntLeafK( vec3 p ) { return max( seaBurntK( p ), 0.34 * ( uFireA.w - 1.0 ) ); }
/** The line's light on a surface at p facing n: strong and close at its foot, a broad faint wash beyond, more on the side that faces it. */
vec3 seaFireLight( vec3 p, vec3 n ) {
  float s = seaFireS( p ), du = p.z * uFireA.x - p.x * uFireA.y - uFireB.x;
  vec3 l = normalize( vec3( uFireA.x * -sign( s ), 0.45, uFireA.y * -sign( s ) ) );
  float k = 3.2 * exp( -0.16 * s * s ) + 1.1 / ( 1.0 + 0.03 * s * s ) + 0.5 / ( 1.0 + 0.0012 * s * s ) * clamp( dot( n, l ) * 0.7 + 0.3, 0.0, 1.0 );
  return vec3( 1.0, 0.36, 0.075 ) * k * uFireB.z * ( 1.0 - smoothstep( ${f(FIRE_HALF * 0.75)}, ${f(FIRE_HALF * 1.2)}, abs( du ) ) );
}
`;
