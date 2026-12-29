import { describe, expect, it } from 'vitest';
import { MARK_ROAD_OFFSET, MARK_WALL_CLEAR, markRoadX } from './markPlacement';

describe('the road the disaster marks are drawn on (scenery162)', () => {
  const h = { camp: { x: 30, z: 30 }, gateZ: 40, roadX: (z: number) => 64 + z * 0.01 };
  it('is brought in toward the camp when nothing stands between', () => { expect(markRoadX(h, 40)).toBeCloseTo(30 + MARK_ROAD_OFFSET, 5); });
  it('stays outside the family wall, and never past the real road', () => {
    expect(markRoadX({ ...h, wallX: 48 }, 40)).toBeCloseTo(48 + MARK_WALL_CLEAR, 5);   // (a county roadblock stood inside the palisade, across the drive)
    expect(markRoadX({ ...h, wallX: 63.9 }, 40)).toBeCloseTo(h.roadX(40), 5);
    expect(markRoadX({ ...h, wallX: 20 }, 40)).toBeCloseTo(30 + MARK_ROAD_OFFSET, 5);
  });
});
