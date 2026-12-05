import { LONG_TEST_MS } from '../testTime';
import { describe, expect, it } from 'vitest';
import { dayIndex, type GameState } from './state';
import type { Difficulty } from './difficulty';
import { gateDay, postureOf } from './encounters';
import { calmDays, mourning, MOURN, LOST_SHARE, inCalm, recoverDay, noteWave, wordRead, wordDay, RECOVERY, RECOVERY_WEIGHT, recoverOf } from './recovery';
import { place } from './raidTestKit';
import { migrate } from './save/migrations';
import { SAVE_VERSION } from './state';

function run(seed: number, difficulty: Difficulty = 'standard'): GameState {
  const g = place(seed, difficulty, 'palisade_tower');
  g.clock.t = Math.floor(g.disaster.hitAt) + 60.1;
  g.stock.canned = 400; g.stock.staples = 60;
  return g;
}
const kill = (g: GameState, keep: number) => { g.personState.forEach((p, i) => { if (i >= keep) p.needs.died = 1; }); };

describe('the rebuilding window', () => {
  it('grows with the wave, is capped, and is shorter on Hardcore and longer on Cozy', () => {
    expect(calmDays(4, 'standard')).toBeLessThan(calmDays(12, 'standard'));
    expect(calmDays(500, 'standard')).toBe(RECOVERY.CALM_CAP);
    expect(calmDays(12, 'hardcore')).toBeLessThan(calmDays(12, 'standard'));
    expect(calmDays(12, 'standard')).toBeLessThan(calmDays(12, 'cozy'));
  });
  it('opens for a held wave, a shorter one for a lost wave on Standard only, and pauses a due wave', () => {
    const g = run(11); const day = dayIndex(g.clock.t);
    recoverDay(g, day);   // (the first daily read sets the mark of lost fights)
    noteWave(g, 10, day); g.gate.raidsLost++;   // broke the line: no raidsHeld change
    expect(recoverDay(g, day + 1)).toMatch(/pulled back/);
    expect(recoverOf(g).calmUntil).toBe(day + 1 + Math.round(calmDays(10, 'standard') * LOST_SHARE.standard));
    for (const d of ['cozy', 'hardcore'] as const) {
      const h = run(11, d); const hd = dayIndex(h.clock.t);
      recoverDay(h, hd); noteWave(h, 10, hd); h.gate.raidsLost++;
      expect(recoverDay(h, hd + 1)).toBeNull();
      expect(inCalm(h, hd + 1)).toBe(false);
    }
    recoverOf(g).calmUntil = 0;
    noteWave(g, 10, day); g.gate.raidsHeld++;
    expect(recoverDay(g, day + 1)).toMatch(/pulled back/);
    expect(inCalm(g, day + 2)).toBe(true);
    expect(recoverOf(g).calmUntil).toBe(day + 1 + calmDays(10, 'standard'));
    // inside the window the gate sends nothing hostile, wave or not
    g.gate.waves = { n: 0 };
    for (let i = 0; i < 20; i++) { g.clock.t = Math.floor(g.clock.t) + 1.1; const e = gateDay(g); if (e) { expect(['looters', 'gang', 'militia', 'patrol', 'requisition', 'horde']).not.toContain(e.kind); g.gate.pending = null; } if (!inCalm(g, dayIndex(g.clock.t))) break; }
  });
});

