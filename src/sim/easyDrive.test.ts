import { describe, expect, it } from 'vitest';
import { ANY_WISH, listings } from './site';
import { parcelFor, roadPlanFor } from './roadState';
import { LONG_TEST_MS } from '../testTime';

/** The sharpest turn of the drive between two 24 ft chords, past the apron, in degrees, and its length against the straight line. */
function shape(p: ReturnType<typeof roadPlanFor>): { turn: number; ratio: number } {
  const q = p.pts.slice(p.gateAt); let turn = 0, len = 0;
  for (let i = 1; i < q.length; i++) len += Math.hypot(q[i].x - q[i - 1].x, q[i].z - q[i - 1].z);
  for (let i = 3; i < q.length - 3; i++) { const a = Math.atan2(q[i].z - q[i - 3].z, q[i].x - q[i - 3].x), b = Math.atan2(q[i + 3].z - q[i].z, q[i + 3].x - q[i].x); turn = Math.max(turn, Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) * 180 / Math.PI); }
  return { turn, ratio: len / Math.hypot(q.at(-1)!.x - q[0].x, q.at(-1)!.z - q[0].z) };
}

describe('the drive on the survey grid (regress160: four square corners round a stock pond on open ground)', () => {
  it('a new Plains listing takes the plain way in long bends, and never through its pond', { timeout: LONG_TEST_MS }, () => {
    for (let seed = 1; seed <= 6; seed++) for (const [i, l] of listings(seed, 'plains', ANY_WISH, 6, 900_000).entries()) {
      if (l.lot) continue;
      expect(l.layout?.drive, l.id).toBe('easy');
      const p = roadPlanFor(l, seed), s = shape(p), pond = parcelFor(l, seed).pond;
      expect(s.turn, `${seed}/${i} ${l.name}`).toBeLessThan(45);
      if (!l.creek) expect(s.ratio, `${seed}/${i} ${l.name}`).toBeLessThan(1.25);   // (a drive over a creek goes round to the good crossing)
      if (pond) for (const q of p.pts) expect(Math.hypot(q.x - pond.x, q.z - pond.z)).toBeGreaterThan(pond.r);
    }
  });
  it('a place saved before keeps the drive its fences and gates were laid to', () => {
    const l = listings(3, 'plains', ANY_WISH, 6, 900_000)[3], { drive: _, ...old } = l.layout!;
    expect(shape(roadPlanFor({ ...l, layout: old }, 3)).turn).toBeGreaterThan(60);
  });
});
