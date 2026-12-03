import { describe, expect, it } from 'vitest';
import { goodCount, shortWords } from './negotiation';
import { queueCards, MAX_CARDS } from './feedbackDiff';

describe('greyed parley terms and the card queue', () => {
  it('says what a term needs and what you have', () => {
    expect(shortWords({ canned: 18 }, { canned: 6 })).toBe('needs 18 cases of canned food (you have 6)');
    expect(shortWords({ canned: 1, fuel: 1 }, { canned: 0, fuel: 0 })).toBe('needs 1 case of canned food (you have 0), 1 can of fuel (you have 0)');
    expect(shortWords({ canned: 2 }, { canned: 5 })).toBeNull();
    expect(goodCount('canned', 1)).toBe('1 case of canned food');
  });
  it('a long wait behind an open drawer keeps the card on screen and the newest few', () => {
    const cards = Array.from({ length: 12 }, (_, i) => ({ id: `m${i}`, title: `t${i}`, line: '', points: 0, flash: [] }));
    const q = queueCards([], cards);
    expect(q.length).toBe(MAX_CARDS);
    expect(q[0].id).toBe('m0');
    expect(q[q.length - 1].id).toBe('m11');
  });
});
