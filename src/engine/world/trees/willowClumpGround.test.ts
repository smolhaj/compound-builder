import { describe, expect, it } from 'vitest';
import { buildWillowClump } from './treeGeometry';

describe('willow clump sits on the ground (gfx116)', () => {
  for (const cards of [true, false]) {
    it(`lowest vertex of the ${cards ? 'near' : 'far'} clump is at the ground, not a hand above it`, () => {
      const g = buildWillowClump(907, cards);
      g.computeBoundingBox();
      const b = g.boundingBox!;
      expect(b.min.y).toBeLessThanOrEqual(0.025);
    });
  }
});
