/**
 * rifleHold.ts
 * Where a held rifle is and where the two hands go (figure units, measured from the shoulder line: y = 0 at SHOULDER_Y, facing +z, +x the figure's left).
 * The rifle is placed first (a grip point and a direction to the muzzle), then each arm is solved as a two bone reach from its shoulder to its place on the
 * rifle, so the hands are on the grip and the fore-end in every stance: they used to swing to a fixed angle while the rifle hung in the air in front of them.
 *
 *   on his feet   every person keeps one carry of his own: butt at the shoulder with the muzzle low, or across the chest with the muzzle up, and in between
 *                 (by a stable 0 to 1 number per person); everyone who runs brings it up across the chest
 *   on one knee   level across the chest, clear above the front thigh
 *   lying down    in front of the shoulder along the ground
 *   aiming        the butt in the shoulder pocket and the muzzle straight ahead, the trunk turned side on under it so the left arm reaches the fore-end
 *
 * The numbers here are the only copy: RIFLE_HOLD_GLSL is written from them for the vertex shader (figureKit) and the functions below do the same sums in
 * TypeScript, so rifleHold.test.ts can check the reach, the grip and the clearance from chest, head and thigh over every person.
 */
import { ELBOW_Y, FOREARM, GRIP_DX, HIP_Y, SHOULDER_Y, SH_X, UPPER_ARM } from './figureDims';

export type V3 = [number, number, number];
export type HoldStance = 'feet' | 'knee' | 'prone' | 'aim';

/** Grip point (the right hand), pitch of the muzzle (up is positive) and its turn to the figure's left, radians. */
export interface Carry { g: V3; p: number; yaw: number }
export const CARRY = {
  low: { g: [-0.032, -0.07, 0.066], p: -0.24, yaw: 0.84 },
  /** (the muzzle ends under the chin: at 40 degrees up it stood in front of the face of anybody running toward the camera) */
  high: { g: [-0.046, -0.135, 0.084], p: 0.58, yaw: 0.98 },
  /** On one knee: `p` and `yaw` at person number 0, plus `KNEE_VARY` over the range. */
  knee: { g: [-0.05, -0.074, 0.118], p: 0.1, yaw: 0.9 },
  prone: { g: [-0.012, 0.085, 0.03], p: 0, yaw: 0 },
  /** `yaw` undoes the trunk's turn (`AIM_TURN`), so the muzzle points where the figure faces. */
  aim: { g: [-0.045, -0.036, 0.084], p: 0, yaw: 0.42 },
} as const satisfies Record<string, Carry>;
/** How far the trunk turns to the right to aim (radians). */
export const AIM_TURN = 0.42;
/** A rifle's stock lies deeper in the hand than a tool's handle (GRIP_DZ): in the palm, the fingers round the far side. */
export const PALM_DZ = 0.026;
export const KNEE_VARY = { p: 0.36, yaw: 0.2 };
/** Each person's own turn about the carry (peak to peak, radians). */
export const JITTER = { p: 0.2, yaw: 0.22 };
/** The rifle model's middle is this far ahead of the right hand, and this far above the line of the two hands. */
export const RIFLE_AHEAD = 0.085, RIFLE_ABOVE = 0.004;
/** From the rifle's middle to the muzzle and to the butt, and how far apart the hands are when the left arm reaches that far. */
export const RIFLE_MUZZLE = 0.175, RIFLE_BUTT = 0.17, HANDS_APART = 0.115;
/** The farthest a hand goes from its shoulder (a straighter arm would bend the elbow backward). */
export const REACH = 0.158;
/** The direction the rifle was modeled along (figureGeometry: turned by this about z). */
export const RIFLE_TILT = 0.95;
/** The prone muzzle lifts this much off the ground line. */
const PRONE_UP = 0.05;

const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const fract = (x: number): number => x - Math.floor(x);
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V3): V3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };

export interface Hold { grip: V3; dir: V3; up: V3; center: V3; fore: V3 }
/** The shoulder joint after the trunk's lean (radians, about the hips): side +1 left, -1 right. */
export const shoulderAt = (side: 1 | -1, lean: number): V3 => { const h = SHOULDER_Y - HIP_Y; return [side * SH_X, h * Math.cos(lean) - h, h * Math.sin(lean)]; };

