import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { nightRoofRgb } from './materials';

const hue = (c: readonly [number, number, number]): number => { const h = { h: 0, s: 0, l: 0 }; new THREE.Color(c[0], c[1], c[2]).getHSL(h); return h.h * 360; };

describe('night roof albedo', () => {
  const rust: [number, number, number] = [0.32, 0.075, 0.05];     // the metal roof's rust-red sheet in linear RGB, about
  it('is the day color by day', () => { expect(nightRoofRgb(rust, 0)).toEqual(rust); });
  it('keeps a rust-red sheet red at full night (it went to a flat orange-brown: hue rotated toward yellow)', () => {
    const night = nightRoofRgb(rust, 1);
    expect(Math.abs(hue(night) - hue(rust))).toBeLessThan(14);
    expect(night[0]).toBeGreaterThan(night[1] * 3);       // still clearly red over green
  });
  it('is darker than by day (no brighter in any channel) and still drops blue so the moon does not print it purple', () => {
    const night = nightRoofRgb(rust, 1);
    for (let i = 0; i < 3; i++) expect(night[i]).toBeLessThanOrEqual(rust[i]);
    expect(night[2] / rust[2]).toBeLessThan(night[0] / rust[0]);
  });
  it('keeps a gray roof gray at night (it went olive yellow: blue cut to a fifth, green up a tenth)', () => {
    const grey: [number, number, number] = [0.14, 0.15, 0.16], night = nightRoofRgb(grey, 1);
    expect(night[2] / night[0]).toBeGreaterThan(0.8);
    expect(night[1]).toBeLessThanOrEqual(grey[1]);
  });
  it('clamps the weight', () => { expect(nightRoofRgb(rust, 3)).toEqual(nightRoofRgb(rust, 1)); expect(nightRoofRgb(rust, -1)).toEqual(rust); });
});
