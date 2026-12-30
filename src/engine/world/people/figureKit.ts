/**
 * figureKit.ts
 * The one person model every crowd layer draws (UE: campus walkers,
 * townspeople, event-day people; here the family and, later, newcomers):
 * a merged low-poly figure whose vertices carry a part +
 * limb id, and a MeshStandardMaterial patch that colors each part from
 * per-instance attributes, swings arms and legs about the shoulder / hip
 * pivots and poses the figure.
 *
 * Per-instance attributes (the last, aGear, is the people pass: hair / headwear / gear flags packed in x, build in y, head look yaw in z, ground slope in w):
 *   aShirt / aPants / aSkin / aHair / aPack  (vec3 sRGB→linear colors)
 *   (pose is aAnim.w; hasPack / longHair are gear bits and the shoe tone is the fraction of aGear.y)
 *   aWear   (coat 0 none / 1 hip / 2 mid-thigh / 3 gown, shorts, hat code, idle phase)
 *   aAnim   (walkPhase, swingAmp, tool)
 *
 * Poses (aStyle.x): 0 stand / walk, 1 bench / chair, 2 sitting on the lawn,
 * 3 bike, 4 scooter, 5 carrying a box in both arms (move-in), 6 one arm
 * raised forward (throwing a frisbee, pointing, busking), 7 kneeling with
 * both hands down (planting on Service Day), 8 sitting cross-legged on the
 * grass (outdoor class: shins tucked, knees out, hands on the knees).
 *
 * Work poses (homestead chores): 9 chopping (both arms up and down with an
 * axe), 10 hoeing, 11 stirring a pot, 12 both arms up (hanging laundry),
 * 13 a rifle at port arms (patrol), 14 a pail in hand (scattering feed when
 * still). The tool in hand is aAnim.z (FIG_TOOL): axe, hoe, rifle, two
 * buckets, hammer, spoon, one pail; collapsed unless set.
 *
 * Hat code (aWear.z): 0 none (hair), 1…HATS.length knit hat palette index + 1,
 * HAT_MORTARBOARD a graduation cap (black skull cap + square board).
 *
 * Scale (SCALE v2): authored at 2× (0.56 tall); instances draw it at
 * FIG_SCALE = 0.5 → ≈ 0.28 units ≈ 1.7 m. Never cast shadows (CLAUDE.md rule 6).
 */
import * as THREE from 'three';
import { HATS, MORTARBOARD, hatIndex, type Wear } from './crowdWear';
import {
  ANKLE_Y, DECK_Y, ELBOW_Y, EYE_Y, FIG_SCALE, HEAD_C, HEAD_RY, HIP_X, HIP_Y, KNEEL_Y, KNEE_Y, LAWN_Y, LOD_RANGE, NEAR_CAP, PL_HC, PL_K, PL_LIMB0, PL_METAL, GRIP_DX, GRIP_DZ,
  AIM_STANCE, CROUCH_LEGS, P, SADDLE_Y, SEAT_Y, SHOULDER_Y, SH_X, UPPER_ARM, FOREARM, THIGH, SHIN, type FigureLod,
  ELBOW_ZONE, KNEE_ZONE, SHOULDER_BLEND, HIP_BLEND, WRIST_BLEND, WRIST_Y,
} from './figureDims';
import { buildFigure } from './figureGeometry';
import { weldExact } from '../geometry/weldExact';
import { RIFLE_ABOVE, RIFLE_AHEAD, RIFLE_BUTT, RIFLE_HOLD_GLSL, RIFLE_MUZZLE, RIFLE_TILT, AIM_TURN } from './rifleHold';

export { FIG_SCALE, HIP_Y, SHOULDER_Y, SEAT_Y, SADDLE_Y } from './figureDims';
export type { FigureLod } from './figureDims';

/** Figure poses (aStyle.x). */
export const FIG_POSE = { STAND: 0, BENCH: 1, LAWN: 2, BIKE: 3, SCOOTER: 4, CARRY: 5, REACH: 6, KNEEL: 7, CROSS: 8, CHOP: 9, HOE: 10, STIR: 11, HANG: 12, RIFLE: 13, PAIL: 14,
  /** Digging (a shovel thrust, the body rocking with it). */ DIG: 15,
  /** Asleep (the caller lays the figure down with `pitch`): arms folded, a slow breath. */ SLEEP: 16,
  /** A rifle shouldered and aimed (both arms forward, hands on the weapon), feet apart. */ AIM: 17,
  /** Down behind cover: crouched and hunched, hands over the head. */ COVER: 18,
  /** Going down: `phase` is the fall's progress 0…1 (arms flung up, knees going). */ FALL: 19,
  /** Carrying a person (or a heavy sack) in both arms, leaning back against the load. */ CARRYP: 20,
  /** Down on one knee, a little hunched: the front foot flat, the back knee and toes on the ground, the rifle low across the chest in both hands (or the hands on the knee). */ CROUCH: 21,
  /** On one knee behind a shouldered rifle. */ CROUCH_AIM: 22,
  /** Flat on the chest (the caller lays the figure down with its matrix): legs straight back, the head up, a rifle out along the ground or the hands ahead. */ PRONE: 23,
} as const;

/** Tool in hand (aAnim.z). */
export const FIG_TOOL = { NONE: 0, AXE: 1, HOE: 2, RIFLE: 3, BUCKETS: 4, HAMMER: 5, SPOON: 6, PAIL: 7,
  /** A spade (the hoe's handle with a narrow blade). */ SHOVEL: 8,
  /** An armload of firewood (the carry box, drawn as split logs). */ LOGS: 9 } as const;

/** Hair styles (aGear.x bits 0-2). 0 = by the `longHair` flag. */
export const HAIR = { DEFAULT: 0, BUZZ: 1, BUN: 2, PONYTAIL: 3, BALD: 4, CURLY: 5, LONG: 6 } as const;
/** Headwear worn over the hair (aGear.x bits 5-7). The knit hat is `Wear.hat` alone (aWear.z). */
export const HEADWEAR = { NONE: 0, CAP: 1, BOONIE: 2, HELMET: 3, HOOD: 4,
  /** A builder's hard hat: the helmet's shell with a peak. */ HARD: 5 } as const;
/** Body builds (aGear.y). */
export const BUILD = { AVERAGE: 0, CHILD: 1, ELDER: 2, BROAD: 3, SLENDER: 4 } as const;
/** Gear flags (bit set in aGear.x / 256). */
export const GEAR = { APRON: 1, VEST: 2, PLATE: 4, RADIO: 8, BOOTS: 16, GLOVES: 32, SCARF: 64, BELT: 128, SLING: 256, RUCK: 512 } as const;
/** Internal gear bits (packed with the flags, set from `Wear.hasPack` / `Wear.longHair`). */
const GEAR_HASPACK = 1024, GEAR_LONGHAIR = 2048;

/** Hat code for a graduation mortarboard (aWear.z). */
export const HAT_MORTARBOARD = 20;

// Part ids (see figureDims P; the vertex attribute aPL packs part + (limb + 4) * PL_K + metal * PL_METAL)
const P_PACK = P.PACK, P_LONGHAIR = P.LONGHAIR;
/** Look parts (collapsed unless worn): cap visor / boonie brim, bun, ponytail, beard, apron, vest + pouch, radio, scarf, rucksack. */
const P_BRIM = P.BRIM, P_BUN = P.BUN, P_BEARD = P.BEARD, P_APRON = P.APRON, P_VEST = P.VEST, P_RADIO = P.RADIO, P_SCARF = P.SCARF, P_RUCK = P.RUCK, P_TAIL = P.TAIL;
const P_UMB_CANOPY = P.UMB_CANOPY, P_UMB_SHAFT = P.UMB_SHAFT;
const P_BOARD = P.BOARD;
const P_BOX = P.BOX;
const P_AXE = P.AXE, P_HOE = P.HOE, P_RIFLE = P.RIFLE, P_BUCKET = P.BUCKET, P_HAMMER = P.HAMMER;
/** Raised arm angle (rad) and elbow fold for walkers holding an umbrella (figureGeometry builds the shaft to the hand this gives). */
const UMB_ARM = -0.75, UMB_ELBOW = 0.45;

/** Shared uniforms: every figure layer puts umbrellas up together and idles on one clock. */
export const FIGURE_UNIFORMS = { uRain: { value: 0 }, uLod: { value: 24 }, uNight: { value: 0 } };
/** How dark it is, 0 day to 1 night: figures get a small ambient lift and a cool rim so they do not go flat and black (no shadow casters). */
export function setFigureNight(dark: number): void { FIGURE_UNIFORMS.uNight.value = Math.max(0, Math.min(1, dark)); }

/**
 * Detail distance (world units from the camera) beyond which the small look parts (hair knots, beard, visor, radio, scarf; the leg lift) are
 * collapsed in the vertex shader: [low, medium, high]. Set from the quality tier (`setFigureDetail`).
 */
const LOD_FAR = { low: 9, medium: 16, high: 28 } as const;
let lodTier: 'low' | 'medium' | 'high' = 'medium';
export function setFigureDetail(tier: 'low' | 'medium' | 'high'): void { FIGURE_UNIFORMS.uLod.value = LOD_FAR[tier]; lodTier = tier; }

/** Where the camera is (world), for choosing each figure's level of detail. Set once a frame by the world; unset, every figure draws at the near LOD. */
const FIGURE_CAM = { x: 0, y: 0, z: 0, set: false };
export function setFigureCamera(x: number, y: number, z: number): void { FIGURE_CAM.x = x; FIGURE_CAM.y = y; FIGURE_CAM.z = z; FIGURE_CAM.set = true; }


/**
 * GLSL of the gripped hand. The hand's triangles are shared between the relaxed hand and the fist: each hand vertex carries a code (figureGeometry tagHand:
 * part kind, ring, side index) and the vertex shader rebuilds the fist from it, so the grip costs no triangles. The fist is built around a handle that runs along
 * the forearm, a little inward of the wrist line and forward of it (GRIP_DX, GRIP_DZ): the palm faces it from the outside, each finger is a tube that wraps around it
 * in a horizontal plane (the index finger on top), the thumb crosses over the top of the fingers. Written for the +x hand; the caller mirrors x.
 */
const f5 = (v: number): string => v.toFixed(5);
const GRIP_GLSL = `
        vec3 agGN;
        vec3 agGripPos(float code) {
          float c = code - 1.0;
          float kind = mod(c, 16.0), k = mod(floor(c / 16.0), 4.0), ci = floor(c / 64.0);
          float cen = step(6.5, ci);
          int kk = int(k);
          float W = ${f5(WRIST_Y)}, xr = ${f5(SH_X + GRIP_DX)}, zr = ${f5(GRIP_DZ)};
          vec3 pos = vec3(0.0); agGN = vec3(0.0, 0.0, 1.0);
          if (kind < 1.5) {
            float a = ci * 1.0471976, cx = cos(a) * (1.0 - cen), sy = sin(a) * (1.0 - cen);
            vec4 pz = vec4(-0.002, 0.008, 0.019, 0.0275), pcx = vec4(0.0, 0.0025, 0.0055, 0.0067) + ${f5(SH_X)};
            vec4 prx = vec4(0.0088, 0.0064, 0.0060, 0.0056), pry = vec4(0.0096, 0.0125, 0.0128, 0.0122), pyc = vec4(0.002, -0.002, -0.004, -0.0045) + W;
            pos = vec3(pcx[kk] + prx[kk] * cx, pyc[kk] + pry[kk] * sy, pz[kk]);
            agGN = cen > 0.5 ? vec3(0.0, 0.0, k < 1.5 ? -1.0 : 1.0) : normalize(vec3(cx / prx[kk], sy / pry[kk], 0.0));
          } else if (kind < 2.5 || (kind > 2.5 && kind < 6.5)) {
            bool th = kind < 2.5;
            float ff = max(0.0, kind - 3.0);
            vec4 cum = vec4(0.0, 0.0150, 0.0262, 0.0352), FLv = vec4(0.98, 1.0, 0.94, 0.78);
            float fl = FLv[int(ff)];
            vec4 Rk = th ? vec4(0.0150, 0.0128, 0.0122, 0.0118) : vec4(0.0143, 0.0120, 0.0111, 0.0110);
            vec4 alv = th ? vec4(-0.55, -0.05, 0.6, 1.2) : vec4(-0.2) + cum * fl / 0.0112;
            float al = alv[kk], R = Rk[kk];
            float yc = th ? W + vec4(0.0102, 0.0118, 0.0128, 0.0128)[kk] : W - 0.0045 + (1.5 - ff) * 0.0066 - 0.0004 * k;
            float rr = th ? vec4(0.0062, 0.0052, 0.0044, 0.0038)[kk] : (0.0036 - 0.0003 * k) * sqrt(fl);
            float a = ci * (th ? 1.2566371 : 1.5707963), cx = cos(a) * (1.0 - cen), sy = sin(a) * (1.0 - cen);
            vec3 u = vec3(cos(al), 0.0, sin(al));
            pos = vec3(xr, yc, zr) + u * R + u * cx * rr + vec3(0.0, 1.0, 0.0) * sy * (rr - 0.0002);
            agGN = cen > 0.5 ? vec3(-sin(al), 0.0, cos(al)) : normalize(u * cx + vec3(0.0, sy, 0.0));
          } else if (kind < 7.5) {
            float a = ci * 1.5707963, cx = cos(a) * (1.0 - cen), sy = sin(a) * (1.0 - cen);
            vec3 mz = vec3(-0.002, 0.016, 0.034), mcx = vec3(${f5(SH_X)}, xr + 0.004, xr), mrx = vec3(0.0088, 0.0085, 0.0108), mry = vec3(0.0096, 0.0128, 0.0138), myc = vec3(0.002, -0.004, -0.0045) + W;
            pos = vec3(mcx[kk] + mrx[kk] * cx, myc[kk] + mry[kk] * sy, mz[kk]);
            agGN = cen > 0.5 ? vec3(0.0, 0.0, k < 0.5 ? -1.0 : 1.0) : normalize(vec3(cx / mrx[kk], sy / mry[kk], 0.0));
          } else {
            float a = ci * 2.0943951, cx = cos(a) * (1.0 - cen), sy = sin(a) * (1.0 - cen);
            float rr = k < 0.5 ? 0.0052 : 0.0036;
            pos = vec3(k < 0.5 ? xr + 0.006 : xr - 0.004, W + (k < 0.5 ? 0.0105 : 0.0112), k < 0.5 ? 0.020 : 0.036) + vec3(cx * rr, sy * rr, 0.0);
            agGN = cen > 0.5 ? vec3(0.0, 0.0, 1.0) : normalize(vec3(cx, sy, 0.0));
          }
          return pos;
        }`;

/** The level of detail for a figure at `dist` world units from the camera on a quality tier. */
export function lodForDistance(dist: number, tier: 'low' | 'medium' | 'high' = lodTier): FigureLod {
  const r = LOD_RANGE[tier];
  return dist < r[0] ? 'near' : dist < r[1] ? 'mid' : 'far';
}

/**
 * Walk-cycle phase advance for a figure that moved `dist` world units: one half cycle (π) per step, the step length being the chord the
 * swinging legs span (2 · leg · sin amp), so the planted foot does not slide. `scale` is the instance scale (kids).
 */
export function stridePhase(dist: number, scale: number, amp: number): number {
  const leg = HIP_Y * FIG_SCALE * scale;
  const step = Math.max(0.02, 2 * leg * Math.sin(Math.min(1.2, Math.max(0.2, amp))));
  return dist / step * Math.PI;
}