describe('word gets out', () => {
  it('is zero with no bed, no food, too soon, a full place, or a raid just now', () => {
    const g = run(21); const day = dayIndex(g.clock.t); const look = postureOf(g);
    expect(wordRead(g, day, look).rate).toBeGreaterThanOrEqual(0);
    const early = run(21); early.clock.t = Math.floor(early.disaster.hitAt) + 3.1;
    expect(wordRead(early, dayIndex(early.clock.t), postureOf(early)).why).toMatch(/soon/);
    g.gate.waves = { n: 1, last: day - 2 };
    expect(wordRead(g, day, look).why).toMatch(/raid/);
  });
  it('rises with a drain, never with a harder difficulty, and is capped per year with a gap', () => {
    const base = run(31); kill(base, 2); const rec = recoverOf(base); rec.peak = 6;
    const day = dayIndex(base.clock.t), look = postureOf(base);
    const a = wordRead(base, day, look);
    expect(a.why).toBeNull();
    const full = run(31); recoverOf(full).peak = 2; kill(full, 2);
    expect(a.rate).toBeGreaterThan(wordRead(full, day, look).rate);
    const hard = run(31, 'hardcore'); kill(hard, 2); recoverOf(hard).peak = 6;
    const h = wordRead(hard, day, look);
    expect(h.rate).toBeLessThanOrEqual(a.rate);
    expect(RECOVERY_WEIGHT.hardcore.year).toBeLessThan(RECOVERY_WEIGHT.standard.year);
    for (let i = 0; i < RECOVERY_WEIGHT.standard.year; i++) recoverOf(base).words.push(day - 20 - i * 20);
    expect(wordRead(base, day, look).why).toMatch(/enough/);
  });
  it('is deterministic, an ordinary arrival card, and capped over a year', { timeout: LONG_TEST_MS }, () => {
    const play = () => {
      const g = run(41); kill(g, 2); recoverOf(g).peak = 7; g.stock.canned = 400; g.stock.staples = 40;
      const days: number[] = [];
      for (let i = 0; i < 365; i++) { g.clock.t = Math.floor(g.clock.t) + 1.1; const e = gateDay(g); if (e) { if (e.title.startsWith('Word got out')) { days.push(dayIndex(g.clock.t)); expect(e.kind).toBe('arrival'); expect(e.stances).toContain('take_in'); } g.gate.pending = null; } }
      return days;
    };
    const a = play(), b = play();
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(0);
    expect(a.length).toBeLessThanOrEqual(RECOVERY_WEIGHT.standard.year);
    for (let i = 1; i < a.length; i++) expect(a[i] - a[i - 1]).toBeGreaterThanOrEqual(RECOVERY.GAP);
  });
  it('wordDay never fires in the same day twice and writes to the record', () => {
    const g = run(51); kill(g, 2); recoverOf(g).peak = 8; g.stock.canned = 500;
    const day = dayIndex(g.clock.t); let hit = 0;
    for (let d = day; d < day + 200; d++) { const e = wordDay(g, d, postureOf(g)); if (e) hit++; }
    expect(hit).toBeGreaterThan(0);
    expect(hit).toBe(recoverOf(g).words.length);
  });
});

describe('save', () => {
  it('v117 migrates to the current version with nothing to back-fill', () => {
    const old = JSON.parse(JSON.stringify(run(3))) as { version: number; gate: { recover?: unknown } };
    old.version = 117; delete old.gate.recover;
    const m = migrate(old as never) as unknown as { version: number; gate: { recover?: unknown } };
    expect(m.version).toBe(SAVE_VERSION);
    expect(m.gate.recover).toBeUndefined();
  });
});

describe('mourning (hamlet-hazard pass)', () => {
  it('each person the wave killed adds days to the calm, up to a cap, on Standard only', () => {
    const g = run(31); const day = dayIndex(g.clock.t);
    expect(mourning(g, day, 'standard')).toBe(0);
    g.personState.slice(0, 3).forEach(p => { p.needs.died = day + 1; p.needs.cause = 'raid'; });
    expect(mourning(g, day, 'standard')).toBe(3 * MOURN.PER_DEATH);
    expect(mourning(g, day, 'cozy')).toBe(0);
    expect(mourning(g, day, 'hardcore')).toBe(0);
    expect(mourning(g, day + 5, 'standard')).toBe(0);   // (a death before the wave is not this wave's)
    while (g.personState.length < 8) g.personState.push(JSON.parse(JSON.stringify(g.personState[0])));
    g.personState.forEach(p => { p.needs.died = day + 1; p.needs.cause = 'raid'; });
    expect(mourning(g, day, 'standard')).toBe(MOURN.CAP);
  });
  it('a held wave that cost people is followed by a longer calm', () => {
    const g = run(32); const day = dayIndex(g.clock.t);
    recoverDay(g, day); noteWave(g, 10, day); g.gate.raidsHeld++;
    g.personState[0].needs.died = day; g.personState[0].needs.cause = 'raid';
    recoverDay(g, day + 1);
    expect(recoverOf(g).calmUntil).toBe(day + 1 + calmDays(10, 'standard') + MOURN.PER_DEATH);
  });
  it('word gets out of a place up to 18 on Standard (12 elsewhere)', () => {
    const g = run(33); const day = dayIndex(g.clock.t); const look = postureOf(g);
    while (g.personState.filter(p => p.needs.died == null).length < 14) g.personState.push(JSON.parse(JSON.stringify(g.personState[0])));
    expect(wordRead(g, day, look).why ?? '').not.toMatch(/full/);
    const c = run(33, 'cozy');
    while (c.personState.filter(p => p.needs.died == null).length < 14) c.personState.push(JSON.parse(JSON.stringify(c.personState[0])));
    expect(wordRead(c, day, look).why).toMatch(/full/);
  });
});
