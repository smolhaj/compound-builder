import { describe, expect, it } from 'vitest';
import { BREATH_LIFE, BREATH_PERIOD, breathAmount, breathPuff } from './BreathFx';

describe('breath', () => {
  it('shows only in the cold', () => {
    expect(breathAmount(0.2)).toBe(0);
    expect(breathAmount(0.5)).toBe(0);
    expect(breathAmount(0.9)).toBe(1);
    expect(breathAmount(0.55, 1)).toBeGreaterThan(breathAmount(0.55, 0));
  });
  it('a puff lives BREATH_LIFE out of every BREATH_PERIOD and is gone between breaths', () => {
    let on = 0; const N = 3200;
    for (let i = 0; i < N; i++) if (breathPuff(i * 0.01, 0.3).on) on++;
    expect(on / N).toBeCloseTo(BREATH_LIFE / BREATH_PERIOD, 1);
  });
  it('people do not breathe in step', () => {
    const t = 7.7, ages = [0.1, 0.35, 0.6, 0.85].map(s => breathPuff(t, s).age);
    expect(new Set(ages.map(a => a.toFixed(2))).size).toBe(4);
  });
  it('is periodic', () => { expect(breathPuff(1.3, 0.2).age).toBeCloseTo(breathPuff(1.3 + BREATH_PERIOD, 0.2).age, 6); });
});
