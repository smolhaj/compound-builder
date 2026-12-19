import { describe, expect, it } from 'vitest';
import { NIGHT_FILL, nightFillGlsl } from './nightFill';

describe('the night moon fill', () => {
  it('is cool (blue over green over red) and small, so a dark thing separates from black without going pale', () => {
    expect(NIGHT_FILL[2]).toBeGreaterThan(NIGHT_FILL[1]);
    expect(NIGHT_FILL[1]).toBeGreaterThan(NIGHT_FILL[0]);
    expect(NIGHT_FILL[2]).toBeLessThan(0.02);
  });
  it('follows the shared night weight (zero by day) and scales with the albedo cap', () => {
    const g = nightFillGlsl();
    expect(g).toContain('smoothstep(0.3, 0.85, uVegNight)');
    expect(g).toContain('min(dot(diffuseColor.rgb');
    expect(nightFillGlsl(3)).toContain((NIGHT_FILL[2] * 3).toFixed(5));
  });
});
