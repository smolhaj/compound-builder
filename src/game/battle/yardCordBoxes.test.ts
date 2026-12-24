import { describe, expect, it } from 'vitest';
import { yardCordBoxes, yardPoleBoxes, livedPostBoxes } from './cameraObstacles';
import { YARD, YARD_CORDS, YARD_LIGHT_H } from '../props/yardGeometry';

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

describe('yardPoleBoxes: the string-light poles as camera keep-outs', () => {
  it('one box per pole, around the pole in the camp frame, as tall as the pole', () => {
    for (const rot of [0, 1.1, 3]) {
      const camp = { x: 12, z: -8, rot }, boxes = yardPoleBoxes(camp, YARD.poles, YARD_LIGHT_H);
      expect(boxes.length).toBe(YARD.poles.length);
      YARD.poles.forEach((p, i) => {
        const wx = camp.x + p.x * Math.cos(rot) + p.z * Math.sin(rot), wz = camp.z - p.x * Math.sin(rot) + p.z * Math.cos(rot), b = boxes[i];
        expect(wx > b.x0 && wx < b.x1 && wz > b.z0 && wz < b.z1).toBe(true);
        expect(b.h).toBeGreaterThanOrEqual(YARD_LIGHT_H);
      });
    }
  });
});

describe('livedPostBoxes: lantern and yard-light posts as camera keep-outs', () => {
  it('boxes only the tall thin kinds, at the prop, as tall as the post', () => {
    const boxes = livedPostBoxes([{ kind: 'yardlight', x: 3, z: 4 }, { kind: 'doormat', x: 1, z: 1 }, { kind: 'lantern', x: -2, z: 5 }]);
    expect(boxes.length).toBe(2);
    expect(boxes[0].h).toBeGreaterThan(0.6);
    expect(boxes.every(b => b.x1 > b.x0 && b.z1 > b.z0)).toBe(true);
  });
});
