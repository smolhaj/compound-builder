import { describe, expect, it } from 'vitest';
import { LOOK } from './LivestockRenderer';
import { animalGoal, drawnHerd, restSlots, sleepOut, type HerdCtx, type Home } from './livestockPlan';

const YARD: Home = { id: 'y', kind: 'barnyard', x: 0, z: 0, rot: 0, w: 2, d: 1.5, depth: 0 };
const ctx = (over: Partial<HerdCtx> = {}): HerdCtx => ({ hour: 23, raided: false, storm: false, house: [6, 6], clock: 4.96, young: true, pasture: null, ...over });
const night = (stock: Record<string, number>, c = ctx(), home = YARD) => {
  const herd = drawnHerd(stock, 0, c.young), goals = herd.map(a => animalGoal(a, [home], c));
  sleepOut(herd, goals, [home], c, k => LOOK[k].len);
  return { herd, goals };
};
const FULL = { cow: 11, steer: 8, goat: 14, pig: 10 };

describe('a barnyard at night', () => {
  it('holds what the shed holds; the rest lie out, apart, off the yard, the small ones under the roof first', () => {
    const { herd, goals } = night(FULL), out = goals.map((g, i) => ({ g, a: herd[i] })).filter(q => q.g.out);
    expect(goals.filter(g => g.inside).length).toBeGreaterThan(5);
    // the ones under the roof have their places apart: no two bodies on one spot
    restSlots(herd, goals, [YARD], k => LOOK[k].len);
    const inn = goals.map((g, i) => ({ g, a: herd[i] })).filter(q => q.g.inside);
    for (let i = 0; i < inn.length; i++) for (let j = i + 1; j < inn.length; j++) expect(Math.hypot(inn[i].g.x - inn[j].g.x, inn[i].g.z - inn[j].g.z), `${inn[i].a.id} ${inn[j].a.id}`).toBeGreaterThan(0.09);
    expect(out.length).toBeGreaterThan(12);
    expect(herd.filter((a, i) => a.kind === 'cow' && !goals[i].out).length).toBe(0);
    const adults = out.filter(q => !/y\d+$/.test(q.a.id));
    for (const q of adults) expect(q.g.z, q.a.id).toBeGreaterThan(YARD.d / 2);
    for (let i = 0; i < adults.length; i++) for (let j = i + 1; j < adults.length; j++) expect(Math.hypot(adults[i].g.x - adults[j].g.x, adults[i].g.z - adults[j].g.z)).toBeGreaterThan(0.38);
  });
  it('a few head all fit, and a barn, the alarm and a storm change nothing', () => {
    expect(night({ goat: 2, pig: 2 }).goals.every(g => g.inside)).toBe(true);
    expect(night(FULL, ctx({ raided: true })).goals.every(g => g.inside)).toBe(true);
    expect(night(FULL, ctx({ storm: true })).goals.every(g => g.inside)).toBe(true);
    expect(night(FULL, ctx(), { ...YARD, kind: 'barn' }).goals.every(g => g.inside)).toBe(true);
  });
  it('with a pasture they lie inside its fence, at the near edge', () => {
    const P = { ring: [[3, -4], [11, -4], [11, 4], [3, 4], [3, -4]] as Array<[number, number]>, x0: 3, z0: -4, x1: 11, z1: 4, cx: 7, cz: 0, id: 'p' };
    const { goals } = night(FULL, ctx({ pasture: P })), out = goals.filter(g => g.out);
    expect(out.length).toBeGreaterThan(12);
    for (const g of out) { expect(g.x).toBeGreaterThan(3); expect(g.x).toBeLessThan(7.5); expect(Math.abs(g.z)).toBeLessThan(4); }
  });
});
