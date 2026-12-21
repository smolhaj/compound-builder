/**
 * Dormant-systems probe (measurement only, off by default). Seeded like the balance harness (game i: seed 5000 + i, same cell and bot style as
 * scripts/balance.test.ts), it samples the gates of the systems that never fired in the balance pass (docs/DORMANT_SYSTEMS.md).
 *
 *   DORMANT=recipes DORMANT_N=30 npx vitest run scripts/dormantProbe.test.ts    why each of the 12 recipes cannot run, sampled every 10 days of a year
 *   DORMANT=chains  DORMANT_N=12 DORMANT_YEARS=5 ...                           each year's threat roll: the world's state and the trade-partner pool
 *   DORMANT=joins   DORMANT_N=60 ...                                           every party (church group, work crew, travelers) offered, with what the bot saw
 *   DORMANT=gov     DORMANT_N=8 ...                                            the same games with GOV_STRESS=1 (a hamlet of 15 at day 30 after the hit): governance does fire
 *   (DORMANT_OUT=/tmp/x.jsonl writes one JSON line per game; the summary prints to the console; DORMANT_FROM=0 starts at another index)
 */
import { describe, expect, it } from 'vitest';
import { appendFileSync } from 'node:fs';
import { play, siteFor, HOOKS, CARDS } from './playtest.test';
import { STYLES, STYLE_LIST } from './balance.test';
import { REGION_IDS, PLAYABLE, type RegionId } from '../src/sim/regions';
import { SURPRISE_POOL, type DisasterKind } from '../src/sim/disaster';
import { mulberry32 } from '../src/sim/rng';
import { RECIPE_ORDER, problem as recipeProblem, chainsOf } from '../src/sim/tradeChains';
import { brokenWorld, settledYear, rollDoy } from '../src/sim/threats';
import { daysOfFood } from '../src/sim/needs';
import { stageNow } from '../src/sim/stage';
import { calendarOf, dayIndex, type GameState } from '../src/sim/state';
import { leaveRisk } from '../src/sim/governance';
import { atVoteStage, voters } from '../src/sim/rules';

const MODE = process.env.DORMANT ?? '', N = Number(process.env.DORMANT_N ?? 12), FROM = Number(process.env.DORMANT_FROM ?? 0), YEARS = Number(process.env.DORMANT_YEARS ?? 1);
const DIFFS = ['cozy', 'standard', 'hardcore'] as const, LIVES = ['fulltime', 'independent', 'weekend'] as const;
const REGIONS = REGION_IDS.filter(r => PLAYABLE.has(r)) as RegionId[];
const pick = <T,>(r: () => number, a: readonly T[]): T => a[Math.floor(r() * a.length)];
const bump = (m: Record<string, number>, k: string, n = 1) => { m[k] = (m[k] ?? 0) + n; };

/** The game's cell from its index (the same derivation as balance.test.ts runGame). */
function cell(i: number) {
  const r = mulberry32(i * 7919 + 13), seed = 5000 + i;
  const diff = DIFFS[i % 3], style = STYLE_LIST[Math.floor(i / 3) % STYLE_LIST.length];
  const region = pick(r, REGIONS), life = pick(r, LIVES), kind = pick(r, SURPRISE_POOL) as DisasterKind, peace = pick(r, ['short', 'medium'] as const);
  return { i, seed, diff, style, region, life, kind, peace };
}

