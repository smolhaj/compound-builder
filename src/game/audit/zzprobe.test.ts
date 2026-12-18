import { it } from 'vitest';
import { buildAuditWorld } from './harness';
import { makeLotSite } from '../../sim/lotListing';
import { planRun } from '../../sim/perimeter';
import { portalCuttings } from '../terrain/portalCuts';
it('probe', { timeout: 300_000 }, () => {
  const a = buildAuditWorld(makeLotSite({ kind: 'hillside', seed: 8, acres: 40, relief: 9, region: 'pnw', cutbank: true, elevM: 600 }), 7, 'bare', 1, 'medium');
  planRun(a.g, 'rock_tunnel', [[28, 18], [12, 54]], []);
  for (const r of a.g.perimeter) { r.done = r.hours; r.supplied = true; r.finishedAt = 0; }
  a.world.syncPerimeter(a.g.perimeter, a.g.clock.t);
  const nat = (x: number, z: number) => a.world.parcel.natural(x, z).h;
  const cuts = portalCuttings(a.g.perimeter, nat);
  console.log(JSON.stringify(cuts.map(c => ({ ...c, bbox: undefined }))));
  for (const c of cuts) {
    const row: string[] = [];
    for (let s = -1; s <= c.len + 1.5; s += 0.25) { const x = c.x + c.dx * s, z = c.z + c.dz * s; row.push(`${s.toFixed(2)}: nat ${nat(x, z).toFixed(2)} gnd ${a.world.groundAt(x, z).toFixed(2)}`); }
    console.log('end', c.end, '\n' + row.join('\n'));
  }
});
