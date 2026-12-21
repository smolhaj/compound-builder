import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// A QA script that pins the view clock by hand (setTimeOfDay enters photo mode, which stops the sim clock syncing the drawn day) and also
// edits clock.startDoy must go through scripts/seasonQa.mjs, or its 'July' frames are the new game's April 15 (shots67).
describe('QA scripts set the drawn season through seasonQa', () => {
  it('no script pairs setTimeOfDay with a bare clock.startDoy edit', () => {
    const bad: string[] = [];
    for (const f of readdirSync('scripts').filter(n => n.endsWith('.mjs') && n !== 'seasonQa.mjs')) {
      const s = readFileSync(`scripts/${f}`, 'utf8');
      if (/clock\.startDoy\s*=(?!=)/.test(s) && /setTimeOfDay/.test(s) && !/setDayOfYear|seasonQa/.test(s) && !/setSeasonMode/.test(s)) bad.push(f);
    }
    expect(bad).toEqual([]);
  });
});