/** How much higher a small person sits on a bench made for grown-ups: the pose's seat shrinks with the figure, the bench does not (feet off the ground). */
export const seatLift = (scale: number): number => SEAT_Y * FIG_SCALE * Math.max(0, 1 - scale);

/** The shared immutable base geometry of each LOD (positions, normals, aPL), each corner kept once: layers reference these attributes and add their own instance attributes. */
const WELDED: Partial<Record<FigureLod, THREE.BufferGeometry>> = {};
/** The figure geometry of one LOD (a new BufferGeometry sharing the immutable base attributes: position, normal, aPL). */
export function buildFigureGeometry(lod: FigureLod = 'near'): THREE.BufferGeometry {
  const base = (WELDED[lod] ??= weldExact(buildFigure(lod).geometry)), g = new THREE.BufferGeometry();
  for (const k of Object.keys(base.attributes)) g.setAttribute(k, base.attributes[k]);
  g.setIndex(base.index);
  g.boundingSphere = base.boundingSphere;
  return g;
}

/** The figure's per-instance attribute names and sizes (source order). */
export const FIGURE_ATTRS: ReadonlyArray<readonly [string, number]> = [
  ['aShirt', 3], ['aPants', 3], ['aSkin', 3], ['aHair', 3], ['aPack', 3],
  ['aWear', 4], ['aAnim', 4], ['aGear', 4],
];

/** GLSL: one 0/1 float per gear flag (agGApron, agGVest, …) from the packed flags `agGf`. */
const GEAR_DECODE = Object.entries({ ...GEAR, HASPACK: GEAR_HASPACK, LONGHAIR: GEAR_LONGHAIR }).map(([k, v]) => `        float agG${k[0]}${k.slice(1).toLowerCase()} = mod(floor(agGf / ${v}.0), 2.0);`).join('\n');

/**
 * Vertex-shader skeleton: limbs rotate about hip / shoulder pivots by the
 * per-instance walk phase; poses (see FIG_POSE). Standing people idle
 * (weight shift, head turns, a hand gesture now and then). Color is picked
 * per part from the instance palette; coats / gowns / shorts are cut in the
 * fragment shader at a figure height.
 */
export function injectFigureShader(mat: THREE.MeshStandardMaterial): void {
  const f = (v: number) => v.toFixed(3);
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRain = FIGURE_UNIFORMS.uRain;
    shader.uniforms.uLod = FIGURE_UNIFORMS.uLod;
    shader.uniforms.uNight = FIGURE_UNIFORMS.uNight;
    shader.uniforms.uTime = (mat.userData.time ??= { value: 0 });
    // (a rim of light along the silhouette, per material: colour x strength, zero unless a layer asks for it, so crowds are untouched)
    shader.uniforms.uRim = (mat.userData.rim ??= { value: new THREE.Vector3(0, 0, 0) });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uRain;
        uniform float uTime;
        uniform float uLod;
        attribute vec4 aGear;
        varying float vAgBelt;
        varying vec3 vAgFace;
        varying vec3 vAgPart;
        attribute float aPL;
        attribute vec3 aShirt;
        attribute vec3 aPants;
        attribute vec3 aSkin;
        attribute vec3 aHair;
        attribute vec3 aPack;
        attribute vec4 aWear;
        attribute vec4 aAnim;
        varying vec3 vAgCol;
        varying vec3 vAgAlt;
        varying vec2 vAgCut;
        varying float vAgY;
        varying float vAgHash;
        varying float vAgBl;
        float agHs(float x) { return fract(sin(x * 12.9898) * 43758.5453); }
        // a glance target (radians) for the k-th glance of a person: most are off to a side, a few back to the front
        float agGz(float k, float sd) { return (agHs(k * 1.7 + sd) - 0.5) * 1.3 * step(0.3, agHs(k * 3.1 + sd + 5.0)); }
        // the head's yaw at time t: hold a glance, turn to the next in about a third of a second, hold again; hw is the chance (0 to 1) that a glance aims at
        // the nearest person (hx, radians from the body's heading) instead of a random side
        float agGl(float t, float gp, float sd, float hh, float hx, float hw) {
          float n = floor(t / gp);
          float ga = agGz(n - 1.0, sd), gb = agGz(n, sd);
          ga = mix(ga, hx, step(agHs((n - 1.0) * 5.3 + sd + 9.0), 0.6 * hw));
          gb = mix(gb, hx, step(agHs(n * 5.3 + sd + 9.0), 0.6 * hw));
          return mix(ga, gb, smoothstep(0.0, 0.1, fract(t / gp))) + 0.035 * sin(t * 0.7 + hh * 5.0);
        }
        vec3 agRot(vec3 p, float a) {
          float c = cos(a), s = sin(a);
          return vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c);
        }
        vec3 agHatColor(float k) {
          ${HATS.map((c, i) => `if (k < ${(i + 1.5).toFixed(1)}) return vec3(${new THREE.Color(c).toArray().map(v => v.toFixed(3)).join(', ')});`).join('\n          ')}
          return vec3(0.025);
        }
        vec3 agYaw(vec3 p, float a) {
          float c = cos(a), s = sin(a);
          return vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
        }
${GRIP_GLSL}
${RIFLE_HOLD_GLSL}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        float agHc = floor(aPL / ${PL_HC.toFixed(1)});
        float aPLb = aPL - agHc * ${PL_HC.toFixed(1)};
        float agMetal = step(${(PL_METAL - 0.5).toFixed(1)}, aPLb);
        float agPL = aPLb - agMetal * ${PL_METAL.toFixed(1)};
        float aLimb = floor(agPL / ${PL_K.toFixed(1)} + 0.001) - ${PL_LIMB0.toFixed(1)};
        float aPart = agPL - (aLimb + ${PL_LIMB0.toFixed(1)}) * ${PL_K.toFixed(1)};
        float agTool = aAnim.z;
        float agPose = aAnim.w;
        float agBench = step(0.5, agPose) * step(agPose, 1.5);
        float agLawn = step(1.5, agPose) * step(agPose, 2.5);
        float agBike = step(2.5, agPose) * step(agPose, 3.5);
        float agScoot = step(3.5, agPose) * step(agPose, 4.5);
        float agCarry = step(4.5, agPose) * step(agPose, 5.5);
        float agReach = step(5.5, agPose) * step(agPose, 6.5);
        float agKneel = step(6.5, agPose) * step(agPose, 7.5);
        float agCross = step(7.5, agPose) * step(agPose, 8.5);
        float agChop = step(8.5, agPose) * step(agPose, 9.5);
        float agHoe = step(9.5, agPose) * step(agPose, 10.5);
        float agStir = step(10.5, agPose) * step(agPose, 11.5);
        float agHang = step(11.5, agPose) * step(agPose, 12.5);
        float agRifle = step(12.5, agPose) * step(agPose, 13.5) + step(20.5, agPose) * step(agPose, 21.5) * step(abs(agTool - 3.0), 0.5);
        float agPail = step(13.5, agPose) * step(agPose, 14.5);
        float agDig = step(14.5, agPose) * step(agPose, 15.5);
        float agSleep = step(15.5, agPose) * step(agPose, 16.5);
        float agCrouch = step(20.5, agPose) * step(agPose, 22.5);
        float agProne = step(22.5, agPose) * step(agPose, 23.5);
        float agAim = step(16.5, agPose) * step(agPose, 17.5) + step(21.5, agPose) * step(agPose, 22.5);
        float agCover = step(17.5, agPose) * step(agPose, 18.5);
        float agFall = step(18.5, agPose) * step(agPose, 19.5);
        float agCarryP = step(19.5, agPose) * step(agPose, 20.5);
        // gear / look (aGear): hair, beard, headwear, flags; build; head look; ground slope
        float agGp = aGear.x;
        float agHairS = mod(agGp, 8.0);
        float agBeardK = mod(floor(agGp / 8.0), 4.0);
        float agHeadW = mod(floor(agGp / 32.0), 8.0);
        float agGf = floor(agGp / 256.0);
