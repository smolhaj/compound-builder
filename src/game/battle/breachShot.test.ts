/**
 * The ram run-in must show the truck hitting the wall (owner review of the raid stills: by day the truck ran in behind the palisade and was not seen).
 * The eye is outside the wall, low and to the side, and the truck, on its way in and at the wall, is in frame and not blocked by the palisade.
 */
import { describe, expect, it } from 'vitest';
import { breachShot } from './breachShot';
import { blockedBetween, inFrame, type Box } from './director';
import type { InvasionMeta } from '../../sim/battleTypes';

const ground = () => 0;
/** A palisade 14 long, 0.05 thick, 0.3 tall, through (hx, hz) and across the outward normal (ox, oz). */
const wallBoxes = (hx: number, hz: number, ox: number, oz: number): Box[] => {
  const sx = -oz, sz = ox, t = 0.05, pts: Box[] = [];
  for (let a = -7; a < 7; a += 0.5) { const x = hx + sx * a, z = hz + sz * a; pts.push({ x0: x - 0.25 - Math.abs(ox) * t, x1: x + 0.25 + Math.abs(ox) * t, z0: z - 0.25 - Math.abs(oz) * t, z1: z + 0.25 + Math.abs(oz) * t, h: 0.3, kind: 'wall' }); }
  return pts;
};

describe('the ram run-in shows the truck', () => {
  for (const [ox, oz] of [[0, 1], [0, -1], [1, 0], [-1, 0], [0.7071, 0.7071], [-0.7071, 0.7071]] as const) {
    it(`wall facing (${ox}, ${oz}): the eye is outside and the truck is in frame and unblocked as it comes in and hits`, () => {
      const hx = 3, hz = -2, meta = { method: 'ram', breach: { x: hx, z: hz, ox, oz, from: 10, to: 30, at: 20 } } as InvasionMeta;
      const boxes = wallBoxes(hx, hz, ox, oz);
      for (const t of [14, 17, 19.5]) {
        const s = breachShot(meta, t, ground, boxes)!;
        expect(s, `t=${t}`).not.toBeNull();
        expect((s.eye.x - hx) * ox + (s.eye.z - hz) * oz, `t=${t}: eye outside the wall`).toBeGreaterThan(0.3);
        expect(s.eye.y, 'low').toBeLessThan(1.0);
        for (const d of [0.25, 0.8, 1.4]) {
          const truck = { x: hx + ox * d, y: 0.12, z: hz + oz * d };
          expect(inFrame(s.eye, s.look, s.fov, truck), `truck ${d} out of frame`).toBe(true);
          expect(blockedBetween(s.eye, truck, boxes, ground), `truck ${d} behind the palisade`).toBe(false);
        }
      }
    });
  }
});

describe('a long ram run-in is followed from where the truck starts', () => {
  it('the truck is in frame and unblocked all the way in, and the window opens at the start of the run', () => {
    const hx = 3, hz = -2, ox = 0, oz = 1, boxes = wallBoxes(hx, hz, ox, oz);
    const meta = { method: 'ram', breach: { x: hx, z: hz, ox, oz, from: 8, to: 30, at: 24.5, run: { t0: 8, secs: 16.5, fromX: hx + ox * 30, fromZ: hz + oz * 30 } } } as InvasionMeta;
    for (let t = 8.5; t < 19.8; t += 1.1) {
      const s = breachShot(meta, t, ground, boxes)!;
      expect(s, `t=${t}`).not.toBeNull();
      const u = (t - 8) / 16.5, d = 30 * (1 - u * u), truck = { x: hx + ox * d, y: 0.14, z: hz + oz * d };
      expect(inFrame(s.eye, s.look, s.fov, truck), `t=${t}: truck out of frame`).toBe(true);
      expect(blockedBetween(s.eye, truck, boxes, ground), `t=${t}: truck behind the palisade`).toBe(false);
      expect((s.eye.x - hx) * ox + (s.eye.z - hz) * oz, 'eye outside the wall').toBeGreaterThan(0.3);
    }
  });
});
