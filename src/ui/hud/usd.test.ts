import { describe, expect, it } from 'vitest';
import { usd } from './style';

describe('usd', () => {
  it('writes the sign before the dollar sign (playthru 111: the top bar read "$-1" and "$-0")', () => {
    expect(usd(1234.4)).toBe('$1,234');
    expect(usd(-1)).toBe('-$1');
    expect(usd(-0.4)).toBe('$0');
    expect(usd(-12500)).toBe('-$12,500');
  });
});
