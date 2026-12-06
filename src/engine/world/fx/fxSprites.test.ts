import { describe, expect, it } from 'vitest';
import { flameShape, lumpyPuff } from './fxSprites';

describe('fx sprite recipes', () => {
  it('a puff is soft-edged (nothing at the border), has a body, and is lumpy rather than a clean disc', () => {
    const n = 64, a = lumpyPuff(n);
    for (let i = 0; i < n; i++) { expect(a[i]).toBe(0); expect(a[(n - 1) * n + i]).toBe(0); expect(a[i * n]).toBe(0); expect(a[i * n + n - 1]).toBe(0); }
    expect(a[(n / 2) * n + n / 2]).toBeGreaterThan(100);
    // lumpy: the alpha at equal radius varies around the ring
    const ring: number[] = [];
    for (let k = 0; k < 16; k++) { const t = k / 16 * Math.PI * 2; ring.push(a[Math.round(n / 2 + Math.sin(t) * 16) * n + Math.round(n / 2 + Math.cos(t) * 16)]); }
    expect(Math.max(...ring) - Math.min(...ring)).toBeGreaterThan(20);
  });
  it('a flame is a tongue: wider at the base than at the tip, empty at the top corners', () => {
    const n = 64, a = flameShape(n), row = (y: number) => { let w = 0; for (let x = 0; x < n; x++) if (a[y * n + x] > 40) w++; return w; };
    expect(row(n - 12)).toBeGreaterThan(row(10));
    expect(a[0]).toBe(0);
    expect(a[n - 1]).toBe(0);
  });
  it('is deterministic', () => { expect(lumpyPuff(32, 5)).toEqual(lumpyPuff(32, 5)); });
});
