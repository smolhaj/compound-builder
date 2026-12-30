/**
 * Final-state hashes of 20 seeded games (all three difficulties), two years each, stepped in a mix of frame-sized and day-sized chunks.
 *   SIMHASH_OUT=/tmp/x.txt npx vitest run scripts/stepDeterminism.test.ts
 * Run it before and after a change to step() and diff the two files: they must be identical.
 */
import { describe, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { newGame } from '../src/sim/state';
import type { Difficulty } from '../src/sim/difficulty';
import { step } from '../src/sim/engine';
import { hashState } from '../src/sim/soak/invariants';
import { fastClone, findCloneHazards } from '../src/sim/fastClone';
import { place, LAYOUTS } from '../src/sim/raidTestKit';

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
      const hz = findCloneHazards(g); if (hz.length) throw new Error(`clone hazards in game ${100 + i}: ${hz.slice(0, 5).join(' | ')}`);
      if (hashState(fastClone(g)) !== hashState(g)) throw new Error(`fastClone differs in game ${100 + i}`);
      rows.push(`${100 + i} ${diff} t=${g.clock.t.toFixed(4)} ${g.ending ? 'ended' : 'alive'} ${hashState(g)}`);
    }
    writeFileSync(process.env.SIMHASH_OUT!, rows.join('\n') + '\n');
  }, 1800000);
  // developed compounds (walls, gates, towers, buildings), so enclosure and the ring rules are exercised: 3 difficulties x every layout, 150 days
  it('developed compounds x 150 days', () => {
    const rows: string[] = [];
    const kinds = ['lodge', 'greenhouse_heated', 'garden', 'orchard', 'solar_farm', 'battery_bank', 'watchtower_wood', 'barn', 'workshop'];
    for (const [li, layout] of LAYOUTS.entries()) for (const diff of D) {
      let g = place(200 + li, diff, layout);
      kinds.forEach((k, i) => g.structures.push({ id: `x${i}`, kind: k as never, x: -10 + (i % 4) * 6, z: -8 + Math.floor(i / 4) * 7, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 }));
      const end = g.clock.t + 150, chunks = [0.0105, 0.37, 1, 0.02, 2.5];
      let k = 0;
      while (g.clock.t < end && !g.ending) g = step(g, chunks[k++ % chunks.length]);
      const hz = findCloneHazards(g); if (hz.length) throw new Error(`clone hazards in ${layout} ${diff}: ${hz.slice(0, 5).join(' | ')}`);
      rows.push(`${layout} ${diff} t=${g.clock.t.toFixed(4)} ${g.ending ? 'ended' : 'alive'} ${hashState(g)}`);
    }
    writeFileSync(process.env.SIMHASH_OUT!.replace(/(\.\w+)?$/, '.dev$1'), rows.join('\n') + '\n');
  }, 1800000);
});
