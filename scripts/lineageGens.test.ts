/**
 * Generations reached in an idealized long run: the family is never short of food, water or safety (only old age, childbirth and
 * the lineage rules act), 45 years, 200 seeds. A ceiling for a competent run, not a forecast.
 *   LINEAGE_GENS=1 npx vitest run scripts/lineageGens.test.ts
 */
import { describe, it } from 'vitest';
import { appendFileSync } from 'node:fs';
import { newGame } from '../src/sim/state';
import { lineageDay } from '../src/sim/lineage';

describe.skipIf(!process.env.LINEAGE_GENS)('generations in a safe long run', () => {
  it('reports', () => {
    const N = 200, YEARS = 45;
    let anyBirth = 0, grand = 0, born = 0, g4 = 0, couples = 0;
    for (let seed = 1; seed <= N; seed++) {
      const g = newGame(seed);
      g.disaster.tracks.law = 1; g.disaster.tracks.stores = 1; g.disaster.tracks.banks = 1;
      for (let d = 1; d <= 365 * YEARS; d++) { g.clock.t = d; lineageDay(g); }
      const b = g.people.filter(p => p.bornHere);
      born += b.length; if (b.length) anyBirth++;
      const maxGen = Math.max(0, ...g.people.map(p => p.gen ?? 0));
      if (maxGen >= 3) grand++; if (maxGen >= 4) g4++;
      couples += g.people.filter(p => p.partner).length / 2;
    }
    appendFileSync(process.env.LINEAGE_GENS_OUT ?? '/tmp/gens.txt', `GENS seeds=${N} years=${YEARS} anyBirth=${anyBirth} reachedGen3(grandchild)=${grand} reachedGen4=${g4} bornTotal=${born} couplesEnd=${couples}` + '\n');
  }, 600_000);
});
