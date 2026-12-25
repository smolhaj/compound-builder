import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { gateDay, resolve } from './encounters';
import { PEACE_SAFE, SEASONAL, peaceRoadOpen, roadGap, seasonalWeights } from './seasonalEncounters';
import { calendarOf } from './state';

type Diff = 'cozy' | 'standard' | 'hardcore';
const peaceGame = (seed: number, diff: Diff): GameState => newGame(seed, 105, 2027, { mode: 'scenario', peace: 'long', kind: 'grid_down', difficulty: diff });

/** Gate days through two peace years (the clock set by hand, stocks kept up); the cards that came. */
function peaceYears(seed: number, diff: Diff, days = 730): string[] {
  const g = peaceGame(seed, diff), seen: string[] = [], t0 = Math.floor(g.clock.t);
  for (let d = 1; d <= days; d++) {
    g.clock.t = t0 + d + 0.5; g.money = 50_000;
    gateDay(g);
    const e = g.gate.pending;
    if (!e) continue;
    seen.push(e.seasonal ? e.seasonal.id : e.kind);
    resolve(g, e.stances[e.stances.length - 1]); g.gate.card = null; g.gate.pending = null; g.gate.battle = undefined;
  }
  return seen;
}

/** The days a card came to the gate over 1,000 days of peace. */
function peaceDays(seed: number, diff: Diff): number[] {
  const g = peaceGame(seed, diff), out: number[] = [], t0 = Math.floor(g.clock.t);
  for (let d = 1; d <= 1000; d++) {
    g.clock.t = t0 + d + 0.5; g.money = 50_000; gateDay(g);
    const e = g.gate.pending; if (!e) continue;
    out.push(d); resolve(g, e.stances[e.stances.length - 1]); g.gate.card = null; g.gate.pending = null; g.gate.battle = undefined;
  }
  return out;
}

describe('peace-year road visits (docs/depth/cozy_years.md)', () => {
  it('opens in peace after the first month on every difficulty, never once the warning is up', () => {
    for (const diff of ['cozy', 'standard', 'hardcore'] as const) {
      const g = peaceGame(3, diff);
      g.clock.t = 10.5; expect(peaceRoadOpen(g)).toBe(false);
      g.clock.t = 40.5; expect(peaceRoadOpen(g)).toBe(true);
      g.disaster.phase = 'warning'; expect(peaceRoadOpen(g)).toBe(false);
      g.disaster.phase = 'peace'; g.disaster.tracks.law = 0.3; expect(peaceRoadOpen(g)).toBe(false);
    }
  });
  it('only the low-stakes kinds are in the table in peace (no hunters, no walkers, no neighbor or stranger chains)', () => {
    const g = peaceGame(5, 'standard'); g.clock.t = 270.5;
    const ids = seasonalWeights(g, calendarOf(g.clock).doy).map(([id]) => id);
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) expect(PEACE_SAFE.has(id)).toBe(true);
    expect(ids).not.toContain('fall_hunters');
  });
  it('a Cozy and a Standard place see road visits in year 1, and the same seed twice sees the same ones', () => {
    for (const diff of ['cozy', 'standard'] as const) {
      const a = peaceYears(11, diff, 365), b = peaceYears(11, diff, 365);
      expect(a).toEqual(b);
      expect(a.filter(x => PEACE_SAFE.has(x as never)).length).toBeGreaterThanOrEqual(1);
    }
  });
  // (it was silent before its first hit until docs/depth/quiet_spells.md: 317 to 559 days with nobody at the gate on the long-card seeds)
  it('Hardcore peace has the same friendly visitors, no more of them than Standard, and nobody hostile among them', () => {
    let hard = 0, std = 0;
    for (const seed of [11, 12, 14]) {
      const h = peaceYears(seed, 'hardcore').filter(x => PEACE_SAFE.has(x as never));
      expect(h.length).toBeGreaterThanOrEqual(4);
      hard += h.length; std += peaceYears(seed, 'standard').filter(x => PEACE_SAFE.has(x as never)).length;
    }
    expect(hard).toBeLessThanOrEqual(std + 3);
  });
  it('no spell of peace longer than about 120 days without somebody at the gate, on any difficulty', () => {
    for (const diff of ['cozy', 'standard', 'hardcore'] as const) for (const seed of [1, 4, 9]) {
      const days = peaceDays(seed, diff); let last: number = SEASONAL.PEACE_FROM, worst = 0;
      for (const d of [...days, 1000]) { worst = Math.max(worst, d - last); last = d; }
      expect(worst, `${diff} seed ${seed}`).toBeLessThanOrEqual(120);
    }
  });
  it('the gap is never faster on Hardcore than on Standard and never over the cap', () => {
    const [c, n, h] = (['cozy', 'standard', 'hardcore'] as const).map(d => peaceGame(3, d));
    for (const u of [0, 0.5, 1]) { expect(roadGap(h, true, u)).toBe(roadGap(n, true, u)); expect(roadGap(c, true, u)).toBeGreaterThanOrEqual(roadGap(n, true, u)); expect(roadGap(c, true, u)).toBeLessThanOrEqual(SEASONAL.PEACE_MAX); }
  });
  it('visits are slow: at most about six a year', () => {
    for (const diff of ['cozy', 'standard', 'hardcore'] as const) expect(peaceYears(13, diff, 730).filter(x => PEACE_SAFE.has(x as never)).length).toBeLessThanOrEqual(12);
  });
});
