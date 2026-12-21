import { describe, it, expect } from 'vitest';
import { buildCrownedRibbon } from './RoadRibbon';

describe('buildCrownedRibbon', () => {
  const line: Array<[number, number]> = Array.from({ length: 6 }, (_, i) => [0, i]);
  const g = buildCrownedRibbon(line, 1, () => 0);
  const pos = g.getAttribute('position');
  const S = 9;
  it('crowns the centre above the edges and buries the outer shoulder', () => {
    const y = (k: number) => pos.getY(2 * S + k);
    expect(y(4)).toBeGreaterThan(y(2));
    expect(y(0)).toBeLessThan(0);
    expect(y(8)).toBeLessThan(0);
  });
  it('collapses the shoulder where it is switched off (a bridge deck)', () => {
    const d = buildCrownedRibbon(line, 1, () => 0, () => 0);
    const p = d.getAttribute('position');
    expect(Math.abs(p.getX(0) - p.getX(2))).toBeLessThan(1e-6);
  });
  it('carries a verge color attribute: white on the surface, tinted at the outer edge', () => {
    const c = g.getAttribute('color');
    expect(c.getX(4)).toBe(1);
    expect(c.getX(0)).toBeLessThan(1);
  });
});
