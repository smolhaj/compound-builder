import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
// @ts-expect-error plain .mjs script without types
import { buildIndex } from './decisionsIndex.mjs';

describe('docs/DECISIONS_INDEX.md', () => {
  it('is fresh (run `npm run decisions:index` after editing docs/DECISIONS.md)', () => {
    const md = readFileSync(new URL('../docs/DECISIONS.md', import.meta.url), 'utf8');
    const onDisk = readFileSync(new URL('../docs/DECISIONS_INDEX.md', import.meta.url), 'utf8');
    const want: string = buildIndex(md);
    if (onDisk !== want) {
      const a = onDisk.split('\n'), b = want.split('\n');
      let i = 0; while (i < a.length && a[i] === b[i]) i++;
      throw new Error(`docs/DECISIONS_INDEX.md is stale (first difference at line ${i + 1}: file "${(a[i] ?? '').slice(0, 80)}", log says "${(b[i] ?? '').slice(0, 80)}"). Run \`npm run decisions:index\`.`);
    }
    expect(want.length).toBeGreaterThan(1000);
  });
});
