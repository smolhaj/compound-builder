import { describe, expect, it } from 'vitest';
import { GATE_Z, SHOP_Z } from './layers';

describe('card stacking', () => {
  it('the Shop opened over a pending decision card is the one on top', () => {
    expect(SHOP_Z).toBeGreaterThan(GATE_Z);
  });
});
