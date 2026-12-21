/**
 * Dialogue pass guard (docs/dialogue/STYLE.md): rewriting lines must never change what happens. Every text in a fight, a log or a state is stripped
 * and the rest (numbers, flags, ids, event kinds and their order, the count of lines) is hashed. The hashes below were recorded on the code BEFORE the
 * dialogue pass; they must stay equal. (Re-recorded 2026-12-10 with zero stock lines left out of the hash: the Cozy and Hardcore hashes came out identical on the #616 code and on main, so the Standard-only depth packs (first-aid kit in the starting stock, #603) moved only the Standard ones.) Wording is free to change; draws from the sim's random streams are not.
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
/** The `dragged` events (#582, sim/dragOff.ts) are presentation only: `applyBattle` writes one next to each spared `death`, which stays. They are left out so the hash still proves nothing else (units, events, order, facts, stock, head count) moved. */
const noDragged = (b: { events: unknown[] }) => ({ ...b, events: b.events.filter(e => (e as { kind?: string }).kind !== 'dragged') });
const hash = (v: unknown): string => { const t = JSON.stringify(bare(v)); let h = 0x811c9dc5; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(16).padStart(8, '0') + t.length.toString(16); };

/** (Zero stock lines are left out of the hash: a new good that starts at 0 adds a key, which is no change in what happens.) */
const RECORD = !!(globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.RECORD_DIALOGUE;
const GOLDEN: Record<string, string> = {
  'fight/cozy/bare/looters-desperate/1': '6364f2d61db9',
  'fight/cozy/bare/looters-hard/8': '2acb83943607',
  'fight/cozy/armed/horde-savage/15': '1a147d065d47',
  'fight/cozy/chain/requisition-hard/22': '10c9c47843b8',
  'fight/cozy/container/patrol-desperate/29': 'b488f8d936aa',
  'fight/cozy/container_gate/militia-hard/36': '2cee98352d68',
  'fight/cozy/concrete_bollards/gang-savage/43': 'f657b0c54420',
  'fight/cozy/ditch_wall/gang-hard/50': 'cc3e5cc43f70',
  'fight/cozy/palisade_tower/looters-desperate/57': 'cf4aa5b6344b',
  'fight/cozy/palisade_tower/looters-hard/64': 'bb00a78c3077',
  'fight/standard/bare/horde-savage/71': 'abb69b8b50e5',
  'fight/standard/armed/requisition-hard/78': '9ce08b52322f',
  'fight/standard/chain/patrol-desperate/85': 'ea22a9952c09',
  'fight/standard/container/militia-hard/92': 'aa88a19b37f8',
  'fight/standard/container_gate/gang-savage/99': '3dfe530b430d',
  'fight/standard/concrete_bollards/gang-hard/106': '496bb2ca44d9',
  'fight/standard/ditch_wall/looters-desperate/113': 'f9fb4bb22ce0',
  'fight/standard/ditch_wall/looters-hard/120': '302db09f30a2',
  'fight/standard/palisade_tower/horde-savage/127': '68eee7d84d69',
  'fight/hardcore/bare/requisition-hard/134': '5b9c3aa9283d',
  'fight/hardcore/armed/patrol-desperate/141': '26f5de192853',
  'fight/hardcore/chain/militia-hard/148': '8642be731ffb',
  'fight/hardcore/container/gang-savage/155': 'd4e0fbcd2a71',
  'fight/hardcore/container_gate/gang-hard/162': 'b998a6ce3320',
  'fight/hardcore/concrete_bollards/looters-desperate/169': '36bed9e5254a',
  'fight/hardcore/concrete_bollards/looters-hard/176': '0885b08d32b0',
  'fight/hardcore/ditch_wall/horde-savage/183': 'a907811653e0',
  'fight/hardcore/palisade_tower/requisition-hard/190': 'fbff65474720',
  'year/3': '32cb46fe3f',
  'year/29': '09c6bee43f',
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
      got[`fight/${diff}/${layout}/${crew.kind}-${crew.temper}/${i}`] = hash({ b: noDragged(b), state: { stock: Object.fromEntries(Object.entries(gg.stock).filter(([, v]) => v !== 0)), people: gg.people.length, n: lines.length } });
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
