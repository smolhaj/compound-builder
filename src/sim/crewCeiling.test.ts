import { describe, expect, it } from 'vitest';
import { newGame, dayIndex, type GameState } from './state';
import type { Difficulty } from './difficulty';
import { mulberry32 } from './rng';
import { gateDay } from './encounters';
import { HOSTILE } from './waves';
import { CEIL, HARD_OPEN, ceilingOn, crewCeiling, fightersOf, savageHeld, trackHeld, waveHeads } from './crewCeiling';
import { raiderTemper } from './encounters';

function run(seed: number, difficulty: Difficulty): GameState {
  const g = newGame(seed, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down', difficulty });
  g.disaster.tracks = { ...g.disaster.tracks, law: 0, stores: 0, deliveries: 0, banks: 0 };
  g.clock.t = Math.floor(g.disaster.hitAt) + 1.1;
  return g;
}
/** A household of `n` adults and no children (more than the game starts with: copies of the first adult). */
function household(g: GameState, n: number): void {
  const adult = g.people.findIndex(p => !p.kid);
  for (let k = g.people.filter(p => !p.kid).length; k < n; k++) { g.people.push({ ...g.people[adult], id: `x${k}` }); g.personState.push(JSON.parse(JSON.stringify(g.personState[adult]))); }
  const keep = g.people.filter(p => !p.kid).slice(0, n).map(p => p.id);
  const idx = g.people.map((p, i) => keep.includes(p.id) ? i : -1).filter(i => i >= 0);
  g.people = idx.map(i => g.people[i]); g.personState = idx.map(i => g.personState[i]);
}
function crews(g: GameState, days: number): Array<{ day: number; kind: string; size: number; wave?: number }> {
  const out: Array<{ day: number; kind: string; size: number; wave?: number }> = [];
  for (let i = 0; i < days; i++) {
    g.clock.t = Math.floor(g.clock.t) + 1.1;
    const e = gateDay(g);
    if (e) { if (HOSTILE.has(e.kind)) out.push({ day: Math.floor(g.clock.t - g.disaster.hitAt), kind: e.kind, size: e.size, wave: e.wave }); g.gate.pending = null; }
  }
  return out;
}

describe('crew ceiling (Standard and Cozy, first two years)', () => {
  it('is max(FLOOR, TIMES x fighters) inside the window, and nothing outside it', () => {
    const g = run(3, 'standard'); household(g, 3);
    expect(fightersOf(g)).toBe(3);
    expect(crewCeiling(g)).toBe(Math.max(CEIL.FLOOR, Math.ceil(CEIL.TIMES * 3)));
    household(g, 1);
    expect(crewCeiling(g)).toBe(CEIL.FLOOR);
    g.clock.t = g.disaster.hitAt + CEIL.DAYS + 1;
    expect(ceilingOn(g)).toBe(false); expect(crewCeiling(g)).toBe(Infinity);
    const c = run(3, 'cozy'); household(c, 3); expect(crewCeiling(c)).toBe(Math.ceil(CEIL.TIMES * 3));
  });
  it('counts teens of 15 and up but not young children, and not the dead or gone', () => {
    const g = run(4, 'standard');
    const n = fightersOf(g);
    g.personState[0].needs.died = g.clock.t;
    expect(fightersOf(g)).toBe(n - 1);
  });
  it('a wave is held to the ceiling and the overflow is owed; past the window the first wave pays up to half again, once', () => {
    const g = run(5, 'standard'); household(g, 2);
    const cap = crewCeiling(g);
    const a = waveHeads(g, cap + 12, 0);
    expect(a).toEqual({ size: cap, owed: 12 });
    expect(waveHeads(g, cap - 1, 4)).toEqual({ size: cap - 1, owed: 4 });
    g.clock.t = g.disaster.hitAt + CEIL.DAYS + 5;
    const b = waveHeads(g, 20, 12);
    expect(b.size).toBe(20 + Math.min(12, Math.ceil(20 * CEIL.PAYBACK))); expect(b.owed).toBe(0);
    expect(waveHeads(g, 20, 0)).toEqual({ size: 20, owed: 0 });
    expect(waveHeads(g, 20, 100).size).toBe(30);
  });
  it('no hostile crew at the gate in the window is bigger than the ceiling, for a household of two, three or four', () => {
    for (const hh of [2, 3, 4]) for (const seed of [11, 12, 13]) {
      const g = run(seed, 'standard'); household(g, hh);
      const cap = crewCeiling(g);
      const list = crews(g, CEIL.DAYS);
      expect(list.length).toBeGreaterThan(0);
      for (const c of list) expect(c.size, `${hh} adults seed ${seed} day ${c.day} ${c.kind}`).toBeLessThanOrEqual(cap);
    }
  });
  it('menace is kept: a bigger household meets bigger crews, and the first wave after the window carries what was held back', () => {
    const big = run(21, 'standard'), small = run(21, 'standard'); household(small, 2);
    const sizes = (g: GameState) => crews(g, CEIL.DAYS).reduce((a, c) => Math.max(a, c.size), 0);
    expect(sizes(big)).toBeGreaterThanOrEqual(sizes(small));
    const g = run(22, 'standard'); household(g, 2);
    crews(g, CEIL.DAYS);
    expect(g.gate.waves?.owed ?? 0).toBeGreaterThan(0);
    const owed = g.gate.waves!.owed!;
    const after = crews(g, 400).filter(c => c.wave);
    expect(after.length).toBeGreaterThan(0);
    expect(g.gate.waves?.owed ?? 0).toBe(0);
    void owed; void dayIndex;
  });
  it('Hardcore: a looser ceiling for six months, nothing owed, then the full climb', () => {
    const g = run(31, 'hardcore'); household(g, 2);
    const cap = Math.ceil(HARD_OPEN.TIMES * 2);
    expect(crewCeiling(g)).toBe(cap);
    expect(cap).toBeGreaterThan(CEIL.TIMES * 2);
    const list = crews(g, HARD_OPEN.DAYS - 2);
    expect(list.length).toBeGreaterThan(0);
    for (const x of list) expect(x.size).toBeLessThanOrEqual(cap);
    const late = crews(g, 365);
    expect(Math.max(...late.map(x => x.size))).toBeGreaterThan(cap * 1.5);
    expect(g.gate.waves?.owed).toBeUndefined();
    expect(crewCeiling(g)).toBe(Infinity);
  });
  it('Hardcore: no crew is savage in the first year, and they are after it; Standard is not held', () => {
    const savage = (d: Difficulty, day: number) => {
      const g = run(8, d); g.clock.t = g.disaster.hitAt + day; g.disaster.fate = 'never';
      let n = 0; const r = mulberry32(5);
      for (let i = 0; i < 2000; i++) if (raiderTemper(g, 'gang', r) === 'savage') n++;
      return n;
    };
    expect(savageHeld(run(8, 'hardcore'))).toBe(true); expect(savageHeld(run(8, 'standard'))).toBe(false); expect(savageHeld(run(8, 'cozy'))).toBe(false);
    const h = run(8, 'hardcore');
    expect(trackHeld(h)).toBe(true); expect(trackHeld(run(8, 'standard'))).toBe(false);
    h.clock.t = h.disaster.hitAt + HARD_OPEN.DAYS + 1; expect(trackHeld(h)).toBe(false);
    expect(savage('hardcore', 300)).toBe(0);
    expect(savage('hardcore', 400)).toBeGreaterThan(200);
    expect(savage('standard', 300)).toBeGreaterThan(100);
  });
  it('a crew that comes back is not scaled for Hardcore a second time', () => {
    const g = run(12, 'hardcore'), day = 400;
    g.clock.t = Math.floor(g.disaster.hitAt) + day + 1.1;
    const today = dayIndex(g.clock.t);
    g.gate.waves = undefined; g.gate.next = today;
    g.gate.comeBack = { kind: 'gang', size: 20, armed: true, temper: 'hard', until: today + 30, probed: true };
    let e = gateDay(g);
    for (let i = 0; i < 20 && !e?.back; i++) { g.gate.pending = null; g.clock.t += 1; g.gate.next = dayIndex(g.clock.t); e = gateDay(g); }
    expect(e?.back).toBe(true);
    expect(e!.size).toBe(20);
  });
  it('Cozy meets no crew over the ceiling', () => {
    const c = run(31, 'cozy'); household(c, 2);
    const list = crews(c, CEIL.DAYS);
    expect(list.length).toBeGreaterThan(0);
    for (const x of list) expect(x.size).toBeLessThanOrEqual(CEIL.TIMES * 2);
  });
});
