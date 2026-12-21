import { describe, it, expect } from 'vitest';
import { foldChronicle, foldedText } from './chronicleFold';
import type { ChronicleEntry } from './lineage';

const E = (year: number, kind: ChronicleEntry['kind'], text: string): ChronicleEntry => ({ t: year * 365, year, kind, text });

describe('foldChronicle', () => {
  it('folds identical lines in a year into one with a count, keeping first-seen order', () => {
    const f = foldChronicle([E(5, 'threat', 'Ruth fell in the yard.'), E(5, 'birth', 'A baby.'), E(5, 'threat', 'Ruth fell in the yard.'), E(5, 'threat', 'Ruth fell in the yard.')]);
    expect(f.map(foldedText)).toEqual(['Ruth fell in the yard. (3 times)', 'A baby.']);
  });
  it('keeps the same line in different years apart and single lines exact', () => {
    expect(foldChronicle([E(5, 'threat', 'x'), E(6, 'threat', 'x')]).map(foldedText)).toEqual(['x', 'x']);
  });
  it('never folds era, milestone or retire lines', () => {
    expect(foldChronicle([E(5, 'era', 'a'), E(5, 'era', 'a'), E(5, 'milestone', 'm'), E(5, 'milestone', 'm')])).toHaveLength(4);
  });
  it('merges mentor lines in a year', () => {
    const w = (a: string, b: string) => E(7, 'bond', `${a} has taken ${b} under their wing, showing them the trade.`);
    const f = foldChronicle([w('Ada', 'Hazel'), w('Ada', 'Edna'), w('Ruth', 'Hazel'), w('Tom', 'Edna')]);
    expect(f).toHaveLength(1);
    expect(f[0].text).toBe('Ada, Ruth and Tom have taken Hazel and Edna under their wing, showing them the trade.');
  });
  it('leaves one mentor line untouched', () => {
    const t = 'Ada has taken Hazel under their wing, showing them the trade.';
    expect(foldChronicle([E(7, 'bond', t)])[0].text).toBe(t);
  });
  it('does not mutate the stored log', () => {
    const src = [E(1, 'bond', 'Ada has taken Hazel under their wing, showing them the trade.'), E(1, 'bond', 'Ada has taken Edna under their wing, showing them the trade.')];
    const copy = JSON.stringify(src);
    foldChronicle(src);
    expect(JSON.stringify(src)).toBe(copy);
  });
});
