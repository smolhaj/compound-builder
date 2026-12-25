import { describe, expect, it } from 'vitest';
import { trackSample } from './roadTextures';
import { linkLight } from '../../../game/buildkit/materials';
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
    expect(linkLight('wall', 0, 0.3)).toBeCloseTo(linkLight('wall', 1, 0.3), 1);     // one bay runs into the next
  });
});
it('an open-meadow fern or bramble is about 2 ft across (1 unit = 20 ft)', () => { for (const t of [CARD.FERN, CARD.BRAMBLE]) expect(CARD_SIZE[t][0] * 20).toBeLessThan(2.2); });
