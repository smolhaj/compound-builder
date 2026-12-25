/** The card read with each readout worked out once says what it says when every readout is worked out every time, and nobody writes on a shared answer. */
import { afterEach, describe, expect, it } from 'vitest';
import { LONG_TEST_MS } from '../testTime';
import { step } from './engine';
import { botTurn, placeAll, type BotLog } from './fuzz/passiveBot';
import { newGame } from './state';
import { once, reading, readOnceQa } from './readOnce';
import { compoundBoard } from './compoundBoard';
import { whatToDo } from './whatToDo';

afterEach(() => { readOnceQa.off = false; readOnceQa.kept = null; });

const freeze = (v: unknown): void => { if (v && typeof v === 'object' && !Object.isFrozen(v)) { Object.freeze(v); if (!(v instanceof Map) && !(v instanceof Set)) Object.values(v).forEach(freeze); } };

describe('one reading of the card', () => {
  it('is the same card over a year of play, leaves the state alone and never writes on a kept answer', { timeout: LONG_TEST_MS }, () => {
    let used = 0;
    for (const seed of [3, 11]) {
      let g = newGame(seed); placeAll(g);
      const log: BotLog = { placed: 1, orders: 0, crews: 0 };
      for (let d = 0; d < 360; d += 24) {
        g = step(g, 24);
        const before = JSON.stringify(g);
        readOnceQa.off = true; const plain = whatToDo(g), board = compoundBoard(g);
        readOnceQa.off = false; readOnceQa.kept = (_k, v) => { used++; freeze(v); };
        expect(whatToDo(g), `seed ${seed} day ${d}`).toEqual(plain);
        expect(reading(g, () => compoundBoard(g))).toEqual(board);
        readOnceQa.kept = null;
        expect(JSON.stringify(g) === before, 'the state is untouched').toBe(true);
        botTurn(g, log);
      }
    }
    expect(used).toBeGreaterThan(60);
  });

  it('keeps nothing past the reading, nor across two games', () => {
    const a = newGame(1), b = newGame(2); let n = 0; const ask = (s: typeof a) => once(s, 'n', () => ++n);
    expect([ask(a), ask(a)]).toEqual([1, 2]);
    reading(a, () => { expect([ask(a), ask(a)]).toEqual([3, 3]); expect(ask(b)).toBe(4); reading(b, () => { expect([ask(b), ask(b)]).toEqual([5, 5]); }); expect(ask(a)).toBe(3); reading(a, () => { expect(ask(a)).toBe(3); }); });
    expect(ask(a)).toBe(6);
    expect(() => reading(a, () => { throw new Error('x'); })).toThrow();
    expect([ask(a), ask(a)]).toEqual([7, 8]);
  });
});
