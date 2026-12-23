/**
 * Review harness (measurement only, off by default): long seeded games with yearly checkpoints, one JSON line per game.
 *
 *   LONGREV=72 LONGREV_YEARS=10 LONGREV_OUT=/tmp/long.jsonl [LONGREV_FROM=0] [LONGREV_SHARD=0/4] [LONGREV_STYLES=expert] [LONGREV_DIFFS=standard,hardcore] npx vitest run scripts/reviewSim.test.ts
 * LONGREV_CURVE=1 adds the money / food / power curve (a point every 90 days) and the dead-stretch counters; HARNESS_RESUME / HARNESS_UNTIL play it in chunks (scripts/harnessResume.ts).
 * With one style in LONGREV_STYLES the same game index j gives the same region, lifestyle, disaster and seed for every style, so two styles can be compared on identical worlds.
 * The clock zero is the first era's hit (a later era replaces `disaster`, so `since` is taken from the first hit): fixed in the expert-bot pass; see docs/review/EXPERT_BOT.md.
 *
 * Game j: difficulty = j % 3, style = (j / 3) % 4 of careless / average (homestead) / careful (prepper) / walled (fortress), region cycles
 * through the playable regions by (j / 12), disaster from the seed. YEARS counts after the hit (afterHit = 365 * years).
 * See docs/review/SIM_FINDINGS.md.
 */
import { describe, expect, it } from 'vitest';
import { appendFileSync } from 'node:fs';
import { play, siteFor, HOOKS, CARDS, DEF, type Strategy } from './playtest.test';
import { REGION_IDS, PLAYABLE, type RegionId } from '../src/sim/regions';
import { SURPRISE_POOL, type DisasterKind } from '../src/sim/disaster';
import { mulberry32 } from '../src/sim/rng';
import { daysOfFood } from '../src/sim/needs';
import { stageNow } from '../src/sim/stage';
import { govOf } from '../src/sim/governance';
import type { GameState } from '../src/sim/state';
import { planStructure, blueprintOf } from '../src/sim/construction';
import { medicalBay } from '../src/sim/richSinks';
import { levelFor } from '../src/sim/skills';
import { whatToDo } from '../src/sim/whatToDo';
import { idleCash } from '../src/sim/idleCash';
import { isFinished } from '../src/sim/construction';
import { doneKeys, timeUp } from './harnessResume';

const N = Number(process.env.LONGREV ?? 0), FROM = Number(process.env.LONGREV_FROM ?? 0), YEARS = Number(process.env.LONGREV_YEARS ?? 10);
const [SH, SHN] = (process.env.LONGREV_SHARD ?? '0/1').split('/').map(Number);
const DIFFS = ['cozy', 'standard', 'hardcore'] as const, LIVES = ['fulltime', 'independent', 'weekend'] as const;
const ALL_STY: Record<string, Strategy> = { careless: 'careless', average: 'homestead', careful: 'prepper', walled: 'fortress', passive: 'passive', expert: 'expert' };
/** LONGREV_STYLES=expert,walled picks the styles a game index cycles through (default: the four older bots, so old seeds keep their cells). */
const STY: Array<[string, Strategy]> = (process.env.LONGREV_STYLES ?? 'careless,average,careful,walled').split(',').map(n => [n, ALL_STY[n]] as [string, Strategy]);
const REGIONS = REGION_IDS.filter(r => PLAYABLE.has(r)) as RegionId[];

/** One point of the money / food / power curve (LONGREV_CURVE=1): `d` days since the first hit (negative before it); the power and water shares cover the days since the last point. */
export interface CurvePoint { d: number; cash: number; food: number; ppl: number; draw: number; short: number; own: number; grid: number; dryDays: number; hurt: number; built: number; open: number; idle: boolean; days: number }

