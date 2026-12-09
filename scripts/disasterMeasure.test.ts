/** Measurement only (off by default): expert bot, Standard, wildfire and drought worlds on fixed seeds. DMEAS=12 DMEAS_OUT=/tmp/x.jsonl npx vitest run scripts/disasterMeasure.test.ts */
import { describe, expect, it } from 'vitest';
import { appendFileSync } from 'node:fs';
import { play, siteFor } from './playtest.test';
import { REGION_IDS, PLAYABLE, type RegionId } from '../src/sim/regions';
import type { DisasterKind } from '../src/sim/disaster';
const N = Number(process.env.DMEAS ?? 0), DAYS = Number(process.env.DMEAS_DAYS ?? 730);
const REGIONS = REGION_IDS.filter(r => PLAYABLE.has(r)) as RegionId[];
describe.skipIf(!N)('disaster measure', () => {
  it('plays', () => {
    for (const kind of (process.env.DMEAS_KINDS ?? 'wildfire,drought,dam_flood').split(',') as DisasterKind[]) for (let j = 0; j < N; j++) {
      const seed = 9100 + j, region = REGIONS[j % REGIONS.length];
      process.env.DIFF = process.env.DMEAS_DIFF ?? 'standard'; process.env.LIFESTYLE = 'fulltime';
      const site = siteFor(seed, region);
      const res = play('expert', kind, seed, 'short', site, 0, DAYS), s = res.s;
      const alive = s.personState.filter(p => p.needs.died == null).length;
      appendFileSync(process.env.DMEAS_OUT ?? '/tmp/dmeas.jsonl', JSON.stringify({ kind, j, region, size0: s.personState.length, alive, ending: res.ending, hungry: res.hungry, causes: res.causes, burned: s.structures.filter(x => x.finishedAt === null && x.stage !== undefined).length, endMoney: Math.round(res.endMoney ?? 0), animals: ['goat','cow','pig','steer','rabbit','sheep'].reduce((a, k) => a + Math.floor((s.stock as unknown as Record<string, number>)[k] ?? 0), 0), claim: ((s.disaster.fx?.aftermath as { claim?: string } | undefined)?.claim) ?? null, ruined: Object.values(((s.disaster.fx?.physical as { damage?: Record<string, { level: number }> } | undefined)?.damage) ?? {}).filter(r => r.level >= 2).length }) + '\n');
    }
    expect(true).toBe(true);
  }, 3_600_000);
});
