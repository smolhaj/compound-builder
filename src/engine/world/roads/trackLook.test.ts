import { describe, expect, it } from 'vitest';
import { trackSample } from './roadTextures';
import { TURN, buildTurnaround, turnReach } from './RoadRibbon';
import { linkLight, linkPool } from '../../../game/buildkit/materials';
import { CARD, CARD_SIZE } from '../ground/groundCoverPlan';

describe('two-track (gfx155)', () => {
  it('two ruts of bare dirt, a soft edge, and grass between the wheels where it has grown back', () => {
    expect(trackSample(0.27, 0.5, 1).rut).toBeGreaterThan(0.95); expect(trackSample(0.73, 0.5, 1).a).toBeGreaterThan(0.9);
    expect(trackSample(0.5, 0.5, 1).a).toBeLessThan(0.3); expect(trackSample(0.5, 0.5, 0).a).toBeGreaterThan(0.95);
    expect(trackSample(0.002, 0.5, 0).a).toBeLessThan(0.05);
    expect(trackSample(0.08, 0, 0).a).toBeGreaterThan(trackSample(0.08, 1, 0).a);   // ragged
  });
});
describe('walkway lamplight (gfx155)', () => {
  it('is brightest by the bulb and never black between two of them', () => {
    expect(linkLight('wall', 0.5, 0.9)).toBeGreaterThan(0.95);
    expect(linkLight('wall', 0, 0.5)).toBeGreaterThan(0.2); expect(linkLight('floor', 0, 0.5)).toBeGreaterThan(0.2);
    expect(linkPool(0.5, 0.5)).toBe(1); expect(linkPool(0, 0.5)).toBeLessThan(0.35); expect(linkPool(0, 0.5)).toBeCloseTo(linkPool(1, 0.5), 5);   // a pool under each lamp (dome159)
    expect(linkLight('wall', 0, 0.3)).toBeCloseTo(linkLight('wall', 1, 0.3), 1);     // one bay runs into the next
  });
});
it('an open-meadow fern or bramble is about 2 ft across (1 unit = 20 ft)', () => { for (const t of [CARD.FERN, CARD.BRAMBLE]) expect(CARD_SIZE[t][0] * 20).toBeLessThan(2.2); });

describe('the turnaround at the end of a drive (dome159)', () => {
  const half = 0.275;
  it('is round past the end and runs out in a tongue over the lane', () => {
    for (let th = Math.PI / 2; th <= Math.PI; th += 0.1) expect(turnReach(th, half)).toBe(TURN.R);
    expect(turnReach(0, half)).toBe(TURN.TONGUE); expect(turnReach(0.4, half)).toBeGreaterThan(TURN.R);
    for (let th = 0.02; th < 6.2; th += 0.02) expect(Math.abs(turnReach(th + 0.02, half) - turnReach(th, half))).toBeLessThan(0.13);   // no notch in the outline
  });
  it('covers the lane\'s end with whole gravel, fades to nothing at a ragged edge, lies on the ground and faces up, whichever way the drive runs', () => {
    for (const dir of [[1, 0], [0, -1], [-0.6, 0.8]] as Array<[number, number]>) {
      const slope = (x: number, z: number): number => 3 + 0.1 * x - 0.05 * z, g = buildTurnaround([5, 7], dir, half, slope), p = g.attributes.position, c = g.attributes.color, n = g.attributes.normal;
      expect(g.index!.count / 3).toBeLessThan(240);
      let rim = 0;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), d = Math.hypot(x - 5, z - 7);
        expect(p.getY(i) - slope(x, z)).toBeGreaterThan(0.005); expect(p.getY(i) - slope(x, z)).toBeLessThan(0.03); expect(n.getY(i)).toBeGreaterThan(0.8);
        if (d < half * 0.9) expect(c.getW(i)).toBeGreaterThan(0.9);
        if (c.getW(i) === 0) { rim++; expect(d).toBeGreaterThan(0.38); }
      }
      expect(rim).toBe(32);
    }
  });
});