${GEAR_DECODE}
        float agBuild = floor(aGear.y);
        float agChild = step(0.5, agBuild) * step(agBuild, 1.5);
        float agElder = step(1.5, agBuild) * step(agBuild, 2.5);
        float agBroad = step(2.5, agBuild) * step(agBuild, 3.5);
        float agSlender = step(3.5, agBuild);
        float agDist = length((modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz);
        float agNear = 1.0 - step(uLod, agDist);
        float agGone = 0.0;
        float agSit = agBench + agLawn + agCross;
        float agSide = sign(aLimb);
        float agAbsL = abs(aLimb);
        float agIsArm = step(1.5, agAbsL) * (1.0 - step(3.5, agAbsL));
        float agIsLeg = step(0.5, agAbsL) * (1.0 - step(1.5, agAbsL)) + step(3.5, agAbsL);
        float agArmP = agIsArm * step(0.0, aLimb);
        float agIsFore = step(2.5, agAbsL) * (1.0 - step(3.5, agAbsL));
        float agIsShin = step(3.5, agAbsL);
        // gripped hands: one-handed tools in the +x hand; a rifle in both hands when aimed or at port arms
        float agTlN = floor(agTool + 0.5);
        float agOneH = step(abs(agTlN - 1.0), 0.5) + step(abs(agTlN - 2.0), 0.5) + step(abs(agTlN - 5.0), 0.5) + step(abs(agTlN - 6.0), 0.5) + step(abs(agTlN - 8.0), 0.5);
        float agGripK = step(0.5, agHc) * min(1.0, agOneH * step(0.0, aLimb) + step(abs(agTlN - 3.0), 0.5) * max(agAim, max(agRifle, agProne)));
        // a rifle carried in both hands (rifleHold.ts): the rifle and the hands on it move as one
        float agHold = step(abs(agTlN - 3.0), 0.5) * min(1.0, agRifle + agProne + agAim);
        float agRig = agHold * max(agIsArm, step(abs(aPart - ${P_RIFLE.toFixed(1)}), 0.5));
        vec3 agGrp = vec3(0.0), agGrn = vec3(0.0, 0.0, 1.0);
        if (agGripK > 0.5) { vec3 gq = agGripPos(agHc); agGrp = vec3(agSide * gq.x, gq.y, gq.z); agGrn = vec3(agSide * agGN.x, agGN.y, agGN.z); }
        float agSwing = sin(aAnim.x) * aAnim.y;
        // idle <-> walk <-> run is one continuous blend (the layer eases the amplitude; these weights are smooth in it)
        float agMv = smoothstep(0.01, 0.14, aAnim.y);
        float agAng = agIsLeg * agSide * agSwing - agIsArm * agSide * agSwing * 0.85;
        // Joggers (large swing): forearms bent forward
        // (a run pumps: the arms swing farther, the elbows stay near a right angle, the forearm no longer held out in front)
        float agRunA = smoothstep(0.55, 0.85, aAnim.y);
        agAng -= agIsArm * agSide * agSwing * 0.22 * agRunA;
        agAng -= agIsArm * agRunA * 0.05;
        // standing still: the hips a little forward over bent knees (a relaxed stance)
        agAng -= agIsLeg * (1.0 - agMv) * 0.09;
        // Idle (standing still): occasional hand gesture with the +x arm
        float agStill = (1.0 - agMv) * (1.0 - agSit) * (1.0 - agBike - agScoot - agKneel - agSleep - agFall - agCover - max(agAim, agCrouch) - agDig - agProne);
        float agT = uTime + aWear.w * 7.0;
        float agHh = fract(aWear.w * 9.17 + 0.31);
        // standing about, not working: the free idle motions (weight shifts, fidgets) apply
        // a weight shift: the body rests on one leg, then (every ten seconds or so, over about a second and a half) slides to the other
        float agWs = smoothstep(-1.0, 1.0, clamp(2.6 * sin(agT * (0.45 + 0.3 * agHh) + agHh * 6.0), -1.0, 1.0)) * 2.0 - 1.0;
        float agFree = agStill * (1.0 - agChop - agHoe - agStir - agHang - agReach - agRifle - agCarry - agCarryP - agPail);
        float agGest = pow(max(0.0, sin(agT * 0.55 + aWear.w * 3.1)), 8.0);
        // seated: a lean forward every so often, a slow cross and uncross of the legs, a slow turn of the upper body
        float agSu = fract(agT / (9.0 + 7.0 * agHh) + agHh * 3.0);
        float agSLn = smoothstep(0.0, 0.1, agSu) * (1.0 - smoothstep(0.3, 0.42, agSu));
        float agSX = smoothstep(-0.6, 0.6, sin(agT * (0.17 + 0.07 * agHh) + agHh * 20.0));
        float agCs = agHh < 0.5 ? 1.0 : -1.0;
        float agSTw = sin(agT * 0.21 + agHh * 11.0) * smoothstep(0.2, 0.5, sin(agT * 0.13 + agHh * 4.0));
        // the layer's people hints, packed in aWear.y above the shorts bit: the head aim (6 bits), its weight (4), the body turn (6), the talk phase (6)
        float agHq = floor(aWear.y * 0.5);
        float agHx = (mod(agHq, 64.0) / 63.0 * 2.0 - 1.0) * 1.1;
        agHq = floor(agHq / 64.0);
        float agHyQ = mod(agHq, 16.0);
        float agHy = agHyQ > 14.5 ? 1.7 : agHyQ / 14.0;   // (level 15: a wall is in front, every glance aims at the head aim, straight ahead)
        agHq = floor(agHq / 16.0);
        float agHz = (mod(agHq, 64.0) / 63.0 * 2.0 - 1.0) * 0.5;
        agHq = floor(agHq / 64.0);
        float agHw = mod(agHq, 64.0) / 63.0 * 2.0 - 1.0;
        // talking (agHw: + speaking, - listening): the speaker gestures with a hand, the listener nods
        float agSpk = max(agHw, 0.0), agLis = max(-agHw, 0.0);
        float agTurn = agHz + agSit * agSTw * 0.22;
        // (what the idle hand does, by person: a wave of the hand, a hand to the head, arms folded, hands behind the back)
        float agGk = floor(fract(aWear.w * 13.7) * 4.0);
        agAng -= agStill * agGest * (1.0 - step(0.02, abs(agHw))) * (1.0 - agReach) * (agGk < 0.5 ? agArmP * 0.75 : agGk < 1.5 ? agArmP * 2.3 : agGk < 2.5 ? agIsArm * 0.95 : -agIsArm * 0.3);
        agAng += agStill * (agIsLeg * agSide * (0.03 + 0.1 * fract(aWear.w * 31.7 + 0.53)) + agIsArm * agSide * (fract(aWear.w * 17.3 + 0.11) - 0.5) * -0.12);
        // Bench / chair: legs forward and down so the feet reach the ground
        // in front of a 45 cm seat (no knee joint: a straight leg at ~48°), forearms on the lap
        // (a relaxed sitter lets one foot slide forward: the thigh drops a little and the knee is solved so the foot still reaches the floor; hands rest on the lap,
        // on both knees or one of each, by person)
        float agRlx = 0.5 + 0.5 * sin(agT * 0.11 + agHh * 17.0);
        float agBenT = 1.45 - 0.07 * agRlx * (agSide > 0.0 ? 1.0 : 0.45);
        float agBenS = acos(clamp((0.1355 - ${f(THIGH)} * cos(agBenT)) / ${f(SHIN)}, -1.0, 1.0));
        float agBg = floor(fract(aWear.w * 7.7 + 0.3) * 3.0);
        float agOnKnee = agBg < 0.5 ? 0.0 : agBg < 1.5 ? 1.0 : (agSide > 0.0 ? 1.0 : 0.0);
        agAng = mix(agAng, agIsLeg * -agBenT + agIsArm * mix(-0.1, -0.4, agOnKnee), agBench);
        // Lawn: legs out in front, arms back propping the body up
        agAng = mix(agAng, agIsLeg * -1.5 + agIsArm * 0.55, agLawn);
        // Bike: pedalling legs, hands on the bars
        agAng = mix(agAng, agIsLeg * (-0.95 + agSide * sin(aAnim.x) * 0.45) + agIsArm * -1.0, agBike);
        // Scooter: standing, one foot back, hands on the bar
        agAng = mix(agAng, agIsLeg * (agSide > 0.0 ? 0.0 : 0.28) + agIsArm * -0.92, agScoot);
        // Carrying a box: both forearms forward around it (legs keep walking)
        agAng = mix(agAng, agIsLeg * agAng + agIsArm * -0.55, agCarry);
        // Reach: +x arm swings forward / up (frisbee throw, pointing, strumming), the other hangs
        float agThrow = 0.5 + 0.5 * sin(agT * 1.7);
        agAng = mix(agAng, agIsLeg * agAng + agIsArm * (aLimb > 0.0 ? -0.9 - 0.8 * agThrow : -0.25), agReach);
        // Kneeling: upright thighs, the hips dropped so the shins sink out of
        // sight below the knees (reads as kneeling at any angle); hands low in front (the upper arms near the body, the forearms folded across the lap)
        agAng = mix(agAng, agIsLeg * 0.12 + agIsArm * (-0.2 + 0.04 * sin(agT * 2.1 + agSide)), agKneel);
        // Cross-legged: (tucked, splayed) legs forward along the grass, hands on the knees, a slight lean
        agAng = mix(agAng, agIsLeg * -1.45 + agIsArm * -0.45, agCross);
        // Chopping: a slow lift overhead, a fast strike down to the block; feet apart
        float agCp = fract(agT * 0.55);
        float agChopA = agCp < 0.75 ? mix(-0.8, -2.9, smoothstep(0.0, 0.75, agCp)) : mix(-2.9, -0.8, (agCp - 0.75) / 0.25);
        agAng = mix(agAng, agIsLeg * agSide * 0.16 + agIsArm * agChopA, agChop);
        // Hoeing: both arms forward, the blade drawn back and lifted
        agAng = mix(agAng, agIsLeg * agSide * 0.2 + agIsArm * (-0.72 + 0.28 * sin(agT * 2.2)), agHoe);
        // Stirring: the +x arm in the pot, small circles; the other steadies it
        agAng = mix(agAng, agIsArm * (aLimb > 0.0 ? -0.85 + 0.14 * sin(agT * 3.4) : -0.45), agStir);
        // Hanging laundry: both arms up at the line
        agAng = mix(agAng, agIsArm * (-2.7 + 0.12 * sin(agT * 1.3 + agSide)), agHang);
        // Rifle at port arms: arms hold it across the chest, legs keep walking
        agAng = mix(agAng, agIsLeg * agAng + agIsArm * -0.72, agRifle);
        // A pail: carried low; standing still the +x hand scatters feed
        agAng = mix(agAng, agIsLeg * agAng + agIsArm * (aLimb > 0.0 ? -0.12 - agStill * 0.75 * (0.5 + 0.5 * sin(agT * 2.4)) : -0.08), agPail);
        // Digging: both arms forward on the spade, thrusting with the body
        agAng = mix(agAng, agIsLeg * agSide * 0.2 + agIsArm * (-0.95 + 0.45 * sin(agT * 2.4)), agDig);
        // Asleep: arms folded on the chest, one knee bent
        agAng = mix(agAng, agIsLeg * (agSide > 0.0 ? 0.1 : -0.3) + agIsArm * -0.95, agSleep);
        // Aiming: both arms out along the rifle, feet apart, a tiny sway of the muzzle
        agAng = mix(agAng, agIsLeg * (agSide > 0.0 ? ${AIM_STANCE.backA.toFixed(3)} : ${AIM_STANCE.frontA.toFixed(3)}) + agIsArm * (-1.42 + 0.015 * sin(agT * 1.9)), agAim);
        // One knee: the front thigh level with an upright shin, the back thigh straight down to the knee (the hands rest on the front knee when there is no rifle)
        agAng = mix(agAng, agIsLeg * (agSide > 0.0 ? ${CROUCH_LEGS.backA.toFixed(3)} : ${CROUCH_LEGS.frontA.toFixed(3)}) + agIsArm * mix(-0.75, agAng, min(1.0, agRifle + agAim)), agCrouch);
        // Flat on the chest: legs straight back, one knee drawn a little; the arms out ahead (the rifle's hold replaces them below)
        agAng = mix(agAng, agIsLeg * (agSide * (0.02 + 0.4 * agSwing) - 0.11) + agIsArm * (-2.45 - 0.3 * agSide * agSwing), agProne);
        // Under cover: hands over the head, knees down
        agAng = mix(agAng, agIsLeg * -0.8 + agIsArm * -0.55, agCover);
        // Falling (aAnim.x is the progress): arms flung up and out, a knee going
        agAng = mix(agAng, agIsLeg * (agSide > 0.0 ? -0.55 : 0.25) * aAnim.x + agIsArm * mix(-0.35, -2.5, aAnim.x), agFall);
        // Carrying a person: both forearms under the load (legs keep walking)
        agAng = mix(agAng, agIsLeg * agAng + agIsArm * -0.7, agCarryP);
        // Small life: the hands fidget (a slow drift of each arm, never in step), a seated person's legs and hands shift now and then
        agAng += agFree * agIsArm * (0.045 * sin(agT * 1.37 + agSide * 1.9 + agHh * 6.0) + 0.03 * sin(agT * 2.9 + agSide * 0.7 + agHh * 3.0));
        agAng += agSit * (agIsArm * 0.05 * sin(agT * 0.9 + agSide * 1.3 + agHh * 5.0) + agIsLeg * 0.05 * sin(agT * 0.33 + agSide * 2.0 + agHh * 5.0));
        agAng -= agFree * agSpk * agIsArm * (agArmP * (0.55 + 0.3 * sin(agT * 5.1)) + (1.0 - agArmP) * 0.16 * sin(agT * 4.3 + 1.0));
        // Rain: most walkers put up an umbrella (+x arm raised, held still)
        float agUmbH = fract(dot(aShirt, vec3(7.13, 3.17, 1.71)) + dot(aPants, vec3(2.31, 5.93, 1.13)) + aWear.w * 3.7);
        float agUmb = (1.0 - agSit) * (1.0 - agBike - agScoot - agCarry - agReach - agKneel) * (1.0 - step(8.5, agPose)) * (1.0 - step(0.5, agTool)) * step(0.02, uRain) * step(agUmbH, min(uRain * 1.6, 0.8));
        agAng = mix(agAng, ${f(UMB_ARM)}, agUmb * agArmP);
        // Joints. Arms: the elbow folds the forearm forward as the arm comes up (and a little at rest); legs: the knee folds the shin back (walking: through the
        // swing phase); poses that sit, kneel or crouch set the folds outright. Positive = bent (forearm forward, shin back).
        float agSwA = smoothstep(0.02, 0.3, aAnim.y) * aAnim.y;
        float agElbow = 0.3 + 0.42 * smoothstep(0.25, 1.6, -agAng) + 0.14 * smoothstep(0.05, 0.6, agAng);
        agElbow = mix(agElbow, 1.2 + 0.25 * clamp(-agAng, -1.0, 1.0), agIsArm * agRunA);
        float agKnee = max(0.0, -agSide * cos(aAnim.x)) * agSwA * 1.7 + 0.1 + 0.09 * (1.0 - agMv);
        agKnee = mix(agKnee, agBenT - agBenS, agBench);
        agKnee = mix(agKnee, 0.1, agLawn);
        agKnee = mix(agKnee, 0.55 + 0.45 * (agSide > 0.0 ? sin(aAnim.x) : -sin(aAnim.x)), agBike);
        agKnee = mix(agKnee, agSide > 0.0 ? 0.08 : 0.4, agScoot);
        agKnee = mix(agKnee, 1.5, agKneel);
        agKnee = mix(agKnee, 2.9, agCross);
        agKnee = mix(agKnee, 1.8, agCover);
        agKnee = mix(agKnee, (agSide > 0.0 ? 0.6 : 0.25) * aAnim.x + 0.1, agFall);
        agKnee = mix(agKnee, agSide > 0.0 ? 0.1 : 0.5, agSleep);
        agKnee = mix(agKnee, 0.2 + 0.08 * sin(agT * 2.4), agDig);
        agKnee = mix(agKnee, agSide > 0.0 ? ${AIM_STANCE.backK.toFixed(3)} : ${AIM_STANCE.frontK.toFixed(3)}, agAim);
        agKnee = mix(agKnee, agSide > 0.0 ? ${CROUCH_LEGS.backK.toFixed(3)} : ${CROUCH_LEGS.frontK.toFixed(3)}, agCrouch);
        agKnee = mix(agKnee, agSide > 0.0 ? 0.05 : 0.16, agProne);
        // standing: each person's own stance (one knee softer, feet apart by a different amount, elbows bent by a different amount, arms a little off the body)
        float agSv = fract(aWear.w * 17.3 + 0.11) - 0.5, agSw2 = fract(aWear.w * 31.7 + 0.53);
        agKnee += agStill * agIsLeg * 0.2 * max(0.0, agSide * agSv * 2.0);
        agElbow += agStill * agIsArm * (0.05 + 0.45 * fract(agSw2 + agSide * 0.37));
        agElbow += (agFree + agSit * 0.7) * agIsArm * 0.11 * sin(agT * 0.9 + agSide * 2.0 + agHh * 9.0);
        agElbow += agFree * agSpk * agIsArm * (agArmP * (0.8 + 0.35 * sin(agT * 3.7)) + 0.25);
        // a seated person crosses a leg over the other: the thigh comes up, the knee folds
        float agCrossL = agBench * agIsLeg * step(0.0, agSide * agCs) * agSX;
        agAng -= agCrossL * 0.34;
        agKnee += agCrossL * 0.5;
        // (the unloaded leg's knee softens as the weight moves off it; a chop dips the knees on the strike)
        agKnee += agFree * agIsLeg * 0.2 * max(0.0, -agSide * agWs);
        agAng -= agFree * agIsLeg * 0.1 * max(0.0, -agSide * agWs);
        float agChU = clamp((agCp - 0.75) * 4.0, 0.0, 1.0);
        agKnee += agChop * 0.28 * sin(agChU * 3.14159);
        agElbow += agStir * agIsArm * 0.15 * sin(agT * 3.4 + 1.5) * step(0.0, aLimb);
        agElbow = mix(agElbow, mix(1.0, 0.65, agOnKnee), agBench);
        agElbow = mix(agElbow, 0.15, agLawn);
        agElbow = mix(agElbow, 0.3, agBike + agScoot);
        agElbow = mix(agElbow, 0.8, agCarry);
        agElbow = mix(agElbow, 1.0, agCross);
        agElbow = mix(agElbow, 0.55, agKneel);
        agElbow = mix(agElbow, 0.95, agSleep);
        agElbow = mix(agElbow, 0.75, agCarryP);
        agElbow = mix(agElbow, 1.0, agCover);
        agElbow = mix(agElbow, 0.5 + 0.35 * smoothstep(0.0, 1.0, -agAng - 1.0), agRifle);
        agElbow = mix(agElbow, ${f(UMB_ELBOW)}, agUmb);
        // aiming: a two bone reach from the shoulder to the rifle's grips (the left hand forward on the handguard, the right at the trigger), then the arm
        // is turned in about the shoulder to the grip
        vec3 agTg = agSide > 0.0 ? vec3(0.012, ${f(SHOULDER_Y - 0.047)}, 0.2) : vec3(0.012, ${f(SHOULDER_Y - 0.054)}, 0.092);
        vec3 agDv = agTg - vec3(agSide * ${f(SH_X)}, ${f(SHOULDER_Y)}, 0.0);
        float agRa = ${f(UPPER_ARM)}, agRb = ${f(FOREARM + 0.022)};
        float agRL = clamp(length(agDv), 0.06, agRa + agRb - 0.003);
        float agRf = 3.14159 - acos(clamp((agRa * agRa + agRb * agRb - agRL * agRL) / (2.0 * agRa * agRb), -1.0, 1.0));
        float agRal = acos(clamp((agRa * agRa + agRL * agRL - agRb * agRb) / (2.0 * agRa * agRL), -1.0, 1.0));
        float agAimAng = -(atan(length(agDv.xz), -agDv.y) - agRal);
        float agAimYaw = atan(agDv.x, agDv.z) * agAim * agIsArm;
        agAng = mix(agAng, mix(agAng, agAimAng + 0.012 * sin(agT * 1.9), agIsArm), agAim);
        agElbow = mix(agElbow, agRf, agAim);
        float agPivot = agIsArm > 0.5 ? ${f(SHOULDER_Y)} : ${f(HIP_Y)};
        // the wrist hangs a little relaxed (the hand curls forward) unless the hand holds something
        float agWristA = -0.14 * (1.0 - smoothstep(0.15, 0.6, abs(agAng))) * (1.0 - agAim) * (1.0 - step(0.5, agTool)) * (1.0 - agCarry - agCarryP - agRifle - agBike - agScoot - agCover - agHang);
        agWristA += agFree * agIsArm * 0.12 * sin(agT * 2.1 + agSide * 1.1 + agHh * 4.0);
        agWristA += agFree * agSpk * agArmP * 0.35 * sin(agT * 6.2);
        // Head turns while standing / sitting (head = skin / hair above the neck)
        float agBoardPart = step(abs(aPart - ${P_BOARD.toFixed(1)}), 0.5);
        float agHeadX = step(15.5, aPart) * step(aPart, 18.5) + step(23.5, aPart) * step(aPart, 24.5) + step(26.5, aPart) * step(aPart, 28.5);
        float agHead = smoothstep(${f(SHOULDER_Y + 0.012)}, ${f(SHOULDER_Y + 0.034)}, position.y) * max(1.0 - step(6.5, aPart), max(agBoardPart, agHeadX)) * step(abs(aLimb), 0.5);
        float agLook = step(0.001, abs(aGear.z));
        float agGP = 3.2 + 3.1 * agHh, agGsd = aWear.w * 91.0, agGn = floor(agT / agGP);
        // (idle glances: hold a direction, turn the head to a new one in about a third of a second, hold again; a little drift in between)
        // (toward the nearest person when the layer found one, back to the work in front of a working person)
        float agGlance = agGl(agT, agGP, agGsd, agHh, agHx, agHy) * (1.0 - 0.85 * (agStill - agFree));
        float agYawA = agHead * ((agStill + agSit) * (1.0 - agLook) * agGlance + agMv * aAnim.y * sin(aAnim.x) * 0.1 + aGear.z + agAim * step(abs(agTlN - 3.0), 0.5) * ${f(AIM_TURN)});
        // (leaning: runners pitch forward, the old stoop, the dig, the crouch under cover; weighted up the body from the hips)
        float agRunK = smoothstep(0.58, 0.9, aAnim.y) * (1.0 - agSit - agBike - agScoot - agProne);
        float agLeanA = (1.0 - agSit - agBike - agScoot - agSleep - agFall - agProne) * 0.035 + agRunK * 0.2 + agElder * 0.17 * (1.0 - agProne) + agAim * 0.08 + agCrouch * (0.26 - 0.16 * agAim) + agCover * 0.6 + agDig * (0.28 + 0.12 * sin(agT * 2.4 + 1.0)) - agCarryP * 0.2 + agHoe * (0.22 + 0.1 * cos(agT * 2.2 - 0.8)) + agKneel * 0.04 + agChop * (mix(-0.12 * smoothstep(0.0, 0.75, agCp), mix(-0.12, 0.0, agChU) + 0.4 * sin(agChU * 3.14159), step(0.75, agCp))) - agReach * 0.07 * cos(agT * 1.7) * step(0.5, agTool) + agStir * 0.04 * sin(agT * 3.4 + 0.5) + agSit * (0.045 * sin(agT * 0.55 + agHh * 6.0) + 0.02 * sin(agT * 1.3 + agHh * 2.0)) + agFall * aAnim.x * -0.3;
        agLeanA += agSit * 0.26 * agSLn;
        // a rifle carried in both hands: where it is, and each arm's reach to its place on it (the carry is the person's own, by aWear.w)
        vec3 agHg = vec3(0.0), agHD = vec3(0.0, 0.0, 1.0), agHU = vec3(0.0, 1.0, 0.0), agHf = vec3(0.0);
        if (agHold > 0.5) {
          agHoldAt(agCrouch * (1.0 - agAim), agProne, agAim, fract(aWear.w), agRunA, agLeanA, agHg, agHD, agHU, agHf);
          if (agIsArm > 0.5) {
            vec4 rh = agArmTo(agSide, agSide > 0.0 ? agHf : agHg, agHD, agLeanA);
            agAng = rh.x; agElbow = rh.y; agAimYaw = rh.z; agWristA = rh.w;
          }
        }
        float agLeanW = mix(smoothstep(0.2, 0.3, position.y), 1.0, agHold * agIsArm);
        objectNormal = agRot(objectNormal, agLeanA * agLeanW);
        float agFootRot = mix(-(agAng + agKnee) * mix(0.4, 0.7, agMv), 1.15, agProne) * agIsShin * step(abs(aPart - ${P.SHOE.toFixed(1)}), 0.5);
        // skin weights: a vertex's share of each joint grows smoothly with its rest height across the joint's zone, so the elbow and knee bend as one continuous
        // surface (no ball): the lower bone's share of the elbow / knee angle, the arm's / leg's share of the shoulder / hip swing (0 at the top of the limb), the hand's of the wrist
        float agJw = mix(smoothstep(${f(KNEE_Y + KNEE_ZONE)}, ${f(KNEE_Y - KNEE_ZONE)}, position.y), smoothstep(${f(ELBOW_Y + ELBOW_ZONE)}, ${f(ELBOW_Y - ELBOW_ZONE)}, position.y), agIsArm);
        float agSub = (-agElbow * agIsArm + agKnee * agIsLeg) * agJw;
        float agSwW = mix(smoothstep(${f(HIP_Y + 0.006)}, ${f(HIP_Y + 0.006 - HIP_BLEND)}, position.y), smoothstep(${f(SHOULDER_Y)}, ${f(SHOULDER_Y - SHOULDER_BLEND)}, position.y), agIsArm);
        // a coat or long shirt hangs from the torso: the upper thigh (the part painted as coat) swings only part of the way, so the skirt of it does not swing out
        // from under the hem as a wedge of coat color
        float agCoatW = 1.0 - 0.55 * step(1.5, aWear.x) * step(aWear.x, 2.5) * (1.0 - agIsShin) * agIsLeg * smoothstep(${f(KNEE_Y + 0.015)}, ${f(KNEE_Y + 0.07)}, position.y);
        float agAngW = agAng * mix(1.0, agSwW, step(0.5, agIsArm + agIsLeg)) * agCoatW;
        float agWr = agWristA * agIsArm * smoothstep(${f(WRIST_Y + WRIST_BLEND)}, ${f(WRIST_Y - WRIST_BLEND)}, position.y);
        objectNormal = mix(objectNormal, agGrn, agGripK);
        objectNormal = agRot(agRot(agRot(objectNormal, agFootRot), agWr), agSub);
        objectNormal = agYaw(agYaw(agRot(objectNormal, agAngW), agAimYaw), agYawA);
        float agCy = -agSide * agCrossL * 0.4;
        // (a rifle carrier stands turned a little one way or the other from the hips, each in his own way)
        agTurn += agHold * (1.0 - agCrouch) * (1.0 - agProne) * (1.0 - agMv) * mix((fract(aWear.w * 5.9 + 0.23) - 0.5) * 0.42, 0.0, agAim) + agHold * agAim * ${f(-AIM_TURN)};
        float agTurnW = mix(smoothstep(${f(HIP_Y - 0.02)}, ${f(HIP_Y + 0.1)}, position.y), 1.0, agHold * agRig);
        objectNormal = agYaw(agYaw(objectNormal, agCy), agTurn * agTurnW);
        vec3 agRa0 = vec3(${f(-Math.sin(RIFLE_TILT))}, ${f(Math.cos(RIFLE_TILT))}, 0.0), agRb0 = vec3(${f(Math.cos(RIFLE_TILT))}, ${f(Math.sin(RIFLE_TILT))}, 0.0);
        if (agHold > 0.5 && abs(aPart - ${P_RIFLE.toFixed(1)}) < 0.5) objectNormal = agYaw(cross(agHD, agHU) * dot(normal, agRb0) + agHD * dot(normal, agRa0) + agHU * normal.z, agTurn);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vAgY = position.y;
        transformed = mix(transformed, agGrp, agGripK);
        // the face is painted in the fragment shader on the head part (x, z in the model's own frame: it turns with the head); z = 1 on head + neck
        vAgPart = vec3(aPart, aLimb, position.z);
        vAgFace = vec3(position.x, position.z, (aPart < 0.5 && position.y > ${f(SHOULDER_Y + 0.02)}) ? 1.0 + agBeardK : 0.0);
        vAgHash = fract(aWear.w * 5.31 + dot(aShirt, vec3(3.1, 1.7, 2.3)));
        vAgBelt = agGBelt * step(abs(aPart - 2.0), 0.5) * step(abs(aLimb), 0.5);
        // Rest-pose shape of the look parts (before any posing)
        {
          vec3 hc = vec3(0.0, ${f(HEAD_C)}, 0.0);
          float hairOn = step(abs(aPart - 1.0), 0.5) + step(26.5, aPart) * step(aPart, 28.5);
          // hair shell: a buzz cut hugs the skull, curls stand off it; headwear (helmet, hood) sits proud
          float hairK = 1.0 - 0.04 * step(0.5, agHairS) * step(agHairS, 1.5) + 0.22 * step(4.5, agHairS) * step(agHairS, 5.5)
                      + 0.16 * (step(2.5, agHeadW) * step(agHeadW, 3.5) + step(4.5, agHeadW)) + 0.13 * step(3.5, agHeadW) * step(agHeadW, 4.5);
          float agHv = fract(aWear.w * 5.31 + dot(aShirt, vec3(3.1, 1.7, 2.3)));
          hairK *= 1.0 + (agHv - 0.5) * 0.08;
          vec3 hp = hc + (transformed - hc) * hairK;
          hp = hc + agRot(hp - hc, (agHv - 0.5) * 0.45 * step(agHeadW, 0.5));
          // clumps (the shell bulges in bands) and a hairline (the front rim lifts at the temples, a short fringe in the middle)
          float agHa = atan(hp.x, hp.z + 0.004);
          // (irregular clumps: three bands that do not line up, weaker on pale hair, and a rounder shell toward the crown)
          float agPale = smoothstep(0.45, 0.8, dot(aHair, vec3(0.3, 0.59, 0.11)));
          hp = hc + (hp - hc) * (1.0 + (0.034 * sin(agHa * 5.0 + hp.y * 41.0 + agHv * 6.0) + 0.022 * sin(agHa * 11.0 - hp.y * 73.0 + agHv * 13.0) + 0.016 * sin(agHa * 3.0 + hp.y * 19.0)) * (1.0 - 0.85 * agPale) + 0.05 * smoothstep(0.0, 0.05, hp.y - hc.y));
          float agRim = (1.0 - smoothstep(0.0, 0.012, hp.y - (hc.y + 0.012))) * smoothstep(0.004, 0.02, hp.z);
          hp.y += agRim * step(0.4, agHv) * (0.012 + 0.012 * smoothstep(0.0, 0.02, abs(hp.x)));
          // some elders are thin on top: the crown of the hair shell sinks into the skull
          if (agElder > 0.5 && agHairS < 0.5 && agHv > 0.55 && hp.y > hc.y + 0.01) hp = hc + (hp - hc) * 0.86;
          transformed = mix(transformed, hp, hairOn);
          // a boonie's brim is wide and low; a ponytail hangs where the bun sits; a plate carrier is deeper; boots are tall
          if (abs(aPart - ${P_BRIM.toFixed(1)}) < 0.5 && abs(agHeadW - 2.0) < 0.5) { transformed.x *= 2.0; transformed.z = (transformed.z - 0.04) * 3.2; transformed.y -= 0.012; }
          if (abs(aPart - ${P_VEST.toFixed(1)}) < 0.5 && agGPlate > 0.5) { transformed.z *= 1.28; transformed.x *= 1.04; }
                    // a shirt's tail flares and waves a little (coats keep the straight legs: a flared thigh showed gaps)
          if (abs(aPart - 2.0) < 0.5 && abs(aLimb) < 0.5 && position.y < 0.285 && aWear.x < 0.5) {
            // (no widening: a shirt wider than the trousers' seat showed its bottom between the legs)
            float tw = smoothstep(0.285, 0.265, position.y) * (1.0 - smoothstep(0.262, 0.252, position.y));
            transformed.y += 0.004 * sin(atan(position.x, position.z) * 3.0 + vAgHash * 6.0) * tw;
          }
          // the beard tucks in under the jaw so its lower edge is soft
          if (abs(aPart - ${P_BEARD.toFixed(1)}) < 0.5) { float bk = smoothstep(${f(HEAD_C - HEAD_RY + 0.02)}, ${f(HEAD_C - HEAD_RY)}, position.y); transformed.x *= 1.0 - 0.3 * bk; transformed.z = (transformed.z - 0.01) * (1.0 - 0.25 * bk) + 0.01; transformed.y += 0.004 * bk; }
          // a bun, a ponytail and long hair stand out from the head
          if (abs(aPart - ${P_BUN.toFixed(1)}) < 0.5) { vec3 bc = vec3(0.0, ${f(HEAD_C + 0.032)}, -0.034); transformed = bc + (transformed - bc) * 1.3; }
          if (abs(aPart - ${P_TAIL.toFixed(1)}) < 0.5) { transformed.y = ${f(HEAD_C + 0.014)} + (transformed.y - ${f(HEAD_C + 0.014)}) * 1.25; transformed.x *= 1.25; }
          if (abs(aPart - ${P_LONGHAIR.toFixed(1)}) < 0.5) transformed.x *= 1.1;
                    // a child's head is big for the body, an elder's shoulders narrower
          float inHead = step(${f(SHOULDER_Y + 0.02)}, position.y) * step(abs(aLimb), 0.5) * (step(aPart, 1.5) + step(abs(aPart - 9.0), 0.5) + step(15.5, aPart) * step(aPart, 18.5) + step(23.5, aPart) * step(aPart, 24.5) + step(26.5, aPart) * step(aPart, 28.5));
          transformed = mix(transformed, vec3(0.0, ${f(SHOULDER_Y + 0.03)}, 0.0) + (transformed - vec3(0.0, ${f(SHOULDER_Y + 0.03)}, 0.0)) * 1.3, agChild * inHead);
        }
        // cross-legged: shins tucked under (half-length legs), knees out to the sides
        if (agCross > 0.5 && agIsLeg > 0.5) transformed.x *= 1.9;
        // the foot rolls at the ankle, the shin folds at the knee, the forearm at the elbow; then the whole limb swings from the hip or shoulder
        transformed = agRot(transformed - vec3(0.0, ${f(ANKLE_Y)}, 0.0), agFootRot) + vec3(0.0, ${f(ANKLE_Y)}, 0.0);
        transformed = agRot(transformed - vec3(0.0, ${f(WRIST_Y)}, 0.0), agWr) + vec3(0.0, ${f(WRIST_Y)}, 0.0);
        float agJointY = agIsArm > 0.5 ? ${f(ELBOW_Y)} : ${f(KNEE_Y)};
        transformed = agRot(transformed - vec3(0.0, agJointY, 0.0), agSub) + vec3(0.0, agJointY, 0.0);
        transformed = agRot(transformed - vec3(0.0, agPivot, 0.0), agAngW) + vec3(0.0, agPivot, 0.0);
        { vec3 agHp0 = vec3(agSide * ${f(HIP_X)}, ${f(HIP_Y)}, 0.0); transformed = agHp0 + agYaw(transformed - agHp0, agCy); }
        // aiming: the hands come in to the rifle
        if (max(agAim, agHold) > 0.5 && agIsArm > 0.5) { float sx = agSide * ${f(SH_X)}; vec3 q = agYaw(vec3(transformed.x - sx, transformed.y, transformed.z), agAimYaw); transformed.x = sx + q.x; transformed.z = q.z; }
        // lean about the hips, weighted up the body
        transformed = agRot(transformed - vec3(0.0, ${f(HIP_Y)}, 0.0), agLeanA * agLeanW) + vec3(0.0, ${f(HIP_Y)}, 0.0);
        // build: broad / slender below the head
        float agBodyW = 1.0 + agBroad * 0.14 - agElder * 0.05 + agSlender * (0.06 - 0.17 * smoothstep(0.3, 0.4, position.y));
        float agVar = fract(aWear.w * 5.31 + dot(aShirt, vec3(3.1, 1.7, 2.3))) - 0.5;
        float agTor = (1.0 - step(0.5, abs(aLimb))) * (1.0 - step(${f(SHOULDER_Y + 0.02)}, position.y));
        float agShW = smoothstep(0.37, 0.43, position.y) * agTor;
        float agWaistG = exp(-pow((position.y - 0.325) / 0.045, 2.0)) * agTor;
        float agHipG = exp(-pow((position.y - 0.265) / 0.04, 2.0)) * agTor;
        // the trunk's silhouette by build: shoulders, belly and hips differ, and so does each person a little (slim, broad, stocky, elder, child)
        float agTx = 1.0 + agShW * (agBroad * 0.05 - agSlender * 0.03 - agElder * 0.06 + agVar * 0.06)
                   + agWaistG * (agBroad * 0.1 + agElder * 0.07 - agSlender * 0.05 + max(agVar, 0.0) * 0.1)
                   + agHipG * (agSlender * 0.05 + agVar * 0.04);
        transformed.x *= mix(agBodyW, 1.0, step(${f(SHOULDER_Y + 0.02)}, position.y) * step(abs(aLimb), 0.5)) * agTx;
        transformed.z *= 1.0 + agBroad * 0.08 + agWaistG * (agBroad * 0.12 + agElder * 0.1 + agChild * 0.1 + max(agVar, 0.0) * 0.14);
        // sloping shoulders; an elder's shoulders roll forward and the head sits ahead of them
        transformed.y -= agShW * 0.008 * smoothstep(0.02, 0.05, abs(position.x)) * (1.0 + agElder * 0.15);
        // (the head leans forward on a ramp that starts in the chest, so the neck stays joined: a step at the chin line left a gap)
        float agHdR = smoothstep(${f(SHOULDER_Y - 0.03)}, ${f(SHOULDER_Y + 0.035)}, position.y) * step(abs(aLimb), 0.5);
        transformed.z += agElder * (agShW * 0.01 + agHdR * 0.003);
        {
          // a coat or long shirt has volume: the hem flares out over the hips (the trunk's lower rings, the pelvis block and the top of the thighs)
          float agCoat = step(0.5, aWear.x) * step(aWear.x, 2.5);
          float agTrunk = step(abs(aLimb), 0.5) * (1.0 - agIsArm);
          float agFl = 1.0 + 0.15 * agCoat * smoothstep(0.288, 0.24, position.y) * agTrunk;
          // (the pelvis block's underside widens to the hem, so the skirt is closed from below and the thighs come out of it)
          float agPelvF = agCoat * agTrunk * step(abs(aPart - 3.0), 0.5) * smoothstep(0.255, 0.231, position.y);
          transformed.x *= agFl * (1.0 + 0.55 * agPelvF);
          transformed.z *= agFl * (1.0 + 0.3 * agPelvF) * 0.98;
          // standing: each person carries the weight a little differently (one shoulder lower, the hips tilted the other way, the head cocked), so a group is not a row of copies
          float agTv = fract(aWear.w * 23.7 + 0.37) - 0.5, agTh = fract(aWear.w * 17.3 + 0.11) - 0.5;
          float agTi = agStill * (1.0 - agChild * 0.4) * (1.0 - agHold);
          float agUpW = smoothstep(0.3, 0.42, position.y) * (1.0 - agIsLeg) * (1.0 - agIsArm * 0.0);
          transformed.y += agTi * agTv * 0.3 * transformed.x * agUpW;
          transformed.y -= agTi * agTv * 0.16 * transformed.x * (1.0 - agUpW) * smoothstep(0.1, 0.27, position.y);
          transformed.x += agTi * agTh * 0.04 * smoothstep(0.2, 0.44, position.y);
          // (the weight shift: the hips ride up on the loaded side and the shoulders tilt back the other way)
          transformed.y += agFree * agWs * (0.05 * transformed.x * (1.0 - agUpW) * smoothstep(0.1, 0.27, position.y) - 0.03 * transformed.x * agUpW);
          float agHeadRoll = agHead * (agTi * agTh * 0.45 - agFree * agWs * 0.05);
          vec3 agHq = transformed - vec3(0.0, ${f(SHOULDER_Y + 0.02)}, 0.0);
          transformed = vec3(0.0, ${f(SHOULDER_Y + 0.02)}, 0.0) + vec3(agHq.x * cos(agHeadRoll) - agHq.y * sin(agHeadRoll), agHq.x * sin(agHeadRoll) + agHq.y * cos(agHeadRoll), agHq.z);
        }
        transformed = agYaw(transformed, agYawA);
        // the body turns toward the person it talks to (the feet stay planted: the twist grows from the hips up), a seated one turns the upper body now and then
        transformed = agYaw(transformed, agTurn * agTurnW);
        if (agProne > 0.5 && agIsLeg > 0.5) transformed.x += agSide * 0.036 * (1.0 - position.y / ${f(HIP_Y)});
        // Collapse optional parts when unused (flagged here, collapsed at the end so the whole part goes to one point)
        float agTl = floor(agTool + 0.5);
        if (abs(aPart - ${P_PACK.toFixed(1)}) < 0.5 && (agGHaspack < 0.5 || agGRuck > 0.5)) agGone = 1.0;
        // longer hair: the long fall for the long styles; a shorter fall (a bob, a shoulder length) for some people with an ordinary cut
        float agHv2 = fract(aWear.w * 5.31 + dot(aShirt, vec3(3.1, 1.7, 2.3)));
        float agBob = step(abs(agHairS), 0.5) * step(0.62, agHv2) * (1.0 - agGLonghair);
        if (abs(aPart - ${P_LONGHAIR.toFixed(1)}) < 0.5 && agBob > 0.5) transformed.y = ${f(SHOULDER_Y + 0.062)} + (transformed.y - ${f(SHOULDER_Y + 0.062)}) * 0.5;
        if (abs(aPart - ${P_LONGHAIR.toFixed(1)}) < 0.5 && (!((agGLonghair > 0.5 && agHairS < 0.5) || abs(agHairS - 6.0) < 0.5 || agBob > 0.5) || agHeadW > 2.5 || agNear < 0.5)) agGone = 1.0;
        if ((abs(aPart - ${P_UMB_CANOPY.toFixed(1)}) < 0.5 || abs(aPart - ${P_UMB_SHAFT.toFixed(1)}) < 0.5) && agUmb < 0.5) agGone = 1.0;
        if (agBoardPart > 0.5 && aWear.z < ${(HAT_MORTARBOARD - 0.5).toFixed(1)}) agGone = 1.0;
        if (abs(aPart - ${P_BOX.toFixed(1)}) < 0.5 && !(agCarry > 0.5 || (agTl == 9.0 && agCarryP + agCarry > 0.5))) agGone = 1.0;
        if (abs(aPart - ${P_AXE.toFixed(1)}) < 0.5 && agTl != 1.0) agGone = 1.0;
        if (abs(aPart - ${P_HOE.toFixed(1)}) < 0.5 && agTl != 2.0 && agTl != 8.0) agGone = 1.0;
        if (abs(aPart - ${P_BUCKET.toFixed(1)}) < 0.5 && !(agTl == 4.0 || (agTl == 7.0 && aLimb > 0.0))) agGone = 1.0;
        if (abs(aPart - ${P_HAMMER.toFixed(1)}) < 0.5 && !(agTl == 5.0 || agTl == 6.0)) agGone = 1.0;
        // a spade is the hoe's handle with a narrow, long blade
        if (abs(aPart - ${P_HOE.toFixed(1)}) < 0.5 && agTl == 8.0 && agMetal > 0.5) { vec3 bc = vec3(${f(SH_X + GRIP_DX)}, ${f(SHOULDER_Y - 0.194 - 0.45)}, ${f(GRIP_DZ)}); transformed = bc + (transformed - bc) * vec3(0.55, 1.0, 5.0); }
        // the rifle: shouldered to aim, across the chest at port arms, or slung diagonally on the back
        if (abs(aPart - ${P_RIFLE.toFixed(1)}) < 0.5) {
          vec3 rc = vec3(0.0, ${f(SHOULDER_Y - 0.1)}, 0.1);
          if (agHold > 0.5) {
            // (built from the rest shape, slimmer: the metal runs from inside the stock to a thin barrel, the wood drops from the grip to the butt)
            vec3 q = position - rc; float lx = dot(q, agRb0), ly = dot(q, agRa0), up = q.z;
            if (agMetal > 0.5) { float mz = step(0.0, ly); ly = mix(-0.1, ${f(RIFLE_MUZZLE)}, mz); lx *= mix(0.8, 0.5, mz); up = up * mix(0.72, 0.36, mz) + 0.004; }
            else { float bt = step(ly, -0.13); ly = mix(-0.055, ${f(-RIFLE_BUTT)}, bt); lx *= mix(0.86, 0.72, bt); up = up * mix(0.6, 0.86, bt) - 0.006 * bt; }
            q = agHg + agHD * (${f(RIFLE_AHEAD)} + ly) + agHU * (${f(RIFLE_ABOVE)} + up) + cross(agHD, agHU) * lx;
            q = vec3(0.0, ${f(SHOULDER_Y)}, 0.0) + q;
            transformed = agYaw(vec3(q.x * (1.0 + agBroad * 0.14 - agElder * 0.05 + agSlender * 0.06), q.y, q.z * (1.0 + agBroad * 0.08)), agTurn);
          }
          else if (agTl != 3.0) { if (agGSling > 0.5) transformed.z -= 0.185; else agGone = 1.0; }
        }
        if (abs(aPart - 1.0) < 0.5 && abs(agHairS - 4.0) < 0.5 && aWear.z < 0.5 && agHeadW < 0.5) agGone = 1.0;
        // the fringe shell (not on a buzz cut, a bald head or under headwear; about half of the others) and the thin-hair band (some bald heads)
        {
          float agFv = fract(aWear.w * 5.31 + dot(aShirt, vec3(3.1, 1.7, 2.3)));
          bool agCovered = aWear.z > 0.5 || agHeadW > 0.5;
          if (abs(aPart - ${P.FRINGE.toFixed(1)}) < 0.5 && (agCovered || abs(agHairS - 1.0) < 0.5 || abs(agHairS - 4.0) < 0.5 || abs(agHairS - 5.0) < 0.5 || fract(agFv * 3.7) < 0.45)) agGone = 1.0;
          if (abs(aPart - ${P.HORSE.toFixed(1)}) < 0.5 && (agCovered || abs(agHairS - 4.0) > 0.5 || agFv < 0.5)) agGone = 1.0;
          if (abs(aPart - 1.0) < 0.5 && abs(agHairS - 4.0) < 0.5 && agFv >= 0.5 && !agCovered) agGone = 1.0;
        }
        // small look parts: only when worn, and only near the camera
        if (abs(aPart - ${P.BOOT.toFixed(1)}) < 0.5 && (agGBoots < 0.5 || agNear < 0.5)) agGone = 1.0;
        if (abs(aPart - ${P_BRIM.toFixed(1)}) < 0.5 && !(abs(agHeadW - 1.0) < 0.5 || abs(agHeadW - 2.0) < 0.5 || agHeadW > 4.5)) agGone = 1.0;
        if (abs(aPart - ${P_BRIM.toFixed(1)}) < 0.5 && agNear < 0.5) agGone = 1.0;
        if (abs(aPart - ${P_BUN.toFixed(1)}) < 0.5 && (abs(agHairS - 2.0) > 0.5 || agHeadW > 2.5 || aWear.z > 0.5 || agNear < 0.5)) agGone = 1.0;
        if (abs(aPart - ${P_TAIL.toFixed(1)}) < 0.5 && (abs(agHairS - 3.0) > 0.5 || agHeadW > 2.5 || aWear.z > 0.5 || agNear < 0.5)) agGone = 1.0;
        if (abs(aPart - ${P_BEARD.toFixed(1)}) < 0.5 && (agBeardK < 1.5 || agNear < 0.5)) agGone = 1.0;
        if (abs(aPart - ${P_APRON.toFixed(1)}) < 0.5 && agGApron < 0.5) agGone = 1.0;
        if (abs(aPart - ${P_VEST.toFixed(1)}) < 0.5 && agGVest + agGPlate < 0.5) agGone = 1.0;
        if (abs(aPart - ${P_RADIO.toFixed(1)}) < 0.5 && (agGRadio < 0.5 || agNear < 0.5)) agGone = 1.0;
        if (abs(aPart - ${P_SCARF.toFixed(1)}) < 0.5 && (agGScarf < 0.5 || agNear < 0.5)) agGone = 1.0;
        if (abs(aPart - ${P_RUCK.toFixed(1)}) < 0.5 && agGRuck < 0.5) agGone = 1.0;
        // a carried load rides the arms; an unused wear flag on a sleeper or a faller is not drawn differently
        // Walking bob; seat drops; rider lifts
        // Foot planting: the pelvis drops as the legs spread so both feet stay on the ground, and the swinging foot lifts to clear it; runners bounce
        float agMove = agMv * (1.0 - agSit - agBike - agScoot - agKneel - agCover - agSleep - agFall - agCross - agCrouch - agProne);
        float agSw = abs(agSwing);
        transformed.y -= agMove * (1.0 - agRunK) * ${f(HIP_Y)} * (1.0 - cos(min(agSw, 1.0)));
        transformed.y += agMove * agRunK * abs(cos(aAnim.x)) * 0.045;
        // the shoulders counter-twist against the hips, and the pelvis sways over the planted foot
        float agUp = mix(smoothstep(0.28, 0.36, position.y) * (1.0 - agIsLeg), 1.0, agHold * agRig);
        transformed = agYaw(transformed, agMove * agSwing * (-0.12 * agUp + 0.07 * (1.0 - agUp) * (1.0 - agIsLeg)));
        transformed.x += agMove * 0.004 * sin(aAnim.x) * smoothstep(0.0, 0.3, position.y);
        // Feet on the slope: the legs follow the ground plane under the figure (rise per unit along the facing)
        transformed.y += aGear.w * transformed.z * (1.0 - smoothstep(0.0, ${f(HIP_Y)}, position.y)) * agIsLeg;
        // A slow breath (more when asleep)
        {
          // breathing (a person's own rate): the chest expands and rises a little, the shoulders and head ride up with it; faster and deeper when running and asleep it is slow
          float agBrR = 1.55 + 0.7 * agHh + agRunK * 2.2 - 0.5 * agSleep;
          float agBr = sin(agT * agBrR + agHh * 6.0);
          float agBrW = 1.0 - agMove * (1.0 - agRunK);
          transformed.z *= 1.0 + (0.026 + 0.04 * agSleep + 0.03 * agRunK) * agBr * agBrW * step(abs(aPart - 2.0), 0.5) * step(abs(aLimb), 0.5);
          transformed.x *= 1.0 + 0.009 * agBr * agBrW * step(abs(aPart - 2.0), 0.5) * step(abs(aLimb), 0.5);
          transformed.y += agBr * agBrW * (0.0042 + 0.003 * agRunK) * smoothstep(0.24, 0.42, position.y) * (1.0 - agIsLeg);
          // cloth: a coat's hem lags the legs (and stirs in a breath of air standing), swinging out at each stride
          float agCoatH = (1.0 - agRig) * step(0.5, aWear.x) * step(aWear.x, 2.5) * (1.0 - agIsArm) * smoothstep(0.31, 0.2, position.y) * smoothstep(0.08, 0.17, position.y) * (1.0 - agSit);
          transformed.z += agCoatH * (agMove * agSw * 0.03 * sin(aAnim.x * 2.0 - 1.1) + 0.003 * sin(agT * 1.3 + position.x * 40.0 + agHh * 9.0));
          transformed.x += agCoatH * agMove * agSw * 0.012 * sin(aAnim.x + 0.6) * sign(position.x + 0.0001);
          // the head nods a little with each step and keeps its eyes on the way ahead
          float agNod = agHead * (agMove * 0.03 * sin(2.0 * aAnim.x + 0.5) * (0.4 + 0.8 * agRunK) + agSpk * 0.05 * sin(agT * 5.5) + agKneel * 0.12 + agLis * 0.1 * pow(max(0.0, sin(agT * 1.3 + agHh * 6.0)), 4.0) + (agStill - agFree) * (agChop + agHoe + agStir + 0.75 * agDig + 0.7 * agReach * step(0.5, agTool) + 0.5 * agPail - 0.4 * agHang) * 0.2);
          vec3 agNp = vec3(0.0, ${f(SHOULDER_Y + 0.02)}, 0.0);
          agNod -= agHead * agProne * 0.85;   // (flat on the chest, looking ahead)
          transformed = agRot(transformed - agNp, agNod) + agNp;
          // eyes: a blink every few seconds (closed for good when asleep), read by the face paint
          float agBP = fract(agT / (3.0 + 3.1 * agHh) + agHh * 5.0) * (3.0 + 3.1 * agHh);
          vAgBl = max(1.0 - smoothstep(0.0, 0.085, abs(agBP - 0.12)), agSleep);
        }
        // seated: the pelvis block's underside tucks up under the thighs (no boxy stub under the seat)
        if (abs(aPart - 3.0) < 0.5 && abs(aLimb) < 0.5 && agSit > 0.5 && position.y < ${f(HIP_Y)}) { transformed.y = ${f(HIP_Y)} + (transformed.y - ${f(HIP_Y)}) * 0.35; transformed.z -= 0.004 * (${f(HIP_Y)} - position.y) / 0.034; }
        transformed.y -= agBench * ${f(HIP_Y - SEAT_Y)};
        transformed.z -= agBench * 0.02;
        transformed.y -= agLawn * ${f(HIP_Y - LAWN_Y)};
        transformed.z -= agLawn * 0.03;
        transformed.y -= (agKneel + agCover) * ${f(HIP_Y - KNEEL_Y)};
        transformed.y -= agCrouch * ${f(HIP_Y - CROUCH_LEGS.hip)};
        transformed.y -= agCross * ${f(HIP_Y - LAWN_Y - 0.01)};
        transformed.z -= agCross * 0.015;
        transformed.y += agBike * ${f(SADDLE_Y - HIP_Y)} + agScoot * ${f(DECK_Y)};
        transformed.z -= agBike * 0.07;
        // Weight shift while standing around
        transformed.x += (agFree + agSit * 0.6) * agWs * transformed.y * 0.03;
        {
          // hair and scarf are cloth: the free end lags the head (a turn swings it the other way) and swings at each stride, a breath of air stirs it
          float agHf = step(abs(aPart - ${P_LONGHAIR.toFixed(1)}), 0.5) * clamp((${f(SHOULDER_Y + 0.05)} - position.y) / 0.13, 0.0, 1.0)
                     + step(abs(aPart - ${P_TAIL.toFixed(1)}), 0.5) * clamp((${f(HEAD_C + 0.012)} - position.y) / 0.062, 0.0, 1.0)
                     + step(abs(aPart - ${P_BUN.toFixed(1)}), 0.5) * 0.3
                     + step(abs(aPart - ${P_SCARF.toFixed(1)}), 0.5) * clamp((${f(SHOULDER_Y + 0.02)} - position.y) / 0.03, 0.0, 1.0) * 0.6;
          if (agHf > 0.0 && agGone < 0.5) {
            agHf *= agHf;
            float agTurnV = (agStill + agSit) * (1.0 - agLook) * (agGl(agT, agGP, agGsd, agHh, agHx, agHy) - agGl(agT - 0.16, agGP, agGsd, agHh, agHx, agHy)) * (1.0 - 0.85 * (agStill - agFree));
            float agSwy = agMove * (0.5 + agRunK) * agSw;
            transformed.x += agHf * (-0.09 * clamp(agTurnV, -0.5, 0.5) + 0.014 * agSwy * sin(aAnim.x + 0.9) + 0.0035 * sin(agT * 1.7 + position.y * 38.0 + agHh * 9.0));
            transformed.z += agHf * (0.03 * agSwy * sin(2.0 * aAnim.x - 1.1) - 0.006 * agMove + 0.0025 * sin(agT * 1.1 + position.x * 31.0 + agHh * 5.0));
            transformed.y -= agHf * 0.004 * agSwy * (1.0 + sin(2.0 * aAnim.x - 1.1));
          }
        }
        // a child's legs are short for the body
        transformed.y -= agChild * 0.1 * ${f(HIP_Y)} * clamp(transformed.y / ${f(HIP_Y)}, 0.0, 1.0);
        if (agGone > 0.5) transformed = vec3(0.0, 0.35, 0.0);
        // Per-part color (hat replaces the hair cap)
        vec3 shoeC = mix(vec3(0.08), vec3(0.86), step(0.55, fract(aGear.y)));
        vec3 hatC = aWear.z > 0.5 ? agHatColor(aWear.z) : aPack;
        vec3 hairC = aWear.z > 0.5 ? agHatColor(aWear.z) : agHeadW > 3.5 && agHeadW < 4.5 ? aShirt : agHeadW > 0.5 ? hatC : aHair;
        // clean-shaven, stubble (halfway to the skin), full beard; accessory tint from the person
        vec3 beardC = agBeardK < 1.5 ? mix(aSkin, aHair, 0.6) : aHair * mix(1.0, 1.3, smoothstep(0.25, 0.6, dot(aHair, vec3(0.3, 0.59, 0.11))));
        float agAcc = fract(vAgHash * 7.7);
        vec3 accC = agAcc < 0.2 ? vec3(0.62, 0.12, 0.1) : agAcc < 0.4 ? vec3(0.1, 0.2, 0.4) : agAcc < 0.6 ? vec3(0.78, 0.74, 0.62) : agAcc < 0.8 ? vec3(0.2, 0.32, 0.2) : vec3(0.55, 0.38, 0.12);
        vAgCol = aPart < 0.5 ? aSkin
               : aPart < 1.5 ? hairC
               : aPart < 2.5 ? aShirt
               : aPart < 3.5 ? aPants
               : aPart < 4.5 ? shoeC
               : aPart < 5.5 ? aPack
               : aPart < 6.5 ? aHair
               : aPart < 7.5 ? (agUmbH < 0.42 ? vec3(0.035)
                              : agUmbH < 0.54 ? vec3(0.05, 0.08, 0.22)
                              : agUmbH < 0.64 ? vec3(0.45, 0.04, 0.05)
                              : agUmbH < 0.72 ? vec3(0.06, 0.2, 0.12)
                              : vec3(0.75, 0.55, 0.06))
               : aPart < 8.5 ? vec3(0.06)
               : aPart < 9.5 ? vec3(0.02)
               : aPart < 10.5 ? vec3(0.52, 0.38, 0.22)
               : abs(aPart - ${P_RIFLE.toFixed(1)}) < 0.5 ? (agMetal > 0.5 ? vec3(0.06) : vec3(0.3, 0.18, 0.09))
               : abs(aPart - ${P_BUCKET.toFixed(1)}) < 0.5 ? vec3(0.52, 0.54, 0.55)
               : agMetal > 0.5 ? vec3(0.3, 0.31, 0.33)
               : vec3(0.45, 0.3, 0.15);
        if (aPart > 15.5) {
          vAgCol = aPart > 26.5 ? aHair : aPart < 16.5 ? hatC : aPart < 17.5 ? aHair : aPart < 18.5 ? mix(mix(aSkin, beardC, 0.1), beardC, smoothstep(${f(HEAD_C - HEAD_RY + 0.004)}, ${f(HEAD_C - HEAD_RY + 0.03)}, position.y)) : aPart < 19.5 ? aPack : aPart < 20.5 ? aPack * 0.9 : aPart < 21.5 ? vec3(0.04) : aPart < 22.5 ? accC : aPart < 23.5 ? aPack * 0.8 : aPart < 24.5 ? aHair : aPart < 25.5 ? mix(vec3(0.07, 0.05, 0.04), vec3(0.2, 0.14, 0.1), step(0.55, fract(aGear.y))) : vec3(0.07, 0.05, 0.04);
        }
        if (abs(aPart - ${P_BOX.toFixed(1)}) < 0.5 && agTl == 9.0) vAgCol = vec3(0.3, 0.19, 0.1);
        // leather work gloves on the hands
        if (aPart < 0.5 && agIsArm > 0.5 && position.y < ${f(SHOULDER_Y - 0.158)} && agGGloves > 0.5) vAgCol = vec3(0.2, 0.13, 0.08);
        // boots are the dark brown of the shoes' tone, laced work boots
        if (abs(aPart - 4.0) < 0.5 && agGBoots > 0.5) vAgCol = mix(vec3(0.07, 0.05, 0.04), vec3(0.2, 0.14, 0.1), step(0.55, fract(aGear.y)));
        // Trousers: coat / gown hem (shirt color above) / shorts (skin below the knee)
        float agPants = step(2.5, aPart) * step(aPart, 3.5);
        vAgAlt = aPart < 0.5 ? aHair : (aWear.x > 0.5 ? aShirt : aSkin);
        vAgCut = agPants > 0.5
          ? vec2(abs(aLimb) < 0.5 && aWear.x > 0.5 ? -9.0 : (agSit > 0.5 && aWear.x > 0.5 && aWear.x < 2.5) ? 0.262 : aWear.x > 2.5 ? 0.035 : aWear.x > 1.5 ? 0.16 : 9.0, mod(aWear.y, 2.0) > 0.5 ? ${f(KNEE_Y - 0.012)} : -9.0)
          : vec2(9.0, -9.0);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vAgCol;
        varying vec3 vAgAlt;
        varying vec2 vAgCut;
        varying float vAgY;
        varying float vAgHash;
        varying float vAgBl;
        varying float vAgBelt;
        varying vec3 vAgFace;
        varying vec3 vAgPart;
        uniform vec3 uRim;
        uniform float uNight;`)
      .replace('#include <opaque_fragment>', `
        {
          float agRimF = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.2);
          outgoingLight += uRim * agRimF * (0.65 + 0.7 * vAgHash);
          outgoingLight += diffuseColor.rgb * uNight * 0.16 + vec3(0.09, 0.12, 0.22) * uNight * agRimF * 1.6;
        }
        #include <opaque_fragment>`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= (vAgY > vAgCut.x || (vAgY < vAgCut.y && vAgY > 0.024)) ? vAgAlt : vAgCol;
        // a belt: a dark leather band at the waist
        if (vAgBelt > 0.5 && vAgY < 0.31 && vAgY > 0.283) diffuseColor.rgb = vec3(0.06, 0.045, 0.035);
        // contact shade: legs and shoes darken toward the ground, so a figure sits on it rather than floating (a cheap stand-in for ambient occlusion)
        diffuseColor.rgb *= mix(0.68, 1.0, smoothstep(0.0, 0.13, vAgY));
        // cloth: the shirt's hem and collar band, sleeve cuffs, trouser cuffs and a knee crease read as seams; a fine weave grain breaks up flat color
        {
          float fnear = smoothstep(2.6, 0.9, length(vViewPosition));
          float torso = step(abs(vAgPart.x - 2.0), 0.5) * step(abs(vAgPart.y), 0.5);
          float sleeve = step(abs(vAgPart.x - 2.0), 0.5) * step(1.5, abs(vAgPart.y));
          float pants = step(abs(vAgPart.x - 3.0), 0.5);
          float seam = torso * (smoothstep(${f(HIP_Y + 0.045)}, ${f(HIP_Y + 0.02)}, vAgY) * 0.2 + smoothstep(${f(SHOULDER_Y - 0.004)}, ${f(SHOULDER_Y + 0.006)}, vAgY) * 0.22)
                     + sleeve * smoothstep(${f(SHOULDER_Y - 0.148)}, ${f(SHOULDER_Y - 0.16)}, vAgY) * 0.2
                     + pants * (smoothstep(0.05, 0.02, vAgY) * 0.22 + (1.0 - smoothstep(0.0, 0.006, abs(vAgY - ${f(KNEE_Y)}))) * 0.1);
          float grain = fract(sin(dot(floor(vec3(vAgFace.x, vAgY, vAgPart.z) * 900.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453) - 0.5;
          diffuseColor.rgb *= 1.0 - seam * fnear;
          diffuseColor.rgb *= 1.0 + grain * 0.028 * fnear * (torso + sleeve + pants);
        }
        // soles: a dark band under every shoe and boot
        if ((abs(vAgPart.x - 4.0) < 0.5 || abs(vAgPart.x - 25.0) < 0.5) && vAgY < 0.0075) diffuseColor.rgb = vec3(0.045, 0.04, 0.038);
        // the beard's lower edge frays into stubble (a dithered fade, so it stays opaque and cheap)
        if (abs(vAgPart.x - 18.0) < 0.5) {
          float be = smoothstep(${f(HEAD_C - HEAD_RY)}, ${f(HEAD_C - HEAD_RY + 0.016)}, vAgY);
          float bn = fract(sin(dot(floor(vec2(vAgFace.x, vAgY) * 650.0), vec2(12.9898, 78.233))) * 43758.5453);
          if (bn > 0.12 + 0.88 * be) discard;
        }
        // darker skin tones keep their features: a small lift on the darkest albedo
        if (abs(vAgPart.x) < 0.5) { float lm = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)); diffuseColor.rgb += (1.0 - smoothstep(0.02, 0.2, lm)) * vec3(0.06, 0.043, 0.032); }
        // hair: fine strands (light and dark streaks that follow the fall of the hair)
        {
          float hairP = step(26.5, vAgPart.x) * step(vAgPart.x, 28.5) + step(abs(vAgPart.x - 1.0), 0.5) + step(abs(vAgPart.x - 6.0), 0.5) + step(abs(vAgPart.x - 17.0), 0.5) + step(abs(vAgPart.x - 18.0), 0.5) + step(abs(vAgPart.x - 24.0), 0.5);
          float hf = smoothstep(3.0, 0.8, length(vViewPosition));
          // (the strands fade out where they would alias: at the crown, where the angle runs fast, and at a distance, so they never turn into a moire)
          float agAn = atan(vAgFace.x, vAgFace.y + 0.004);
          float agPh = agAn * 47.0 + vAgY * 170.0 + 2.2 * sin(vAgY * 61.0 + agAn * 9.0) + 1.4 * sin(agAn * 23.0 - vAgY * 37.0);
          float agPh2 = agAn * 29.0 - vAgY * 130.0 + 1.9 * sin(vAgY * 47.0 + vAgHash * 9.0);
          // (broad strands of random brightness and width that wander with height, over a fine sine grain: clumps, not a regular stripe)
          float agSid = agAn * 9.0 + 0.8 * sin(vAgY * 23.0 + agAn * 3.0) + 0.45 * sin(vAgY * 51.0 + vAgHash * 6.0);
          float agSh = fract(sin(floor(agSid) * 127.1 + vAgHash * 311.7) * 43758.5453) - 0.5;
          float strand = (agSh * 0.95 * (1.0 - smoothstep(0.5, 1.4, fwidth(agSid))) + sin(agPh) * 0.12 * (1.0 - smoothstep(0.7, 2.2, fwidth(agPh)))) + 0.5;
          float beardP = step(abs(vAgPart.x - 18.0), 0.5);
          diffuseColor.rgb *= 1.0 + hairP * hf * (strand - 0.5) * mix(0.12, 0.0, beardP) * (1.0 - 0.7 * smoothstep(0.45, 0.8, dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))));
          // white and pale hair is not paper white: pull the brightest albedo down so the strands and the shell's form still read
          diffuseColor.rgb *= 1.0 - hairP * 0.2 * smoothstep(0.5, 0.85, dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)));
          diffuseColor.rgb *= 1.0 + beardP * hf * (0.09 * sin(vAgFace.x * 40.0 + vAgY * 30.0) + 0.07 * sin(vAgFace.y * 36.0 - vAgY * 25.0 + vAgHash * 20.0));
          // roots and crown: the hair darkens where it meets the scalp and lightens on top
          diffuseColor.rgb *= 1.0 + hairP * hf * (smoothstep(${f(HEAD_C)}, ${f(HEAD_C + HEAD_RY)}, vAgY) * 0.1 - 0.03);
        }
        // stubble: the jaw, chin and upper lip speckled with the hair's own color (no shell, so the mouth and chin keep their shape)
        if (abs(vAgFace.z - 2.0) < 0.5 && vAgFace.y > -0.01) {
          float sn = smoothstep(5.0, 1.4, length(vViewPosition));
          float sx = abs(vAgFace.x), sy = vAgY - ${f(EYE_Y)};
          float sm = smoothstep(-0.0125, -0.0185, sy) * (1.0 - smoothstep(0.026, 0.034, sx)) * (1.0 - smoothstep(-0.042, -0.058, sy));
          sm *= 1.0 - 0.75 * (1.0 - smoothstep(0.0028, 0.0045, abs(sy + 0.0236))) * (1.0 - smoothstep(0.0075, 0.0095, sx));
          float sh = fract(sin(dot(floor(vec3(vAgFace.x, vAgY, vAgFace.y) * 1500.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * 0.86, vAgAlt * 0.85, 0.5 * step(0.5, sh)), sm * sn * 0.8);
        }
        // a face, painted on the front of the head when close enough to see: eye sockets, eyes with a white, an iris and a pupil, brows, a nose shade, lips, cheeks
        if (vAgFace.z > 0.5 && vAgFace.y > 0.012) {
          float fd = smoothstep(3.4, 1.3, length(vViewPosition));
          if (fd > 0.01) {
            float fx = abs(vAgFace.x), fy = vAgY - ${f(EYE_Y)};
            vec3 base = diffuseColor.rgb;
            vec2 e = vec2(fx - 0.0125, fy);
            float socket = 1.0 - smoothstep(0.5, 1.3, length(e / vec2(0.0092, 0.0064)));
            float sclera = 1.0 - smoothstep(0.82, 1.0, length(e / vec2(0.0058, 0.0033)));
            float iris = 1.0 - smoothstep(0.78, 1.0, length(e / vec2(0.0031, 0.0031)));
            float pupil = 1.0 - smoothstep(0.6, 1.0, length(e / vec2(0.0015, 0.0015)));
            float lid = (1.0 - smoothstep(0.0004, 0.0012, abs(fy - 0.0031 + e.x * e.x * 40.0))) * step(abs(e.x), 0.0062);
            float crease = (1.0 - smoothstep(0.0003, 0.0011, abs(fy - 0.0004 + e.x * e.x * 30.0))) * step(abs(e.x), 0.0058);
            sclera *= 1.0 - vAgBl; iris *= 1.0 - vAgBl; pupil *= 1.0 - vAgBl;
            float hk = fract(vAgHash * 11.3);
            vec3 irisC = hk < 0.55 ? vec3(0.2, 0.115, 0.06) : hk < 0.72 ? vec3(0.34, 0.24, 0.09) : hk < 0.86 ? vec3(0.17, 0.3, 0.47) : hk < 0.94 ? vec3(0.2, 0.34, 0.2) : vec3(0.3, 0.34, 0.36);
            float brow = (1.0 - smoothstep(0.0011, 0.0027, abs(fy - (0.0125 - (fx - 0.0125) * (fx - 0.0125) * 22.0)))) * step(0.006, fx) * (1.0 - step(0.021, fx));
            float nose = (1.0 - smoothstep(0.003, 0.0058, length(vec2(fx, fy + 0.0085)))) * 0.07;
            float nostril = 1.0 - smoothstep(0.0009, 0.0019, length(vec2(fx - 0.0042, fy + 0.0176)));
            float mouth = (1.0 - smoothstep(0.0005, 0.0012, abs(fy + 0.0235 + fx * fx * 14.0))) * (1.0 - step(0.0092, fx));
            float lip = (1.0 - smoothstep(0.55, 1.0, length(vec2(fx, fy + 0.0262) / vec2(0.0092, 0.0028)))) * 0.55;
            float cheek = (1.0 - smoothstep(0.3, 1.0, length(vec2(fx - 0.0185, fy + 0.0125) / vec2(0.0085, 0.007)))) * 0.2;
            base *= mix(vec3(1.0), vec3(1.05, 0.9, 0.88), cheek * fd);
            base *= 1.0 + 0.55 * (1.0 - smoothstep(0.03, 0.12, dot(base, vec3(0.3, 0.59, 0.11)))) * fd;
            base = mix(base, base * vec3(0.78, 0.66, 0.66), socket * 0.4 * fd);
            base = mix(base, base * vec3(0.8, 0.62, 0.58), nose * fd);
            base = mix(base, mix(base, vec3(0.62, 0.3, 0.3), 0.55), lip * fd);
            base = mix(base, mix(base, vAgAlt, 0.82) * 0.62, brow * fd * 0.85);
            base = mix(base, vec3(0.84, 0.82, 0.77), sclera * fd);
            base = mix(base, irisC, iris * fd);
            base = mix(base, vec3(0.02), pupil * fd);
            base = mix(base, base * 0.3, lid * fd * 0.8);
            base = mix(base, base * 0.4, crease * vAgBl * fd * 0.8);
            base = mix(base, base * vec3(0.45, 0.3, 0.3), mouth * fd * 0.85);
            base = mix(base, base * 0.35, nostril * fd * 0.8);
            diffuseColor.rgb = base;
          }
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        // skin has a soft sheen (face and hands catch a highlight on the nose, cheek and brow, which keeps the features of the darkest tones readable)
        roughnessFactor = mix(roughnessFactor, mix(0.66, 0.5, step(0.5, vAgFace.z)), step(abs(vAgPart.x), 0.5));`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          // cloth and hair relief from the figure's own coordinates (no texture): soft drape folds on the shirt and trousers, creases at the waist, elbow
          // and knee, a fine weave, hair strands; a bump from the screen derivatives, only close to the camera
          float bn = smoothstep(2.4, 0.8, length(vViewPosition));
          if (bn > 0.02) {
            float part = vAgPart.x, limb = abs(vAgPart.y), y = vAgY;
            float shirtP = step(abs(part - 2.0), 0.5), pantsP = step(abs(part - 3.0), 0.5);
            float ang = atan(vAgFace.x, vAgFace.y);
            float drape = (0.55 * sin(ang * 5.0 + y * 54.0 + vAgHash * 40.0) + 0.3 * sin(ang * 9.0 - y * 31.0 + vAgHash * 17.0)) * 0.0017;
            float crease = (exp(-pow((y - ${f(ELBOW_Y)}) / 0.013, 2.0)) * shirtP * step(1.5, limb)
                          + exp(-pow((y - ${f(KNEE_Y)}) / 0.016, 2.0)) * pantsP * step(0.5, limb)
                          + exp(-pow((y - 0.315) / 0.014, 2.0)) * shirtP * step(limb, 0.5)) * sin(y * 330.0 + ang * 3.0 + vAgHash * 9.0) * 0.0008;
            float weave = (fract(sin(dot(floor(vec3(vAgFace.x, y, vAgFace.y) * 1400.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453) - 0.5) * 0.00008;
            float agRp = ang * 19.0 + y * 97.0 + 2.0 * sin(y * 43.0 + ang * 5.0) + 1.5 * sin(ang * 7.0 - y * 29.0);
            float hairR = (step(26.5, part) * step(part, 28.5) + step(abs(part - 1.0), 0.5) + step(abs(part - 6.0), 0.5) + step(abs(part - 17.0), 0.5) + step(abs(part - 24.0), 0.5)) * sin(agRp) * 0.0007 * (1.0 - smoothstep(0.7, 2.2, fwidth(agRp)));
            float h = (((drape + weave) * (shirtP + pantsP)) + crease + hairR) * 0.5 * bn;
            vec3 agDpx = dFdx(-vViewPosition), agDpy = dFdy(-vViewPosition);
            vec3 agR1 = cross(agDpy, normal), agR2 = cross(normal, agDpx);
            float agDet = dot(agDpx, agR1);
            vec3 agGrad = sign(agDet) * (dFdx(h) * agR1 + dFdy(h) * agR2);
            normal = normalize(abs(agDet) * normal - agGrad);
          }
        }`);
  };
  mat.customProgramCacheKey = () => 'agent-figure-v24';
}

