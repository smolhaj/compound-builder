/** The whole engine over a hard stretch of the collapse with newcomers: taking in more than the table can feed hurts, and the readout is a usable guide. */
import { LONG_TEST_MS } from '../testTime';
import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { step } from './engine';
import { resolve } from './encounters';
import { carryOf, newcomersOf } from './newcomers';

/** A family with a pantry and no fields, three weeks before the hit, and a policy at every gate. */
function season(seed: number, policy: 'everyone' | 'careful', days = 200): GameState {
  let g = newGame(seed, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down' });
  g.clock.t = Math.floor(g.disaster.hitAt) - 2 + 0.3;
  g.stock.canned = 200; g.stock.staples = 12; g.stock.fuel = 10; g.stock.meds = 4; g.stock.firewood = 20;
  for (let d = 0; d < days; d++) {
    g = step(g, 1);
    for (let k = 0; k < 4 && g.gate.pending; k++) {
      const e = g.gate.pending;
      const c = carryOf(g, e.people ?? []);
      const take = policy === 'everyone' || (c.levelWith !== 'over' && c.daysWith > 60);
      resolve(g, e.kind === 'arrival' || e.kind === 'shelter' ? (take ? 'take_in' : 'turn_away') : e.stances.includes('hide') ? 'hide' : e.stances[0]);
    }
    g.gate.card = null;
  }
  return g;
}
const unhappy = (g: GameState) => newcomersOf(g).departed.filter(d => /short of food|unhappy/.test(d.why)).length;

// many seeds: the stores total is chaotic (a different crew size at the gate re-rolls it), so one seed's few cans are not the claim, the sum is.
// One test per seed plays that seed's two seasons (about 7 s each, so no single test nears the 30 s default under load); the last test sums them. `ofSeed` memoizes, so the sum also runs alone.
// (regress160: eight became twenty-four. On main the eight-seed sums were 764.7 against 755.5, a margin of one percent; joiners who no longer lose their trades on the first night made it
// 728.8 against 729.7. Over seeds 1 to 32 the claim holds both before, 2,344 against 2,172, and after, 2,275 against 2,115.)
const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1);
interface Pair { left: [number, number]; hum: [number, number]; can: [number, number] }
const memo = new Map<number, Pair>();
function ofSeed(seed: number): Pair {
  let r = memo.get(seed);
  if (r) return r;
  const a = season(seed, 'everyone'), b = season(seed, 'careful');
  // nobody who left is counted among the dead
  expect(a.personState.filter(p => p.needs.left && p.needs.taken).length).toBe(0);
  // everyone who came has a bond
  for (const p of a.people.filter(p => p.origin)) expect(newcomersOf(a).bonds[p.id]).toBeTruthy();
  r = { left: [unhappy(a), unhappy(b)], hum: [a.gate.humanity, b.gate.humanity], can: [a.stock.canned + a.stock.staples * 13, b.stock.canned + b.stock.staples * 13] };
  memo.set(seed, r);
  return r;
}

describe('a stretch of the collapse with newcomers (engine)', () => {
  for (const seed of SEEDS) it(`seed ${seed}: nobody who left is dead and everyone who came has a bond`, { timeout: LONG_TEST_MS }, () => { ofSeed(seed); });
  it('taking everyone in drives people out and wears the table down; the careful readout keeps more of the family fed', { timeout: LONG_TEST_MS }, () => {
    const sum = (f: (p: Pair) => [number, number]) => SEEDS.reduce<[number, number]>((t, s) => { const [x, y] = f(ofSeed(s)); return [t[0] + x, t[1] + y]; }, [0, 0]);
    const [leftEveryone, leftCareful] = sum(p => p.left), [humEveryone, humCareful] = sum(p => p.hum), [canEveryone, canCareful] = sum(p => p.can);
    expect(leftEveryone).toBeGreaterThan(leftCareful);   // unhappy and short-of-food departures
    expect(humCareful).toBeLessThan(humEveryone);        // saying no has a price too
    expect(canCareful).toBeGreaterThan(canEveryone);     // and the stores last
  });
});
