/**
 * Final-state hashes of 20 seeded games (all three difficulties), two years each, stepped in a mix of frame-sized and day-sized chunks.
 *   SIMHASH_OUT=/tmp/x.txt npx vitest run scripts/stepDeterminism.test.ts
 * Run it before and after a change to step() and diff the two files: they must be identical.
 */
import { describe, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { newGame } from '../src/sim/state';
import type { Difficulty } from '../src/sim/state';
import { step } from '../src/sim/engine';
import { hashState } from '../src/sim/soak/invariants';

const D: Difficulty[] = ['cozy', 'standard', 'hardcore'];
describe.skipIf(!process.env.SIMHASH_OUT)('step determinism', () => {
  it('20 games x 2 years', () => {
    const rows: string[] = [];
    for (let i = 0; i < 20; i++) {
      const diff = D[i % 3];
      let g = newGame(100 + i, 105, 2027, { difficulty: diff });
      const chunks = [0.0105, 0.37, 1, 0.02, 2.5];
      let k = 0;
      while (g.clock.t < 2 * 365 && !g.ending) { g = step(g, chunks[k++ % chunks.length]); }
      rows.push(`${100 + i} ${diff} t=${g.clock.t.toFixed(4)} ${g.ending ? 'ended' : 'alive'} ${hashState(g)}`);
    }
    writeFileSync(process.env.SIMHASH_OUT!, rows.join('\n') + '\n');
  }, 1800000);
});
