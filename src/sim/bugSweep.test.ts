import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { step } from './engine';
import { tallyDay } from './report';
import { fallDoneDay, trackSettled } from './disaster';
import { lastOne, lastOneDay, lastOneText } from './lastOne';
import { compoundBoard } from './compoundBoard';
import { DIFFICULTY, eventK, type Difficulty } from './difficulty';
import { bodyDay } from './body';
import { medicalDay } from './medical';
import { wildlifeDay } from './wildlife';

const LEVELS: Difficulty[] = ['cozy', 'standard', 'hardcore'];
const game = (difficulty: Difficulty = 'standard', seed = 7) => newGame(seed, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'drought', variant: 'megadrought', difficulty });

describe('era closes when a track never comes back (seed 63, megadrought)', () => {
  it('the megadrought leaves deliveries at 70 % for good, and a full recovery elsewhere settles the era', () => {
    const g = game();
    g.disaster.fate = 'full'; g.disaster.ceiling = {}; g.disaster.back = { stores: 426, law: 755 };
    expect(g.disaster.back.deliveries).toBeUndefined();
    // the world is back on every track the drought gives back; deliveries sit at their floor
    g.disaster.tracks = { grid: 1, fuel: 1, stores: 1, deliveries: 0.7, medical: 1, law: 1, phone: 1, banks: 1 };
    expect(trackSettled(g.disaster, 'deliveries')).toBe(true);
    // a track that is meant to come back and has not is not settled
    g.disaster.tracks.stores = 0.4;
    expect(trackSettled(g.disaster, 'stores')).toBe(false);
  });

  it('tallyDay files "recovered" a month after the world is back, even with deliveries stuck at 70 %', () => {
    const g: GameState = game();
    g.disaster.fate = 'full'; g.disaster.chained = [];
    const hit = g.disaster.hitAt;
    g.clock.t = hit + Math.max(200, fallDoneDay(g.disaster)) + 800;
    g.disaster.tracks = { grid: 1, fuel: 1, stores: 1, deliveries: 0.7, medical: 1, law: 1, phone: 1, banks: 1 };
    g.stats.needYear = 1e6;
    let end = null;
    for (let i = 0; i < 40 && !end; i++) { g.clock.t += 1; g.stats.days = Math.floor(g.clock.t - hit) - 1; end = tallyDay(g); }
    expect(end?.kind).toBe('recovered');
  });

  it('still settles when a follow-on fire has come and gone (the exact seed 63 shape)', () => {
    const g = game();
    g.disaster.fate = 'full'; g.disaster.ceiling = {}; g.disaster.back = { stores: 426, law: 755 };
    g.disaster.chained = [{ kind: 'wildfire', variant: 'front', hitAt: g.disaster.hitAt + 100, back: { grid: 12, phone: 9, deliveries: 11, stores: 26, fuel: 18 } }];
    g.disaster.tracks = { grid: 1, fuel: 1, stores: 1, deliveries: 0.7, medical: 1, law: 1, phone: 1, banks: 1 };
    expect(trackSettled(g.disaster, 'deliveries')).toBe(true);
    // but while the fire still holds deliveries below the megadrought's own floor, it is not settled
    g.disaster.tracks.deliveries = 0.4;
    expect(trackSettled(g.disaster, 'deliveries')).toBe(false);
  });

  it('a partial or never world still waits on its bar', () => {
    const g = game();
    g.disaster.fate = 'partial'; g.disaster.ceiling = { deliveries: 0.8 };
    g.disaster.tracks.deliveries = 0.3;
    expect(trackSettled(g.disaster, 'deliveries')).toBe(false);
  });
});

describe('the last one standing', () => {
  const lone = (): GameState => {
    const g = game('standard', 3);
    expect(g.people.length).toBeGreaterThan(1);
    g.personState.forEach((ps, i) => { if (i > 0) ps.needs.died = 5; });
    return g;
  };

  it('is named once, plainly, with what to watch and what can be done', () => {
    const g = lone();
    const l = lastOne(g)!;
    expect(l.name).toBe(g.people[0].first);
    expect(lastOneText(l)).toMatch(/last one on the place/);
    const first = lastOneDay(g);
    expect(first).toHaveLength(1);
    expect(first[0]).toMatch(/the family goes/);
    expect(g.lineage.chronicle.some(e => e.text.startsWith('Last one standing'))).toBe(true);
    expect(lastOneDay(g)).toEqual([]);   // once, not every day
  });

  it('is not said for a full family or an empty place', () => {
    const g = game();
    expect(lastOne(g)).toBeNull();
    g.personState.forEach(ps => { ps.needs.died = 5; });
    expect(lastOne(g)).toBeNull();
  });

  it('shows on the Compound board as a bad threat, first on the list', () => {
    const g = lone();
    const b = compoundBoard(g);
    expect(b.threats[0]?.id).toBe('last_one');
    expect(b.threats[0].tone).toBe('bad');
  });

  it('the engine says it on the day it happens', () => {
    let g = lone();
    g = step(g, 5);
    expect(g.lineage.chronicle.some(e => /last one on the place/.test(e.text))).toBe(true);
  });
});

describe('difficulty scales how often small misfortunes come, not only what they cost', () => {
  it('the knob is ordered and Standard is 1', () => {
    expect(DIFFICULTY.standard.events).toBe(1);
    expect(DIFFICULTY.cozy.events).toBeLessThan(1);
    expect(DIFFICULTY.hardcore.events).toBeGreaterThan(1);
    expect(eventK(undefined)).toBe(1);
  });

  /** Count the everyday misfortunes over a year across seeds, on a place with no soap (stomach bugs), a kitchen hand, and a winter. */
  const misfortunes = (difficulty: Difficulty): number => {
    let n = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const g = game(difficulty, seed);
      g.stock.hygiene = 0;
      g.personState.forEach(ps => { (ps as { task?: string }).task = 'kitchen'; });
      for (let d = 0; d < 400; d++) {
        g.clock.t = 100 + d + 0.3;
        const before = g.personState.reduce((a, ps) => a + ps.needs.hurt.length, 0);
        bodyDay(g); medicalDay(g);
        n += g.personState.reduce((a, ps) => a + ps.needs.hurt.length, 0) - before;
        g.personState.forEach(ps => { ps.needs.hurt = []; });
      }
    }
    return n;
  };

  it('Cozy sees fewer than Standard, Hardcore more, on identical seeds', () => {
    const [c, s, h] = LEVELS.map(misfortunes);
    expect(c).toBeLessThan(s);
    expect(h).toBeGreaterThan(s);
    // the ratio follows the knob, roughly (the same dice, a longer or shorter odds)
    expect(h / s).toBeGreaterThan(1.25);
    expect(c / s).toBeLessThan(0.8);
  });

  it('predators come to the farm more often on Hardcore', async () => {
    const { predatorRisk } = await import('./wildlife');
    void wildlifeDay;
    for (let seed = 1; seed < 80; seed++) {
      const a = game('standard', seed), b = structuredClone(a), c = structuredClone(a);
      b.disaster.difficulty = 'hardcore'; c.disaster.difficulty = 'cozy';
      const base = predatorRisk(a, 'bear');
      if (base > 0 && base < 0.3) { expect(predatorRisk(b, 'bear')).toBeGreaterThan(base); expect(predatorRisk(c, 'bear')).toBeLessThan(base); return; }
    }
  });
});
