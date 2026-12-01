import { describe, expect, it } from 'vitest';
import { worstNeed } from './peopleText';

describe('worstNeed (folded person row)', () => {
  it('fine, then the worst thing first', () => {
    expect(worstNeed({ health: 90, morale: 80, stress: 5 }).tone).toBe('good');
    expect(worstNeed({ health: 25, morale: 80, stress: 70 })).toEqual({ tone: 'bad', what: 'health 25' });
    expect(worstNeed({ health: 90, morale: 80, stress: 70 }).what).toBe('stress 70');
    expect(worstNeed({ health: 90, morale: 80, stress: 5, note: 'Asthma: 29 days, hungry' })).toEqual({ tone: 'warn', what: 'Asthma' });
    expect(worstNeed({ health: 90, morale: 20, stress: 5 }).what).toBe('morale 20');
  });
});
