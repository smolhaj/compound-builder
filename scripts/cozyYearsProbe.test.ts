/**
 * Peace-years probe (docs/depth/cozy_years.md): a passive family plays years 1 to 3 of peace on Cozy, Standard and Hardcore; counts the cards that
 * reached the gate by kind, the weekly asks raised, and the cash.   PROBE=1 npx vitest run scripts/cozyYearsProbe.test.ts
 *   env: PROBE_SEEDS=6 (default), PROBE_YEARS=3
 */
import { describe, it } from 'vitest';
import { newGame, dayIndex, type GameState } from '../src/sim/state';
import { step } from '../src/sim/engine';
import { resolve } from '../src/sim/encounters';
import { weeklyOf } from '../src/sim/weekAsk';

export interface PeaceCounts { cards: Record<string, number>; firstYear: Record<string, number>; asks: number; moneyStart: number; moneyEnd: number; moneyMax: number; firstCard: number }
export function peaceRun(seed: number, diff: 'cozy' | 'standard' | 'hardcore', years = 3): PeaceCounts {
  const s: GameState = newGame(seed, 105, 2027, { mode: 'scenario', peace: 'long', kind: 'grid_down', dayJobs: true, grid: true, difficulty: diff });
  const out: PeaceCounts = { cards: {}, firstYear: {}, asks: 0, moneyStart: s.money, moneyEnd: 0, moneyMax: s.money, firstCard: -1 };
  let cur = s, lastAsk = '';
  for (let d = 0; d < years * 365; d++) {
    cur = step(cur, 1);
    const day = dayIndex(cur.clock.t);
    const a = weeklyOf(cur).ask;
    if (a && `${a.week}${a.kind}` !== lastAsk) { out.asks++; lastAsk = `${a.week}${a.kind}`; }
    let guard = 0;
    while (cur.gate.pending && guard++ < 4) {
      const e = cur.gate.pending;
      const key = e.kind === 'seasonal' ? `seasonal:${e.seasonal?.id}` : e.kind;
      out.cards[key] = (out.cards[key] ?? 0) + 1;
      if (day < 365) out.firstYear[key] = (out.firstYear[key] ?? 0) + 1;
      if (out.firstCard < 0) out.firstCard = day;
      const st = e.stances.find(x => x !== 'turn_away' && x !== 'defend' && x !== 'hide') ?? e.stances[0];
      resolve(cur, st);
      cur.gate.card = null;
    }
    out.moneyMax = Math.max(out.moneyMax, cur.money);
  }
  out.moneyEnd = cur.money;
  return out;
}

describe.skipIf(!process.env.PROBE)('peace years probe', () => {
  it('counts cards', { timeout: 600_000 }, () => {
    const n = Number(process.env.PROBE_SEEDS ?? 6), years = Number(process.env.PROBE_YEARS ?? 3);
    for (const diff of ['cozy', 'standard', 'hardcore'] as const) {
      const tot: Record<string, number> = {}, y1: Record<string, number> = {};
      let asks = 0, m0 = 0, m1 = 0; const first: number[] = [];
      for (let i = 0; i < n; i++) {
        const r = peaceRun(300 + i * 17, diff, years);
        for (const [k, v] of Object.entries(r.cards)) tot[k] = (tot[k] ?? 0) + v;
        for (const [k, v] of Object.entries(r.firstYear)) y1[k] = (y1[k] ?? 0) + v;
        asks += r.asks; first.push(r.firstCard); m0 += r.moneyStart; m1 += r.moneyEnd;
      }
      console.log(`PROBE ${diff} seeds=${n} years=${years}\n  cards(total) ${JSON.stringify(tot)}\n  cards(year1) ${JSON.stringify(y1)}\n  weekly asks raised ${asks}  first card day ${first.join(',')}\n  money start avg ${Math.round(m0 / n)} end avg ${Math.round(m1 / n)}`);
    }
  });
});
