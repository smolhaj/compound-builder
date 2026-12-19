import { describe, it, expect } from 'vitest';
import { KIT } from '../game/buildkit/kit';
import { sentenceName } from './kindName';

/** Files that may spell a non-building kind (a weather kind, a breach method) with the plain underscore swap, with the reason. */
const ALLOWED: Record<string, string> = {
  'src/sim/kindName.ts': 'the fallback itself',
  'src/sim/compoundBoard.ts': 'weather kinds, not buildings',
  'src/ui/CutsceneOverlay.tsx': 'breach methods, not buildings',
};

const FILES = import.meta.glob<string>('/src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true });

describe('building names in player text', () => {
  it('no player-facing line spells a building by swapping the underscores of its kind id', () => {
    const bad = Object.entries(FILES).filter(([f, src]) => !/\.test\.tsx?$/.test(f) && !(f.slice(1) in ALLOWED) && /\bkind\.replace\(\/_\/g, ' '\)/.test(src)).map(([f]) => f);
    expect(bad).toEqual([]);
  });
  it('a shelf name is used, lowered for a sentence, and never an id with an underscore', () => {
    expect(sentenceName('well_drilled')).toBe('drilled well & pump house');
    for (const k of Object.keys(KIT)) expect(sentenceName(k)).not.toMatch(/_/);
  });
});
