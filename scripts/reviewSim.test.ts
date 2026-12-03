/**
 * Review harness (measurement only, off by default): long seeded games with yearly checkpoints, one JSON line per game.
 *
 *   LONGREV=72 LONGREV_YEARS=10 LONGREV_OUT=/tmp/long.jsonl [LONGREV_FROM=0] [LONGREV_SHARD=0/4] npx vitest run scripts/reviewSim.test.ts
 *
 * Game j: difficulty = j % 3, style = (j / 3) % 4 of careless / average (homestead) / careful (prepper) / walled (fortress), region cycles
 * through the playable regions by (j / 12), disaster from the seed. YEARS counts after the hit (afterHit = 365 * years).
 * See docs/review/SIM_FINDINGS.md.
 */
import { describe, expect, it } from 'vitest';
import { appendFileSync } from 'node:fs';
import { play, siteFor, HOOKS, CARDS, type Strategy } from './playtest.test';
import { REGION_IDS, PLAYABLE, type RegionId } from '../src/sim/regions';
import { SURPRISE_POOL, type DisasterKind } from '../src/sim/disaster';
import { mulberry32 } from '../src/sim/rng';
import { daysOfFood } from '../src/sim/needs';
import { stageNow } from '../src/sim/stage';
import { govOf } from '../src/sim/governance';
import type { GameState } from '../src/sim/state';

const N = Number(process.env.LONGREV ?? 0), FROM = Number(process.env.LONGREV_FROM ?? 0), YEARS = Number(process.env.LONGREV_YEARS ?? 10);
const [SH, SHN] = (process.env.LONGREV_SHARD ?? '0/1').split('/').map(Number);
const DIFFS = ['cozy', 'standard', 'hardcore'] as const, LIVES = ['fulltime', 'independent', 'weekend'] as const;
const STY: Array<[string, Strategy]> = [['careless', 'careless'], ['average', 'homestead'], ['careful', 'prepper'], ['walled', 'fortress']];
const REGIONS = REGION_IDS.filter(r => PLAYABLE.has(r)) as RegionId[];

