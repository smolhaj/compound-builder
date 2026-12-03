import { describe, expect, it } from 'vitest';
import { landCashTone, landCashWarning } from './landCash';

describe('landCash', () => {
  it('is quiet at $50k and over, amber below, red below $20k', () => {
    expect(landCashTone(50_000)).toBe('ok');
    expect(landCashTone(49_999)).toBe('warn');
    expect(landCashTone(20_000)).toBe('warn');
    expect(landCashTone(19_999)).toBe('bad');
    expect(landCashWarning(120_000)).toBeNull();
    expect(landCashWarning(30_000)).toContain('$30,000');
    expect(landCashWarning(-5)).toContain('$0');
  });
});
