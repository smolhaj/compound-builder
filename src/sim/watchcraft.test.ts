import { describe, expect, it } from 'vitest';
import { newGame } from './state';
import { CLASSIC } from './site';
import { buyAmmo, buyGun, armoryDay } from './armory';
import { ALARM, WEAR, fightAmmo, lineFactor, nightPenalty, nightSight, repairLine, repairProblem, trustFreeze, trustOf, watchcraftDay, watchcraftReadout, wearOf } from './watchcraft';
import { planRun } from './perimeter';
import type { Difficulty } from './difficulty';

const fresh = (difficulty: Difficulty = 'standard') => {
  const g = newGame(3, 105, 2027, { site: { ...CLASSIC, region: 'mountain_west' }, difficulty, mode: 'scenario', peace: 'short', kind: 'grid_down' });
  g.money = 80_000; return g;
};
const wallUp = (g: ReturnType<typeof fresh>) => { g.money = 200_000; planRun(g, 'woven_wire', [[0, 0], [20, 0], [20, 20], [0, 20], [0, 0]]); for (const r of g.perimeter) { r.done = r.hours; r.supplied = true; r.finishedAt = g.clock.t; } };

describe('watchcraft (Standard only)', () => {
  it('eyes slip with age; the penalty is nightly only and never off Standard', () => {
    const g = fresh(); const [a] = g.people;
    const young = { ...a, age: 25 }, old = { ...a, age: 70 };
    expect(nightSight(g, old)).toBeLessThan(nightSight(g, young));
    expect(nightPenalty(g, old, false)).toBe(0);
    expect(nightPenalty(g, old, true)).toBeGreaterThan(nightPenalty(g, young, true));
    expect(nightPenalty(g, old, true)).toBeLessThanOrEqual(2.5);
    expect(nightPenalty(fresh('cozy'), old, true)).toBe(0);
  });

  it('a fight uses the load-out, not the whole safe; other difficulties see everything', () => {
    const g = fresh(); buyGun(g, 'ruger_gp100'); g.clock.t = 20; armoryDay(g); buyAmmo(g, '357', 10);
    expect(g.armory.ammo['357']).toBe(500);
    expect(fightAmmo(g)['357']).toBe(30);
    const c = fresh('cozy'); buyGun(c, 'ruger_gp100'); c.clock.t = 20; armoryDay(c); buyAmmo(c, '357', 10);
    expect(fightAmmo(c)['357']).toBe(500);
  });

  it('walls wear after the hit and a repair costs money and the adults\' hours', () => {
    const g = fresh(); wallUp(g);
    expect(wearOf(g)).toBe(0);
    g.clock.t = g.disaster.hitAt - 5; watchcraftDay(g); expect(wearOf(g)).toBe(0);
    for (let d = 0; d < 300; d++) { g.clock.t = g.disaster.hitAt + d; watchcraftDay(g); }
    expect(wearOf(g)).toBeGreaterThan(0.4);
    expect(lineFactor(g)).toBeLessThan(0.85);
    const usd = g.money, fat = g.personState[0].fatigue ?? 0;
    expect(repairProblem(g)).toBeNull();
    expect(repairLine(g)).toBeNull();
    expect(wearOf(g)).toBe(WEAR.FLOOR);
    expect(g.money).toBeLessThan(usd);
    expect(g.personState[0].fatigue ?? 0).toBeGreaterThan(fat);
    expect(repairLine(g)).toMatch(/good order/);
  });

  it('false alarms cost trust and trust makes the house freeze longer; it comes back', () => {
    const g = fresh(); expect(trustOf(g)).toBe(ALARM.TRUST_START);
    g.armory.trust = 20;
    expect(trustFreeze(g)).toBeGreaterThan(trustFreeze(fresh()));
    for (let d = 0; d < 40; d++) { g.clock.t = g.disaster.hitAt + d; watchcraftDay(g); }
    expect(g.armory.trust!).toBeGreaterThan(20);
    expect(watchcraftReadout(g)).not.toBeNull();
  });

  it('Cozy and Hardcore: no reads, no writes', () => {
    for (const d of ['cozy', 'hardcore'] as const) {
      const g = fresh(d); wallUp(g);
      for (let k = 0; k < 400; k++) { g.clock.t = g.disaster.hitAt + k; expect(watchcraftDay(g)).toEqual([]); }
      expect(g.armory.wear).toBeUndefined(); expect(g.armory.trust).toBeUndefined();
      expect(lineFactor(g)).toBe(1); expect(trustFreeze(g)).toBe(1); expect(watchcraftReadout(g)).toBeNull();
    }
  });
});
