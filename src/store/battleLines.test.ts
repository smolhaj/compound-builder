import { describe, expect, it } from 'vitest';
import { shownLines } from './battleStore';

describe('shownLines', () => {
  const L = [
    { text: 'Somebody is on their knees beside the wounded.', t: 10 },
    { who: 'h_a', text: 'Hold on.', t: 12 },
    { text: 'Elena and Maya dig the grave.', t: 30 },
  ];
  it('in the wake only the latest narration stays (the older caption is stale)', () => {
    expect(shownLines(L, 40, true).map(l => l.text)).toEqual(['Elena and Maya dig the grave.']);
  });
  it('speech leaves after its time; narration outside a wake times out too', () => {
    expect(shownLines(L, 13, true).map(l => l.text)).toEqual(['Hold on.', 'Elena and Maya dig the grave.']);
    expect(shownLines(L, 200, false)).toEqual([]);
  });
});
