/**
 * Mid-game flatness harness (measurement only, off by default). Plays seeded games with the expert or the passive ("lazy") bot and counts,
 * per year after the first hit: decision cards (gate encounters, weekly asks, chain asks), repeats of the same card inside 365 days,
 * sampled days where "What to do now" has no row with a button, days its top row has not changed for 60+ days, idle-cash months, and goal progress.
 *
 *   MIDFLAT=24 MIDFLAT_STYLE=expert|passive [MIDFLAT_FROM=0] [MIDFLAT_YEARS=10] [MIDFLAT_DIFFS=standard,cozy] MIDFLAT_OUT=/tmp/mid.jsonl npx vitest run scripts/midFlat.test.ts
 * Game j has the same world (region, lifestyle, disaster, seed) for every style. See docs/review/MID_GAME.md.
 */
import { describe, expect, it } from 'vitest';
import { appendFileSync } from 'node:fs';
import { play, siteFor, HOOKS, type Strategy } from './playtest.test';
import { REGION_IDS, PLAYABLE, type RegionId } from '../src/sim/regions';
import { SURPRISE_POOL, type DisasterKind } from '../src/sim/disaster';
import { mulberry32 } from '../src/sim/rng';
import { whatToDo } from '../src/sim/whatToDo';
import { idleCash } from '../src/sim/idleCash';
import { midGoals } from '../src/sim/midGoals';
import { peaceGoals } from '../src/sim/peaceProjects';
import type { GameState } from '../src/sim/state';

const N = Number(process.env.MIDFLAT ?? 0), FROM = Number(process.env.MIDFLAT_FROM ?? 0), YEARS = Number(process.env.MIDFLAT_YEARS ?? 10);
const STYLE = process.env.MIDFLAT_STYLE ?? 'expert';
const STRAT: Strategy = STYLE === 'passive' ? 'passive' : STYLE === 'average' ? 'homestead' : 'expert';
const DIFFS = ['cozy', 'standard', 'hardcore'] as const, LIVES = ['fulltime', 'independent', 'weekend'] as const;
const REGIONS = REGION_IDS.filter(r => PLAYABLE.has(r)) as RegionId[];
const SAMPLE = 7;

/** A stable identity for a card the player decides on. */
const gateKey = (e: NonNullable<GameState['gate']['pending']>): string => {
  const sz = (e as { seasonal?: { id: string } }).seasonal?.id;
  if (sz) return `seasonal:${sz}`;
  if (e.wave) return `wave`;
  return `${e.kind}:${e.arche ?? ''}`;
};
const THREAT = new Set(['wave', 'raiders', 'looters', 'gang', 'scouts', 'ambush', 'raid']);

