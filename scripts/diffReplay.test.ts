/** Cozy/Hardcore identity replay: DIFFREPLAY=1 DIFFREPLAY_OUT=/tmp/x.jsonl npx vitest run scripts/diffReplay.test.ts
 *  Plays the same seeded bot games on cozy and hardcore, hashes the state every 60 days with `version` stripped. Compare two runs (main vs branch) with diff. */
import { describe, it } from 'vitest';
import { appendFileSync } from 'node:fs';
import { play, siteFor, HOOKS, type Strategy } from './playtest.test';
import { DISASTERS, type DisasterKind } from '../src/sim/disaster';
import { REGION_IDS, PLAYABLE, type RegionId } from '../src/sim/regions';
import { hashState } from '../src/sim/soak/invariants';
import type { GameState } from '../src/sim/state';
const KINDS = Object.keys(DISASTERS) as DisasterKind[];
const REGIONS = REGION_IDS.filter(r => PLAYABLE.has(r)) as RegionId[];
const STRATS: Strategy[] = ['homestead', 'prepper', 'fortress', 'expert'];
const N = Number(process.env.DIFFREPLAY_N ?? 12), YEARS = Number(process.env.DIFFREPLAY_YEARS ?? 2);
const strip = (s: GameState) => { const c: Partial<GameState> = { ...s }; delete c.version; return c; };
describe.skipIf(!process.env.DIFFREPLAY)('cozy and hardcore identity replay', () => {
  it('writes hashes', { timeout: 3_000_000 }, () => {
    const out = process.env.DIFFREPLAY_OUT ?? '/tmp/diffreplay.jsonl';
    for (const diff of ['cozy', 'hardcore'] as const) for (let j = 0; j < N; j++) {
      const kind = KINDS[(j * 5) % KINDS.length], seed = 40_000 + j * 97, region = REGIONS[j % REGIONS.length], strat = STRATS[j % STRATS.length];
      process.env.DIFF = diff; delete process.env.RICH; delete process.env.START_MODE;
      const hashes: string[] = [];
      HOOKS.day = (s: GameState, day: number) => { if (day % 60 === 0) hashes.push(hashState(strip(s))); };
      let end = 'ok';
      try { const r = play(strat, kind, seed, 'medium', siteFor(seed, region), YEARS, 0); hashes.push(hashState(strip(r.s))); } catch (e) { end = 'err:' + String((e as Error).message).slice(0, 80); }
      appendFileSync(out, JSON.stringify({ diff, j, kind, seed, region, strat, end, hashes }) + '\n');
    }
    HOOKS.day = undefined;
  });
});