function runLong(j: number) {
  const r = mulberry32(j * 104729 + 7), seed = 9000 + j;
  const diff = DIFFS[j % 3], [styleName, strat] = STY[Math.floor(j / 3) % 4], region = REGIONS[Math.floor(j / 12) % REGIONS.length];
  const life = LIVES[Math.floor(r() * 3)], kind = SURPRISE_POOL[Math.floor(r() * SURPRISE_POOL.length)] as DisasterKind, peace = r() < 0.5 ? 'short' : 'medium';
  process.env.DIFF = diff; process.env.LIFESTYLE = life;
  const site = siteFor(seed, region);
  const yearly: Array<Record<string, number | string>> = [];
  const alive = (s: GameState) => s.personState.filter(p => p.needs.died == null).length;
  let gates = 0, raids = 0, gateDeaths = 0, firstRaidDay: number | null = null, hungryFirst: number | null = null, lastYear = -1, maxStage = 'homestead', founded: number | null = null, established: number | null = null, idleDays = 0, richDays = 0, days = 0, yearT0 = Date.now(), yearGates = 0;
  const stageDays: Record<string, number> = {}; const msYear: number[] = [];
  const wallAtRaid: Array<{ day: number; wall: string; result: string; dead: number; food: number; stage: string; size: number }> = [];
  let pend: { wall: string; food: number; stage: string; size: number } | null = null, lastB: unknown;
  const wallTier = (s: GameState) => { const k = [...new Set(s.perimeter.filter(x => x.finishedAt !== null || x.done >= x.hours).map(x => x.kind))].sort(); return k.length ? k.join('+') : 'none'; };
  HOOKS.day = (s, day) => {
    const since = s.clock.t - s.disaster.hitAt; days = Math.max(days, Math.floor(since));
    const st = stageNow(s); if (since >= 0) stageDays[st] = (stageDays[st] ?? 0) + 1;
    const order = ['homestead', 'compound', 'hamlet', 'walled_village', 'small_town']; if (order.indexOf(st) > order.indexOf(maxStage)) maxStage = st;
    if (s.lineage.founded && founded === null) founded = Math.floor(since / 365 * 10) / 10;
    if (s.lineage.established && established === null) established = Math.floor(since / 365 * 10) / 10;
    if (since >= 0) { const busy = s.structures.some(x => (x.stage ?? 0) >= 0 && !(x as { finishedAt?: number }).finishedAt && false); void busy; if (s.money > 200000) richDays++; }
    const y = Math.floor(since / 365);
    if (since >= 0 && y > lastYear && Math.floor(since) % 365 === 0 && y >= 1) {
      lastYear = y; msYear.push(Date.now() - yearT0); yearT0 = Date.now();
      const gov = govOf(s);
      yearly.push({ y, alive: alive(s), total: s.personState.filter(p => !p.needs.left).length, cash: Math.round(s.money), food: Math.round(daysOfFood(s)), stage: st, hungryDays: s.stats.hungryDays, gates: yearGates, tension: Math.max(gov.lines.kin_new.tension, gov.lines.soldier_farmer.tension), restless: Object.keys(gov.restless).length, left: gov.departed.length, sold: Math.round(s.chains?.sold ?? 0), asks: (s.weekly?.answered ?? 0) + (s.weekly?.lapsed ?? 0), pop: s.people.length });
      yearGates = 0;
    }
  };
  HOOKS.gate = (s, e) => { gates++; yearGates++; pend = { wall: wallTier(s), food: Math.round(daysOfFood(s)), stage: stageNow(s), size: e.size }; lastB = s.gate.battle; };
  HOOKS.after = (s, e) => {
    const b = s.gate.battle !== lastB ? s.gate.battle as { result: string; events: Array<{ kind: string; unit: string }> } | undefined : undefined;
    if (b) { raids++; const dead = b.events.filter(x => x.kind === 'death' && x.unit.startsWith('h_')).length; gateDeaths += dead; const day = Math.floor(s.clock.t - s.disaster.hitAt); if (firstRaidDay === null) firstRaidDay = day; if (pend) wallAtRaid.push({ day, ...pend, result: b.result, dead }); }
    void e;
  };
  const t0 = Date.now(); let res; let err: string | undefined;
  try { res = play(strat, kind, seed, peace, site, 0, Math.round(365 * YEARS)); } catch (e) { err = String((e as Error).stack ?? e).slice(0, 600); } finally { HOOKS.day = HOOKS.gate = HOOKS.after = undefined; }
  void hungryFirst; void idleDays;
  const s = res?.s;
  return {
    j, seed, diff, style: styleName, region, life, kind, peace, years: YEARS, err, ending: res?.ending, wipeDay: s?.ending?.kind === 'wipe' ? days : null, daysPlayed: days,
    alive: s ? alive(s) : null, size0: s?.personState.length ?? null, causes: res?.causes, hungry: res?.hungry, grade: res?.grade, minMoney: res?.minMoney, peakMoney: res?.peakMoney, endMoney: res?.endMoney,
    yearly, gates, raids, gateDeaths, firstRaidDay, wallAtRaid, maxStage, stageDays, founded, established, richDays, msYear, ms: Date.now() - t0,
    cards: res?.cards, cardBugs: res?.bugs, cardLog: { week: CARDS.weekAnswered, lapsed: CARDS.weekLapsedByBot, chainSeen: CARDS.chainSeen, chainAns: CARDS.chainAnswered, famine: CARDS.famineSeen, levers: CARDS.famineLevers, small: CARDS.smallSeen, seasonal: CARDS.seasonalPicked, govAired: CARDS.govAired, govTalks: CARDS.govTalks, govForms: CARDS.govForms, govTensionMax: CARDS.govTensionMax, govRestlessMax: CARDS.govRestlessMax, govSplitDays: CARDS.govSplitDays, stuck: CARDS.stuck, grudgeMax: CARDS.grudgeMax, hostileDays: CARDS.hostileDays, swaps: CARDS.swaps, recipes: CARDS.recipes, routes: CARDS.routes },
    sold: Math.round(s?.chains?.sold ?? 0), dropped: s?.chains?.dropped ?? 0,
  };
}

describe.skipIf(!N)('review long runs', () => {
  it('plays them', () => {
    const out = process.env.LONGREV_OUT ?? '/tmp/long.jsonl'; let n = 0;
    for (let j = FROM; j < FROM + N; j++) { if (j % SHN !== SH) continue; appendFileSync(out, JSON.stringify(runLong(j)) + '\n'); n++; }
    expect(n).toBeGreaterThan(0);
  }, 24 * 3_600_000);
});