describe.skipIf(!MODE)('dormant systems probe', () => {
  it(`measures ${MODE}`, () => {
    const out = process.env.DORMANT_OUT;
    const summary: Record<string, Record<string, number>> = {};
    let games = 0;
    for (let k = 0; k < N; k++) {
      const c = cell(FROM + k);
      process.env.DIFF = c.diff; process.env.LIFESTYLE = c.life;
      if (MODE === 'gov') process.env.GOV_STRESS = '1'; else delete process.env.GOV_STRESS;
      const site = siteFor(c.seed, c.region);
      const rec: Record<string, unknown> = { ...c };
      if (MODE === 'recipes') {
        const reasons: Record<string, Record<string, number>> = {}, ran: Record<string, number> = {};
        HOOKS.day = (s, day) => {
          if (day % 10 !== 5) return;
          for (const id of RECIPE_ORDER) { const w = recipeProblem(s, id); bump(reasons[id] ??= {}, w ? w.replace(/\d+/g, 'N') : 'CAN RUN'); }
        };
        try { const res = play(STYLES[c.style], c.kind, c.seed, c.peace, site, 0, 365); Object.assign(ran, chainsOf(res.s).made); rec.recipesBot = CARDS.recipes; } finally { HOOKS.day = undefined; }
        rec.reasons = reasons; rec.made = ran;
        for (const [id, m] of Object.entries(reasons)) for (const [w, n] of Object.entries(m)) bump(summary[id] ??= {}, `${c.style}: ${w}`, n);
      } else if (MODE === 'chains') {
        const rolls: Array<Record<string, unknown>> = []; let lastYear = -9, lastChain: string | null = null, asks = 0, starts = 0, lastAsk: string | null = null;
        HOOKS.day = (s, day) => {
          const L = s.lineage, since = s.clock.t - s.disaster.hitAt;
          if (L.threatYear !== lastYear) {
            lastYear = L.threatYear ?? -1;
            const pool = s.neighbors.filter(n => n.status === 'home' && n.disposition >= 20).length;
            rolls.push({ day: Math.round(since), year: calendarOf(s.clock).year, broken: brokenWorld(s), settled: settledYear(s), settling: !!L.settling, homes: s.neighbors.filter(n => n.status === 'home').length, pool, threat: L.threat?.kind ?? null, chain: L.chain?.kind ?? null });
          }
          // (the state is deep-copied between days, so a chain and its ask are told apart by their own fields, not by identity)
          const ck = L.chain ? `${L.chain.kind}:${L.chain.askDay}` : null, ak = L.chain?.ask ? `${ck}:${L.chain.ask.due}` : null;
          if (ck && ck !== lastChain) { starts++; bump(summary.start ??= {}, `${c.diff} ${L.chain!.kind}`); }
          lastChain = ck;
          if (ak && ak !== lastAsk) { asks++; bump(summary.ask ??= {}, `${c.diff} ${L.chain!.kind}`); }
          lastAsk = ak;
          void day;
        };
        let res; try { res = play(STYLES[c.style], c.kind, c.seed, c.peace, site, 0, Math.round(365 * YEARS)); } finally { HOOKS.day = undefined; }
        rec.rolls = rolls; rec.starts = starts; rec.asks = asks; rec.daysPlayed = Math.round(res.s.clock.t - res.s.disaster.hitAt); rec.alive = res.s.personState.filter(p => p.needs.died == null).length;
        bump(summary.yearsPlayed ??= {}, c.diff, Math.floor(rec.daysPlayed as number / 365));
        for (const r of rolls) bump(summary.rollState ??= {}, `${c.diff} broken=${r.broken} settled=${r.settled} pool=${(r.pool as number) > 0}`);
      } else if (MODE === 'joins') {
        const parties: Array<Record<string, unknown>> = [];
        let before = 0, partyNow = false; const takenIdx: number[] = [];
        HOOKS.after = (s) => { if (partyNow) takenIdx.push(...s.people.map((_, i) => i).slice(before)); partyNow = false; };
        HOOKS.gate = (s, e, stance) => {
          if (!['arrival', 'kin', 'shelter', 'refugees'].includes(e.kind) || !e.stances.includes('take_in')) return;
          const party = ['church_group', 'work_crew', 'travelers'].includes(e.arche ?? '');
          bump(summary.offered ??= {}, `${c.style} ${party ? 'party' : 'single'} ${stance}`);
          if (party && (stance === 'take_in' || stance === 'trial')) { before = s.people.length; partyNow = true; }
          if (party) parties.push({ arche: e.arche, size: e.size, stance, food: Math.round(daysOfFood(s)), here: s.personState.filter(p => p.needs.died == null).length, stage: stageNow(s) });
        };
        let jres; try { jres = play(STYLES[c.style], c.kind, c.seed, c.peace, site, 0, 365 * YEARS); } finally { HOOKS.gate = undefined; HOOKS.after = undefined; }
        rec.parties = parties;
        // taken = answered Take them in or Trial; starved = a person who came with a taken party died of starvation by the end of the game
        const starved = takenIdx.filter(i => jres.s.personState[i]?.needs.died != null && jres.s.personState[i]?.needs.cause === 'starvation').length;
        rec.taken = takenIdx.length; rec.starved = starved;
        bump(summary.partyOffers ??= {}, c.diff, parties.length); bump(summary.partyTakenHeads ??= {}, c.diff, takenIdx.length); bump(summary.partyStarvedHeads ??= {}, c.diff, starved);
        bump(summary.partyOffers, 'all', parties.length); bump(summary.partyTakenHeads, 'all', takenIdx.length); bump(summary.partyStarvedHeads, 'all', starved);
        bump(summary.partiesTaken ??= {}, 'all', parties.filter(q => q.stance === 'take_in' || q.stance === 'trial').length);
      } else if (MODE === 'gov') {
        // (the highest leave risk any grown person reached, with the stage and who: restless starts at GOV.riskRestless = 55)
        let maxRisk = 0, minMood = 100, hamletDays = 0;
        HOOKS.day = s => {
          if (!atVoteStage(stageNow(s))) return;
          hamletDays++;
          for (const p of voters(s)) { maxRisk = Math.max(maxRisk, leaveRisk(s, p).risk); const i = s.people.findIndex(q => q.id === p.id); minMood = Math.min(minMood, s.personState[i]?.needs.morale ?? 100); }
        };
        let res; try { res = play(STYLES[c.style], c.kind, c.seed, c.peace, site, 0, 365); } finally { HOOKS.day = undefined; }
        rec.risk = { maxRisk: Math.round(maxRisk), minMood: Math.round(minMood), hamletDays };
        bump(summary.hamletDays ??= {}, c.diff, hamletDays); summary.maxRisk ??= {}; summary.maxRisk[c.diff] = Math.max(summary.maxRisk[c.diff] ?? 0, Math.round(maxRisk));
        const g = res.s.governance;
        rec.gov = { stage: stageNow(res.s), aired: CARDS.govAired, talks: CARDS.govTalks, forms: CARDS.govForms, tensionMax: CARDS.govTensionMax, restlessMax: CARDS.govRestlessMax, splitDays: CARDS.govSplitDays, left: g?.departed.reduce((a, d) => a + d.names.length, 0) ?? 0 };
        for (const [kk, v] of Object.entries(rec.gov as Record<string, number | string>)) if (typeof v === 'number') bump(summary.gov ??= {}, kk, v);
        bump(summary.gov ??= {}, `games at ${(rec.gov as { stage: string }).stage}`);
      }
      games++;
      if (out) appendFileSync(out, JSON.stringify(rec) + '\n');
    }
    console.log(`DORMANT ${MODE} games ${games} (from ${FROM}, years ${YEARS})\n` + JSON.stringify(summary, null, 1));
    expect(games).toBeGreaterThan(0);
    void dayIndex; void rollDoy; void (null as unknown as GameState);
  }, 3_600_000);
});
