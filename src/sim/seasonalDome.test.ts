import { describe, expect, it, vi } from 'vitest';
const dome = vi.hoisted(() => ({ on: true }));
vi.mock('./domeShelter', async orig => { const m = await orig<typeof import('./domeShelter')>(); return { ...m, domeImmune: (s: never, t: never) => (dome.on ? true : m.domeImmune(s, t)) }; });
import { newGame } from './state';
import { resolve } from './encounters';
import { seasonalDay, seasonalOf } from './seasonalEncounters';

describe('seasonal encounters and the dome rule', () => {
  it('under a powered dome, outside strangers and poachers take nothing', () => {
    for (let seed = 1; seed <= 60; seed++) for (const id of ['walkers_again', 'hunters_return'] as const) {
      const g = newGame(seed, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down', difficulty: 'hardcore' });
      g.stock.canned = 50; g.stock.fresh = 50; g.clock.t = Math.floor(g.clock.t) + 0.5;
      seasonalOf(g).chains.push({ id, due: 0, mood: 'bad' });
      const e = seasonalDay(g, 1000)!; g.gate.pending = e;
      resolve(g, id === 'walkers_again' ? 'turn_away' : 'opt_c');
      expect(g.stock.canned).toBe(50); expect(g.stock.fresh).toBe(50);
    }
  });
});
