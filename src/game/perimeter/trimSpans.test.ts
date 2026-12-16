import { describe, expect, it } from 'vitest';
import { trimSpans } from './perimeterGeometry';

describe('trimSpans: a wall or drain stops at the edge of a dome', () => {
  const pts: Array<[number, number]> = [[0, 0], [20, 0]];
  const inDisc = (cx: number, r: number) => (x: number, z: number) => Math.hypot(x - cx, z) < r;

  it('leaves spans alone when nothing is inside', () => {
    expect(trimSpans([[0, 20]], pts, () => false)).toEqual([[0, 20]]);
  });
  it('cuts the stretch inside a disc and keeps both ends', () => {
    const out = trimSpans([[0, 20]], pts, inDisc(10, 3));
    expect(out).toHaveLength(2);
    expect(out[0][0]).toBe(0); expect(out[1][1]).toBe(20);
    expect(out[0][1]).toBeGreaterThan(6.8); expect(out[0][1]).toBeLessThanOrEqual(7.01);
    expect(out[1][0]).toBeGreaterThanOrEqual(12.99); expect(out[1][0]).toBeLessThan(13.2);
  });
  it('drops a span that is wholly inside, and a run that starts inside begins at the edge', () => {
    expect(trimSpans([[8, 12]], pts, inDisc(10, 3))).toEqual([]);
    const out = trimSpans([[0, 20]], pts, inDisc(0, 4));
    expect(out).toHaveLength(1);
    expect(out[0][0]).toBeGreaterThanOrEqual(3.99); expect(out[0][1]).toBe(20);
  });
});
