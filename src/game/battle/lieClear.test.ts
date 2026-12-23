import { describe, expect, it } from 'vitest';
import { BODY_R, LADDER_R, bodySeg, ladderFall, lieYaw, segGap } from './lieClear';

const open = () => false;
const wall = (x: number, z: number) => z < 0 && Math.abs(x) < 50;   // a wall along x, the yard is +z

describe('room to lie down', () => {
  it('segments: crossing is 0, side by side is their distance', () => {
    expect(segGap({ a: { x: -1, z: 0 }, b: { x: 1, z: 0 } }, { a: { x: 0, z: -1 }, b: { x: 0, z: 1 } })).toBe(0);
    expect(segGap({ a: { x: 0, z: 0 }, b: { x: 1, z: 0 } }, { a: { x: 0, z: 0.2 }, b: { x: 1, z: 0.2 } })).toBeCloseTo(0.2);
  });
  it('a figure in the open falls as it stood; one facing the yard with its back to the wall turns so it does not go through it', () => {
    expect(lieYaw(open, 0, 0.1, 0.3, [])).toBe(0.3);
    const y = lieYaw(wall, 0, 0.1, 0, []), s = bodySeg(0, 0.1, y);
    expect(s.b.z).toBeGreaterThanOrEqual(0);
  });
  it('a figure beside another body turns clear of it', () => {
    const other = bodySeg(0.05, 0.3, 0), y = lieYaw(open, 0, 0.3, 0, [{ a: other.b, b: other.b }]);
    expect(segGap(bodySeg(0, 0.3, y), { a: other.b, b: other.b })).toBeGreaterThanOrEqual(BODY_R * 2);
  });
  it('a ladder is laid clear of the one who lies at its foot, of a second body along the wall, and out of the wall', () => {
    const foot = { x: 0, z: 0.4 }, bodies = [bodySeg(0.02, 0.4, -Math.PI / 2), bodySeg(-0.6, 0.45, 0.4)];
    const f = ladderFall(foot, { x: 0, z: 1 }, 0.55, bodies, wall)!;
    expect(f).not.toBeNull();
    const seg = { a: f.foot, b: { x: f.foot.x + f.dir.x * 0.55, z: f.foot.z + f.dir.z * 0.55 } };
    for (const b of bodies) expect(segGap(seg, b)).toBeGreaterThanOrEqual(BODY_R + LADDER_R);
    expect(Math.min(seg.a.z, seg.b.z)).toBeGreaterThanOrEqual(0);
  });
  it('no room at all: null (the ladder is simply taken away)', () => {
    expect(ladderFall({ x: 0, z: 0.4 }, { x: 0, z: 1 }, 0.5, [], () => true)).toBeNull();
  });
});
