import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from '../state';
import { cardsFor } from '../physicalFelt';
import { ashOf, ashDepth } from '../ashState';
import { ashOptsOf } from '../ashState';
import { feltTurn, FELT_ANSWERS } from './expertBot';

/** An ash winter three days in, a finished cabin, and a deep fall (the roofs are loading up). */
function ashy(): GameState {
  const g = newGame(2, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'ash_winter' });
  g.structures.push({ id: 'h1', kind: 'timber_cabin', x: 10, z: 10, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 } as never);
  g.clock.t = g.disaster.hitAt + 3;
  const o = ashOptsOf('ash_winter')!;
  ashOf(g, o.key, o.scale).target = 40;
  return g;
}

describe('expert bot: the disaster cards a careful household answers', () => {
  it('shovels the roofs the day the card comes up, once, and the card closes', () => {
    const g = ashy();
    const o = ashOptsOf('ash_winter')!;
    expect(ashDepth(g, o)).toBeGreaterThan(1);
    expect(cardsFor(g).some(c => c.id.startsWith('a_roofs'))).toBe(true);
    g.money = 2_000;
    expect(feltTurn(g)).toBeGreaterThanOrEqual(1);
    expect(cardsFor(g).some(c => c.id.startsWith('a_roofs'))).toBe(false);
    expect(feltTurn(g)).toBe(0);
  });

  it('leaves the cards that are a real choice alone', () => {
    expect(Object.keys(FELT_ANSWERS)).not.toContain('x_move');
    expect(Object.keys(FELT_ANSWERS)).not.toContain('f_host');
    expect(feltTurn(newGame(2))).toBe(0);
  });
});
