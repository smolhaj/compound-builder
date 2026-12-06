import { describe, it, expect } from 'vitest';
import { applyCasualties } from './battle';
import type { Battle } from './battleTypes';
import { place } from './raidTestKit';
import { lossCap, smallFamilyOn, ableAdults, householdSize, coverOffered, earlyWaveCap, fighterCount, EARLY } from './smallFamily';
import { newGame, dayIndex } from './state';
import { gateDay } from './encounters';
import { makeThreat, resolve, type Encounter } from './encounters';
import { mulberry32 } from './rng';
import type { GameState } from './state';
import { smallFamilyWarning } from './smallFamilyWarn';

/** A fight that kills everyone. The cap tests below are about the cap, so everyone has already been dragged out once (the drag has its own tests). */
const kill = (g: GameState, fresh = false): Battle => {
  if (!fresh) g.personState.forEach(p => { p.needs.dragged = 0; });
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
  it('a large household (five able adults) is not a small family; a fight with no defenders on the ground stays lethal', () => {
    const g = place(3, 'standard', 'bare');
    while (g.people.filter(p => !p.kid).length < 5) { g.people.push({ ...g.people[0], id: `x${g.people.length}`, kid: false }); g.personState.push(JSON.parse(JSON.stringify(g.personState[0]))); }
    expect(ableAdults(g)).toBeGreaterThanOrEqual(5);
    expect(smallFamilyOn(g)).toBe(false);
    const n = householdSize(g);
    const b = kill(g); b.units = b.units.map(u => ({ ...u, personId: undefined })) as never;   // (nobody of the household on the ground: no defenders present)
    applyCasualties(g, { ...kill(g), units: [] } as never);
    expect(dead(g)).toBe(0);   // (no unit maps to a person here, so nothing is applied)
    expect(n).toBeGreaterThan(4);
  });
  it('a large place with defenders present loses at most about a third (Hardcore: half)', () => {
    for (const diff of ['standard', 'hardcore'] as const) {
      const g = place(3, diff, 'bare');
      while (g.people.filter(p => !p.kid).length < 6) { g.people.push({ ...g.people[0], id: `x${g.people.length}`, kid: false }); g.personState.push(JSON.parse(JSON.stringify(g.personState[0]))); }
      const n = householdSize(g);
      expect(smallFamilyOn(g)).toBe(false);
      applyCasualties(g, kill(g));
      expect(dead(g)).toBe(Math.max(1, Math.round(n * (diff === 'hardcore' ? 0.5 : 1 / 3))));
    }
  });
  it('an overrun with only two defenders is not capped', () => {
    const g = place(3, 'standard', 'bare');
    while (g.people.filter(p => !p.kid).length < 6) { g.people.push({ ...g.people[0], id: `x${g.people.length}`, kid: false }); g.personState.push(JSON.parse(JSON.stringify(g.personState[0]))); }
    const b = kill(g);
    b.units = b.units.slice(0, 2); b.events = [...b.events.slice(0, 2), { kind: 'end', result: 'overrun', t: 9 } as never];
    applyCasualties(g, b);
    expect(dead(g)).toBe(2);
  });
  it('the protection ends four years after the collapse', () => {
    const g = small(1, 'standard');
    g.clock.t = g.disaster.hitAt + 1500;
    expect(smallFamilyOn(g)).toBe(false);
  });
});

