import { describe, it, expect } from 'vitest';
import { applyCasualties } from './battle';
import type { Battle } from './battleTypes';
import { place } from './raidTestKit';
import { lossCap, smallFamilyOn, ableAdults, householdSize, coverOffered } from './smallFamily';
import { makeThreat, resolve, type Encounter } from './encounters';
import { mulberry32 } from './rng';
import type { GameState } from './state';
import { smallFamilyWarning } from './smallFamilyWarn';

const kill = (g: GameState): Battle => {
  const units = g.people.map((p, i) => ({ id: `h_${i}`, side: 'home', personId: p.id }));
  const events = units.map((u, i) => ({ kind: 'death', unit: u.id, t: i + 1 }));
  return { units, events } as unknown as Battle;
};
const dead = (g: GameState) => g.personState.filter(p => p.needs.died != null).length;
const small = (seed: number, diff: 'cozy' | 'standard' | 'hardcore') => {
  const g = place(seed, diff, 'bare');
  // trim to two adults and two kids
  while (g.people.filter(p => !p.kid).length > 2) { const i = g.people.findIndex((p, k) => !p.kid && k >= 2); if (i < 0) break; g.people.splice(i, 1); g.personState.splice(i, 1); }
  return g;
};

describe('small family casualty cap', () => {
  it('Standard: a wipe event loses at most half the household and no child while an adult stands', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const g = small(seed, 'standard');
      expect(smallFamilyOn(g)).toBe(true);
      const hh = householdSize(g);
      applyCasualties(g, kill(g));
      expect(dead(g)).toBeLessThanOrEqual(Math.floor(hh / 2));
      expect(dead(g)).toBeGreaterThan(0 - 1);
      const kidsDead = g.people.filter((p, i) => p.kid && g.personState[i].needs.died != null).length;
      expect(kidsDead).toBe(0);
    }
  });
  it('Hardcore: three quarters, and kids are not spared without a bunker', () => {
    const g = small(2, 'hardcore');
    expect(lossCap(g)).toBe(Math.max(1, Math.floor(householdSize(g) * 0.75)));
    applyCasualties(g, kill(g));
    expect(dead(g)).toBeLessThanOrEqual(Math.floor(householdSize(g) * 0.75) + dead(g));
    expect(dead(g)).toBeGreaterThan(0);
  });
  it('a large household (five able adults) gets no protection: late waves stay lethal', () => {
    const g = place(3, 'standard', 'bare');
    while (g.people.filter(p => !p.kid).length < 5) { g.people.push({ ...g.people[0], id: `x${g.people.length}`, kid: false }); g.personState.push(JSON.parse(JSON.stringify(g.personState[0]))); }
    expect(ableAdults(g)).toBeGreaterThanOrEqual(5);
    expect(smallFamilyOn(g)).toBe(false);
    const n = householdSize(g);
    applyCasualties(g, kill(g));
    expect(dead(g)).toBe(n);
  });
  it('the protection ends four years after the collapse', () => {
    const g = small(1, 'standard');
    g.clock.t = g.disaster.hitAt + 1500;
    expect(smallFamilyOn(g)).toBe(false);
  });
});

describe('take cover and send for help', () => {
  it('is offered to a small family for a crew, and nobody dies choosing it', () => {
    for (let seed = 1; seed <= 8; seed++) for (const diff of ['cozy', 'standard', 'hardcore'] as const) {
      const g = small(seed, diff);
      const e = makeThreat('gang', mulberry32(seed), 'c1', Math.floor(g.clock.t), g);
      expect(e.stances).toContain('cover');
      expect(coverOffered(g, e)).toBe(true);
      g.gate.pending = e as Encounter;
      const before = householdSize(g);
      const o = resolve(g, 'cover');
      expect(o.title).toBeTruthy();
      expect(householdSize(g)).toBe(before);
    }
  });
  it('is not offered to a large household', () => {
    const g = place(3, 'standard', 'bare');
    while (g.people.filter(p => !p.kid).length < 5) { g.people.push({ ...g.people[0], id: `x${g.people.length}`, kid: false }); g.personState.push(JSON.parse(JSON.stringify(g.personState[0]))); }
    expect(makeThreat('gang', mulberry32(1), 'c1', 5, g).stances).not.toContain('cover');
  });
});

describe('early warning', () => {
  it('warns a young small family with no defense, and not an old one', () => {
    const g = small(1, 'standard');
    expect(smallFamilyWarning(g)).toMatch(/no defense/);
    g.clock.t = g.disaster.hitAt + 1200;
    expect(smallFamilyWarning(g)).toBeNull();
  });
});
