import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { newGame } from '../../sim/state';
import { adoptCat } from '../../sim/catCare';
import { CatRenderer } from './CatRenderer';
import { catGoal, type CatCtx } from './catGoals';
import { wildModelOf } from '../wildlife/wildModels';

const ctx: CatCtx = { home: { x: 30, z: 30, rot: 0, w: 4, d: 3 }, camp: { x: 25, z: 25 }, gate: { x: 67, z: 30 }, yard: { x: 50, z: 30 }, atGate: false, person: () => null, barn: { x: 40, z: 38, rot: 0, w: 5, d: 4 } };

describe('cats on the ground', () => {
  it('a cat stands on the ground and is the size of a house cat beside a 0.28 person (shoulder about 0.04)', () => {
    const g = newGame(1); adoptCat(g, { home: 'house', ageYears: 3 });
    const ground = (x: number, z: number) => 2 + 0.1 * x - 0.05 * z;
    const r = new CatRenderer(new THREE.Scene());
    r.update(0.016, g, 12, 0.5, ctx, ground, 1);
    const p = r.positions()[0], dr = r.drawn()[0];
    expect(dr.y).toBeCloseTo(ground(p.x, p.z), 6);
    const shoulder = wildModelOf('cat').withers * dr.scale;
    expect(shoulder).toBeGreaterThan(0.03);
    expect(shoulder).toBeLessThan(0.06);
    expect(r.drawCalls()).toBeLessThanOrEqual(2);
    r.dispose();
  });
  it('a barn cat sleeps in the barn at night and sits outside it in the morning', () => {
    const g = newGame(1); const c = adoptCat(g, { home: 'barn' })!;
    const inside = (p: { x: number; z: number }) => Math.abs(p.x - 40) < 2.5 && Math.abs(p.z - 38) < 2;
    expect(inside(catGoal(c, 2, 400, ctx, 0.3))).toBe(true);
    const m = catGoal(c, 7, 400, ctx, 0.3);
    expect(inside(m)).toBe(false);
    expect(m.stance).toBe('sit');
  });
});
