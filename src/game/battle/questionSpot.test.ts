import { describe, expect, it } from 'vitest';
import { castPoints, questionSpot, spotClear, spotLevel } from './questionSpot';

describe('the questioning spot', () => {
  const house = { x: 0, z: 0 };
  it('open ground: the first ring, facing the house', () => {
    const s = questionSpot({ x: 10, z: 0 }, house, [], () => false)!;
    expect(s).toBeTruthy();
    expect(Math.hypot(s.x - 10, s.z)).toBeCloseTo(0.9, 1);
    expect(spotClear(s, [], () => false)).toBe(true);
  });
  it('never inside or against a box, nor where the walker cannot enter', () => {
    const boxes = [{ x0: 9, x1: 12, z0: -1, z1: 3 }, { x0: 6, x1: 8, z0: -2, z1: 0.5 }];
    const blocked = (x: number, z: number) => x > 11 && z < -0.6;
    const s = questionSpot({ x: 10, z: 0 }, house, boxes, blocked)!;
    expect(s).toBeTruthy();
    for (const p of castPoints(s)) { expect(blocked(p.x, p.z)).toBe(false); for (const b of boxes) expect(p.x > b.x0 - 0.28 && p.x < b.x1 + 0.28 && p.z > b.z0 - 0.28 && p.z < b.z1 + 0.28).toBe(false); }
  });
  it('a place with no room gives nothing, and the answer is deterministic', () => {
    expect(questionSpot({ x: 10, z: 0 }, house, [{ x0: -50, x1: 50, z0: -50, z1: 50 }], () => false)).toBeNull();
    expect(questionSpot({ x: 3, z: 4 }, house, [], () => false)).toEqual(questionSpot({ x: 3, z: 4 }, house, [], () => false));
  });
  it('prefers level ground: a steep road cut near the barn is passed over, and a hillside everywhere still gets a spot', () => {
    const cut = (x: number) => (x < 12 ? 0 : (x - 12) * 0.5);   // flat to x 12, then a steep bank
    const flatFirst = questionSpot({ x: 13, z: 0 }, { x: 20, z: 0 }, [], () => false, (x) => cut(x))!;
    expect(spotLevel(flatFirst, (x) => cut(x))).toBe(true);
    const hill = (x: number) => x * 0.5;
    const any = questionSpot({ x: 13, z: 0 }, house, [], () => false, hill);
    expect(any).toBeTruthy();   // (nowhere is level: the scene is still staged)
  });
});