function runLong(j: number) {
  const r = mulberry32(j * 104729 + 7), seed = 9000 + j;
  const diff = DIFFS[j % 3], [styleName, strat] = STY[Math.floor(j / 3) % STY.length], region = REGIONS[Math.floor(j / 12) % REGIONS.length];
  const life = LIVES[Math.floor(r() * 3)], kind = SURPRISE_POOL[Math.floor(r() * SURPRISE_POOL.length)] as DisasterKind, peace = r() < 0.5 ? 'short' : 'medium';
  process.env.DIFF = diff; process.env.LIFESTYLE = life;
  const site = siteFor(seed, region);
  const yearly: Array<Record<string, number | string>> = [];
  const alive = (s: GameState) => s.personState.filter(p => p.needs.died == null).length;
  const stanceCount: Record<string, number> = {}, firstStageDay: Record<string, number> = {}, firstStageYear: Record<string, number> = {};
  let hit0: number | null = null, peakPop = 0, startYearAtHit: number | null = null, gates = 0, raids = 0, gateDeaths = 0, firstRaidDay: number | null = null, lastYear = -1, maxStage = 'homestead', founded: number | null = null, established: number | null = null, richDays = 0, days = 0, yearT0 = Date.now(), yearGates = 0;
  // LONGREV_CURVE=1: a point every 90 days, the longest dry spells with no decision, and how often "What to do now" has nothing to press
  const curve: CurvePoint[] = [], acc = { draw: 0, short: 0, own: 0, grid: 0, dry: 0, days: 0 };
  const dead = { runCards: 0, maxCards: 0, runAll: 0, maxAll: 0, maxAllAt: 0, samples: 0, noButton: 0, days: 0, spells30: 0 }; let lastAsk = '', sawCard = false;
  const curveDay = (s: GameState) => {
    const since = s.clock.t - (hit0 ?? s.disaster.hitAt), u = s.utilities.report;
    acc.draw += u.drawKwh; acc.short += u.shortKwh; acc.grid += u.gridKwh; acc.own += u.solarKwh + (u.hydroKwh ?? 0) + (u.windKwh ?? 0) + u.genKwh; acc.dry += u.shortL > 0 ? 1 : 0; acc.days++;
    if (acc.days >= 90) {
      const live = s.personState.filter(p => p.needs.died == null), k = acc.days;
      curve.push({ d: Math.round(since), cash: Math.round(s.money), food: Math.round(daysOfFood(s)), ppl: live.length, draw: +(acc.draw / k).toFixed(1), short: +(acc.short / k).toFixed(2), own: +(acc.own / k).toFixed(1), grid: +(acc.grid / k).toFixed(1), dryDays: acc.dry, hurt: live.filter(p => p.needs.hurt.length).length, built: s.structures.filter(isFinished).length, open: s.structures.filter(x => !isFinished(x)).length, idle: idleCash(s) !== null, days: k });
      Object.assign(acc, { draw: 0, short: 0, own: 0, grid: 0, dry: 0, days: 0 });
    }
    const ask = s.weekly?.ask ? `w${s.weekly.ask.kind}@${s.weekly.ask.week}` : '', ch = s.lineage?.chain?.ask ? `c${s.lineage.chain.kind}@${s.lineage.chain.ask.due}` : '', key = ask + ch;
    const card = sawCard || (key !== '' && key !== lastAsk); sawCard = false; if (key) lastAsk = key;
    if (since < 0 || !alive(s)) return;
    dead.days++;
    if (card) dead.runCards = 0; else dead.maxCards = Math.max(dead.maxCards, ++dead.runCards);
    const building = s.structures.some(x => !isFinished(x)) || s.orders.some(o => o.status === 'ordered');
    if (card || building) dead.runAll = 0; else { if (++dead.runAll > dead.maxAll) { dead.maxAll = dead.runAll; dead.maxAllAt = Math.round(since); } if (dead.runAll === 30) dead.spells30++; }
    if (dead.days % 14 === 0) { dead.samples++; if (!whatToDo(s).rows.some(x => x.act && !x.act.off)) dead.noButton++; }
  };
  const stageDays: Record<string, number> = {}; const msYear: number[] = [];
  const wallAtRaid: Array<{ day: number; wall: string; result: string; dead: number; food: number; stage: string; size: number }> = [];
  let pend: { wall: string; food: number; stage: string; size: number } | null = null, lastB: unknown;
  const wallTier = (s: GameState) => { const k = [...new Set(s.perimeter.filter(x => x.finishedAt !== null || x.done >= x.hours).map(x => x.kind))].sort(); return k.length ? k.join('+') : 'none'; };
  // clinic measurement: days a medical bay and an able medic (Medicine 3+) stood together, and drags seen (a changed `dragged` day is a second chance)
  let clinicDone = false, bayMedicDays = 0, bayDays = 0, drags = 0, secondDrags = 0; const seenDrag: Record<string, number> = {};
  HOOKS.day = (s, day) => {
    // LONGREV_CLINIC=1: a finished clinic building and one adult trained to Medicine 4 on the first day after the hit (the same for old and new code, so the rule is the only difference)
    if (process.env.LONGREV_CLINIC === '1' && !clinicDone && hit0 !== null && s.clock.t >= hit0) {
      clinicDone = true;
      const o = s.structures[0], st = planStructure(s, 'clinic', o ? o.x + 6 : 0, o ? o.z + 6 : 0, 0); st.stage = blueprintOf(st).stages.length; st.finishedAt = s.clock.t;
      const m = s.people.filter(p => !p.kid).sort((a, b) => b.skills.medic - a.skills.medic)[0]; if (m) m.skills.medic = Math.max(m.skills.medic, 4);
    }
    if (medicalBay(s)) { bayDays++; if (s.people.some(p => !p.kid && levelFor(s, p, 'medic') >= 3)) bayMedicDays++; }
    for (const ps of s.personState) { const d = ps.needs.dragged; if (d == null || seenDrag[ps.id] === d) continue; drags++; if (seenDrag[ps.id] != null) secondDrags++; seenDrag[ps.id] = d; }
    // (the first era's hit is the clock zero: a later era replaces `disaster`, and a `since` taken from it would go negative after the first era closes)
    if (hit0 === null && s.clock.t >= s.disaster.hitAt) hit0 = s.disaster.hitAt;
    const since = hit0 === null ? s.clock.t - s.disaster.hitAt : s.clock.t - hit0; days = Math.max(days, Math.floor(since));
    if (process.env.LONGREV_CURVE) curveDay(s);
    const st = stageNow(s); if (since >= 0) stageDays[st] = (stageDays[st] ?? 0) + 1;
    if (startYearAtHit === null && since >= 0) startYearAtHit = Math.round(day / 365 * 100) / 100;
    if (st !== 'homestead' && firstStageDay[st] === undefined) { firstStageDay[st] = Math.round(since); firstStageYear[st] = Math.round(day / 365 * 100) / 100; }
    const order = ['homestead', 'compound', 'hamlet', 'walled_village', 'small_town']; if (order.indexOf(st) > order.indexOf(maxStage)) maxStage = st;
    if (s.lineage.founded && founded === null) founded = Math.floor(since / 365 * 10) / 10;
    if (s.lineage.established && established === null) established = Math.floor(since / 365 * 10) / 10;
    if (since >= 0) { const busy = s.structures.some(x => (x.stage ?? 0) >= 0 && !(x as { finishedAt?: number }).finishedAt && false); void busy; if (s.money > 200000) richDays++; }
    peakPop = Math.max(peakPop, alive(s));
    const y = Math.floor(since / 365);
    if (since >= 0 && y > lastYear && Math.floor(since) % 365 === 0 && y >= 1) {
      lastYear = y; msYear.push(Date.now() - yearT0); yearT0 = Date.now();
      const gov = govOf(s);
      yearly.push({ y, alive: alive(s), total: s.personState.filter(p => !p.needs.left).length, cash: Math.round(s.money), food: Math.round(daysOfFood(s)), stage: st, hungryDays: s.stats.hungryDays, gates: yearGates, tension: Math.max(gov.lines.kin_new.tension, gov.lines.soldier_farmer.tension), restless: Object.keys(gov.restless).length, left: gov.departed.length, sold: Math.round(s.chains?.sold ?? 0), asks: (s.weekly?.answered ?? 0) + (s.weekly?.lapsed ?? 0), pop: s.people.length });
      yearGates = 0;
    }
  };
  HOOKS.gate = (s, e, stance) => { stanceCount[(e.wave ? 'wave:' : 'other:') + stance] = (stanceCount[(e.wave ? 'wave:' : 'other:') + stance] ?? 0) + 1; gates++; yearGates++; pend = { wall: wallTier(s), food: Math.round(daysOfFood(s)), stage: stageNow(s), size: e.size }; lastB = s.gate.battle; };
  // who asked to join and who was let in (late-game review: why do so few games reach the hamlet?)
  const join: Record<string, number> = { offered: 0, offeredHeads: 0, taken: 0, takenHeads: 0, trial: 0, away: 0, parties: 0, partiesTaken: 0, partyHeads: 0 };
  const g0 = HOOKS.gate;
  HOOKS.gate = (s, e, stance, d) => {
    g0?.(s, e, stance, d); sawCard = true;
    if (process.env.LONGREV_GATELOG) appendFileSync(process.env.LONGREV_GATELOG, JSON.stringify({ j, day: Math.floor(s.clock.t - (hit0 ?? s.disaster.hitAt)), kind: e.kind, wave: e.wave ?? null, back: e.back ?? null, size: e.size, armed: e.armed, temper: e.temper, title: e.title, stance, grudge: e.grudge ?? null, ppl: alive(s), fighters: s.people.reduce((a, q, i) => a + (s.personState[i]?.needs.died == null && s.personState[i].task !== 'gone' && (!q.kid || q.age >= 15) ? 1 : 0), 0), opener: e.opener?.kind ?? null, scouted: e.scouted ?? null, dig: !!e.dig,  law: Math.round(s.disaster.tracks.law * 100) / 100 }) + '\n');
    if (e.stances?.includes('take_in') && ['arrival', 'kin', 'shelter', 'refugees'].includes(e.kind)) {
      join.offered++; join.offeredHeads += e.size;
      const party = ['church_group', 'work_crew', 'travelers'].includes(e.arche ?? '');
      if (party) { join.parties++; if (stance === 'take_in') { join.partiesTaken++; join.partyHeads += e.size; } }
      if (stance === 'take_in') { join.taken++; join.takenHeads += e.size; } else if (stance === 'trial') join.trial++; else join.away++;
    }
  };
  HOOKS.after = (s, e) => {
    const b = s.gate.battle !== lastB ? s.gate.battle as { result: string; events: Array<{ kind: string; unit: string }> } | undefined : undefined;
    if (b) { raids++; const dead = b.events.filter(x => x.kind === 'death' && x.unit.startsWith('h_')).length; gateDeaths += dead; const day = Math.floor(s.clock.t - (hit0 ?? s.disaster.hitAt)); if (firstRaidDay === null) firstRaidDay = day; if (pend) wallAtRaid.push({ day, ...pend, result: b.result, dead }); }
    void e;
  };
  const t0 = Date.now(); let res; let err: string | undefined;
  try { res = play(strat, kind, seed, peace, site, 0, Math.round(365 * YEARS)); } catch (e) { err = String((e as Error).stack ?? e).slice(0, 600); } finally { HOOKS.day = HOOKS.gate = HOOKS.after = undefined; }
  const s = res?.s;
  return {
    j, seed, diff, style: styleName, region, life, kind, peace, years: YEARS, err, ending: res?.ending, wipeDay: s?.ending?.kind === 'wipe' ? days : null, daysPlayed: days,
    alive: s ? alive(s) : null, size0: s?.personState.length ?? null, causes: res?.causes, hungry: res?.hungry, grade: res?.grade, minMoney: res?.minMoney, peakMoney: res?.peakMoney, endMoney: res?.endMoney,
    ...(process.env.LONGREV_CURVE ? { curve, dead: { maxCards: dead.maxCards, maxAll: dead.maxAll, maxAllAt: dead.maxAllAt, samples: dead.samples, noButton: dead.noButton, days: dead.days, spells30: dead.spells30 }, hitDay: hit0 } : {}),
    bayDays, bayMedicDays, drags, secondDrags, yearly, join, gates, raids, gateDeaths, firstRaidDay, wallAtRaid, maxStage, stageDays, founded, established, startYearAtHit, peakPop, firstStageDay, firstStageYear, stanceCount, def: DEF, richDays, msYear, ms: Date.now() - t0,
    cards: res?.cards, bugs: res?.bugs, cardBugs: res?.bugs?.filter(b => b.startsWith('cards:')), cardLog: { week: CARDS.weekAnswered, lapsed: CARDS.weekLapsedByBot, chainSeen: CARDS.chainSeen, chainAns: CARDS.chainAnswered, famine: CARDS.famineSeen, levers: CARDS.famineLevers, small: CARDS.smallSeen, seasonal: CARDS.seasonalPicked, govAired: CARDS.govAired, govTalks: CARDS.govTalks, govForms: CARDS.govForms, govSplit: CARDS.govSplitDays, govTensionMax: CARDS.govTensionMax, govRestlessMax: CARDS.govRestlessMax, govSplitDays: CARDS.govSplitDays, stuck: CARDS.stuck, grudgeMax: CARDS.grudgeMax, hostileDays: CARDS.hostileDays, swaps: CARDS.swaps, recipes: CARDS.recipes, routes: CARDS.routes },
    deaths: s?.personState.filter(ps => ps.needs.died != null).map(ps => ({ cause: ps.needs.cause ?? null, hurt: ps.needs.hurt.map(h => h.what).join('|'), day: Math.floor((ps.needs.died as number) - (hit0 ?? s.disaster.hitAt)) })),
    sold: Math.round(s?.chains?.sold ?? 0), dropped: s?.chains?.dropped ?? 0,
  };
}

describe.skipIf(!N)('review long runs', () => {
  it('plays them', () => {
    const out = process.env.LONGREV_OUT ?? '/tmp/long.jsonl'; let n = 0;
    const diffs = process.env.LONGREV_DIFFS?.split(',');
    const done = doneKeys(out, (g: { j: number }) => g.j);
    let k = -1;   // (the shard counts only the games that pass the difficulty filter, so a one-difficulty run still spreads over every shard)
    // (LONGREV_IDS=0,1,2,12: exactly those game indices, in that order; N and FROM are then ignored)
    const ids = process.env.LONGREV_IDS?.split(',').map(Number) ?? Array.from({ length: N }, (_, i) => FROM + i);
    for (const j of ids) { if (diffs && !diffs.includes(DIFFS[j % 3])) continue; if (++k % SHN !== SH || timeUp()) continue; if (done.has(j)) { n++; continue; } appendFileSync(out, JSON.stringify(runLong(j)) + '\n'); n++; }
    expect(n).toBeGreaterThan(0);
  }, 24 * 3_600_000);
});
