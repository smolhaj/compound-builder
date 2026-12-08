import { describe, expect, it } from 'vitest';
import { newGame } from './state';
import { CLASSIC } from './site';
import { armoryDay, buyAmmo, buyGun, firepower, GUN, practice } from './armory';
import { armsDay, armsReadout, armsWear, cullAmmo, DAMP, foul, fouling, standardArms, tolerance } from './armsKeeping';
import { drillHour, setDrills } from './courses';
import type { Difficulty } from './difficulty';

const fresh = (difficulty: Difficulty = 'standard') => {
  const g = newGame(3, 105, 2027, { site: { ...CLASSIC, region: 'mountain_west' }, difficulty });
  g.money = 50_000; return g;
};
const arm = (g: ReturnType<typeof fresh>, model = 'colt_6920') => { buyGun(g, model); g.clock.t = 20; armoryDay(g); return g.armory.guns[0]; };

describe('fouling, cleaning and damp ammunition (Standard only)', () => {
  it('designs differ: a revolver forgives dirt, an AR does not', () => {
    expect(tolerance(GUN.ruger_gp100)).toBeLessThan(tolerance(GUN.glock_19));
    expect(tolerance(GUN.glock_19)).toBeLessThan(tolerance(GUN.colt_6920));
    expect(tolerance(GUN.ruger_1022)).toBeGreaterThan(1);
  });

  it('a clean gun loses nothing; a fouled one loses reliability, capped', () => {
    const g = fresh(); const gun = arm(g);
    expect(fouling(gun)).toBe(0);
    foul(g, gun, 100); expect(fouling(gun)).toBe(0);
    foul(g, gun, 400); expect(fouling(gun)).toBeCloseTo(0.5 * 1.3 > 0.5 ? 0.5 : 0.5 * 1.3, 5);
    foul(g, gun, 10_000); expect(fouling(gun)).toBe(0.5);
    expect(armsWear(g, gun)).toBeCloseTo(gun.condition * 0.5, 5);
  });

  it('fouling makes the gate weaker (firepower) and cleaning gives it back', () => {
    const g = fresh(); const gun = arm(g); buyAmmo(g, '556', 10); g.stock.gun_cleaning = 1;
    const clean = firepower(g);
    foul(g, gun, 600);
    const dirty = firepower(g);
    expect(dirty).toBeLessThan(clean);
    armsDay(g);
    expect(gun.dirty!).toBeLessThan(600);
    expect(firepower(g)).toBeGreaterThan(dirty);
    expect(g.stock.gun_cleaning).toBeLessThan(1);
  });

  it('a better shot cleans better, and with no kit nothing is cleaned', () => {
    const lo = fresh(), hi = fresh();
    for (const [g, sk] of [[lo, 0], [hi, 9]] as const) { const gun = arm(g); g.stock.gun_cleaning = 1; for (const p of g.people) g.armory.skill[p.id] = sk; foul(g, gun, 400); armsDay(g); }
    expect(hi.armory.guns[0].dirty!).toBeLessThan(lo.armory.guns[0].dirty!);
    const none = fresh(); const gun = arm(none); none.stock.gun_cleaning = 0; foul(none, gun, 400);
    armsDay(none); expect(gun.dirty).toBe(400);
  });

  it('range practice and a live drill foul the gun; a drill hour gives a fifth to cleaning', () => {
    const g = fresh(); const gun = arm(g, 'ruger_1022'); buyAmmo(g, '22lr', 4);
    practice(g, g.people[0].id);
    expect(gun.dirty).toBe(100);
    const std = fresh(), coz = fresh('cozy');
    for (const x of [std, coz]) { arm(x, 'ruger_1022'); buyAmmo(x, '22lr', 4); setDrills(x, 1, true); drillHour(x, x.people[0], 1); }
    expect(std.armory.guns[0].fired).toBeLessThan(coz.armory.guns[0].fired);
  });

  it('ammunition off the safe goes bad, in the safe far slower; cull throws out the bad share', () => {
    const shelf = fresh(), safe = fresh();
    for (const g of [shelf, safe]) { arm(g); buyAmmo(g, '556', 10); }
    safe.stock.gun_safe = 1;
    const day = (g: ReturnType<typeof fresh>) => { g.clock.t = 30 * 12 + DAMP.DAY_OF_MONTH + 0.3; return armsDay(g); };
    for (let m = 0; m < 18; m++) { for (const g of [shelf, safe]) { g.clock.t = 30 * m + DAMP.DAY_OF_MONTH + 0.3; armsDay(g); } }
    void day;
    expect(shelf.armory.damp!['556']!).toBeGreaterThan(0.2);
    expect(safe.armory.damp!['556']!).toBeLessThan(0.05);
    const gun = shelf.armory.guns[0], before = armsWear(shelf, gun);
    expect(before).toBeLessThan(gun.condition);
    const have = shelf.armory.ammo['556']!;
    expect(cullAmmo(shelf, '556')).toBeNull();
    expect(shelf.armory.ammo['556']!).toBeLessThan(have);
    expect(armsWear(shelf, gun)).toBeCloseTo(gun.condition, 5);
    expect(cullAmmo(shelf, '556')).toMatch(/nothing/);
  });

  it('Cozy and Hardcore never read it and never write a field', () => {
    for (const d of ['cozy', 'hardcore'] as const) {
      const g = fresh(d); const gun = arm(g); buyAmmo(g, '556', 10); expect(standardArms(g)).toBe(false);
      foul(g, gun, 900); practice(g, g.people[0].id);
      for (let m = 0; m < 6; m++) { g.clock.t = 30 * m + DAMP.DAY_OF_MONTH; expect(armsDay(g)).toEqual([]); }
      expect(gun.dirty).toBeUndefined(); expect(g.armory.damp).toBeUndefined();
      expect(armsWear(g, gun)).toBe(gun.condition); expect(armsReadout(g)).toBeNull();
    }
  });
});
