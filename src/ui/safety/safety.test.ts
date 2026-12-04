import { describe, expect, it } from 'vitest';
import { failReason } from '../../sim/save/saveSystem';
import { installIconLabels } from './a11y';

describe('save failure reasons', () => {
  it('names a full disk, a blocked store and anything else', () => {
    expect(failReason({ name: 'QuotaExceededError' })).toBe('full');
    expect(failReason({ name: 'SecurityError' })).toBe('blocked');
    expect(failReason(new Error('x'))).toBe('error');
    expect(failReason(null)).toBe('error');
  });
});

describe('icon labels', () => {
  it('is safe to import without a DOM', () => { expect(typeof installIconLabels).toBe('function'); });
});
