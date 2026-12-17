import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { FigureLayer, FIG_POSE, FIG_SCALE } from './figureKit';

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
