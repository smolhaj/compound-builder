import { describe, expect, it } from 'vitest';
import { game, HOUSE, prepared } from './cutFixtures';
import { houseEntered } from './houseAssault';
import { reachWords } from './raidFacts';
import { stageRaid, type StagedRaid } from './raidCutscene';
import type { GameState } from './state';
import { LONG_TEST_MS } from '../testTime';

/** Staged fights over many seeds, crews, tempers and walls whose line was broken, with the game they were staged from. */
const lost: Array<{ name: string; g: GameState; st: StagedRaid }> = [];
for (let seed = 1; seed <= 100; seed++) for (const wall of ['log_palisade', 'chain_link']) for (const [kind, size] of [['gang', 12], ['looters', 9]] as const) {
  const g = game(seed, seed % 2 ? 2 : 13, wall);
  if (seed % 3 === 0) g.armory.guns = g.armory.guns.slice(0, 1);
  g.gate.pending = { id: 'e1', kind, day: 40 + seed, title: 'A crew', dossier: [], size, armed: true, strength: size * 11, wants: { canned: 3 }, stances: ['defend'], temper: (['hard', 'desperate', 'savage'] as const)[Math.floor(seed / 3) % 3] } as never;
  const st = stageRaid(g, 'defend'), r = st.staged.gate.battle?.raid?.result;
  if (r === 'breached' || r === 'overrun') lost.push({ name: `seed ${seed} ${wall} ${kind}`, g, st });
}
const last = (st: StagedRaid) => st.battles[st.battles.length - 1];
const kidsOf = (g: GameState) => new Set(g.people.filter(p => p.kid).map(p => p.id));
const deep = (e: { x: number; z: number }) => e.x > HOUSE.x0 + 0.05 && e.x < HOUSE.x1 - 0.05 && e.z > HOUSE.z0 + 0.05 && e.z < HOUSE.z1 - 0.05;

describe('did the crew get into the house: one answer for the picture and the words', () => {
  it('the seeds hold every case: the houses fell, somebody found in the rooms, the door held', () => {
    expect(lost.filter(l => l.st.staged.gate.battle!.raid!.result === 'overrun').length).toBeGreaterThan(5);
    expect(lost.filter(l => l.st.staged.gate.battle!.raid!.result === 'breached' && l.st.report.entered).length).toBeGreaterThan(5);
    expect(lost.filter(l => l.st.staged.gate.battle!.raid!.result === 'breached' && !l.st.report.entered).length).toBeGreaterThan(1);
  });
  it('a child is found, killed or taken only where they were in; where everybody in the rooms stayed hidden they were not', () => {
    for (const { name, g, st } of lost) {
      const b = st.staged.gate.battle!, kids = kidsOf(g), of = (b.fates ?? []).filter(f => kids.has(b.units.find(u => u.id === f.unit)?.personId ?? ''));
      const entered = houseEntered(b, { x: 0, z: 0 }, kids);
      expect(entered, name).toBe(!!st.report.entered);
      if (b.raid!.result === 'overrun') expect(entered, name).toBe(true);
      if (b.raid!.reached !== 'house') expect(entered, name).toBe(false);
      if (of.some(f => f.fate !== 'hid')) expect(entered, name).toBe(true);
      if (b.raid!.result === 'breached' && (b.fates ?? []).every(f => f.fate === 'hid')) expect(entered, name).toBe(false);
    }
  });
  it('the report says what the picture shows', () => {
    for (const { name, st } of lost) {
      const r = st.report, into = /got into the house|overran the houses/;
      expect(into.test(r.text), `${name}: ${r.text}`).toBe(!!r.entered);
      expect(/houses still stand|house door held/i.test(r.text), name).toBe(!r.entered);
      expect(/into the house|overran/.test(r.breakdown!.headline), name).toBe(!!r.entered);
      expect(/held/.test(reachWords(r.facts!, !!r.entered)), name).toBe(!r.entered);
      expect(last(st).inHouse, name).toBe(!!r.entered);
      expect(st.plan.scenes[st.plan.scenes.length - 1].entered, name).toBe(!!r.entered);
      // the sim's own record is left as it was
      expect(st.staged.gate.battle).not.toHaveProperty('inHouse');
    }
  });
  it('no raider goes into a house the sim never let them into, and the fight in the rooms plays where they were in', { timeout: LONG_TEST_MS }, () => {
    let held = 0, inn = 0, kicks = 0;
    for (const { name, g, st } of lost) {
      if (st.report.entered && inn >= 8) continue;
      const b = prepared(last(st), g, 5), men = new Set(b.units.filter(u => u.side === 'raider').map(u => u.id)), br = b.events.find(e => e.kind === 'breach')!;
      const inside = b.events.filter(e => (e.kind === 'move' || e.kind === 'cover') && men.has(e.unit) && e.t >= br.t && deep(e));
      if (!st.report.entered) {
        held++; expect(inside, name).toEqual([]); expect(b.invasion?.interior, name).toBeUndefined();
        const k = b.events.filter(e => e.kind === 'house_door'); kicks += k.length; for (const e of k) expect(e.kind === 'house_door' && !e.ok, name).toBe(true);
      } else { inn++; expect(inside.length, name).toBeGreaterThan(0); expect(b.invasion?.interior, name).toBeDefined(); }
    }
    expect(held).toBeGreaterThan(1); expect(inn).toBeGreaterThan(5); expect(kicks).toBeGreaterThan(0);
  });
  it('nobody the sim says was never found is found in the scene', { timeout: LONG_TEST_MS }, () => {
    let hid = 0;
    for (const { name, g, st } of lost.filter(l => l.st.report.entered).slice(0, 14)) {
      const b = prepared(last(st), g, 5), safe = new Set((b.fates ?? []).filter(f => f.fate === 'hid').map(f => f.unit));
      hid += safe.size;
      expect(b.events.filter(e => (e.kind === 'found' || e.kind === 'hostage' || e.kind === 'surrender') && safe.has(e.unit)), name).toEqual([]);
    }
    expect(hid).toBeGreaterThan(5);
  });
  it('what was taken goes out on as many backs as there are things, when the crew leaves', { timeout: LONG_TEST_MS }, () => {
    let many = 0;
    for (const { name, g, st } of lost.slice(0, 16)) {
      const raw = st.staged.gate.battle!.events.filter(e => e.kind === 'loot'), b = prepared(last(st), g, 5), loot = b.events.flatMap(e => (e.kind === 'loot' ? [e] : []));
      expect(loot.map(e => `${e.what} ${e.n}`).sort(), name).toEqual(raw.map(e => (e.kind === 'loot' ? `${e.what} ${e.n}` : '')).sort());
      const gone = new Set(b.events.flatMap(e => ((e.kind === 'death' || e.kind === 'flee') ? [e.unit] : [])));
      for (const e of loot) { expect(gone.has(e.by), `${name} ${e.by}`).toBe(false); expect(b.events.some(m => m.kind === 'move' && m.unit === e.by && m.t > e.t), `${name}: ${e.by} walks off with it`).toBe(true); }
      if (loot.length > 1 && new Set(loot.map(e => e.by)).size > 1) many++;
    }
    expect(many).toBeGreaterThan(3);
  });
});
