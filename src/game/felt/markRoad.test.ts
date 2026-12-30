import { describe, expect, it } from 'vitest';
import { byMouth, markRoadX, near } from './markPlacement';

describe('the road the disaster marks are drawn on (marks192)', () => {
  it('is the county road itself, whatever stands on the place', () => {
    const h = { roadX: (z: number) => 64 + Math.sin(z / 9) };
    for (const z of [-20, 0, 40, 90]) expect(markRoadX(h, z)).toBe(h.roadX(z));   // (it was a copy 13 units from the camp, in a meadow with no road under it)
  });
  it('has the camps and the lines of people near the mouth of the drive, on the side the recipe says', () => {
    for (const s of [-30, -26, -9, 24, 34, 44]) { expect(Math.sign(byMouth(s))).toBe(Math.sign(s)); expect(Math.abs(byMouth(s))).toBeGreaterThan(6); expect(Math.abs(byMouth(s))).toBeLessThan(15); }
    expect(near(-60)).toBeLessThan(near(-20));
  });
});