export function makeFigureMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0 });
  injectFigureShader(m);
  return m;
}

/** One person to draw (world space). */
export interface FigurePose {
  x: number; y: number; z: number;
  rot: number;
  scale: number;
  pose: number;
  /** Walk phase (rad). */
  phase: number;
  /** Limb swing amplitude (0 still, 0.5 walking). */
  amp: number;
  /** Tool in hand (FIG_TOOL; default none). */
  tool?: number;
  /** Head turn from the body's heading, radians (+ to the figure's left): toward a point of interest. 0 = idle glances. */
  look?: number;
  /** Ground rise per unit along the facing (feet follow the slope plane); clamp ±0.8. */
  slope?: number;
  /** Gear flags (GEAR bits) for this frame, replacing the wear's own (an apron for the cook, a radio for the watch). */
  gear?: number;
  /** Pitch about the figure's own x axis, radians, applied before the turn: -PI / 2 lays it on its back (head toward -z). Default 0. */
  pitch?: number;
}

/**
 * A fixed-capacity instanced layer of figures, written directly per instance (no frustum compaction: event and town layers are small).
 * Callers write into staging arrays (`setWear`, `setPose`); `commit` sorts the figures by distance from the camera (`setFigureCamera`) into
 * three instanced meshes that draw the near, mid and far figure models (figureGeometry: the nearest few get faces and fingers, a yard crowd
 * a plain body, an aerial view a handful of triangles). One draw call per level of detail in use (zero instances draw nothing).
 * Each layer owns its instanced attributes; the vertex data and the shader program are shared.
 */
