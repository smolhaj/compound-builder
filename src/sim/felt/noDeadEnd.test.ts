import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from '../state';
import { triggerDisaster, type DisasterKind } from '../disaster';
import { FELT_KINDS, feltSpec } from './registry';
import { cardsFor, optionProblem } from './cards';
import type { FeltKind } from './types';

function broke(kind: FeltKind, days: number): GameState {
  const g = newGame(7);
  triggerDisaster(g.disaster, g.clock.t, 'grid_down', g.seed, 0);
  g.disaster.kind = kind as DisasterKind;
  g.clock.t = g.disaster.hitAt + days;
  g.money = 0;
  return g;
}

describe('decision cards are never a dead end', () => {
  it('with no cash, every card still has an answer the family can give (the card holds the clock, so it must be answerable)', () => {
    for (const k of FELT_KINDS) for (const d of [1, 6, 20, 60, 130]) {
      const g = broke(k, d);
      for (const c of cardsFor(k, feltSpec(k))) {
        const open = c.options.filter(o => !optionProblem(g, o));
        expect(open.length, `${k} / ${c.id} at day ${d}`).toBeGreaterThan(0);
      }
    }
  });
});