function runOne(j: number) {
  const r = mulberry32(j * 104729 + 7), seed = 9000 + j;
  const diff = DIFFS[j % 3], region = REGIONS[Math.floor(j / 12) % REGIONS.length];
  const life = LIVES[Math.floor(r() * 3)], kind = SURPRISE_POOL[Math.floor(r() * SURPRISE_POOL.length)] as DisasterKind, peace = r() < 0.5 ? 'short' : 'medium';
  process.env.DIFF = diff; process.env.LIFESTYLE = life;
  const site = siteFor(seed, region);
  let hit0: number | null = null;
  const lastSeen = new Map<string, number>();
  type Y = { cards: number; peaceCards: number; repeats: number; weekly: number; chain: number; samples: number; noButton: number; empty: number; stale: number; idleMonths: number; months: number; tops: Record<string, number>; keys: Record<string, number>; repKeys: Record<string, number>; alive: number; cash: number; mid: number; peace: number };
  const years: Record<number, Y> = {};
  const Yr = (y: number): Y => (years[y] ??= { cards: 0, peaceCards: 0, repeats: 0, weekly: 0, chain: 0, samples: 0, noButton: 0, empty: 0, stale: 0, idleMonths: 0, months: 0, tops: {}, keys: {}, repKeys: {}, alive: 0, cash: 0, mid: 0, peace: 0 });
  let topId = '', topRun = 0, lastWeek = '', lastChain = '', monthStartMoney = 0, monthIdleStart = false;
  const alive = (s: GameState) => s.personState.filter(p => p.needs.died == null && !p.needs.left).length;
  const since = (s: GameState) => s.clock.t - (hit0 ?? s.disaster.hitAt);
  const count = (s: GameState, key: string, threat: boolean) => {
    const sn = since(s), y = Math.max(0, Math.floor(sn / 365)) + 1, Y = Yr(y);
    Y.cards++; Y.keys[key] = (Y.keys[key] ?? 0) + 1;
    if (!threat) Y.peaceCards++;
    const prev = lastSeen.get(key);
    if (!threat && prev !== undefined && sn - prev < 365) { Y.repeats++; Y.repKeys[key] = (Y.repKeys[key] ?? 0) + 1; }
    lastSeen.set(key, sn);
  };
  HOOKS.gate = (s, e) => { const k = gateKey(e); count(s, 'gate:' + k, THREAT.has(e.kind) || !!e.wave || k === 'wave'); };
  HOOKS.day = (s, _day) => {
    if (hit0 === null && s.clock.t >= s.disaster.hitAt) hit0 = s.disaster.hitAt;
    if (hit0 === null) return;
    const sn = since(s), y = Math.floor(sn / 365) + 1, Y = Yr(y), d = Math.floor(sn);
    const ask = s.weekly?.ask; const wk = ask ? `${ask.kind}@${ask.week}` : '';
    if (wk && wk !== lastWeek) { Y.weekly++; count(s, 'weekly:' + ask!.kind, false); }
    lastWeek = wk || lastWeek;
    const ch = s.lineage?.chain?.ask; const ck = ch ? `${s.lineage.chain!.kind}@${ch.due}` : '';
    if (ck && ck !== lastChain) { Y.chain++; count(s, 'chain:' + s.lineage.chain!.kind, false); }
    lastChain = ck || lastChain;
    if (d % SAMPLE === 0 && alive(s) > 0 && s.disaster.phase !== 'impact') {
      Y.samples++;
      const w = whatToDo(s);
      const btn = w.rows.filter(x => x.act && !x.act.off);
      if (!w.rows.length) Y.empty++;
      if (!btn.length) Y.noButton++;
      const top = w.rows[0]?.id ?? '';
      Y.tops[top || '(none)'] = (Y.tops[top || '(none)'] ?? 0) + SAMPLE;
      if (top === topId && top) topRun += SAMPLE; else { topId = top; topRun = 0; }
      if (topRun >= 60) Y.stale++;
    }
    if (d % 30 === 0) {
      const idle = idleCash(s) !== null;
      if (d > 0) { Y.months++; if (monthIdleStart && idle && s.money >= monthStartMoney * 0.97) Y.idleMonths++; }
      monthIdleStart = idle; monthStartMoney = s.money;
    }
    if (d % 365 === 364) { Y.alive = alive(s); Y.cash = Math.round(s.money); Y.mid = midGoals(s).done; try { Y.peace = peaceGoals(s).done; } catch { Y.peace = 0; } }
  };
  let res, err: string | undefined; const t0 = Date.now();
  try { res = play(STRAT, kind, seed, peace, site, 0, Math.round(365 * YEARS)); } catch (e) { err = String((e as Error).stack ?? e).slice(0, 400); } finally { HOOKS.day = HOOKS.gate = undefined; }
  const s = res?.s;
  return { j, style: STYLE, diff, region, life, kind, peace, seed, err, ending: res?.ending, alive: s ? alive(s) : null, years, ms: Date.now() - t0,
    established: !!s?.lineage.established, founded: !!s?.lineage.founded };
}

describe.skipIf(!N)('mid-game flatness', () => {
  it('plays them', () => {
    const out = process.env.MIDFLAT_OUT ?? '/tmp/mid.jsonl'; const diffs = process.env.MIDFLAT_DIFFS?.split(','); let n = 0;
    for (let j = FROM; j < FROM + N; j++) { if (diffs && !diffs.includes(DIFFS[j % 3])) continue; appendFileSync(out, JSON.stringify(runOne(j)) + '\n'); n++; }
    expect(n).toBeGreaterThan(0);
  }, 24 * 3_600_000);
});
