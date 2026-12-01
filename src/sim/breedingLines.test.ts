import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { gradeOf, keepBirths, lineGrade, lineName, milkFactor, sickFactor, forgetEmpty, LINE_AT } from './breedingLines';
import { herdDay, herdOf } from './herd';
import { newLivestock } from './livestock';
import { migrate } from './save/migrations';

const g0 = (): GameState => newGame(5, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down' });

describe('breeding lines', () => {
  it('grades step at 6, 16 and 30 kept births', () => {
    expect([0, 5, 6, 15, 16, 29, 30, 99].map(gradeOf)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
    expect(LINE_AT).toEqual([0, 6, 16, 30]);
  });
  it('kept births raise the grade once, and say so', () => {
    const g = g0();
    expect(keepBirths(g, 'goat', 5)).toBeNull();
    expect(keepBirths(g, 'goat', 1)).toMatch(/settled line/);
    expect(keepBirths(g, 'goat', 1)).toBeNull();
    expect(lineGrade(g, 'goat')).toBe(1); expect(lineName(g, 'goat')).toBe('a settled line');
    expect(keepBirths(g, 'pig' as never, 20)).toBeNull();
  });
  it('a better line gives more milk and fewer sick days, never less than a bought herd', () => {
    const g = g0();
    expect(milkFactor(g, 'goat')).toBe(1); expect(sickFactor(g, 'goat')).toBe(1);
    keepBirths(g, 'goat', 30);
    expect(milkFactor(g, 'goat')).toBeCloseTo(1.15); expect(sickFactor(g, 'goat')).toBeCloseTo(0.76);
    expect(milkFactor(g, 'cow')).toBe(1);
  });
  it('an empty barn forgets the line; a stocked one keeps it', () => {
    const g = g0(); keepBirths(g, 'cow', 10);
    forgetEmpty(g, 'cow', 2); expect(lineGrade(g, 'cow')).toBe(1);
    forgetEmpty(g, 'cow', 0); expect(lineGrade(g, 'cow')).toBe(0);
  });
  it('a spring of kidding keeps the does as births on the line', () => {
    const g = g0();
    (g.stock as unknown as Record<string, number>).goat = 8;
    const l = newLivestock(); const t0 = g.clock.t;
    for (let d = 0; d < 365 && !(herdOf(g).lines?.goat?.births); d++) { g.clock.t = t0 + d; (g.stock as unknown as Record<string, number>).goat = 8; herdDay(g, l); }
    expect(herdOf(g).lines?.goat?.births ?? 0).toBeGreaterThan(0);
  });
  it('an old save has no lines and migrates untouched', () => {
    const m = migrate({ ...g0(), version: 124 }) as GameState;
    expect(m.farm?.herd?.lines ?? {}).toEqual({});
  });
});
