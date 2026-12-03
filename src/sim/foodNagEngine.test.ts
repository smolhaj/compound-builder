import { describe, expect, it } from 'vitest';
import { newGame } from './state';
import { step } from './engine';
import { emptyStock } from './materials';
import { whatToDo } from './whatToDo';
import { foodNagFolded } from './nagSnooze';
import { LONG_TEST_MS } from '../testTime';

describe('the thin-shelf nag through the real engine', () => {
  it('shows with a one-tap order for the first days, folds with one Log line, and stays folded', { timeout: LONG_TEST_MS }, () => {
    let g = newGame(5); g.structures = []; g.perimeter = []; g.stock = emptyStock(); g.orders = []; g.money = 250_000; g.stock.staples = 0;
    g.gate.next = 1e9; delete g.gate.waves;
    const shows = () => whatToDo(g, { goalsClosed: 'dismissed' }).rows.some(r => r.id === 'alarm:food');
    g = step(g, 3);
    expect(shows()).toBe(true);
    g = step(g, 12);
    expect(foodNagFolded(g)).toBe(true);
    expect(shows()).toBe(false);
    expect(g.log.filter(l => /still thin/.test(l.text))).toHaveLength(1);
    g = step(g, 20);
    expect(shows()).toBe(false);
    expect(g.log.filter(l => /still thin/.test(l.text))).toHaveLength(1);
  });
});
