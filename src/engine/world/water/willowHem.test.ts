import { describe, expect, it } from 'vitest';
import { WILLOW_HEM, willowGeometry } from './WaterEdgeRenderer';

describe('weeping willow', () => {
  it('hangs its fronds above head height, so nobody walks into one', () => {
    const g = willowGeometry(5), pos = g.attributes.position, col = g.attributes.aEdge ?? g.attributes.color;
    let lowest = Infinity;
    for (let i = 0; i < pos.count; i++) {
      const foliage = col ? col.getY(i) > 0.5 : true;
      if (foliage) lowest = Math.min(lowest, pos.getY(i));
    }
    expect(lowest).toBeGreaterThanOrEqual(WILLOW_HEM - 1e-6);
    expect(lowest * 1.1).toBeGreaterThan(0.28 + 0.05);   // the shortest willow (h = 1.1 u) still clears a 0.28 u person
  });
});
