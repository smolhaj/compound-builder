// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { OpStrip } from './OpStrip';
import type { OpItem } from '../../sim/operational';

const ops = [
  { id: 'shelter', label: 'Shelter', done: true, line: 'a roof' }, { id: 'water', label: 'Water', done: true, line: 'a well' },
  { id: 'power', label: 'Power', done: true, line: 'solar' }, { id: 'food', label: 'Food', done: true, line: 'stored' },
  { id: 'defense', label: 'Defense', done: false, line: 'none' },
] as unknown as OpItem[];

describe('OpStrip', () => {
  it('carries its own fraction on the first goal tier', () => {
    expect(renderToStaticMarkup(<OpStrip ops={ops} pick={() => {}} />)).toContain('Operational 4/5');
  });
  it('drops the fraction when a later tier ("Settle in: 2 of 6 done") is the card count, so one card never shows two counts', () => {
    const html = renderToStaticMarkup(<OpStrip later ops={ops} pick={() => {}} />);
    expect(html).not.toMatch(/\d\/\d/);
    expect(html).toContain('Basics to keep up');
  });
});
