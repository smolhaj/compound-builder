import { describe, expect, it } from 'vitest';
import { CROUCH_LEGS, HEAD_C, HIP_X, HIP_Y, SHOULDER_Y, THIGH, UPPER_ARM } from './figureDims';
import { RIFLE_BUTT, RIFLE_HOLD_GLSL, RIFLE_MUZZLE, armPoints, rifleHold, shoulderAt, solveArm, type Hold, type HoldStance, type V3 } from './rifleHold';

const PEOPLE = Array.from({ length: 41 }, (_, i) => i / 40);
/** Stance, run weight and trunk lean as figureKit poses them (standing 0.035, a runner +0.2, a knee +0.26, lying 0). */
const CASES: ReadonlyArray<readonly [string, HoldStance, number, number]> = [['standing or walking', 'feet', 0, 0.035], ['running', 'feet', 1, 0.235], ['an elder', 'feet', 0, 0.205], ['one knee', 'knee', 0, 0.295], ['lying', 'prone', 0, 0], ['aiming', 'aim', 0, 0.115], ['aiming on one knee', 'aim', 0, 0.215]];
const dist = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** Points along the rifle from the butt to the muzzle. */
const along = (h: Hold): V3[] => Array.from({ length: 22 }, (_, i) => { const s = -RIFLE_BUTT + (RIFLE_MUZZLE + RIFLE_BUTT) * i / 21; return [0, 1, 2].map(k => h.center[k] + h.dir[k] * s) as V3; });

describe.each(CASES)('a rifle in both hands: %s', (_n, stance, run, lean) => {
  it('both fists are on the rifle: the right at the grip, the left on the fore-end ahead of it', () => {
    for (const v of PEOPLE) {
      const h = rifleHold(stance, v, run, lean);
      for (const [side, at] of [[-1, h.grip], [1, h.fore]] as const) {
        const arm = solveArm(side, at, h.dir, lean), p = armPoints(side, arm, lean);
        expect(dist(p.fist, at), `side ${side} v ${v}`).toBeLessThan(0.002);
        expect(arm.elbow, `elbow side ${side} v ${v}`).toBeGreaterThan(-0.02); expect(arm.elbow).toBeLessThan(2.5);
        expect(dist(p.elbow, shoulderAt(side, lean))).toBeCloseTo(UPPER_ARM, 5);
      }
      expect(dist(h.grip, h.fore), `hands apart v ${v}`).toBeGreaterThan(stance === 'prone' || stance === 'aim' ? 0.04 : 0.06);
    }
  });
  it('it does not pass through the chest or the head', () => {
    for (const v of PEOPLE) for (const p of along(rifleHold(stance, v, run, lean))) {
      if (stance === 'prone') { expect(p[2]).toBeLessThan(0.05); expect(dist(p, [0, 0.055, -0.036]), 'under the raised chin').toBeGreaterThan(0.05); continue; }   // (the ground is at 0.05 in front of him; the head is tipped back 0.85)
      // the trunk: 0.057 by 0.04 (a vest over it), leaning; the head a ball
      const y = p[1] + SHOULDER_Y - HIP_Y, z = p[2] * Math.cos(lean) - y * Math.sin(lean), up = p[2] * Math.sin(lean) + y * Math.cos(lean);
      if (up > -0.02 && up < SHOULDER_Y - HIP_Y) expect((p[0] / 0.057) ** 2 + (z / 0.04) ** 2, `chest v ${v} at ${p.map(q => q.toFixed(3))}`).toBeGreaterThan(1);
      const hy = HEAD_C - HIP_Y;
      expect(Math.hypot(p[0], y - hy * Math.cos(lean), p[2] - hy * Math.sin(lean)), `head v ${v}`).toBeGreaterThan(0.05);
    }
  });
});

describe('a rifle on one knee', () => {
  it('stays above the front thigh for everyone', () => {
    // the thigh from the hip to the knee, radius 0.03 at the seat to 0.018 at the knee
    for (const v of PEOPLE) for (const p of along(rifleHold('knee', v, 0, 0.295))) for (let i = 0; i <= 10; i++) {
      const s = i / 10, a = CROUCH_LEGS.frontA, q: V3 = [-HIP_X, -(SHOULDER_Y - HIP_Y) - Math.cos(a) * THIGH * s, -Math.sin(a) * THIGH * s];
      expect(dist(p, q), `v ${v}`).toBeGreaterThan(0.03 - 0.012 * s + 0.012);
    }
  });
});

describe('two people side by side', () => {
  it('neighbors in a line do not carry their rifles at the same angle', () => {
    // (the layer numbers people by the golden ratio, so neighbors are far apart on the scale)
    for (let i = 0; i < 30; i++) {
      const a = rifleHold('feet', (i * 0.6180339) % 1).dir, b = rifleHold('feet', ((i + 1) * 0.6180339) % 1).dir;
      expect(Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])), `pair ${i}`).toBeGreaterThan(0.12);
    }
  });
  it('everyone who runs carries it up across the chest', () => { for (const v of PEOPLE) expect(rifleHold('feet', v, 1).dir[1]).toBeGreaterThan(0.45); });
  it('the shader copy has no unformatted numbers', () => { expect(RIFLE_HOLD_GLSL).not.toMatch(/NaN|undefined|\[object/); });
});
