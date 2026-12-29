/**
 * Wealthy places over 30 years, with and without the legacy works (measurement only, off by default; docs/depth/legacy_projects.md).
 * Game j has the same world (region, disaster, seed, difficulty) in both arms; LEGACY=1 lets the bot start and pay for the works once they open.
 *
 *   LEGACYLONG=20 LEGACYLONG_YEARS=30 [LEGACY=1] [LEGACYLONG_IDS=0,3] [HARNESS_RESUME=1 HARNESS_UNTIL=<ms>] LEGACYLONG_OUT=/tmp/legacy.jsonl npx vitest run scripts/legacyLong.test.ts
 */
import { describe, expect, it } from 'vitest';
import { appendFileSync } from 'node:fs';
import { play, siteFor, HOOKS } from './playtest.test';
import { REGION_IDS, PLAYABLE, type RegionId } from '../src/sim/regions';
import { SURPRISE_POOL, type DisasterKind } from '../src/sim/disaster';
import { mulberry32 } from '../src/sim/rng';
import { isFinished } from '../src/sim/construction';
import type { GameState } from '../src/sim/state';
import { doneKeys, timeUp } from './harnessResume';

const N = Number(process.env.LEGACYLONG ?? 0), YEARS = Number(process.env.LEGACYLONG_YEARS ?? 30);
const DIFFS = ['standard', 'cozy', 'standard', 'hardcore'] as const;
const REGIONS = REGION_IDS.filter(r => PLAYABLE.has(r)) as RegionId[];

function runOne(j: number) {
  const r = mulberry32(j * 104729 + 7), seed = 7000 + j, diff = DIFFS[j % 4], region = REGIONS[j % REGIONS.length];
  const kind = SURPRISE_POOL[Math.floor(r() * SURPRISE_POOL.length)] as DisasterKind;
  process.env.DIFF = diff; process.env.LIFESTYLE = 'fulltime'; process.env.FUNDS ??= '1500000';
  const at: Record<string, { cash: number; alive: number; dead: number; built: number }> = {};
  const quiet = { before12: 0, after12: 0, days12: 0 };
  let dead10 = 0, lastAsk = '', sawCard = false, established: number | null = null, hash10 = 0;
  const alive = (s: GameState) => s.personState.filter(p => p.needs.died == null && !p.needs.left).length, dead = (s: GameState) => s.personState.filter(p => p.needs.died != null).length;
  HOOKS.gate = () => { sawCard = true; };
  HOOKS.day = (s, day) => {
    if (day % 365 === 0 && [1, 5, 10, 12, 15, 20, 25, 30].includes(day / 365)) at[day / 365] = { cash: Math.round(s.money), alive: alive(s), dead: dead(s), built: s.structures.filter(isFinished).length };
    if (day <= 3650) dead10 = dead(s);
    if (day === 3650) { let h = 0; const t = JSON.stringify({ ...s, version: 0 }); for (let i = 0; i < t.length; i++) h = (Math.imul(h, 31) + t.charCodeAt(i)) | 0; hash10 = h; }
    if (s.lineage.established && established === null) established = +(day / 365).toFixed(1);
    const ask = s.weekly?.ask ? `w${s.weekly.ask.kind}@${s.weekly.ask.week}` : '', ch = s.lineage?.chain?.ask ? `c${s.lineage.chain.kind}@${s.lineage.chain.ask.due}` : '', key = ask + ch;
    const card = sawCard || (key !== '' && key !== lastAsk); sawCard = false; if (key) lastAsk = key;
    const busy = card || s.structures.some(x => !isFinished(x) && !x.unplaced) || s.orders.some(o => o.status === 'ordered');
    if (day < 12 * 365) { if (!busy) quiet.before12++; } else { quiet.days12++; if (!busy) quiet.after12++; }
  };
  const t0 = Date.now(); let res: ReturnType<typeof play> | undefined, err: string | undefined;
  try { res = play('expert', kind, seed, 'medium', siteFor(seed, region), YEARS); } catch (e) { err = String((e as Error).stack ?? e).slice(0, 500); } finally { HOOKS.day = HOOKS.gate = undefined; }
  const s = res?.s;
  return { j, arm: process.env.LEGACY ? 'after' : 'before', seed, diff, region, kind, err, ending: res?.ending, days: s ? Math.floor(s.clock.t) : 0, established, founded: s?.lineage.founded?.year ?? null, at, dead10, hash10, dead: s ? dead(s) : null, alive: s ? alive(s) : null, quiet, causes: res?.causes, end: res?.endMoney, bugs: res?.bugs, ms: Date.now() - t0 };
}

describe.skipIf(!N)('wealthy places, 30 years', () => {
  it('plays them', () => {
    const out = process.env.LEGACYLONG_OUT ?? '/tmp/legacylong.jsonl', done = doneKeys(out, (g: { j: number; arm: string }) => `${g.arm}:${g.j}`), arm = process.env.LEGACY ? 'after' : 'before';
    let n = 0;
    for (const j of process.env.LEGACYLONG_IDS?.split(',').map(Number) ?? Array.from({ length: N }, (_, i) => i)) { if (timeUp()) break; n++; if (!done.has(`${arm}:${j}`)) appendFileSync(out, JSON.stringify(runOne(j)) + '\n'); }
    expect(n).toBeGreaterThan(0);
  }, 24 * 3_600_000);
});
