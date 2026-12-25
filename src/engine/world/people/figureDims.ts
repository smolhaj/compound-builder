/**
 * figureDims.ts
 * The one set of body measurements the figure kit builds and poses from (figure units: authored 2x, feet at y = 0, facing +Z; instances draw
 * at FIG_SCALE = 0.5, so an adult is about 0.275 world units, 5.5 ft). Proportions follow an adult of about 7 heads (stylized: a little head-large so faces read): the head is 0.077 tall,
 * the shoulders 0.44 up, the hip joint 0.265, the knee 0.15.
 */
export const FIG_SCALE = 0.5;

export const HIP_Y = 0.265;
export const SHOULDER_Y = 0.438;
export const KNEE_Y = 0.15;
export const ANKLE_Y = 0.034;
/** Shoulder pivot half-width and the elbow height (the upper arm hangs 0.094 from the shoulder pivot). */
export const SH_X = 0.062;
export const ELBOW_Y = SHOULDER_Y - 0.094;
/** Hip pivot half-width (leg axis). */
export const HIP_X = 0.025;
/** Head: center height, half height, half width, half depth, forward offset of the skull. */
export const HEAD_C = SHOULDER_Y + 0.07;
export const HEAD_RY = 0.0385;
export const HEAD_RX = 0.0305;
export const HEAD_RZ = 0.0355;
/** Eye line (the painted and modelled face features hang from it). */
export const EYE_Y = HEAD_C + 0.001;
/** Upper arm, forearm and hand lengths (shoulder pivot to elbow, elbow to wrist, wrist to fingertip). */
export const UPPER_ARM = 0.094;
export const FOREARM = 0.072;
export const HAND_LEN = 0.056;
/** Hand center when the arm hangs (tools are authored there). */
export const HAND_Y = SHOULDER_Y - UPPER_ARM - FOREARM - 0.02;
/** Wrist height (elbow to wrist is FOREARM). */
export const WRIST_Y = ELBOW_Y - FOREARM;
/**
 * Joint blend zones (half heights, figure units): the vertex shader bends a limb by a share of the joint angle that grows smoothly with a vertex's
 * rest height across the zone (0 on the upper bone's side, 1 on the lower bone's side), so the skin is one continuous surface across the elbow and
 * knee; the shoulder and hip swing ramp the same way over SHOULDER_BLEND / HIP_BLEND from the top of the limb, and the wrist over WRIST_BLEND.
 */
export const ELBOW_ZONE = 0.016;
export const KNEE_ZONE = 0.026;
export const SHOULDER_BLEND = 0.022;
export const HIP_BLEND = 0.05;
export const WRIST_BLEND = 0.01;
/** GLSL's smoothstep (edge0 may be above edge1: a falling ramp). */
export function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}
/** The lower bone's share of the elbow or knee angle for a vertex at rest height y (what the vertex shader computes: 0 above the zone, 0.5 at the joint, 1 below). */
export function jointShare(joint: 'elbow' | 'knee', y: number): number {
  return joint === 'elbow' ? smoothstep(ELBOW_Y + ELBOW_ZONE, ELBOW_Y - ELBOW_ZONE, y) : smoothstep(KNEE_Y + KNEE_ZONE, KNEE_Y - KNEE_ZONE, y);
}
/** Thigh and shin lengths (hip pivot to knee, knee to ankle). */
export const THIGH = HIP_Y - KNEE_Y;
export const SHIN = KNEE_Y - ANKLE_Y;

/** Seated hip height (authored 2x): the bench seat top is about 0.075 in world units (0.15 x FIG_SCALE). */
export const SEAT_Y = 0.17;
export const LAWN_Y = 0.04;
export const KNEEL_Y = 0.13;
export const SADDLE_Y = 0.3;
export const DECK_Y = 0.045;

// Part ids (the vertex attribute aPL packs part + (limb + 4) * PL_K + metal * PL_METAL)
export const P = {
  SKIN: 0, HAIR: 1, SHIRT: 2, PANTS: 3, SHOE: 4, PACK: 5, LONGHAIR: 6,
  UMB_CANOPY: 7, UMB_SHAFT: 8, BOARD: 9, BOX: 10, AXE: 11, HOE: 12, RIFLE: 13, BUCKET: 14, HAMMER: 15,
  BRIM: 16, BUN: 17, BEARD: 18, APRON: 19, VEST: 20, RADIO: 21, SCARF: 22, RUCK: 23, TAIL: 24, BOOT: 25, BELT: 26,
  /** A fringe shell over the brow and a horseshoe band of thin hair (head parts, like the hair cap). */
  FRINGE: 27, HORSE: 28,
} as const;
/**
 * Limb ids: 0 the trunk and head; legs +-1 thigh (and the pelvis block is limb 0), +-4 shin and foot (hinged at the knee);
 * arms +-2 upper arm (hinged at the shoulder), +-3 forearm and hand (hinged at the elbow). The sign is the side (+x is the figure's left).
 */
export const L = { NONE: 0, THIGH: 1, UPPER: 2, FORE: 3, SHIN: 4 } as const;
export const PL_K = 32, PL_METAL = 1024, PL_LIMB0 = 4;
/** Hand vertex codes (grip pose) ride in aPL above bit 11: aPL = base + PL_HC * code. */
export const PL_HC = 2048;
/** Where a gripped hand holds a tool: the handle's axis runs along the forearm, this far inward of the wrist line and forward of it (figure units). */
export const GRIP_DX = -0.007, GRIP_DZ = 0.034;

/** Level of detail of the figure model: near (the few people close to the camera), mid (a yard crowd), far (an aerial speck). */
export type FigureLod = 'near' | 'mid' | 'far';
/** Triangle ceilings per LOD for one figure's whole geometry (every optional part included): a test holds the builder to them. */
export const FIGURE_TRI_BUDGET: Record<FigureLod, number> = { near: 3600, mid: 1000, far: 260 };
/** Camera distance (world units) up to which a figure draws at each LOD, set from the quality tier; beyond the second it is far. */
export const LOD_RANGE = { low: [3.5, 14], medium: [5, 20], high: [7, 28] } as const;
/** At most this many figures per layer draw at the near LOD, whatever the distance (the nearest win). */
export const NEAR_CAP = 10;

/** The aiming stance: hip angle and knee fold of the back and the front leg (radians; negative hip = forward), chosen so both feet reach the ground (a test holds the gap under 4 mm authored). */
export const AIM_STANCE = { backA: 0.12, backK: 0.1, frontA: -0.12, frontK: 0.25 } as const;
/**
 * Down on one knee (figureKit CROUCH): hip height, and each leg's swing (A, forward negative) and knee fold (K). The back knee touches the ground with the toes tucked
 * under behind it; the front thigh is level over an upright shin with the foot flat. The feet are checked in figureKit.test.ts.
 */
export const CROUCH_LEGS = { hip: 0.136, backA: 0.12, backK: 1.72, frontA: -1.68, frontK: 1.76 } as const;
