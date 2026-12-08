/**
 * Dialogue pass guard (docs/dialogue/STYLE.md): rewriting lines must never change what happens. Every text in a fight, a log or a state is stripped
 * and the rest (numbers, flags, ids, event kinds and their order, the count of lines) is hashed. The hashes below were recorded on the code BEFORE the
 * dialogue pass; they must stay equal. Wording is free to change; draws from the sim's random streams are not.
 *
 * To re-record (only when a rule change, not wording, moves them): `RECORD_DIALOGUE=1 npx vitest run src/sim/dialogueDeterminism.test.ts`.
 */
import { describe, expect, it } from 'vitest';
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
/** FNV-1a over the blanked JSON. */
const hash = (v: unknown): string => { const t = JSON.stringify(bare(v)); let h = 0x811c9dc5; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(16).padStart(8, '0') + t.length.toString(16); };

const RECORD = !!(globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.RECORD_DIALOGUE;
const GOLDEN: Record<string, string> = {
  'fight/cozy/bare/looters-desperate/1': 'f3dcdb2de54e',
  'fight/cozy/bare/looters-hard/8': '374cac4355bd',
  'fight/cozy/armed/horde-savage/15': '711c45476293',
  'fight/cozy/chain/requisition-hard/22': '0b7d00326b3a',
  'fight/cozy/container/patrol-desperate/29': '868cff7c63fb',
  'fight/cozy/container_gate/militia-hard/36': 'cc61afdffb6d',
  'fight/cozy/concrete_bollards/gang-savage/43': 'f2b08a7440e0',
  'fight/cozy/ditch_wall/gang-hard/50': '99a6ea5ac52d',
  'fight/cozy/palisade_tower/looters-desperate/57': 'a1d72481d6de',
  'fight/cozy/palisade_tower/looters-hard/64': 'e39576cb73ce',
  'fight/standard/bare/horde-savage/71': '39b71b5e848d',
  'fight/standard/armed/requisition-hard/78': 'f31321b7b5f7',
  'fight/standard/chain/patrol-desperate/85': '3c8458d5e1bc',
  'fight/standard/container/militia-hard/92': '599fcdce3bd2',
  'fight/standard/container_gate/gang-savage/99': 'b576e669e60e',
  'fight/standard/concrete_bollards/gang-hard/106': 'f232682b8d31',
  'fight/standard/ditch_wall/looters-desperate/113': '6360701eaad2',
  'fight/standard/ditch_wall/looters-hard/120': '8f0b2e9dfabd',
  'fight/standard/palisade_tower/horde-savage/127': '04821ba6528d',
  'fight/hardcore/bare/requisition-hard/134': 'a68d52cbd62b',
  'fight/hardcore/armed/patrol-desperate/141': 'f2426b24ae39',
  'fight/hardcore/chain/militia-hard/148': '139d743f1578',
  'fight/hardcore/container/gang-savage/155': '748e5c683151',
  'fight/hardcore/container_gate/gang-hard/162': '9ce89b9161d3',
  'fight/hardcore/concrete_bollards/looters-desperate/169': 'e6a47a64d1c4',
  'fight/hardcore/concrete_bollards/looters-hard/176': 'ca7e2314f6f6',
  'fight/hardcore/ditch_wall/horde-savage/183': 'dc10b61b81fd',
  'fight/hardcore/palisade_tower/requisition-hard/190': '378e022464a7',
  'year/3': 'a54104a0d66f',
  'year/29': 'fa6e934967fd',
};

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
    if (RECORD) return;
    for (const [k, h] of Object.entries(got)) expect(h, k).toBe(GOLDEN[k]);
  });
  it('years: several seeds stepped through three weeks keep the same numbers', { timeout: 120000 }, () => {
    for (const seed of [3, 29]) {
      const g = newGame(seed, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down', difficulty: seed % 2 ? 'standard' : 'hardcore' });
      for (let d = 0; d < 21; d++) step(g, 1);
      got[`year/${seed}`] = hash(g);
    }
    if (RECORD) {
      throw new Error('GOLDEN=' + JSON.stringify(got));
    }
    for (const seed of [3, 29]) expect(got[`year/${seed}`], `year/${seed}`).toBe(GOLDEN[`year/${seed}`]);
  });
});
