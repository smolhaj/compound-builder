import { LONG_TEST_MS } from '../../testTime';
import { describe, expect, it } from 'vitest';
import { Director, auditPose, figurePx, minSubjectPx, poseAt, shotProblems, type Actor, type Shot } from './director';
import { mulberry32 } from '../../sim/rng';
import { ground, house, boxes, cast } from './cameraShotsKit';

/** Split out of cameraShots.test.ts so the long staged-fight sweeps run in parallel workers (docs: Test cost 128). */
describe('the daylight lead-in puts the crew in the picture, large, and varies its frames', () => {
  const bx = boxes();
  /** Every lead-in cut of a staged daylight approach, one director per scene index. */
  function leadCuts(seed: number, scene: number, night: boolean) {
    const r = mulberry32(seed * 11 + 5);
    const d = new Director(seed);
    d.setObstacles(bx); d.leadIn = true; d.night = night; d.variant = scene;
    const actors = cast(r);
    const out: Array<{ s: Shot; actors: Actor[] }> = [];
    let last: Shot | null = null;
    for (let t = 0; t < 30; t += 0.25) {
      const s = d.update(t, actors, [], house, ground);
      if (s !== last) { out.push({ s: structuredClone(s), actors: actors.map(a => ({ ...a })) }); last = s; }
    }
    return { out, d };
  }

  it('framing audit: by day every lead-in cut shows raiders at least 20 px tall (a 720-line picture), unblocked, with no fallback cut', { timeout: LONG_TEST_MS }, () => {
    let n = 0;
    for (let seed = 1; seed <= 20; seed++) for (let scene = 0; scene < 4; scene++) {
      const { out, d } = leadCuts(seed, scene, false);
      expect(d.fallbacks, `seed ${seed} scene ${scene}`).toBe(0);
      expect(d.softened, `seed ${seed} scene ${scene}: the pixel rule had to be relaxed`).toBe(0);
      for (const { s, actors } of out) {
        n++;
        const p = poseAt(s, s.since), au = auditPose(p.eye, p.look, p.fov, bx, actors, ground);
        expect(au.raiderPx, `seed ${seed} scene ${scene} ${s.kind}: crew size in the frame`).toBeGreaterThanOrEqual(20);
        expect(au.visible).toBeGreaterThan(0);
        expect(shotProblems(s, { boxes: bx, ground, actors: new Map(actors.map(a => [a.id, a])) })).toEqual([]);
      }
    }
    expect(n).toBeGreaterThan(100);
  });   // heavy: multi-seed sim, about 10 to 20 s alone, so it needs headroom when the suite runs in parallel

  it('the night lead-in has a pixel rule of its own, lower than the day one', () => {
    expect(minSubjectPx('wide', true)).toBeLessThan(minSubjectPx('wide', false));
    expect(minSubjectPx('wide', true)).toBeGreaterThanOrEqual(16);
    expect(minSubjectPx('wide', false)).toBeGreaterThanOrEqual(28);
    const { out } = leadCuts(3, 0, true);
    for (const c of out) if (c.s.kind === 'wide' || c.s.kind === 'raiders' || c.s.kind === 'gate') expect(c.s.minPx ?? 0, c.s.kind).toBeGreaterThan(0);
  });

  it('measures a figure the way the picture draws it', () => {
    // 0.28 tall, 6 units away, a 54 degree lens, 720 lines: about 0.28 / (2 * 6 * 0.51) * 720
    expect(figurePx({ x: 0, y: 0.17, z: 0 }, { x: 0, y: 0.17, z: 6 }, 54)).toBeCloseTo(0.28 * 720 / (2 * 6 * Math.tan(27 * Math.PI / 180)), 3);
  });
});
