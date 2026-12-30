/**
 * Blood in the cutscene's fights (pure helpers; the renderer draws them as flat decals in ONE instanced mesh, so the draw-call budget does not
 * grow). The game is for one player, so graphic is the default; Restrained (a View menu choice, remembered) takes it all out and keeps the
 * fall, the grief and the camera exactly as they are. No dismemberment, nothing lingers: the pool stops spreading in seconds.
 * World units: 1 = 6 m, a person is 0.28 tall.
 */
import { mulberry32 } from '../../sim/rng';

export type Violence = 'graphic' | 'restrained';
const KEY = 'cb.violence';
export function getViolence(): Violence { try { return localStorage.getItem(KEY) === 'restrained' ? 'restrained' : 'graphic'; } catch { return 'graphic'; } }
export function setViolence(v: Violence): void { try { localStorage.setItem(KEY, v); } catch { /* private mode */ } }

export interface Blob { x: number; z: number; r: number; /** Stretch along the heading (an elliptical smear). */ stretch: number; rot: number }

/** The pool under a body at `age` seconds after it fell: it takes about ten seconds to spread, then it stops (never past `max`). */
export const poolRadius = (age: number, max: number): number => max * (1 - Math.exp(-Math.max(0, age) / 4));
/** How far a pool spreads (world units, to the rim of its edge): two to three feet across for somebody who bleeds out. */
export const POOL_MAX = { home: 0.07, raider: 0.06 } as const;

/** The rim of a stain at angle `a` for its own number `s`, as a share of its radius: it runs out in lobes, no two alike. The shader draws the same (`STAIN_GLSL`). */
export const stainRim = (a: number, s: number): number => 0.8 + 0.1 * Math.sin(2 * a + s) + 0.06 * Math.sin(3 * a + s * 2.3) + 0.04 * Math.sin(7 * a + s * 4.1);
/** A stain on a floor or a wall lets what is under it show (`STAIN_ALPHA` at its middle, thinner to the rim), so on boards it has their tone and their gaps, and has no edge of its own. `vSoft` is 0 for a flat patch (a bandage, a dropped rifle), else the stain's number. */
export const STAIN_ALPHA = 0.74;
export const STAIN_GLSL = `
        if (vSoft > 0.0) {
          vec2 q = vSpot; float a = atan(q.y, q.x), rim = 0.8 + 0.1 * sin(2.0 * a + vSoft) + 0.06 * sin(3.0 * a + vSoft * 2.3) + 0.04 * sin(7.0 * a + vSoft * 4.1);
          diffuseColor.a *= ${STAIN_ALPHA} * (1.0 - smoothstep(rim - 0.3, rim, length(q)));
        }`;

/** Droplets thrown behind a hit (`dir` the way the round was going), on the ground: 3 to 5, near and small. */
export function spatter(seed: number, x: number, z: number, dir: { x: number; z: number }, big = false): Blob[] {
  const r = mulberry32(seed * 977 + 13), n = (big ? 4 : 2) + Math.floor(r() * 2), l = Math.hypot(dir.x, dir.z) || 1;
  const out: Blob[] = [];
  for (let i = 0; i < n; i++) {
    const d = 0.05 + r() * (big ? 0.26 : 0.16), side = (r() - 0.5) * 0.14;
    out.push({ x: x + dir.x / l * d - dir.z / l * side, z: z + dir.z / l * d + dir.x / l * side, r: (big ? 0.012 : 0.008) + r() * (big ? 0.022 : 0.012), stretch: 1 + r() * 1.4, rot: Math.atan2(dir.x, dir.z) });
  }
  return out;
}

/** A shirt stained by a wound: how far toward blood red (0-1), by how bad the wound is; graphic only. */
export const stain = (wound: number, graphic: boolean): number => (graphic ? Math.min(0.85, 0.35 + 0.55 * wound) : Math.min(0.75, 0.25 + 0.5 * wound));

/**
 * The wound on somebody who is up: a small oval on the front of the shirt, turned with the body and not with the lens (it was a disc the size of a head that faced the camera, so from behind
 * it hung in the air at a man's back). `rot` is his heading, (vx, vz) the way from him to the lens; null when his front is turned away: the stained shirt says it from there.
 */
export function woundPatch(rot: number, vx: number, vz: number, sev: number, gs: number): { yaw: number; r: number; out: number } | null {
  const l = Math.hypot(vx, vz) || 1;
  if ((Math.sin(rot) * vx + Math.cos(rot) * vz) / l < 0.2) return null;
  return { yaw: rot, r: (0.006 + 0.005 * Math.min(1, sev / 70)) * gs, out: 0.027 * gs };
}

/** Where on a standing figure a wound patch sits, as a fraction of the figure's height above the feet, and which side it is on (-1, 0, 1). */
export function woundSpot(part: 'head' | 'torso' | 'arm' | 'leg' | undefined, kneeling: boolean): { h: number; side: number } {
  const k = kneeling ? 0.62 : 1;
  switch (part) {
    case 'head': return { h: 0.9 * k, side: 0 };
    case 'arm': return { h: 0.58 * k, side: 1 };
    case 'leg': return { h: 0.25 * k, side: -1 };
    default: return { h: 0.58 * k, side: 0 };
  }
}
