/**
 * Kin-card probe (docs/depth/kin_cards.md): the real new-game path (a seeded relatives pool left in town, "may ask later" on) for a passive family over N
 * years of peace on Cozy, Standard and Hardcore; counts kin request cards and the first day each came.
 *   PROBE=1 npx vitest run scripts/kinCardsProbe.test.ts      env: PROBE_SEEDS=8, PROBE_YEARS=5, PROBE_PEACE=long|random
 */
import { describe, it } from 'vitest';
import { appendFileSync } from 'node:fs';
import { newGame, dayIndex, type GameState } from '../src/sim/state';
import { step } from '../src/sim/engine';
import { resolve } from '../src/sim/encounters';
import { kinPool, requestChance } from '../src/sim/kin';
import { variedFamily } from '../src/sim/family';

export function kinRun(seed: number, diff: 'cozy' | 'standard' | 'hardcore', years: number, peace: 'long' | 'random') {
  const { people } = variedFamily(seed, 0, undefined as never);
  const pool = kinPool(seed, 0, people);
  const s: GameState = newGame(seed, 105, 2027, { mode: 'scenario', peace, kind: 'grid_down', dayJobs: true, grid: true, difficulty: diff, family: people, kinAway: pool, kinOpen: true });
  const days: number[] = []; let cur = s, chanceSum = 0; const away0 = s.kin!.away.length;
  for (let d = 0; d < years * 365; d++) {
    cur = step(cur, 1);
    chanceSum += requestChance(cur);
    let guard = 0;
    while (cur.gate.pending && guard++ < 4) {
      const e = cur.gate.pending;
      if (e.kind === 'kin') days.push(dayIndex(cur.clock.t));
      resolve(cur, e.stances.find(x => x !== 'turn_away' && x !== 'defend' && x !== 'hide') ?? e.stances[0]);
      cur.gate.card = null;
    }
  }
  return { days, away0, chanceSum: Math.round(chanceSum * 100) / 100, pre: cur.kin!.pre, post: cur.kin!.post, phase: cur.disaster.phase };
}

describe.skipIf(!process.env.PROBE)('kin cards probe', () => {
  it('counts kin cards', { timeout: 900_000 }, () => {
    const n = Number(process.env.PROBE_SEEDS ?? 8), years = Number(process.env.PROBE_YEARS ?? 5), peace = (process.env.PROBE_PEACE ?? 'long') as 'long' | 'random';
    for (const diff of ['cozy', 'standard', 'hardcore'] as const) {
      const rows: string[] = [];
      for (let i = 0; i < n; i++) { const r = kinRun(300 + i * 17, diff, years, peace); rows.push(`seed${300 + i * 17} away=${r.away0} cards=${r.days.length} days=[${r.days}] sumChance=${r.chanceSum} pre=${r.pre} post=${r.post} phase=${r.phase}`); }
      appendFileSync(process.env.PROBE_OUT ?? '/tmp/claude-0/kincards94/probe.txt', `PROBE kin ${diff} peace=${peace} years=${years}\n  ${rows.join('\n  ')}\n`);
    }
  });
});
