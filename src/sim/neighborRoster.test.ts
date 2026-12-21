import { describe, it, expect } from 'vitest';
import { newGame } from './state';
import { neighborRoster, rosterPeople, rosterChild } from './neighborRoster';
import { requestShelter } from './newcomers';
import { mulberry32 } from './rng';
import { migrate } from './save/migrations';

const mk = () => newGame(31, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down' });

describe('neighbor roster', () => {
  it('gives the same names in every card across 5 years, and ages them', () => {
    const g = mk();
    const n = g.neighbors[0];
    const first0 = neighborRoster(g, n).members.map(m => m.first);
    for (let y = 0; y < 5; y++) {
      g.clock.t += 365;
      const ppl = rosterPeople(g, n, 4, mulberry32(y + 1), i => `x${i}`);
      const sale = rosterPeople(g, n, 2, mulberry32(99 + y), i => `y${i}`);
      expect(ppl.map(p => p.first)).toEqual(first0.slice(0, 4));
      expect(sale.map(p => p.first)).toEqual(first0.slice(0, 2));
    }
    expect(new Set(first0).size).toBe(first0.length);
  });
  it('different neighbors differ and the same save gives the same roster', () => {
    const g = mk();
    const sigs = g.neighbors.map(n => neighborRoster(g, n).members.map(m => m.first).join(','));
    expect(new Set(sigs).size).toBeGreaterThan(1);
    const g2 = migrate(JSON.parse(JSON.stringify(g)));
    expect(g2.neighbors.map(n => neighborRoster(g2, n).members.map(m => m.first).join(','))).toEqual(sigs);
    const a = rosterChild(g, g.neighbors[0]);
    g.clock.t += 365;
    const b = rosterChild(g, g.neighbors[0]);
    expect(b.first).toBe(a.first);
    expect(b.age).toBe(Math.min(17, a.age + 1));
  });
  it('a shelter card names the same people on every visit', () => {
    const g = mk();
    const n = g.neighbors[0];
    const seen: string[] = [];
    for (let k = 0; k < 3; k++) {
      g.gate.pending = null;
      g.newcomers = undefined as never; g.clock.t += 400;
      const e = requestShelter(g, n, 'storm', mulberry32(k + 5));
      if (e) seen.push((e.people ?? []).map(p => p.first).join(','));
    }
    expect(seen.length).toBeGreaterThan(0);
    for (const s of seen) expect(neighborRoster(g, n).members.map(m => m.first).join(',').startsWith(s.split(',').slice(0, 1)[0])).toBe(true);
    expect(new Set(seen).size).toBe(1);
  });
});
