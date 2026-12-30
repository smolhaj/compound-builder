import { describe, expect, it } from 'vitest';
import { bearingDir, fireFrontLevel, fireFrontPlan, smokeBank, smokePlan } from './FireFront';

describe('FireFront', () => {
  it('lies in the sky glow direction (0 = south, pi = north)', () => {
    const [dx, dz] = bearingDir(Math.PI);
    expect(Math.abs(dx)).toBeLessThan(1e-9); expect(dz).toBeCloseTo(-1);
    const pts = fireFrontPlan(7, Math.PI, 10, 20);
    expect(pts.length).toBeGreaterThan(40);
    const mean = pts.reduce((a, p) => a + p.z, 0) / pts.length;
    expect(mean).toBeLessThan(20 - 40);
    expect(fireFrontPlan(7, Math.PI, 10, 20)).toEqual(pts);
  });
  it('builds through the warning, is full on the hit, then fades', () => {
    expect(fireFrontLevel(-30)).toBe(0);
    expect(fireFrontLevel(-10)).toBeGreaterThan(0.3);
    expect(fireFrontLevel(-1)).toBeGreaterThan(fireFrontLevel(-10));
    expect(fireFrontLevel(0.1)).toBe(1);
    expect(fireFrontLevel(10)).toBeLessThan(1);
    expect(fireFrontLevel(40)).toBe(0);
  });
  it('the smoke column rises from the front, leans downwind and is deterministic', () => {
    const a = smokePlan(7, Math.PI, 10, 20), b = smokePlan(7, Math.PI, 10, 20);
    expect(a).toEqual(b); expect(a.length).toBe(9 * 34);
    const top = a.filter(p => p.shade === 1), foot = a.filter(p => p.shade === 0);
    expect(top.reduce((s, p) => s + p.rise, 0) / top.length).toBeGreaterThan(foot.reduce((s, p) => s + p.rise, 0) / foot.length + 5);
    expect(top.reduce((s, p) => s + p.z, 0) / top.length).toBeLessThan(foot.reduce((s, p) => s + p.z, 0) / foot.length);   // north front: downwind is further north (-z)
  });
  it('a low bank of smoke joins the feet of the columns: no gap along the line wider than the puffs', () => {
    const b = smokeBank(7, 1, 10, 20); expect(b).toEqual(smokeBank(7, 1, 10, 20));
    for (let i = 1; i < b.length; i++) expect(Math.hypot(b[i].x - b[i - 1].x, b[i].z - b[i - 1].z)).toBeLessThan(b[i].size + b[i - 1].size);
    expect(Math.max(...b.map(p => p.rise))).toBeLessThan(6); expect(Math.max(...b.map(p => p.shade))).toBeLessThan(0.3);
  });
});

import { emberAt, emberPlan } from './FireFront';
describe('wildfire embers', () => {
  it('are deterministic and lie along the front bearing', () => {
    const a = emberPlan(7, Math.PI, 0, 0), b = emberPlan(7, Math.PI, 0, 0);
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(100);
    expect(a.every(e => e.z < 0)).toBe(true);   // north = -z
  });
  it('climb, blow toward the camp and burn out at both ends of their life', () => {
    const [e] = emberPlan(3, 0, 0, 0, 44, 1);
    const early = emberAt(e, 0, [0, -1]);
    expect(early.y).toBeGreaterThan(0.5);
    for (let t = 0; t < 60; t += 0.7) { const p = emberAt(e, t, [0, -1]); expect(p.glow).toBeGreaterThanOrEqual(-1e-9); expect(p.glow).toBeLessThanOrEqual(1); }
  });
});