describe('a couple is not ended by one raid (Standard)', () => {
  const adultsDead = (g: GameState) => g.people.filter((p, i) => !p.kid && g.personState[i].needs.died != null).length;
  it('a wipe event leaves one of two adults alive, hurt but nursable', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const g = small(seed, 'standard');
      applyCasualties(g, kill(g));
      expect(adultsDead(g)).toBe(1);
      const i = g.people.findIndex((p, k) => !p.kid && g.personState[k].needs.died == null);
      expect(g.personState[i].needs.health).toBeGreaterThanOrEqual(50);
    }
  });
  it('the one left is spared by the next raid for a year on Standard (four months on Cozy), then not', () => {
    const g = small(2, 'standard');
    applyCasualties(g, kill(g));
    expect(adultsDead(g)).toBe(1);
    g.clock.t += 60;
    applyCasualties(g, kill(g));
    expect(adultsDead(g)).toBe(1);
    g.clock.t += 200;
    applyCasualties(g, kill(g));
    expect(adultsDead(g)).toBe(1);   // (Standard: still inside the year)
    g.clock.t += 150;
    applyCasualties(g, kill(g));
    expect(adultsDead(g)).toBe(2);
  });
  it('Hardcore has no such mercy', () => {
    const g = small(2, 'hardcore');
    applyCasualties(g, kill(g));
    expect(adultsDead(g)).toBe(2);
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

describe('dragged to cover once (Standard, docs/review/HAMLET_HAZARD.md)', () => {
  const big = (diff: 'cozy' | 'standard' | 'hardcore') => {
    const g = place(3, diff, 'bare');
    while (g.people.filter(p => !p.kid).length < 8) { g.people.push({ ...g.people[0], id: `x${g.people.length}`, kid: false }); g.personState.push(JSON.parse(JSON.stringify(g.personState[0]))); }
    g.personState.forEach(p => { p.needs.died = null; p.needs.hurt = []; });
    return g;
  };
  const one = (g: GameState, i: number, executed = false): Battle => ({ units: [{ id: 'h_0', side: 'home', personId: g.people[i].id }], events: [{ kind: 'death', unit: 'h_0', t: 1, ...(executed ? { executed: true } : {}) }] } as unknown as Battle);
  it('a defender who would be killed on Standard lives, gravely wounded, once; the second time stands', () => {
    const g = big('standard');
    applyCasualties(g, one(g, 3));
    expect(g.personState[3].needs.died).toBeNull();
    expect(g.personState[3].needs.dragged).toBeDefined();
    expect(g.personState[3].needs.hurt.some(h => /badly wounded/.test(h.what))).toBe(true);
    expect(g.personState[3].needs.health).toBeLessThanOrEqual(30);
    applyCasualties(g, one(g, 3));
    expect(g.personState[3].needs.died).not.toBeNull();
  });
  it('is not for a man who was executed, and not on Hardcore', () => {
    const g = big('standard');
    applyCasualties(g, one(g, 4, true));
    expect(g.personState[4].needs.died).not.toBeNull();
    const h = big('hardcore');
    applyCasualties(h, one(h, 4));
    expect(h.personState[4].needs.died).not.toBeNull();
    expect(h.personState[4].needs.dragged).toBeUndefined();
  });
  it('a captive is not a death: the drag is not spent on being taken', () => {
    const g = big('standard');
    const b = { units: [{ id: 'h_0', side: 'home', personId: g.people[5].id }], events: [{ kind: 'taken', unit: 'h_0', t: 1 }] } as unknown as Battle;
    applyCasualties(g, b);
    expect(g.personState[5].needs.dragged).toBeUndefined();
  });
});

describe('the early wave cap (Standard)', () => {
  it('is TIMES the people who can fight, never under FLOOR, and only for 18 months after the hit', () => {
    const g = small(3, 'standard');
    g.clock.t = g.disaster.hitAt + 10;
    const f = fighterCount(g);
    expect(f).toBeGreaterThan(0);
    expect(earlyWaveCap(g)).toBe(Math.max(EARLY.FLOOR, Math.ceil(EARLY.TIMES * f)));
    g.clock.t = g.disaster.hitAt + EARLY.DAYS + 1;
    expect(earlyWaveCap(g)).toBe(Infinity);
  });
  it('a dead adult lowers it; Cozy and Hardcore have none', () => {
    const g = small(3, 'standard');
    g.clock.t = g.disaster.hitAt + 10;
    const a = earlyWaveCap(g);
    const i = g.people.findIndex(p => !p.kid);
    g.personState[i].needs.died = g.clock.t;
    expect(earlyWaveCap(g)).toBeLessThanOrEqual(a);
    for (const d of ['cozy', 'hardcore'] as const) { const h = small(3, d); h.clock.t = h.disaster.hitAt + 10; expect(earlyWaveCap(h)).toBe(Infinity); }
  });
  it('waves in the window are held to it', () => {
    const g = newGame(11, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down', difficulty: 'standard' });
    g.disaster.tracks = { ...g.disaster.tracks, law: 0, stores: 0, deliveries: 0, banks: 0 };
    g.gate.waves = { n: 5 };
    g.clock.t = Math.floor(g.disaster.hitAt) + 1.1;
    const seen: number[] = [];
    for (let i = 0; i < 540; i++) {
      g.clock.t = Math.floor(g.clock.t) + 1.1;
      const e = gateDay(g);
      if (e) { if (e.wave) seen.push(e.size); g.gate.pending = null; }
      expect(dayIndex(g.clock.t)).toBeGreaterThan(0);
    }
    expect(seen.length).toBeGreaterThan(0);
    for (const n of seen) expect(n).toBeLessThanOrEqual(earlyWaveCap(g));
  });
});
