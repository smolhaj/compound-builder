/**
 * "Close the ring" on real saves: what it would lay, what it costs, whether it counts once it stands, and whether the drive has its gate.
 *   SAVES=a.json,b.json OUT=/tmp/ring.txt npx vitest run scripts/zz.test.ts
 */
import { it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import type { Pt } from '../src/sim/perimeter';
import { importJson } from '../src/sim/save/migrations';
import { cutRoadGates, ungatedCrossings } from '../src/sim/roadGate';
import { roadPlanFor } from '../src/sim/roadState';
import { accessFromPlan } from '../src/game/region/access';
import { planCloseRing, layCloseRing, closeRingProblem } from '../src/sim/closeRing';
import { ringCount } from '../src/sim/rings';
it.skipIf(!process.env.SAVES)('the ring order on saves', () => {
  let o = '';
  for (const f of process.env.SAVES!.split(',')) {
    const g = importJson(readFileSync(f, 'utf8')), d = accessFromPlan(roadPlanFor(g.site, g.seed)).drive as Pt[], geo = { drive: d };
    const t = performance.now(), why = closeRingProblem(g, geo), ms = performance.now() - t, p = planCloseRing(g, geo);
    o += `${f} count ${ringCount(g)} why ${why} ${ms.toFixed(1)}ms runs ${p.runs.length} $${p.cost} ${JSON.stringify(p.runs[0]?.pts.map(q => q.map(v => +v.toFixed(1))))}\n`;
    const n = layCloseRing(g, geo);
    if (n) { cutRoadGates(g, d); for (const r of g.perimeter) if (r.finishedAt === null) r.finishedAt = g.clock.t; o += `   laid ${n}, count when up ${ringCount({ ...g })}, ungated ${ungatedCrossings(g, d).length}\n`; }
  }
  writeFileSync(process.env.OUT ?? '/tmp/ring.txt', o);
});