import * as THREE from 'three';
import { FireFront, FLAME_RAMP, EMBER_LAST, FRONT_CROSS, firePose, frontPassed } from './FireFront';
import { FIRE_UNIFORMS, fireLine, firePoint, fireS } from '../../engine/world/season/fireMask';
describe('wildfire flames keep their color (polish 152)', () => {
  it('cover what is behind them instead of adding to it, no color in the ramp is near white, and every flame stands on the ground', () => {
    const f = new FireFront(), flame = f.group.children.find(o => o instanceof THREE.Mesh && (o.material as THREE.ShaderMaterial).uniforms?.uFlame) as THREE.Mesh;
    expect((flame.material as THREE.ShaderMaterial).blending).toBe(THREE.NormalBlending);
    for (const [r, g, b] of Object.values(FLAME_RAMP)) { expect(r).toBeLessThanOrEqual(1); expect(b).toBeLessThan(0.25 * r); expect(g).toBeLessThan(0.7 * r); }
    const hill = (x: number, z: number) => 2 + 0.06 * x + Math.sin(z * 0.1);
    f.update(7, Math.PI, 10, 20, { d: 44, level: 1, over: 0 }, 3, hill);
    const geo = flame.geometry as THREE.InstancedBufferGeometry, foot = geo.getAttribute('iFoot'), card = geo.getAttribute('iCard');
    expect(geo.instanceCount).toBe(foot.count); expect(foot.count).toBeLessThan(420);
    for (let i = 0; i < foot.count; i++) { expect(foot.getY(i)).toBeCloseTo(hill(foot.getX(i), foot.getZ(i)), 4); expect(card.getY(i)).toBeGreaterThan(0); }
    f.dispose(); expect(FIRE_UNIFORMS.uFireA.value.w).toBe(0);
  });
});
describe('the line on the ground', () => {
  const hill = (x: number, z: number): number => 3 * Math.sin(x * 0.05) + 2 * Math.cos(z * 0.07);
  it('the flames stand on the edge between black and living ground, on a slope too: the camp is ahead of it, the hills behind', () => {
    const [dx, dz] = bearingDir(Math.PI), l = fireLine(7, dx, dz, 10, 20, 44, hill(10, 20));
    for (let du = -50; du <= 50; du += 5) { const p = firePoint(l, du, 0, hill); expect(Math.abs(fireS(l, p.x, p.y, p.z))).toBeLessThan(0.2); }
    expect(fireS(l, 10, hill(10, 20), 20)).toBeLessThan(-20); expect(fireS(l, 10, 0, -80)).toBeGreaterThan(20);
  });
  it('is narrow and unbroken: along the middle no gap is wider than the flames, and nearly every flame is within a stride or two of the edge', () => {
    const pts = fireFrontPlan(7, Math.PI, 10, 20), run = pts.filter(p => !p.tongue && Math.abs(p.off) < 0.6).sort((a, b) => a.du - b.du);
    for (let i = 1; i < run.length; i++) expect(run[i].du - run[i - 1].du).toBeLessThan((run[i].w + run[i - 1].w) * 0.75);
    expect(pts.filter(p => p.off > -1 && p.off < 1.2).length / pts.length).toBeGreaterThan(0.85);
    const h = run.map(p => p.h); expect(Math.max(...h) / Math.min(...h)).toBeGreaterThan(3);   // (uneven: it stands tall in the brush and creeps in the grass)
  });
});
describe('the front day by day', () => {
  it('comes nearer through the warning, stands off until it has passed, crosses, and the last ember is out three days after', () => {
    expect(firePose(-6, 6, null).d).toBeGreaterThan(firePose(-1, 6, null).d); expect(firePose(5, 6, null)).toMatchObject({ level: 1, over: 0 });
    for (const pass of [0, 1, 3, 6]) {
      expect(firePose(pass + FRONT_CROSS, 6, pass).over).toBeCloseTo(1, 9); expect(firePose(pass + FRONT_CROSS, 6, pass).d).toBeLessThan(-40);
      let last = 2, d = 99;
      for (let t = pass; t < pass + 9; t += 0.1) { const p = firePose(t, 6, pass); expect(p.level).toBeLessThanOrEqual(last); expect(p.d).toBeLessThanOrEqual(d + 1e-9); last = p.level; d = p.d; }
      expect(firePose(pass + EMBER_LAST, 6, pass).level).toBe(0); expect(firePose(pass + 7, 6, pass).level).toBe(0);   // (ring166: flames still stood on the hills a week after)
    }
  });
  it('knows when it passed from the save, or from having watched', () => {
    const g = (done: string[], t: number, fx?: unknown) => ({ disaster: { kind: 'wildfire', hitAt: 20, warnAt: 14, done, fx }, clock: { t }, seed: 7 }) as never;
    expect(frontPassed(g([], 25))).toBeNull(); expect(frontPassed(g(['fire_front'], 25, { aftermath: { day0: 22, src: 'wildfire' } }))).toBe(2);
    expect(frontPassed(g(['fire_front'], 25))).toBe(0);
    const f = new FireFront();
    expect(f.pose(g([], 23.9)).over).toBe(0); expect(f.pose(g(['fire_front'], 24)).over).toBeGreaterThan(0); expect(f.pose(g(['fire_front'], 26)).level).toBeGreaterThan(0.2); expect(f.pose(g(['fire_front'], 27)).level).toBe(0);
    expect(new FireFront().pose(g(['fire_front'], 27)).level).toBe(0);   // (opened later: nothing burns)
    f.dispose();
  });
});
