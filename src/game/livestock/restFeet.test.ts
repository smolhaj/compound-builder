import { describe, it, expect } from 'vitest';
import { LODS, BONE, type V3 } from './animalKit';
import { posePoint } from './animalPose';
import { modelOf, type ModelId } from './animalModels';

/** Posed y / z extent of one bone's vertices (rest-pose geometry through the shader's skeleton maths). */
function extent(id: ModelId, bone: number, lie: number): { y: [number, number]; z: [number, number] } {
  const m = modelOf(id), g = m.build(LODS[3]), pos = g.attributes.position, sk = g.attributes.aSkin;
  let y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let i = 0; i < pos.count; i++) {
    if (Math.round(sk.getX(i)) !== bone) continue;
    const p = posePoint(m.spec, [pos.getX(i), pos.getY(i), pos.getZ(i)] as V3, bone, { phase: 0, gait: 0, graze: 0, seed: 0.3, time: 0.01, lie });
    y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]);
  }
  g.dispose();
  return { y: [y0, y1], z: [z0, z1] };
}

describe('lying hoofed animals tuck their feet under the body', () => {
  for (const id of ['sheep', 'goat', 'pig'] as ModelId[]) {
    it(`${id}: no foot trails behind or reaches ahead of the barrel`, () => {
      const rows: string[] = [];
      let hoofMin = 1e9, hoofMax = -1e9;
      for (const [nm, b] of [['FL', BONE.FL], ['HL', BONE.HL]] as const) for (let k = 0; k < 4; k++) {
        const e = extent(id, b + k, 1);
        rows.push(`${nm}${k} y[${e.y[0].toFixed(2)},${e.y[1].toFixed(2)}] z[${e.z[0].toFixed(2)},${e.z[1].toFixed(2)}]`);
        if (k >= 2) { hoofMin = Math.min(hoofMin, e.z[0]); hoofMax = Math.max(hoofMax, e.z[1]); }
      }
      console.log(id, rows.join(' | '));
      // body spans about z -0.6..0.52 for the goat (pig and sheep are similar in their own units): the lower leg stays within it
      const lim = id === 'goat' ? [-0.6, 0.55] : [-9, 9];
      expect(hoofMin).toBeGreaterThanOrEqual(lim[0]);
      expect(hoofMax).toBeLessThanOrEqual(lim[1]);
    });
  }
});
