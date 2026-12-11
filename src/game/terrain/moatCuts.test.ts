import { describe, expect, it } from 'vitest';
import { moatDryRanges, splitMoat, type Pt } from './moatCuts';

const line: Pt[] = [[0, 0], [40, 0]];
const cut = (x: number): boolean => x > 18 && x < 22;

describe('moatCuts', () => {
  it('finds the dry range across a cut, widened by the margin', () => {
    const r = moatDryRanges(line, x => cut(x));
    expect(r.length).toBe(1);
    expect(r[0][0]).toBeGreaterThan(16); expect(r[0][0]).toBeLessThan(18);
    expect(r[0][1]).toBeGreaterThan(22); expect(r[0][1]).toBeLessThan(24.2);
  });
  it('splits the run into the wet pieces either side', () => {
    const p = splitMoat(line, moatDryRanges(line, x => cut(x)));
    expect(p.length).toBe(2);
    expect(p[0].from).toBe(0);
    expect(p[0].pts[p[0].pts.length - 1][0]).toBeLessThan(18);
    expect(p[1].pts[0][0]).toBeGreaterThan(22);
    expect(p[1].pts[p[1].pts.length - 1][0]).toBeCloseTo(40, 5);
  });
  it('leaves a moat on open ground whole, and drops a run that is all cut', () => {
    expect(splitMoat(line, moatDryRanges(line, () => false)).length).toBe(1);
    expect(splitMoat(line, moatDryRanges(line, () => true))).toEqual([]);
  });
  it('sees a cut beside the line (the channel is wide)', () => {
    const r = moatDryRanges(line, (_x, z) => z > 1.2, 1.6);
    expect(r.length).toBe(1);
  });
});
