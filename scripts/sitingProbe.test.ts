/** Siting probe (SITING=1): legacy vs scored starter siting over lot kinds x seeds x regions; writes SITING_OUT (json). */
import { creekOff } from '../src/sim/creekLine';
import { describe, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { makeLotSite } from '../src/sim/lotListing';
import { REGION_LOTS } from '../src/sim/lotListing';
import { makeScene } from '../src/sim/sceneAudit';
import { planStarter } from '../src/sim/starterCompound';
import { Ground, homeProblem, readout, siteScore, spurOf } from '../src/sim/siting';
import type { LotKind } from '../src/sim/lots';
import type { RegionId } from '../src/sim/regions';

const on = !!process.env.SITING;
describe.runIf(on)('siting probe', () => {
  it('sweep', { timeout: 3_600_000 }, () => {
    const seeds = (process.env.SITING_SEEDS ?? '1,2,3').split(',').map(Number);
    const out: unknown[] = [];
    const regions = (process.env.SITING_REGIONS ?? 'mountain_west,appalachia,pnw,north_woods').split(',') as RegionId[];
    for (const region of regions) {
      const kinds = (process.env.SITING_CUT ? ['hillside'] : Object.keys(REGION_LOTS[region]?.kinds ?? {})) as LotKind[];
      for (const kind of kinds) for (const ls of seeds) {
        const site = makeLotSite({ region, kind, seed: ls * 5 + 1, relief: region === 'north_woods' ? 3 : 8, acres: 40, elevM: 1800, cutbank: !!process.env.SITING_CUT });
        const sc = makeScene(site, 7 + ls, `${region}/${kind}/${ls}`);
        sc.g.money = 600_000;
        const geo = { creekZ: (x: number) => sc.parcel.creek.zAt(x), creekOff: (x: number, z: number) => creekOff(sc.parcel.creek, x, z), creekHalf: sc.parcel.creek.halfWidth, roadGate: [sc.access.gate.x, sc.access.gate.z] as [number, number], drive: sc.access.drive, center: [sc.camp.x, sc.camp.z] as [number, number], ground: (x: number, z: number) => sc.parcel.natural(x, z).h };
        const G = new Ground(sc.query), yard = { x: sc.access.yard.x, z: sc.access.yard.z };
        const rec: Record<string, unknown> = { label: sc.label, camp: [sc.camp.x, sc.camp.z] };
        for (const mode of ['legacy', 'scored'] as const) {
          const t0 = process.cpuUsage().user / 1000;
          const p = planStarter(sc.g, { query: sc.query, geo, legacy: mode === 'legacy' });
          const ms = Math.round(process.cpuUsage().user / 1000 - t0);   // CPU ms, not wall: the machine is shared
          const hp = p.pieces.find(x => x.key === 'home' && !x.later);
          if (!hp) { rec[mode] = { problem: p.problem ?? 'no home', ms, placed: p.pieces.filter(x => !x.later).length }; continue; }
          const r = readout(G, site.home, hp.x, hp.z), sp = spurOf(G, yard, hp.x, hp.z);
          rec[mode] = { ms, home: [hp.x, hp.z], placed: p.pieces.filter(x => !x.later).length, later: p.pieces.filter(x => x.later).map(x => x.key + ':' + (x.laterWhy ?? '').slice(0, 30)), yardLater: p.yard?.later ?? null, problem: homeProblem(G, site.home, hp.x, hp.z, yard), score: siteScore(r, sp.lenU, sp.maxGrade), fromCamp: Math.hypot(hp.x - sc.camp.x, hp.z - sc.camp.z), r, spur: sp, pieces: p.pieces.filter(x => !x.later).map(x => [x.key, x.x, x.z, x.rot]) };
        }
        let any: { x: number; z: number; sc: number } | null = null;
        for (let x = 6; x < 62; x += 3) for (let z = 6; z < 62; z += 3) {
          if (G.wet(x, z) || G.slope(x, z) > 0.1 || homeProblem(G, site.home, x, z, yard)) continue;
          const sp = spurOf(G, yard, x, z), sc2 = siteScore(readout(G, site.home, x, z), sp.lenU, sp.maxGrade);
          if (!any || sc2 > any.sc) any = { x, z, sc: sc2 };
        }
        rec.any = any && { ...any, d: Math.hypot(any.x - sc.camp.x, any.z - sc.camp.z) };
        out.push(rec);
        const dbg = (o: unknown) => (o ?? {}) as { score?: number; problem?: string; fromCamp?: number; ms?: number };
        const L = dbg(rec.legacy), S = dbg(rec.scored);
        console.log(sc.label, JSON.stringify({ l: L.score?.toFixed?.(1), lp: L.problem, s: S.score?.toFixed?.(1), sp: S.problem, mv: S.fromCamp?.toFixed?.(1), ms: S.ms }));
      }
    }
    writeFileSync(process.env.SITING_OUT ?? '/tmp/claude-0/siting.json', JSON.stringify(out));
  });
});
