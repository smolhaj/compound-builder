import { describe, it, expect } from 'vitest';
import { LODS, BONE, type V3 } from './animalKit';
import { posePoint } from './animalPose';
import { modelOf, type ModelId } from './animalModels';

/** Posed (lying, lie = 1, root drop applied) vertices of a model, grouped by bone. */
function posed(id: ModelId): Array<{ b: number; p: V3 }> {
  const m = modelOf(id), g = m.build(LODS[3]), pos = g.attributes.position, sk = g.attributes.aSkin, out: Array<{ b: number; p: V3 }> = [];
  for (let i = 0; i < pos.count; i++) {
    const b = Math.round(sk.getX(i));
    out.push({ b, p: posePoint(m.spec, [pos.getX(i), pos.getY(i), pos.getZ(i)] as V3, b, { phase: 0, gait: 0, graze: 0, seed: 0.3, time: 0.01, lie: 1 }) });
  }
  g.dispose();
  return out;
}
const isLeg = (b: number): boolean => (b >= BONE.FL && b < BONE.FL + 4) || (b >= BONE.FR && b < BONE.FR + 4) || (b >= BONE.HL && b < BONE.HL + 4) || (b >= BONE.HR && b < BONE.HR + 4);

describe('lying hoofed animals lie on their bellies with the feet tucked under', () => {
  for (const id of ['sheep', 'goat', 'pig', 'cow', 'steer'] as ModelId[]) {
    it(`${id}: belly on the ground, level, no leg trailing past the barrel or below the belly`, () => {
      const pts = posed(id), body = pts.filter(q => q.b === BONE.ROOT);
      const zLo = Math.min(...body.map(q => q.p[2])), zHi = Math.max(...body.map(q => q.p[2]));
      const belly = Math.min(...body.map(q => q.p[1]));
      const span = zHi - zLo;
      // the belly rests on the ground (tolerance: 3 percent of the body length)
      expect(Math.abs(belly)).toBeLessThanOrEqual(0.03 * span);
      // level on flat ground: the front and rear of the barrel sit at about the same height
      const frontLow = Math.min(...body.filter(q => q.p[2] > zLo + 0.65 * span).map(q => q.p[1]));
      const rearLow = Math.min(...body.filter(q => q.p[2] < zLo + 0.35 * span).map(q => q.p[1]));
      expect(Math.abs(frontLow - rearLow)).toBeLessThanOrEqual(0.06 * span);
      // the legs stay inside the barrel's length and no part of a leg is below the ground by more than a hoof's width
      const legs = pts.filter(q => isLeg(q.b));
      expect(Math.min(...legs.map(q => q.p[2]))).toBeGreaterThanOrEqual(zLo - 0.02 * span);
      expect(Math.max(...legs.map(q => q.p[2]))).toBeLessThanOrEqual(zHi + 0.02 * span);
      expect(Math.min(...legs.map(q => q.p[1]))).toBeGreaterThanOrEqual(-0.03 * span);
    });
  }
});
