import { LONG_TEST_MS } from '../../testTime';
import { describe, expect, it } from 'vitest';
import { Director, auditPose, poseAt, shotProblems, type Shot } from './director';
import { mulberry32 } from '../../sim/rng';
import { ground, house, boxes, cast, cuts } from './cameraShotsKit';

/** Split out of cameraShots.test.ts so the long staged-fight sweeps run in parallel workers (docs: Test cost 128). */
describe('the daylight lead-in puts the crew in the picture, large, and varies its frames', () => {
  const bx = boxes();
  it('a crew far out (beyond 3.6 wall radii) gets two pictures of the compound, one far and one close, with no camera inside geometry', { timeout: LONG_TEST_MS }, () => {
    const dists: number[] = [];
    for (let seed = 1; seed <= 12; seed++) {
      const r = mulberry32(seed * 7 + 3), d = new Director(seed);
      d.setObstacles(bx); d.leadIn = true; d.night = false; d.variant = seed % 3;
      const actors = cast(r).filter(a => a.id !== 'rw' && a.id !== 'rb').map(a => (a.side === 'raider' ? { ...a, z: a.z + 36 } : a));
      let last: Shot | null = null;
      for (let t = 0; t < 40; t += 0.25) {
        const s = d.update(t, actors, [], house, ground);
        if (s === last) continue;
        last = s;
        expect(shotProblems(s, { boxes: bx, ground, actors: new Map(actors.map(a => [a.id, a])) }), `seed ${seed} t ${t} ${s.kind}`).toEqual([]);
        if (s.kind !== 'wide') continue;
        dists.push(Math.hypot(s.eye.x - house.x, s.eye.z - house.z));
      }
    }
    // the closer picture sits well inside the usual one (about 1.1 to 1.7 wall radii out against 2.1 to 3.0)
    expect(Math.min(...dists)).toBeLessThan(0.75 * Math.max(...dists));
  });

  it('by day a wide cut on a crew still far from the house shows the crew at least 14 px tall', () => {
    let n = 0;
    for (let seed = 1; seed <= 16; seed++) {
      const d = new Director(seed);
      d.setObstacles(bx); d.night = false; d.variant = seed % 3;
      const actors = cast(mulberry32(seed * 3 + 1));
      d.update(0, actors, [], house, ground);
      const s = d.update(4, actors, [{ t: 4, kind: 'breach' } as never], house, ground);
      expect(s.kind).toBe('wide');
      expect(d.fallbacks).toBe(0);
      const p = poseAt(s, s.since), au = auditPose(p.eye, p.look, p.fov, bx, actors, ground);
      expect(au.raiderPx, `seed ${seed}`).toBeGreaterThanOrEqual(14);
      n++;
    }
    expect(n).toBe(16);
  });

  it('two scenes never open on the same frame, and a scene never repeats its own', { timeout: LONG_TEST_MS }, () => {
    for (let seed = 1; seed <= 12; seed++) {
      // one director for the whole raid, as the player has: each scene starts afresh (no shot yet) with the lead-in on
      const d = new Director(seed);
      d.setObstacles(bx); d.night = false;
      const actors = cast(mulberry32(seed * 11 + 5));
      const firsts: Shot[] = [];
      for (let scene = 0; scene < 4; scene++) {   // (a day raid has two scenes at most, a night siege five; the daylight opener is the tight one)
        d.variant = scene; d.leadIn = true; d.shot = null;
        const cuts: Shot[] = [];
        let last: Shot | null = null;
        for (let t = scene * 40; t < scene * 40 + 30; t += 0.25) {
          const s = d.update(t, actors, [], house, ground);
          if (s !== last) { cuts.push(structuredClone(s)); last = s; }
        }
        firsts.push(cuts[0]);
        for (let i = 1; i < cuts.length; i++) expect(cuts[i].kind === cuts[i - 1].kind && Math.hypot(cuts[i].eye.x - cuts[i - 1].eye.x, cuts[i].eye.z - cuts[i - 1].eye.z) < 1.8, `seed ${seed} scene ${scene} repeats itself`).toBe(false);
      }
      for (let i = 0; i < firsts.length; i++) for (let j = i + 1; j < firsts.length; j++) {
        const a = firsts[i], b = firsts[j];
        const same = Math.abs(a.fov - b.fov) < 3 && Math.hypot(a.eye.x - b.eye.x, a.eye.z - b.eye.z) < 1.8 && Math.abs(Math.atan2(a.look.x - a.eye.x, a.look.z - a.eye.z) - Math.atan2(b.look.x - b.eye.x, b.look.z - b.eye.z)) < 0.45;
        expect(same, `seed ${seed}: scenes ${i} and ${j} open on one frame`).toBe(false);
      }
    }
  });   // heavy: multi-seed sim, about 10 to 20 s alone, so it needs headroom when the suite runs in parallel

});
