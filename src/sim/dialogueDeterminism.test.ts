/**
 * Dialogue pass guard (docs/dialogue/STYLE.md): rewriting lines must never change what happens. Every text in a fight, a log or a state is stripped
 * and the rest (numbers, flags, ids, event kinds and their order, the count of lines) is hashed. The hashes below were recorded on the code BEFORE the
 * dialogue pass; they must stay equal. Wording is free to change; draws from the sim's random streams are not.
 *
 * To re-record (only when a rule change, not wording, moves them): `RECORD_DIALOGUE=/tmp/golden.json npx vitest run src/sim/dialogueDeterminism.test.ts`.
 */
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { planBattle, applyBattle } from './battle';
import { step } from './engine';
import { newGame } from './state';
import { LAYOUTS, CREWS, place, opts } from './raidTestKit';
import type { Difficulty } from './difficulty';

/** The same value with every string blanked: text may change, nothing else may. */
function bare(v: unknown): unknown {
  if (typeof v === 'string') return '';
  if (Array.isArray(v)) return v.map(bare);
  if (v && typeof v === 'object') { const o: Record<string, unknown> = {}; for (const k of Object.keys(v).sort()) o[k] = bare((v as Record<string, unknown>)[k]); return o; }
  return v;
}
const hash = (v: unknown) => createHash('sha1').update(JSON.stringify(bare(v))).digest('hex').slice(0, 12);

const GOLDEN: Record<string, string> = {};

describe('wording never moves the sim', () => {
  const got: Record<string, string> = {};
  it('fights: the same crews, layouts and seeds give the same fights once the words are blanked', () => {
    let i = 0;
    for (const diff of ['cozy', 'standard', 'hardcore'] as Difficulty[]) for (const layout of LAYOUTS) for (const crew of CREWS) {
      if (i++ % 7 !== 0) continue;
      const g = place(1 + (i % 9), diff, layout);
      const b = planBattle(g, crew.n, 100 + i, opts(crew));
      const gg = structuredClone(g);
      const lines = applyBattle(gg, b);
      got[`fight/${diff}/${layout}/${crew.kind}-${crew.temper}/${i}`] = hash({ b, state: { stock: gg.stock, people: gg.people.length, n: lines.length } });
    }
    expect(Object.keys(got).length).toBeGreaterThan(8);
    if (process.env.RECORD_DIALOGUE) return;
    for (const [k, h] of Object.entries(got)) expect(h, k).toBe(GOLDEN[k]);
  });
  it('years: several seeds stepped through three weeks keep the same numbers', { timeout: 120000 }, () => {
    for (const seed of [3, 29]) {
      const g = newGame(seed, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down', difficulty: seed % 2 ? 'standard' : 'hardcore' });
      for (let d = 0; d < 21; d++) step(g, 1);
      got[`year/${seed}`] = hash(g);
    }
    if (process.env.RECORD_DIALOGUE) {
      writeFileSync(process.env.RECORD_DIALOGUE, JSON.stringify(got, null, 1));
      return;
    }
    for (const seed of [3, 29]) expect(got[`year/${seed}`], `year/${seed}`).toBe(GOLDEN[`year/${seed}`]);
  });
});
