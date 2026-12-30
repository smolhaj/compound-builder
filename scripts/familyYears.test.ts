/**
 * The quiet-year family cards over a long game, before and after (measurement only, off by default): 40 seeded games of 15 years over the
 * three difficulties and six regions, played by a plain household (steward, the one-tap card, a decent answer at the gate). FAMILY_OFF=1
 * is the same build with no family card, so the two arms differ by the cards and what follows from them.
 *   FAMILY=/tmp/after.jsonl [ANSWER=fair|first|mix] [SEEDS=1,2] npx vitest run scripts/familyYears.test.ts     (HARNESS_UNTIL=ms epoch: stop then, run again to go on)
 *   FAMILY=/tmp/before.jsonl FAMILY_OFF=1 npx vitest run scripts/familyYears.test.ts ; node scripts/familyYears.mjs before.jsonl after.jsonl
 */
import { describe, it } from 'vitest';
import { appendFileSync } from 'node:fs';
import { siteFor } from './playtest.test';
import { dayIndex, newGame } from '../src/sim/state';
import { step } from '../src/sim/engine';
import { resolve, type Stance } from '../src/sim/encounters';
import { botTurn, placeAll, type BotLog } from '../src/sim/fuzz/passiveBot';
import { setAutopilot } from '../src/sim/autopilot';
import { isFamilyCard } from '../src/sim/familyChoices';
import { SKILL_IDS } from '../src/sim/family';
import { doneKeys, timeUp } from './harnessResume';
import { choiceLog, fairCards, fairStance } from './quietLog';
import type { RegionId } from '../src/sim/regions';
import type { Difficulty, Mode } from '../src/sim/disaster';

const E = process.env, OUT = E.FAMILY, YEARS = Number(E.YEARS ?? 15);
const REGIONS: RegionId[] = ['appalachia', 'plains', 'ozarks', 'upper_midwest', 'pnw', 'new_england'], DIFFS: Difficulty[] = ['cozy', 'standard', 'hardcore'];
const seeds = (E.SEEDS ?? Array.from({ length: 40 }, (_, i) => i + 1).join(',')).split(',').map(Number);

describe.skipIf(!OUT)('fifteen years with the family cards', () => {
  const done = OUT ? doneKeys(OUT, (r: { seed: number }) => r.seed) : new Set<string | number>();
  for (const seed of seeds) it(`seed ${seed}`, { timeout: 3_600_000 }, () => {
    if (done.has(seed) || timeUp()) return;
    const difficulty = DIFFS[seed % 3], region = REGIONS[Math.floor(seed / 3) % 6];
    let s = newGame(seed, 105, 2027, { site: siteFor(seed, region), mode: 'surprise' as Mode, peace: 'medium', grid: true, dayJobs: true, difficulty });
    placeAll(s); setAutopilot(s, 'steward');
    const log: BotLog = { placed: 1, orders: 0, crews: 0 }, cl = choiceLog(), cards: string[] = [], result: string[] = [], grown: Record<string, number[]> = {}, cash: number[] = [];
    let year1 = 0, income1 = 0;
    const lost = () => s.personState.filter(p => p.needs.died != null && !p.needs.left).length;
    for (let d = 0; d < YEARS * 365; d++) {
      s = step(s, 1); cl.day(s);
      if (s.ending?.kind === 'wipe') break;
      if (s.gate.card && !result.includes(s.gate.card.title)) result.push(s.gate.card.title);
      const e = s.gate.pending;
      if (e) {
        let st: Stance;
        if (isFamilyCard(e)) {
          // a spread of answers, so every branch is played (first: always the lit one)
          const n = e.stances.length; st = E.ANSWER === 'first' ? e.stances[0] : e.stances[(seed * 7 + cards.length * 3 + e.day) % n];
          cards.push(`${dayIndex(s.clock.t)}:${e.seasonal!.id}:${e.stances.indexOf(st)}/${n}`);
        } else st = fairStance(s);
        try { resolve(s, st); } catch { s.gate.pending = null; }
      }
      fairCards(s);
      if (d % 10 === 0) botTurn(s, log);
      for (const p of s.people) if (p.parents?.length && !p.kid && !grown[p.id]) grown[p.id] = SKILL_IDS.map(k => Math.floor(p.skills[k]));
      if (d === 364) { year1 = lost(); income1 = Math.round(s.money); }
      if (d % 365 === 364) cash.push(Math.round(s.money));
    }
    const L = s.lineage;
    appendFileSync(OUT!, JSON.stringify({
      seed, difficulty, region, days: dayIndex(s.clock.t), wiped: s.ending?.kind === 'wipe', year1, income1, deaths: lost(), living: s.personState.filter(p => p.needs.died == null).length, cash, cards, result,
      births: L.chronicle.filter(c => c.kind === 'birth' && /was born/.test(c.text)).length, weddings: L.chronicle.filter(c => c.kind === 'partner' && /married|together now/.test(c.text)).length, grown: Object.values(grown), ev: cl.out().ev,
    }) + '\n');
  });
});
