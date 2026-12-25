import { it } from 'vitest';
import { readFileSync, appendFileSync } from 'node:fs';
import { importJson } from '../src/sim/save/migrations';
import { ungatedCrossings, crossings, cutRoadGates } from '../src/sim/roadGate';
import { roadPlanFor } from '../src/sim/roadState';
import { accessFromPlan } from '../src/game/region/access';
import { planCloseRing, layCloseRing, closeRingRect } from '../src/sim/closeRing';
import { ringCount } from '../src/sim/rings';
const L = (...a: any[]) => appendFileSync('/tmp/claude-0/ring166/zz.txt', a.join(' ') + '\n');
it('x', () => {
  for (const f of ['v160-s2-y1','v160-s2-y2','gp-s3-y6','gp-s3-y12','app-s1-y6','app-s1-y12','oz-m1','mw-m1','plains-m1']) {
    const s = importJson(readFileSync(`/tmp/claude-0/regress160/saves/${f}.json`, 'utf8')) as any; const g = s.game ?? s;
    const d = accessFromPlan(roadPlanFor(g.site, g.seed)).drive as any;
    L(f, g.site.region, 'day', g.clock.t|0, 'ungated', ungatedCrossings(g, d).map((u: any) => [u.run.id, u.run.kind, u.crossing.x.toFixed(1), u.crossing.z.toFixed(1)]).join(';'), 'rings', ringCount(g));
    L(' rect', JSON.stringify(closeRingRect(g)), 'homes', JSON.stringify(g.structures.filter((q:any)=>/cabin|house|home|earth/.test(q.kind)).map((q:any)=>[q.kind,q.x,q.z])));
    for (const r of g.perimeter) L('  ', r.id, r.kind, r.finishedAt !== null, JSON.stringify(r.pts.map((p: any) => p.map((v: number) => +v.toFixed(1)))), 'gates', r.gates.length);
    const p = planCloseRing(g, { drive: d }); L(' plan', p.cost, p.gateNote, p.runs.map((r: any) => JSON.stringify(r.pts.map((q: any) => q.map((v: number) => +v.toFixed(1)))) + r.gates.length).join(' '));
    const n = cutRoadGates(g, d); L(' cut', n, 'left', ungatedCrossings(g, d).length);
  }
});