export class FigureLayer {
  /** The near-detail mesh (the layer's name). Mid and far figures are `meshes.mid` and `meshes.far`. */
  readonly mesh: THREE.InstancedMesh;
  readonly meshes: Record<FigureLod, THREE.InstancedMesh>;
  private readonly _geos: Record<FigureLod, THREE.BufferGeometry>;
  private readonly _mat: THREE.MeshStandardMaterial;
  /** Per level of detail: the instanced attributes, filled at commit. */
  private readonly _tierAttrs: Record<FigureLod, Record<string, THREE.InstancedBufferAttribute>>;
  /** Staging, in the order callers wrote: the instance matrices and the attribute values. */
  private readonly _sm: Float32Array;
  private readonly _stage: Record<string, Float32Array> = {};
  private readonly _m = new THREE.Matrix4();
  private readonly _p = new THREE.Vector3();
  private readonly _q = new THREE.Quaternion();
  private readonly _s = new THREE.Vector3();
  private readonly _up = new THREE.Vector3(0, 1, 0);
  private readonly _right = new THREE.Vector3(1, 0, 0);
  private readonly _pq = new THREE.Quaternion();
  private readonly _c = new THREE.Color();
  private _scene: THREE.Scene | null;
  readonly capacity: number;
  private readonly _gearBase: Float32Array;
  private readonly _gearFlags: Uint16Array;
  private readonly _gearInt: Uint16Array;
  private readonly _tier: Uint8Array;
  private readonly _dist: Float32Array;
  private _timeSet = false;
  /** Smoothed walk amplitude per slot (a speed change eases over about a third of a second instead of popping), and where the slot was last drawn. */
  private readonly _ampS: Float32Array;
  private readonly _ampPos: Float32Array;
  private readonly _ampSeen: Uint8Array;
  /** Optional wall test (world x, z of both people): an idle person does not turn the head or body toward a neighbor it cannot see. Set by the game world. */
  sightBlocked: ((x0: number, z0: number, x1: number, z1: number) => boolean) | null = null;
  private readonly _sbJ: Int16Array;
  private readonly _sbT: Float32Array;
  private readonly _sbR: Uint8Array;
  /** Per person: when the wall-ahead test last ran (layer clock) and its answer (a wall within about 2 ft of the head's glance cone). */
  private readonly _wlT: Float32Array;
  private readonly _wlR: Uint8Array;
  private _ampK = 1;
  /** Render-side people hints (see `_hints`): the eased values per slot, whether a slot has one yet, and a small spatial hash of the upright figures. */
  private readonly _hS: Float32Array;
  private readonly _hSeen: Uint8Array;
  private readonly _gHead = new Int32Array(1024);
  private readonly _gNext: Int32Array;
  private readonly _gOk: Uint8Array;
  private _hK = 1;
  private _lastCommit = 0;
  private _t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  /** A soft dark disc under each standing figure (an unlit, transparent instanced mesh: no shadow caster) so feet read as on the ground. */
  readonly blobs: THREE.InstancedMesh;
  /** How many figures drew at each level of detail at the last commit. */
  readonly lodCounts: Record<FigureLod, number> = { near: 0, mid: 0, far: 0 };

