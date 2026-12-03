import { describe, expect, it } from 'vitest';
import { REGION_IDS } from '../sim/regions';
import { REGION_TINT, backdropGradient } from './setupTint';

describe('new-game backdrop', () => {
  it('has a tint for every region', () => {
    for (const id of REGION_IDS) {
      expect(REGION_TINT[id], id).toBeTruthy();
      for (const c of Object.values(REGION_TINT[id])) expect(c).toMatch(/^#[0-9a-f]{6}$/);
    }
  });
  it('makes a gradient that stays partly transparent so the live world shows through', () => {
    expect(backdropGradient('desert')).toMatch(/^linear-gradient\(to bottom, #3b3354[0-9a-f]{2} 0%/);
  });
});
