import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { KIT } from '../game/buildkit/kit';
import { sentenceName } from './kindName';

/** Files that may spell a non-building kind (a weather kind, a breach method) with the plain underscore swap, with the reason. */
const ALLOWED: Record<string, string> = {
  'src/sim/kindName.ts': 'the fallback itself',
  'src/sim/compoundBoard.ts': 'weather kinds, not buildings',
  'src/ui/CutsceneOverlay.tsx': 'breach methods, not buildings',
};

function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p, out); else if (/\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f)) out.push(p); }
  return out;
}

describe('building names in player text', () => {
  it('no player-facing line spells a building by swapping the underscores of its kind id', () => {
    const bad = walk('src').filter(f => !(f in ALLOWED) && /\bkind\.replace\(\/_\/g, ' '\)/.test(readFileSync(f, 'utf8')));
    expect(bad).toEqual([]);
  });
  it('a shelf name is used, lowered for a sentence, and never an id with an underscore', () => {
    expect(sentenceName('well_drilled')).toBe('drilled well & pump house');
    for (const k of Object.keys(KIT)) expect(sentenceName(k)).not.toMatch(/_/);
  });
});
