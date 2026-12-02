import { describe, it, expect } from 'vitest';
import { place } from '../raidTestKit';
import { survivalDay, survivalOf } from '../survivalCards';
import { cardInvariants, cardTurn, cardWatch, newCardLog, pickChainOption, seasonalStance, styleOf } from './cardBot';
import type { AskView } from '../threatChains';
import type { GameState } from '../state';

const view = (kind: string, opts: Array<[string, number]>, def: string): AskView => ({ chain: { kind } as never, title: '', text: '', options: opts.map(([id, usd]) => ({ id, label: id, hint: '', usd })), def, daysLeft: 5 });

describe('card bot policy', () => {
  it('maps strategies to styles and leaves idle alone', () => {
    expect(['prepper', 'fortress', 'homestead', 'careless', 'passive', 'idle'].map(styleOf)).toEqual(['careful', 'careful', 'competent', 'careless', 'passive', null]);
  });
  it('picks a chain option by style and budget, deterministically', () => {
    const g = { money: 10000 } as GameState;
    const v = view('hard_winter', [['repair', 1400], ['patch', 0], ['ignore', 0]], 'ignore');
    expect(pickChainOption(g, v, 'careful')).toBe('repair');
    expect(pickChainOption({ money: 2000 } as GameState, v, 'careful')).toBe(null);
    expect(pickChainOption(g, v, 'competent')).toBe('patch');         // repair is over 10 percent of the cash; patch is free
    expect(pickChainOption(g, v, 'careless')).toBe(null);
    expect(pickChainOption(g, v, 'passive')).toBe('repair');         // the first button, if it can pay
    expect(pickChainOption({ money: 100 } as GameState, v, 'passive')).toBe(null);
  });
  it('answers seasonal cards: careful says yes, careless and passive decline', () => {
    const e = { kind: 'seasonal', stances: ['opt_a', 'opt_b', 'turn_away'] as never, seasonal: { opts: [['a', ''], ['b', ''], ['no', '']] as Array<[string, string]> } };
    let n = 0;
    expect(seasonalStance('careful', e, () => n++)).toBe('opt_a');
    expect(seasonalStance('competent', e, () => n++)).toBe('opt_b');
    expect(seasonalStance('passive', e, () => n++)).toBe('turn_away');
    expect(seasonalStance('careful', { ...e, kind: 'raid' }, () => n++)).toBe(null);
  });
  it('takes the famine levers through the real action and closes the card; invariants hold', () => {
    const g = place(3, 'standard', 'bare');
    g.gate.pending = null; g.gate.incoming = undefined as never;
    g.clock.t = g.disaster.hitAt + 400;
    const sv = survivalOf(g) ?? undefined;
    expect(sv).toBeUndefined();
    survivalDay(g);
    const L = newCardLog();
    cardWatch(g, L);
    cardTurn(g, 'competent', L);
    expect(survivalOf(g)?.card).toBeUndefined();
    cardInvariants(g, L);
    expect(L.bugs).toEqual([]);
  });
});
