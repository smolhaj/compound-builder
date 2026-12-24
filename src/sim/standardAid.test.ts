import { describe, expect, it } from 'vitest';
import { newGame } from './state';
import { liveDay } from './needs';
import { AID, aidOn, standardPullThrough } from './standardAid';
import { SMALL } from './smallFamily';

const idle = (difficulty: 'cozy' | 'standard' | 'hardcore') => {
  const g = newGame(3, 105, 2027, { difficulty, mode: 'scenario' });
  g.disaster.tracks = { ...g.disaster.tracks, stores: 0, banks: 0 };
  g.stock = { ...g.stock, fresh: 0, frozen: 0, canned: 0, staples: 0 };
  return g;
};

describe('Standard neighbor pull-through', () => {
  it('applies on Standard only', () => {
    expect(aidOn(idle('standard'))).toBe(true);
    expect(aidOn(idle('cozy'))).toBe(false);
    expect(aidOn(idle('hardcore'))).toBe(false);
  });
  it('Cozy and Hardcore: the call changes nothing', () => {
    for (const d of ['cozy', 'hardcore'] as const) {
      const g = idle(d), n = g.personState[0].needs;
      n.health = 0; n.hunger = 90000;
      const before = JSON.stringify([n, g.stock]);
      expect(standardPullThrough(g, g.people[0], n, 'test')).toBe(false);
      expect(JSON.stringify([n, g.stock])).toBe(before);
    }
  });
  it('Standard: brings a person back once, with a sack of staples, and never twice', () => {
    const g = idle('standard'), n = g.personState[0].needs;
    const had = { ...g.stock };
    g.clock.t = 40.5; n.health = 0; n.hunger = 90000; n.starved = 90; n.dry = 12; n.chill = 60; n.hurt = [{ what: 'infected wound', sev: 90 }];
    expect(standardPullThrough(g, g.people[0], n, 'hunger')).toBe(true);
    expect(n.rescued).toBe(40);
    expect(n.health).toBe(AID.HEALTH); expect(n.hunger).toBe(AID.HUNGER); expect(n.starved).toBe(0);
    expect(n.dry).toBe(AID.DRY); expect(n.chill).toBe(AID.CHILL); expect(n.hurt[0].sev).toBe(AID.SEV);
    expect(g.stock.staples).toBe(AID.STAPLES);
    for (const k of ['antibiotics', 'meds', 'ors'] as const) expect((g.stock[k] ?? 0) - (had[k] ?? 0)).toBeCloseTo(AID.MEDICINE[k], 9);   // the medicine to finish the job
    expect(g.log.some(l => /neighbor came by/.test(l.text))).toBe(true);
    n.health = 0;
    expect(standardPullThrough(g, g.people[0], n, 'hunger')).toBe(false);
  });
  it('an idle Standard family with no food loses its first person later than without the aid, and still dies of it', () => {
    const g = idle('standard');
    let first = -1, firstRescue = -1;
    for (let d = 0; d < 320; d++) {
      g.clock.t = d + 0.5; liveDay(g, 0.5);
      if (firstRescue < 0 && g.personState.some(p => p.needs.rescued != null)) firstRescue = d;
      if (first < 0 && g.personState.some(p => p.needs.died != null)) first = d;
    }
    expect(firstRescue).toBeGreaterThan(0);
    expect(first).toBeGreaterThan(firstRescue);   // the aid came first
    expect(g.personState.filter(p => p.needs.died != null).length).toBeGreaterThan(0);   // and an empty pantry still kills
  }, 60000);
  it('Standard waits a year after a raid took an adult before the last adult of a small family can fall (Cozy and Hardcore keep 120 days)', () => {
    expect(SMALL.RECOVER_DAYS_STANDARD).toBe(365);
    expect(SMALL.RECOVER_DAYS).toBe(120);
  });
});
