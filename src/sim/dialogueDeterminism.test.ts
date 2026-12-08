/**
 * Dialogue pass guard (docs/dialogue/STYLE.md): rewriting lines must never change what happens. Every text in a fight, a log or a state is stripped
 * and the rest (numbers, flags, ids, event kinds and their order, the count of lines) is hashed. The hashes below were recorded on the code BEFORE the
 * dialogue pass; they must stay equal. Wording is free to change; draws from the sim's random streams are not.
 *
 * What each hash covers. `fight/...`: the whole planned fight (`planBattle`: units, every event kind, time, number and flag, the raid facts) and, after `applyBattle`, the stock numbers, the head count and the count of log lines it returned, all with strings blanked. `year/...`: only the clock, the head count, each person's age and whether each is alive after 21 days; no stock, no log length, so an unrelated change that adds a daily log line or tunes an economy number does not trip it (a change that moves who lives or dies does, and then the cause should be looked at).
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
  'fight/cozy/bare/looters-desperate/1': '3359c0ce28c2',
  'fight/cozy/bare/looters-hard/8': 'ac97eefc4110',
  'fight/cozy/armed/horde-savage/15': '4e600e8d6847',
  'fight/cozy/chain/requisition-hard/22': '680415c04ec1',
  'fight/cozy/container/patrol-desperate/29': '9eb40f5f419d',
  'fight/cozy/container_gate/militia-hard/36': '1333640f383d',
  'fight/cozy/concrete_bollards/gang-savage/43': 'b83294024f1c',
  'fight/cozy/ditch_wall/gang-hard/50': '4871dec14a70',
  'fight/cozy/palisade_tower/looters-desperate/57': '795fc39b3f31',
  'fight/cozy/palisade_tower/looters-hard/64': '21d33e6e3b6a',
  'fight/standard/bare/horde-savage/71': 'e2d17ea35bde',
  'fight/standard/armed/requisition-hard/78': '59bcc40a3d28',
  'fight/standard/chain/patrol-desperate/85': 'c988b48a373c',
  'fight/standard/container/militia-hard/92': '6d3823f642e8',
  'fight/standard/container_gate/gang-savage/99': '81e0e58d4de8',
  'fight/standard/concrete_bollards/gang-hard/106': 'e7a87beb4fc5',
  'fight/standard/ditch_wall/looters-desperate/113': '917f092537d0',
  'fight/standard/ditch_wall/looters-hard/120': '2469efff3b9b',
  'fight/standard/palisade_tower/horde-savage/127': '08a4eb56584c',
  'fight/hardcore/bare/requisition-hard/134': '231ca994333d',
  'fight/hardcore/armed/patrol-desperate/141': '74fccdf23353',
  'fight/hardcore/chain/militia-hard/148': 'ba99b0862afb',
  'fight/hardcore/container/gang-savage/155': 'bd5211a03571',
  'fight/hardcore/container_gate/gang-hard/162': '4e9673c33e02',
  'fight/hardcore/concrete_bollards/looters-desperate/169': '8846c6fc3046',
  'fight/hardcore/concrete_bollards/looters-hard/176': '8bef4fc93da3',
  'fight/hardcore/ditch_wall/horde-savage/183': 'e9826abd5ee0',
  'fight/hardcore/palisade_tower/requisition-hard/190': '087c648b5213',
  'year/3': 'df9b4ed2382c',
  'year/29': 'a447667a3abf',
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
      got[`year/${seed}`] = hash({ t: g.clock.t, n: g.people.length, ages: g.people.map(p => p.age), alive: g.personState.map(ps => ps.needs.died == null) });
    }
    if (RECORD) {
      throw new Error('GOLDEN=' + JSON.stringify(got));
    }
    for (const seed of [3, 29]) expect(got[`year/${seed}`], `year/${seed}`).toBe(GOLDEN[`year/${seed}`]);
  });
});