  private readonly _fixed: number;

  /** `opts.lod` pins every figure to one level of detail (a static scale figure); otherwise they follow the camera. */
  constructor(scene: THREE.Scene, capacity: number, name: string, opts: { lod?: FigureLod } = {}) {
    this._scene = scene;
    this._fixed = opts.lod ? (['near', 'mid', 'far'] as const).indexOf(opts.lod) : -1;
    this.capacity = Math.max(1, capacity);
    this._gearBase = new Float32Array(this.capacity);
    this._gearFlags = new Uint16Array(this.capacity);
    this._gearInt = new Uint16Array(this.capacity);
    this._tier = new Uint8Array(this.capacity);
    this._dist = new Float32Array(this.capacity);
    this._ampS = new Float32Array(this.capacity); this._ampPos = new Float32Array(this.capacity * 2); this._ampSeen = new Uint8Array(this.capacity);
    this._sbJ = new Int16Array(this.capacity).fill(-1); this._sbT = new Float32Array(this.capacity); this._sbR = new Uint8Array(this.capacity); this._wlT = new Float32Array(this.capacity); this._wlR = new Uint8Array(this.capacity);
    this._hS = new Float32Array(this.capacity * 4); this._hSeen = new Uint8Array(this.capacity); this._gNext = new Int32Array(this.capacity); this._gOk = new Uint8Array(this.capacity);
    this._sm = new Float32Array(this.capacity * 16);
    for (const [n, size] of FIGURE_ATTRS) this._stage[n] = new Float32Array(this.capacity * size);
    this._mat = makeFigureMaterial();
    this._mat.userData.time = { value: 0 };
    const lods: FigureLod[] = ['near', 'mid', 'far'];
    this._geos = {} as Record<FigureLod, THREE.BufferGeometry>;
    this._tierAttrs = {} as Record<FigureLod, Record<string, THREE.InstancedBufferAttribute>>;
    this.meshes = {} as Record<FigureLod, THREE.InstancedMesh>;
    for (const lod of lods) {
      const geo = buildFigureGeometry(lod), attrs: Record<string, THREE.InstancedBufferAttribute> = {};
      for (const [n, size] of FIGURE_ATTRS) {
        const a = new THREE.InstancedBufferAttribute(new Float32Array(this.capacity * size), size);
        a.setUsage(THREE.DynamicDrawUsage);
        geo.setAttribute(n, a);
        attrs[n] = a;
      }
      const mesh = new THREE.InstancedMesh(geo, this._mat, this.capacity);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      mesh.castShadow = false;   // perf rule: never cast agent shadows
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;
      mesh.name = lod === 'near' ? name : `${name}:${lod}`;
      mesh.userData = { type: name, lod, noSSAO: true };
      scene.add(mesh);
      this._geos[lod] = geo; this._tierAttrs[lod] = attrs; this.meshes[lod] = mesh;
    }
    this.mesh = this.meshes.near;
    const bg = new THREE.PlaneGeometry(2, 2);
    const bm = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: 'varying vec2 vB; void main() { vB = position.xy; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vB; void main() { float a = 0.42 * (1.0 - smoothstep(0.25, 1.0, length(vB))); gl_FragColor = vec4(0.02, 0.025, 0.02, a); }',
    });
    this.blobs = new THREE.InstancedMesh(bg, bm, this.capacity);
    this.blobs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.blobs.count = 0; this.blobs.castShadow = false; this.blobs.receiveShadow = false; this.blobs.frustumCulled = false;
    this.blobs.name = `${name}:blobs`; this.blobs.userData = { type: name, noSSAO: true };
    this.blobs.renderOrder = 1;
    scene.add(this.blobs);
  }

  /** The staged instance matrix of figure i (16 floats, the order setPose wrote). */
  stagedMatrix(i: number): Float32Array { return this._sm.subarray(i * 16, i * 16 + 16); }

  /** A rim of light along every figure's edge, colour x strength (sRGB hex scaled; strength 0 turns it off). Per layer: other layers keep their look. */
  setRim(hex: number, strength: number): void {
    const u = (this._mat.userData.rim ??= { value: new THREE.Vector3(0, 0, 0) }) as { value: THREE.Vector3 };
    this._c.setHex(hex);
    u.value.set(this._c.r * strength, this._c.g * strength, this._c.b * strength);
  }

  /** Dress instance i. `seed` (0 to 1) is the person's own number (his stance, his idle habits, how he carries a rifle); by default it follows the slot, so a layer whose slots shift passes one. */
  setWear(i: number, w: Wear, seed = (i * 0.6180339) % 1): void {
    const A = this._stage;
    this._col(A.aShirt, 3, i, w.shirt); this._col(A.aPants, 3, i, w.pants); this._col(A.aSkin, 3, i, w.skin);
    this._col(A.aHair, 3, i, w.hair); this._col(A.aPack, 3, i, w.pack);
    const we = A.aWear;
    we[i * 4] = w.coat;
    we[i * 4 + 1] = w.shorts ? 1 : 0;
    we[i * 4 + 2] = w.hat === HAT_MORTARBOARD_HEX ? HAT_MORTARBOARD : w.hat >= 0 ? hatIndex(w.hat) + 1 : 0;
    we[i * 4 + 3] = seed;
    // the look: hair style, beard, headwear (bits 0-7), gear flags (from bit 8); the build
    this._gearBase[i] = (w.hairStyle ?? 0) + (w.beard ?? 0) * 8 + (w.headwear ?? 0) * 32;
    this._gearFlags[i] = w.gear ?? 0;
    this._gearInt[i] = (w.hasPack ? GEAR_HASPACK : 0) | (w.longHair ? GEAR_LONGHAIR : 0);
    A.aGear[i * 4 + 1] = (w.build ?? 0) + Math.min(0.99, Math.max(0, w.shoe)) * 0.999;
  }

  /** Drive the idle / work animations from a clock the caller owns (a scrubbed cutscene); otherwise they run on real time. */
  setTime(t: number): void {
    this._timeSet = true;
    (this._mat.userData.time as { value: number }).value = t % 6283;
  }

  /** Place instance i. */
  setPose(i: number, p: FigurePose): void {
    this._q.setFromAxisAngle(this._up, p.rot);
    if (p.pitch) this._q.multiply(this._pq.setFromAxisAngle(this._right, p.pitch));
    this._m.compose(this._p.set(p.x, p.y, p.z), this._q, this._s.setScalar(p.scale * FIG_SCALE));
    this._m.toArray(this._sm, i * 16);
    const an = this._stage.aAnim;
    // the walk amplitude eases toward its target (idle, walk and run blend); a slot that is new, jumped or scrubbed snaps
    let amp = p.amp;
    if (this._ampK < 1 && !this._timeSet && this._ampSeen[i] && Math.abs(p.x - this._ampPos[i * 2]) + Math.abs(p.z - this._ampPos[i * 2 + 1]) < 0.6) {
      amp = this._ampS[i] + (p.amp - this._ampS[i]) * this._ampK;
      if (Math.abs(amp - p.amp) < 0.004) amp = p.amp;
    }
    this._ampS[i] = amp; this._ampPos[i * 2] = p.x; this._ampPos[i * 2 + 1] = p.z; this._ampSeen[i] = 1;
    an[i * 4] = p.phase; an[i * 4 + 1] = amp; an[i * 4 + 2] = p.tool ?? 0; an[i * 4 + 3] = p.pose;
    const gr = this._stage.aGear;
    gr[i * 4] = this._gearBase[i] + ((p.gear ?? this._gearFlags[i]) | this._gearInt[i]) * 256;
    gr[i * 4 + 2] = Math.max(-1.1, Math.min(1.1, p.look ?? 0));
    gr[i * 4 + 3] = Math.max(-0.8, Math.min(0.8, p.slope ?? 0));
  }

  /**
   * Render-side life between people (presentation only: it reads the poses this layer was given and the layer clock, never sim state; the same poses and
   * clock give the same result). An idle person (standing or seated, not working) finds the nearest other person within about 20 ft: the head tends to
   * glance at them (packed in aWear.y: head aim, radians from the body heading; aHint.y how much). Within about 6 ft of another idle person the body turns a little toward
   * them and the pair take turns speaking (+ gestures, - nods), one at a time.
   */
  private _hints(k: number, t: number): void {
    const m = this._sm, an = this._stage.aAnim, gr = this._stage.aGear, we = this._stage.aWear, S = this._hS, ok = this._gOk, nx = this._gNext, hd = this._gHead;
    hd.fill(-1);
    const idle = (i: number): boolean => {
      const pose = an[i * 4 + 3], amp = this._ampS[i];
      return ok[i] === 1 && amp < 0.05 && an[i * 4 + 2] === 0 && gr[i * 4 + 2] === 0 && (pose === 0 || pose === 1 || pose === 2 || pose === 8);
    };
    for (let i = 0; i < k; i++) {
      const o = i * 16, ux = m[o + 4], uy = m[o + 5], uz = m[o + 6];
      const up = uy >= 0.9 * Math.hypot(ux, uy, uz) && this._tier[i] < 2;
      ok[i] = up ? 1 : 0;
      if (!up) continue;
      const key = (Math.imul(Math.floor(m[o + 12]), 73856093) ^ Math.imul(Math.floor(m[o + 14]), 19349663)) & 1023;
      nx[i] = hd[key]; hd[key] = i;
    }
    const R2 = 1.0, T2 = 0.3 * 0.3;
    for (let i = 0; i < k; i++) {
      const o = i * 16, hi = i * 4;
      let tx = 0, ty = 0, tz = 0, tw = 0;
      if (idle(i)) {
        const px = m[o + 12], pz = m[o + 14], cx = Math.floor(px), cz = Math.floor(pz);
        let best = -1, bd = R2;
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
          for (let j = hd[(Math.imul(cx + dx, 73856093) ^ Math.imul(cz + dz, 19349663)) & 1023]; j >= 0; j = nx[j]) {
            if (j === i) continue;
            const ex = m[j * 16 + 12] - px, ez = m[j * 16 + 14] - pz, d2 = ex * ex + ez * ez;
            if (d2 < bd && d2 > 1e-6) { bd = d2; best = j; }
          }
        }
        // (a wall between them hides the neighbor; tested again about every half second per person and partner)
        if (best >= 0 && this.sightBlocked) {
          if (this._sbJ[i] !== best || t >= this._sbT[i] || t < this._sbT[i] - 1) {
            this._sbJ[i] = best; this._sbT[i] = t + 0.5;
            this._sbR[i] = this.sightBlocked(px, pz, m[best * 16 + 12], m[best * 16 + 14]) ? 1 : 0;
          }
          if (this._sbR[i] === 1) best = -1;
        }
        // (no neighbor in view: a random glance would still turn the head toward a wall a step away, so a person with a wall in front keeps looking straight ahead; level 15 of the weight)
        if (best < 0 && this.sightBlocked) {
          if (t >= this._wlT[i] || t < this._wlT[i] - 2) {
            this._wlT[i] = t + 1;
            const fx = m[o + 8], fz = m[o + 10], fl = Math.hypot(fx, fz) || 1;
            let w = 0;
            for (const a of [-0.65, 0, 0.65]) {
              const c = Math.cos(a), s = Math.sin(a), dx = (fx * c - fz * s) / fl * 0.32, dz = (fx * s + fz * c) / fl * 0.32;
              if (this.sightBlocked(px, pz, px + dx, pz + dz)) { w = 1; break; }
            }
            this._wlR[i] = w;
          }
          if (this._wlR[i] === 1) { tx = 0; ty = 15 / 14; }
        }
        if (best >= 0) {
          const ex = m[best * 16 + 12] - px, ez = m[best * 16 + 14] - pz, L = Math.hypot(ex, ez);
          const fx = m[o + 8], fz = m[o + 10], rx = m[o], rz = m[o + 2], fl = Math.hypot(fx, fz) || 1;
          // the direction to them in the figure's own frame (agYaw: +x of the figure is local x)
          const a = Math.atan2((ex * rx + ez * rz) / (L * fl), (ex * fx + ez * fz) / (L * fl));
          ty = 1 - Math.min(1, Math.max(0, (L - 0.7) / 0.3));
          if (bd < T2 && idle(best)) {
            tz = Math.max(-0.5, Math.min(0.5, a * 0.45));
            // the pair take turns, a speaker for about six seconds at a time
            const lo = Math.min(i, best), ph = ((lo * 0.6180339) % 1) * 13;
            const sp = Math.sin(Math.PI * (t + ph) / 6.5), s = Math.min(1, Math.max(0, 0.5 + sp * 1.7));
            tw = (i === lo ? s : 1 - s) * 2 - 1;
          }
          tx = Math.max(-1.1, Math.min(1.1, a - tz));
        }
      }
      if (!this._hSeen[i] || this._hK >= 1) { S[hi] = tx; S[hi + 1] = ty; S[hi + 2] = tz; this._hSeen[i] = 1; }
      else { const kk = this._hK; S[hi] += (tx - S[hi]) * kk; S[hi + 1] += (ty - S[hi + 1]) * kk; S[hi + 2] += (tz - S[hi + 2]) * kk; }
      S[hi + 3] = tw;
      // (packed above the shorts bit of aWear.y: six bits of head aim, four of its weight, six of body turn, six of talk phase)
      const q6 = (v: number, r: number): number => Math.round((Math.max(-r, Math.min(r, v)) / r * 0.5 + 0.5) * 63);
      const pk = q6(S[hi], 1.1) + 64 * (Math.round(Math.max(0, Math.min(15 / 14, S[hi + 1])) * 14) + 16 * (q6(S[hi + 2], 0.5) + 64 * q6(tw, 1)));
      we[hi + 1] = (we[hi + 1] % 2) + 2 * pk;
    }
  }

  /** Draw the first n instances (`wearChanged` is kept for callers; the tiers are refilled every commit). */
  commit(n: number, _wearChanged?: boolean): void {
    const k = Math.max(0, Math.min(this.capacity, n));
    const r = LOD_RANGE[lodTier], r0 = r[0] * r[0], r1 = r[1] * r[1];
    // level of detail by distance from the camera; the nearest NEAR_CAP of those inside the near range keep the full model
    const near: number[] = [];
    for (let i = 0; i < k; i++) {
      let t: number;
      if (this._fixed >= 0) t = this._fixed;
      else if (!FIGURE_CAM.set) t = 0;
      else {
        const dx = this._sm[i * 16 + 12] - FIGURE_CAM.x, dy = this._sm[i * 16 + 13] + 0.14 - FIGURE_CAM.y, dz = this._sm[i * 16 + 14] - FIGURE_CAM.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        this._dist[i] = d2;
        t = d2 < r0 ? 0 : d2 < r1 ? 1 : 2;
      }
      this._tier[i] = t;
      if (t === 0 && FIGURE_CAM.set && this._fixed < 0) near.push(i);
    }
    if (near.length > NEAR_CAP) {
      near.sort((a, b) => this._dist[a] - this._dist[b]);
      for (let j = NEAR_CAP; j < near.length; j++) this._tier[near[j]] = 1;
    }
    const nowMs = typeof performance !== 'undefined' ? performance.now() : 0, dtS = (nowMs - this._lastCommit) / 1000;
    this._lastCommit = nowMs;
    // (a frame gap under 2 ms is a test or a second commit in one frame: no easing; a long gap, a pause or a tab switch, eases fully)
    this._ampK = dtS < 0.002 ? 1 : 1 - Math.exp(-Math.min(dtS, 0.25) / 0.11);
    this._hK = this._timeSet || dtS < 0.002 ? 1 : 1 - Math.exp(-Math.min(dtS, 0.25) / 0.3);
    if (!this._timeSet) (this._mat.userData.time as { value: number }).value = ((performance.now() - this._t0) / 1000) % 6283;
    this._hints(k, (this._mat.userData.time as { value: number }).value);
    // contact blobs: flat discs at the feet of upright figures (not lying ones: their matrix is pitched)
    {
      const ba = this.blobs.instanceMatrix.array as Float32Array;
      let b = 0;
      for (let i = 0; i < k; i++) {
        const m = this._sm, o = i * 16, ux = m[o + 4], uy = m[o + 5], uz = m[o + 6], sc = Math.hypot(m[o], m[o + 1], m[o + 2]);
        if (uy < 0.9 * Math.hypot(ux, uy, uz)) continue;
        const r = 0.17 * sc, y = m[o + 13] + 0.012;
        // a disc lying flat: x axis and a z axis in the ground plane, scaled to the radius
        const q = b * 16;
        ba[q] = r; ba[q + 1] = 0; ba[q + 2] = 0; ba[q + 3] = 0;
        ba[q + 4] = 0; ba[q + 5] = 0; ba[q + 6] = -r; ba[q + 7] = 0;
        ba[q + 8] = 0; ba[q + 9] = r; ba[q + 10] = 0; ba[q + 11] = 0;
        ba[q + 12] = m[o + 12]; ba[q + 13] = y; ba[q + 14] = m[o + 14]; ba[q + 15] = 1;
        b++;
      }
      this.blobs.count = b; this.blobs.visible = b > 0;
      this.blobs.instanceMatrix.clearUpdateRanges(); this.blobs.instanceMatrix.addUpdateRange(0, Math.max(1, b) * 16); this.blobs.instanceMatrix.needsUpdate = true;
    }
    const lods: FigureLod[] = ['near', 'mid', 'far'];
    for (let t = 0; t < 3; t++) {
      const lod = lods[t], mesh = this.meshes[lod], at = this._tierAttrs[lod];
      let c = 0;
      const im = mesh.instanceMatrix.array as Float32Array;
      for (let i = 0; i < k; i++) {
        if (this._tier[i] !== t) continue;
        im.set(this._sm.subarray(i * 16, i * 16 + 16), c * 16);
        for (const [name, size] of FIGURE_ATTRS) (at[name].array as Float32Array).set(this._stage[name].subarray(i * size, i * size + size), c * size);
        c++;
      }
      mesh.count = c;
      mesh.visible = c > 0;
      this.lodCounts[lod] = c;
      mesh.instanceMatrix.clearUpdateRanges(); mesh.instanceMatrix.addUpdateRange(0, Math.max(1, c) * 16); mesh.instanceMatrix.needsUpdate = true;
      for (const [name, size] of FIGURE_ATTRS) {
        const a = at[name];
        a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(1, c) * size); a.needsUpdate = true;
      }
    }
  }

  dispose(): void {
    for (const lod of ['near', 'mid', 'far'] as const) { this._scene?.remove(this.meshes[lod]); this._geos[lod].dispose(); this.meshes[lod].dispose(); }
    this._scene?.remove(this.blobs); this.blobs.geometry.dispose(); (this.blobs.material as THREE.Material).dispose(); this.blobs.dispose();
    this._scene = null;
    this._mat.dispose();
  }

  private _col(a: Float32Array, size: number, i: number, hex: number): void {
    this._c.setHex(hex);
    a[i * size] = this._c.r; a[i * size + 1] = this._c.g; a[i * size + 2] = this._c.b;
  }
}

/** Sentinel `Wear.hat` value for a mortarboard (crowdWear persona 'graduate'). */
export const HAT_MORTARBOARD_HEX = MORTARBOARD;
