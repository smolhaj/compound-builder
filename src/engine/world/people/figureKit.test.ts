import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { FigureLayer, FIG_POSE, FIG_SCALE } from './figureKit';
import { ANKLE_Y, CROUCH_LEGS, HIP_Y, SHIN, THIGH } from './figureDims';

/** Where a point of the figure (figure units) ends up in the world for instance i. */
function place(layer: FigureLayer, i: number, p: THREE.Vector3): THREE.Vector3 {
  const m = new THREE.Matrix4().fromArray(layer.stagedMatrix(i), 0);
  return p.clone().applyMatrix4(m);
}

describe('figure poses: lying down', () => {
  const layer = new FigureLayer(new THREE.Scene(), 4, 'test');
  const head = new THREE.Vector3(0, 0.5, 0), feet = new THREE.Vector3(0, 0, 0), chest = new THREE.Vector3(0, 0.4, 0.05);

  it('an upright figure has its head up; a pitch of -PI / 2 lays it on its back, head toward -z, face up', () => {
    layer.setPose(0, { x: 5, y: 1, z: 7, rot: 0, scale: 1, pose: FIG_POSE.STAND, phase: 0, amp: 0 });
    layer.setPose(1, { x: 5, y: 1, z: 7, rot: 0, scale: 1, pose: FIG_POSE.STAND, phase: 0, amp: 0, pitch: -Math.PI / 2 });
    const up = place(layer, 0, head), lying = place(layer, 1, head), face = place(layer, 1, chest);
    expect(up.y).toBeCloseTo(1 + 0.5 * FIG_SCALE, 4);
    expect(lying.y).toBeCloseTo(1, 4);                              // the head is no longer above the feet
    expect(lying.z).toBeCloseTo(7 - 0.5 * FIG_SCALE, 4);            // it is toward -z
    expect(face.y).toBeGreaterThan(1);                              // the front of the chest faces up
    expect(place(layer, 1, feet).z).toBeCloseTo(7, 4);              // the feet stay at the origin
  });

  it('the turn (rot) is applied after the pitch: the head points along the turned -z', () => {
    layer.setPose(2, { x: 0, y: 0, z: 0, rot: Math.PI / 2, scale: 1, pose: FIG_POSE.STAND, phase: 0, amp: 0, pitch: -Math.PI / 2 });
    const h = place(layer, 2, head);
    // a quarter turn about y sends -z to -x
    expect(h.x).toBeCloseTo(-0.5 * FIG_SCALE, 4);
    expect(Math.abs(h.z)).toBeLessThan(1e-4);
  });

  it('a figure with no pitch is unchanged', () => {
    layer.setPose(3, { x: 1, y: 2, z: 3, rot: 0.7, scale: 0.8, pose: FIG_POSE.STAND, phase: 0, amp: 0 });
    const a = Array.from(layer.stagedMatrix(3));
    layer.setPose(3, { x: 1, y: 2, z: 3, rot: 0.7, scale: 0.8, pose: FIG_POSE.STAND, phase: 0, amp: 0, pitch: 0 });
    expect(Array.from(layer.stagedMatrix(3))).toEqual(a);
  });
});

describe('figure motion: the walk amplitude eases between idle, walk and run', () => {
  const stand = { x: 0, y: 0, z: 0, rot: 0, scale: 1, pose: FIG_POSE.STAND, phase: 0 };
  const ampOf = (layer: FigureLayer) => (layer as unknown as { _stage: Record<string, Float32Array> })._stage.aAnim[1];
  it('a slot that starts walking ramps up over several frames, then settles exactly on the target', () => {
    let now = 1000;
    const spy = vi.spyOn(performance, 'now').mockImplementation(() => now);
    const layer = new FigureLayer(new THREE.Scene(), 2, 'ease');
    for (let f = 0; f < 3; f++) { now += 16; layer.setPose(0, { ...stand, amp: 0 }); layer.commit(1); }
    const seen: number[] = [];
    for (let f = 0; f < 40; f++) { now += 16; layer.setPose(0, { ...stand, amp: 0.5 }); seen.push(ampOf(layer)); layer.commit(1); }
    spy.mockRestore();
    expect(seen[0]).toBeLessThan(0.1);                                   // not a jump to 0.5
    for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1]);
    expect(Math.max(...seen.slice(1).map((v, i) => v - seen[i]))).toBeLessThan(0.08);   // no step bigger than 16 percent of the change
    expect(seen[seen.length - 1]).toBeCloseTo(0.5, 6);
  });
  it('a teleported slot, a first use and a scrubbed clock snap to the target (replays are exact)', () => {
    let now = 1000;
    const spy = vi.spyOn(performance, 'now').mockImplementation(() => now);
    const layer = new FigureLayer(new THREE.Scene(), 2, 'snap');
    layer.setPose(0, { ...stand, amp: 0.5 }); expect(ampOf(layer)).toBeCloseTo(0.5, 6);
    layer.commit(1); now += 16; layer.setPose(0, { ...stand, x: 20, amp: 0 }); expect(ampOf(layer)).toBeCloseTo(0, 6);
    const scrub = new FigureLayer(new THREE.Scene(), 1, 'scrub'); scrub.setTime(3);
    scrub.setPose(0, { ...stand, amp: 0 }); scrub.commit(1); now += 16; scrub.setPose(0, { ...stand, amp: 0.8 }); expect(ampOf(scrub)).toBeCloseTo(0.8, 6);
    spy.mockRestore();
  });
});

const WEAR0 = { shirt: 0x884433, pants: 0x223355, skin: 0xc08060, hair: 0x221100, pack: 0x555555, coat: 0, shorts: false, hat: -1, shoe: 0.5 };

