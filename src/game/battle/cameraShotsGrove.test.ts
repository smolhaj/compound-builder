import { LONG_TEST_MS } from '../../testTime';
import { describe, expect, it } from 'vitest';
import { Director, lensProblem, poseAt, type Shot } from './director';
import { mulberry32 } from '../../sim/rng';
import { ground, house, boxes, cast, cuts, pine } from './cameraShotsKit';

/** Split out of cameraShots.test.ts so the long staged-fight sweeps run in parallel workers (docs: Test cost 128). */
describe('the lens stays clear of trees and hillsides (a grove)', () => {
  it('the director cuts clear of a grove between the camera and the crew', { timeout: LONG_TEST_MS }, () => {
    const bx = [...boxes()];
    // a grove around the yard, so the first angles are cluttered
    for (let a = 0; a < 14; a++) bx.push(...pine(Math.cos(a) * 11 + 1, Math.sin(a) * 11 + 12, 1.4 + (a % 3) * 0.4));
    for (let seed = 1; seed <= 10; seed++) {
      const r = mulberry32(seed), d = new Director(seed);
      d.setObstacles(bx); d.leadIn = true; d.night = false; d.variant = seed;
      const actors = cast(r);
      let last: Shot | null = null;
      for (let t = 0; t < 20; t += 0.25) {
        const s = d.update(t, actors, [], house, ground);
        if (s === last) continue;
        last = s;   // (judged as cut: the operator pans after the unit afterwards, and re-checks the lens every half second)
        const trees = bx.filter(b => b.kind === 'tree');
        for (const k of [0, Math.min(s.hold, 12) / 2, Math.min(s.hold, 12)]) { const p = poseAt(s, s.since + k); expect(lensProblem(p.eye, p.look, p.fov, trees, ground), `seed ${seed} ${s.kind}`).toBeNull(); }
      }
      expect(d.fallbacks, `seed ${seed}`).toBe(0);
    }
  });   // heavy: multi-seed sim, about 10 to 20 s alone, so it needs headroom when the suite runs in parallel
});