/** The rifle and both hands for a person (`v` 0 to 1, his own number), `run` 0 to 1. */
export function rifleHold(stance: HoldStance, v: number, run = 0, lean = 0): Hold {
  const j1 = fract(v * 7.31 + 0.17) - 0.5, j2 = fract(v * 11.7 + 0.53) - 0.5;
  let g: V3, dir: V3, up0: V3 = [0, 1, 0];
  if (stance === 'prone') { g = [...CARRY.prone.g]; dir = norm([0, 1, -PRONE_UP]); up0 = [0, 0, -1]; }
  else {
    let p: number, yaw: number;
    if (stance === 'knee') { g = [...CARRY.knee.g]; p = CARRY.knee.p + KNEE_VARY.p * v; yaw = CARRY.knee.yaw + KNEE_VARY.yaw * j2; }
    else if (stance === 'aim') { const s = shoulderAt(1, lean); g = [CARRY.aim.g[0], CARRY.aim.g[1] + s[1], CARRY.aim.g[2] + s[2]]; p = 0; yaw = CARRY.aim.yaw; }
    else {
      const k = Math.max(smooth(0.3, 0.7, v), run), a = CARRY.low, b = CARRY.high;
      g = [mix(a.g[0], b.g[0], k), mix(a.g[1], b.g[1], k), mix(a.g[2], b.g[2], k)];
      p = mix(a.p, b.p, k) + JITTER.p * j1; yaw = mix(a.yaw, b.yaw, k) + JITTER.yaw * j2;
      const s = shoulderAt(1, lean); g[1] += s[1]; g[2] += s[2];
    }
    dir = [Math.cos(p) * Math.sin(yaw), Math.sin(p), Math.cos(p) * Math.cos(yaw)];
  }
  const d = dot(up0, dir), up = norm([up0[0] - dir[0] * d, up0[1] - dir[1] * d, up0[2] - dir[2] * d]);
  const center: V3 = [0, 1, 2].map(i => g[i] + dir[i] * RIFLE_AHEAD + up[i] * RIFLE_ABOVE) as V3;
  // the left hand goes as far along the fore-end as the arm reaches
  const sh = shoulderAt(1, lean), q: V3 = [g[0] - sh[0], g[1] - sh[1], g[2] - sh[2]], b = dot(q, dir), c = dot(q, q) - REACH * REACH;
  const s = Math.min(HANDS_APART, -b + Math.sqrt(Math.max(0, b * b - c)));
  return { grip: g, dir, up, center, fore: [g[0] + dir[0] * s, g[1] + dir[1] * s, g[2] + dir[2] * s] };
}

export interface ArmPose { swing: number; elbow: number; yaw: number; wrist: number }
function reach(side: 1 | -1, d: V3, wrist: number): ArmPose {
  const ex = FOREARM + PALM_DZ * Math.sin(wrist), ez = PALM_DZ * Math.cos(wrist), rb = Math.hypot(ex, ez), beta = Math.atan2(ez, ex);
  const dx = side * GRIP_DX, h = Math.hypot(d[0], d[2]), r = Math.sqrt(Math.max(1e-8, h * h - dx * dx));
  const L = Math.min(Math.hypot(r, d[1]), UPPER_ARM + rb - 0.001);
  const fold = Math.PI - Math.acos(Math.max(-1, Math.min(1, (UPPER_ARM * UPPER_ARM + rb * rb - L * L) / (2 * UPPER_ARM * rb))));
  const al = Math.acos(Math.max(-1, Math.min(1, (UPPER_ARM * UPPER_ARM + L * L - rb * rb) / (2 * UPPER_ARM * L))));
  return { swing: -(Math.atan2(r, -d[1]) - al), elbow: fold - beta, yaw: Math.atan2(d[0], d[2]) - Math.atan2(dx, r), wrist };
}
/** The joint angles that put the fist on `target` (before the trunk's lean is added): the wrist turns the fist along the rifle as far as it can. */
export function solveArm(side: 1 | -1, target: V3, dir: V3, lean: number): ArmPose {
  const s = shoulderAt(side, lean), w: V3 = [target[0] - s[0], target[1] - s[1], target[2] - s[2]];
  const back = (v: V3): V3 => [v[0], v[1] * Math.cos(lean) + v[2] * Math.sin(lean), -v[1] * Math.sin(lean) + v[2] * Math.cos(lean)];
  const d = back(w), D = back(dir), a = reach(side, d, 0), t = a.swing - a.elbow;
  const want = Math.atan2(-(D[0] * Math.sin(a.yaw) + D[2] * Math.cos(a.yaw)), -D[1]);
  const diff = want - t - Math.PI * Math.floor((want - t) / Math.PI + 0.5);
  return reach(side, d, Math.max(-WRIST.back, Math.min(WRIST.forward, diff)));
}
/** How far the wrist turns (radians). */
export const WRIST = { back: 0.2, forward: 0.6 };

const rot = (p: V3, a: number): V3 => [p[0], p[1] * Math.cos(a) - p[2] * Math.sin(a), p[1] * Math.sin(a) + p[2] * Math.cos(a)];
/** Where the fist, the elbow and the wrist end up for a pose (what the vertex shader does to the arm), from the shoulder line. */
export function armPoints(side: 1 | -1, a: ArmPose, lean: number): { fist: V3; elbow: V3; wrist: V3 } {
  const go = (p: V3, fore: boolean): V3 => {
    let q: V3 = fore ? rot([p[0], p[1] - ELBOW_Y, p[2]], -a.elbow) : [p[0], p[1] - ELBOW_Y, p[2]];
    q = rot([q[0], q[1] + ELBOW_Y - SHOULDER_Y, q[2]], a.swing);
    const c = Math.cos(a.yaw), s = Math.sin(a.yaw);
    q = [q[0] * c + q[2] * s, q[1], -q[0] * s + q[2] * c];
    q = rot([q[0] + side * SH_X, q[1] + SHOULDER_Y - HIP_Y, q[2]], lean);
    return [q[0], q[1] + HIP_Y - SHOULDER_Y, q[2]];
  };
  const wy = ELBOW_Y - FOREARM, f = rot([0, 0, PALM_DZ], a.wrist);
  return { fist: go([side * GRIP_DX, wy + f[1], f[2]], true), elbow: go([0, ELBOW_Y, 0], false), wrist: go([0, wy, 0], true) };
}

