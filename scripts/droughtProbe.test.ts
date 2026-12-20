/** Megadrought water trace (analysis, DROUGHT_PROBE=1): one line every 10 days after the hit for each bot and difficulty. Not part of the gate. */
import { describe, it } from 'vitest';
import { appendFileSync } from 'node:fs';
import { play, siteFor, HOOKS, type Strategy } from './playtest.test';
import { storageCapacity } from '../src/sim/utilities';
import { wellYield } from '../src/sim/effects';
import { wellWorkOf } from '../src/sim/droughtWell';
import type { GameState } from '../src/sim/state';
import { REGION_IDS, type RegionId } from '../src/sim/regions';

describe.skipIf(!process.env.DROUGHT_PROBE)('megadrought water trace', () => {
  it('traces', () => {
    const out = process.env.PROBE_OUT ?? '/tmp/drought-probe.txt';
    const strats = (process.env.PROBE_STRATS ?? 'homestead,prepper,fortress').split(',') as Strategy[];
    for (const diff of (process.env.PROBE_DIFFS ?? 'standard,hardcore').split(',')) for (const strat of strats) for (const seed of (process.env.PROBE_SEEDS ?? '20007').split(',').map(Number)) {
      process.env.DIFF = diff; delete process.env.RICH; delete process.env.START_MODE;
      appendFileSync(out, `\n=== ${diff} ${strat} seed ${seed}\n`);
      let last = -99;
      HOOKS.day = (s: GameState, day: number) => {
        const since = s.clock.t - s.disaster.hitAt;
        const win = process.env.PROBE_WIN?.split(',').map(Number);
        if (win ? since < win[0] || since > win[1] : since < -2 || day - last < (since < 30 ? 5 : 10)) return;
        last = day;
        const wells = s.structures.filter(x => x.kind.startsWith('well')).map(x => `${x.kind}:${x.stage}`).join('+') || 'none';
        const living = s.personState.filter(p => p.needs.died == null);
        const u = s.utilities;
        appendFileSync(out, `d${day} (${since.toFixed(0)}) $${Math.round(s.money)} wells ${wells} yield ${wellYield(s, 'well_drilled').toFixed(2)}/${wellYield(s, 'well_hand').toFixed(2)} work ${wellWorkOf(s)} stored ${Math.round(u.storedL)}/${storageCapacity(s)} jugs ${(s.stock.water_jugs ?? 0).toFixed(0)} trailer ${s.stock.water_trailer ?? 0} hp ${s.stock.hand_pump ?? 0} gwD ${s.site.gwDepth} creek ${s.site.creek ? 1 : 0} short ${Math.round(u.report.shortL)} use ${Math.round(u.report.useL)} track d${s.disaster.tracks.deliveries.toFixed(2)} b${s.disaster.tracks.banks.toFixed(2)} alive ${living.length}/${s.personState.length} maxdry ${Math.max(0, ...living.map(p => p.needs.dry ?? 0)).toFixed(1)} broken ${u.broken.length} pending ${s.gate.pending ? 1 : 0}${win ? ` report ${JSON.stringify(u.report)} log ${s.log.filter(l => l.t >= day - 1.1 && /water|well|pump|power|fire|grid|short/i.test(l.text)).map(l => l.text).join(' | ').slice(0, 400)}` : ''}\n`);
      };
      try {
        const r = play(strat, 'drought', seed, 'short', siteFor(seed, (process.env.PROBE_REGION as RegionId | undefined) ?? REGION_IDS[seed % REGION_IDS.length]), 0, 330);
        appendFileSync(out, `END ${r.ending} alive ${r.alive} causes ${r.causes} variant ${r.variant} site ${r.site}\n`);
      } catch (e) { appendFileSync(out, `THROW ${(e as Error).message}\n`); }
      HOOKS.day = undefined;
    }
  }, 3_600_000);
});

/** Who dies of 'other' (DEATH_PROBE=<kind>): the day, the injuries and the needs of everyone who dies, with the log lines of that day. */
describe.skipIf(!process.env.DEATH_PROBE)('death trace', () => {
  it('traces', () => {
    const out = process.env.PROBE_OUT ?? '/tmp/death-probe.txt', kind = process.env.DEATH_PROBE as never;
    for (const seed of (process.env.PROBE_SEEDS ?? '20007').split(',').map(Number)) {
      process.env.DIFF = process.env.PROBE_DIFF ?? 'hardcore'; delete process.env.RICH; delete process.env.START_MODE;
      appendFileSync(out, `\n=== ${kind} ${process.env.PROBE_STRAT ?? 'fortress'} seed ${seed}\n`);
      const seen = new Set<string>();
      HOOKS.day = (s: GameState, day: number) => {
        s.personState.forEach((ps, i) => {
          const n = ps.needs;
          if (n.died == null || seen.has(ps.id)) return;
          seen.add(ps.id);
          appendFileSync(out, `d${day} (${(s.clock.t - s.disaster.hitAt).toFixed(0)}) died ${s.people[i]?.first} age ${s.people[i]?.age} health ${n.health.toFixed(0)} hunger ${Math.round(n.hunger)} dry ${(n.dry ?? 0).toFixed(1)} chill ${(n.chill ?? 0).toFixed(1)} taken ${!!n.taken} hurt ${JSON.stringify(n.hurt)}\n  log: ${s.log.filter(l => l.t >= day - 1.5).map(l => l.text).slice(-8).join(' | ').slice(0, 900)}\n`);
        });
      };
      try {
        const r = play((process.env.PROBE_STRAT ?? 'fortress') as Strategy, kind, seed, 'short', siteFor(seed, (process.env.PROBE_REGION as RegionId | undefined) ?? REGION_IDS[seed % REGION_IDS.length]), 0, 400);
        appendFileSync(out, `END ${r.ending} alive ${r.alive} causes ${r.causes}\n`);
      } catch (e) { appendFileSync(out, `THROW ${(e as Error).message}\n`); }
      HOOKS.day = undefined;
    }
  }, 3_600_000);
});