describe('figure life: people look toward and talk to their neighbors (render-side hints in aWear.y)', () => {
  const base = { y: 0, scale: 1, pose: FIG_POSE.STAND, phase: 0, amp: 0 };
  // the shader's unpack of aWear.y above the shorts bit: head aim (6 bits), weight (4), body turn (6), talk (6)
  const hint = (layer: FigureLayer, i: number) => {
    const w = (layer as unknown as { _stage: Record<string, Float32Array> })._stage.aWear[i * 4 + 1];
    let q = Math.floor(w / 2);
    const x = ((q % 64) / 63 * 2 - 1) * 1.1; q = Math.floor(q / 64);
    const lv = q % 16, y = lv === 15 ? 1.7 : lv / 14; q = Math.floor(q / 16);   // (level 15: a wall is just ahead, every glance aims straight ahead)
    const z = ((q % 64) / 63 * 2 - 1) * 0.5; q = Math.floor(q / 64);
    const t = (q % 64) / 63 * 2 - 1;
    return { x, y, z, t, shorts: w % 2 };
  };
  const make = (poses: Array<{ x: number; z: number; rot?: number; amp?: number; look?: number }>, time = 5) => {
    const layer = new FigureLayer(new THREE.Scene(), poses.length, 'life');
    layer.setTime(time);
    poses.forEach((p, i) => { layer.setWear(i, { ...WEAR0, shorts: i === 1 } as never); layer.setPose(i, { ...base, rot: 0, ...p }); });
    layer.commit(poses.length);
    return layer;
  };
  it('a lone person has no hint; the shorts bit survives', () => {
    const l = make([{ x: 0, z: 0 }, { x: 40, z: 0 }]);
    expect(hint(l, 0)).toMatchObject({ x: expect.closeTo(0, 1), y: 0, t: expect.closeTo(0, 1) });
    expect(hint(l, 1).shorts).toBe(1); expect(hint(l, 0).shorts).toBe(0);
  });
  it('an idle person 10 ft off to one side aims the head that way; a walker or a far person does not', () => {
    const l = make([{ x: 0, z: 0 }, { x: 0.5, z: 0 }, { x: 0.5, z: 0.1, amp: 0.5 }, { x: 3, z: 0 }]);
    expect(hint(l, 0).x).toBeGreaterThan(0.9); expect(hint(l, 0).y).toBeCloseTo(1, 5); expect(hint(l, 0).z).toBeCloseTo(0, 1);
    expect(hint(l, 2).y).toBe(0);           // the walker is not a source of hints
    expect(hint(l, 3).y).toBe(0);           // nobody within 20 ft
  });
  it('a lone idle person with a wall just ahead keeps every glance straight ahead; with a clear view it does not', () => {
    const walled = make([{ x: 0, z: 0 }]);
    expect(hint(walled, 0).y).toBe(0);
    const l = new FigureLayer(new THREE.Scene(), 1, 'wall');
    l.setTime(5); l.setWear(0, WEAR0 as never); l.setPose(0, { ...base, rot: 0, x: 0, z: 0 });
    l.sightBlocked = (x0, z0, x1, z1) => Math.hypot(x1 - x0, z1 - z0) < 0.5;   // a wall within the probe
    l.commit(1);
    expect(hint(l, 0).y).toBe(1.7); expect(hint(l, 0).x).toBeCloseTo(0, 1);
    const open = new FigureLayer(new THREE.Scene(), 1, 'open');
    open.setTime(5); open.setWear(0, WEAR0 as never); open.setPose(0, { ...base, rot: 0, x: 0, z: 0 });
    open.sightBlocked = () => false; open.commit(1);
    expect(hint(open, 0).y).toBe(0);
  });
  it('two idle people 4 ft apart turn toward each other and take turns speaking', () => {
    const l = make([{ x: 0, z: 0 }, { x: 0.2, z: 0 }]);
    const a = hint(l, 0), b = hint(l, 1);
    expect(a.z).toBeGreaterThan(0.3); expect(b.z).toBeLessThan(-0.3);   // each turns its body a little toward the other
    expect(Math.abs(a.t + b.t)).toBeLessThan(0.08);                      // one speaks (+) while the other listens (-)
    expect(Math.abs(a.t)).toBeGreaterThan(0.5);
    const later = make([{ x: 0, z: 0 }, { x: 0.2, z: 0 }], 5 + 6.5);
    expect(Math.sign(hint(later, 0).t)).toBe(-Math.sign(a.t));            // and the roles swap
  });
  it('is deterministic: the same poses and the same clock give the same hints', () => {
    const p = [{ x: 0, z: 0 }, { x: 0.2, z: 0.05 }, { x: 0.6, z: 0.3 }];
    const a = make(p, 17.3), b = make(p, 17.3);
    for (let i = 0; i < 3; i++) expect(hint(a, i)).toEqual(hint(b, i));
  });
});

describe('one knee (CROUCH)', () => {
  it('the front foot is flat on the ground, the back knee and toes touch it, and the hip is about half way down', () => {
    const { hip, backA, backK, frontA, frontK } = CROUCH_LEGS;
    const knee = (a: number) => hip - THIGH * Math.cos(a), ankle = (a: number, k: number) => knee(a) - SHIN * Math.cos(a + k);
    expect(Math.abs(ankle(frontA, frontK) - ANKLE_Y)).toBeLessThan(0.004);   // the sole at y = 0
    expect(Math.abs(frontA + frontK)).toBeLessThan(0.15);                    // an upright shin
    expect(knee(backA)).toBeGreaterThan(0.012); expect(knee(backA)).toBeLessThan(0.03);   // a knee's radius off the ground
    expect(ankle(backA, backK)).toBeGreaterThan(knee(backA));                // the heel up, the toes under it
    expect(hip).toBeLessThan(HIP_Y * 0.6);
  });
});