const f = (v: number): string => v.toFixed(5), vec = (v: readonly number[]): string => `vec3(${v.map(f).join(', ')})`;
/** The same sums for the vertex shader: `agHoldAt` places the rifle, `agArmTo` solves an arm (x swing, y elbow, z turn, w wrist). */
export const RIFLE_HOLD_GLSL = `
        vec3 agShAt(float side, float lean) { return vec3(side * ${f(SH_X)}, ${f(SHOULDER_Y - HIP_Y)} * (cos(lean) - 1.0), ${f(SHOULDER_Y - HIP_Y)} * sin(lean)); }
        void agHoldAt(float knee, float prone, float aim, float v, float run, float lean, out vec3 g, out vec3 D, out vec3 U, out vec3 fore) {
          float j1 = fract(v * 7.31 + 0.17) - 0.5, j2 = fract(v * 11.7 + 0.53) - 0.5, k = max(smoothstep(0.3, 0.7, v), run);
          vec3 sh = agShAt(1.0, lean), up0 = vec3(0.0, 1.0, 0.0);
          float p, yaw;
          if (knee > 0.5) { g = ${vec(CARRY.knee.g)}; p = ${f(CARRY.knee.p)} + ${f(KNEE_VARY.p)} * v; yaw = ${f(CARRY.knee.yaw)} + ${f(KNEE_VARY.yaw)} * j2; }
          else {
            g = mix(${vec(CARRY.low.g)}, ${vec(CARRY.high.g)}, k) + vec3(0.0, sh.y, sh.z);
            p = mix(${f(CARRY.low.p)}, ${f(CARRY.high.p)}, k) + ${f(JITTER.p)} * j1; yaw = mix(${f(CARRY.low.yaw)}, ${f(CARRY.high.yaw)}, k) + ${f(JITTER.yaw)} * j2;
          }
          if (aim > 0.5) { g = ${vec(CARRY.aim.g)} + vec3(0.0, sh.y, sh.z); p = 0.0; yaw = ${f(CARRY.aim.yaw)}; }
          D = vec3(cos(p) * sin(yaw), sin(p), cos(p) * cos(yaw));
          if (prone > 0.5) { g = ${vec(CARRY.prone.g)}; D = normalize(vec3(0.0, 1.0, ${f(-PRONE_UP)})); up0 = vec3(0.0, 0.0, -1.0); }
          U = normalize(up0 - D * dot(up0, D));
          vec3 q = g - sh; float b = dot(q, D);
          fore = g + D * min(${f(HANDS_APART)}, -b + sqrt(max(0.0, b * b - dot(q, q) + ${f(REACH * REACH)})));
        }
        vec4 agArm1(float side, vec3 d, float wr) {
          float ex = ${f(FOREARM)} + ${f(PALM_DZ)} * sin(wr), ez = ${f(PALM_DZ)} * cos(wr), rb = length(vec2(ex, ez)), dx = side * ${f(GRIP_DX)};
          float r = sqrt(max(1e-8, dot(d.xz, d.xz) - dx * dx)), L = min(length(vec2(r, d.y)), ${f(UPPER_ARM)} + rb - 0.001);
          float fold = 3.14159265 - acos(clamp((${f(UPPER_ARM * UPPER_ARM)} + rb * rb - L * L) / (${f(2 * UPPER_ARM)} * rb), -1.0, 1.0));
          float al = acos(clamp((${f(UPPER_ARM * UPPER_ARM)} + L * L - rb * rb) / (${f(2 * UPPER_ARM)} * L), -1.0, 1.0));
          return vec4(al - atan(r, -d.y), fold - atan(ez, ex), atan(d.x, d.z) - atan(dx, r), wr);
        }
        vec4 agArmTo(float side, vec3 target, vec3 D, float lean) {
          vec3 d = agRot(target - agShAt(side, lean), -lean), E = agRot(D, -lean);
          vec4 a = agArm1(side, d, 0.0);
          float diff = atan(-(E.x * sin(a.z) + E.z * cos(a.z)), -E.y) - (a.x - a.y);
          diff -= 3.14159265 * floor(diff / 3.14159265 + 0.5);
          return agArm1(side, d, clamp(diff, ${f(-WRIST.back)}, ${f(WRIST.forward)}));
        }`;
