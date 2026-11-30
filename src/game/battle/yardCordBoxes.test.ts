import { describe, expect, it } from 'vitest';
import { yardCordBoxes } from './cameraObstacles';
import { YARD, YARD_CORDS } from '../props/yardGeometry';

describe('yardCordBoxes: the camp yard cords as camera keep-outs', () => {
  it('boxes sit on the cords in the camp frame, turned with the camp', () => {
    for (const rot of [0, 0.8, 2.4]) {
      const camp = { x: 30, z: 40, rot }, boxes = yardCordBoxes(camp, YARD_CORDS);
      expect(boxes.length).toBe(YARD_CORDS.length);
      const mx = (YARD.line.x0 + YARD.line.x1) / 2, y = YARD.line.h - 0.005;
      const wx = camp.x + mx * Math.cos(rot) + YARD.line.z * Math.sin(rot), wz = camp.z - mx * Math.sin(rot) + YARD.line.z * Math.cos(rot);
      expect(boxes.some(b => wx > b.x0 && wx < b.x1 && wz > b.z0 && wz < b.z1 && y > (b.y0 ?? 0) && y < b.h)).toBe(true);
      for (const b of boxes) { expect(b.x1).toBeGreaterThan(b.x0); expect(b.h).toBeGreaterThan(b.y0 ?? 0); expect(b.kind).toBe('tree'); }
    }
  });
});
