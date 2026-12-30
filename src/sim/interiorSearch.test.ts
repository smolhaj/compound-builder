import { describe, expect, it } from 'vitest';
import { decorateBreach } from './breach';
import { game, HOUSE, prepared, yardSolid } from './cutFixtures';
import { buildGrid, houseEntered, planHouseAssault } from './houseAssault';
import { LineDirector } from './raidDialogue';
import { analyzeHouse, crewSpots, floorOf, openFloor, standSpots, STAND_GAP } from './houseRooms';
import { stageRaid } from './raidCutscene';
import type { Battle, BattleEvent } from './battleTypes';
import { LONG_TEST_MS } from '../testTime';

/** Fights in the rooms over seeds, as the cutscene plays them. */
function fights(): Array<{ name: string; b: Battle; plan: Battle }> {
  const out: Array<{ name: string; b: Battle; plan: Battle }> = [];
  for (let seed = 1; seed <= 60 && out.length < 14; seed++) for (const kind of ['gang', 'looters'] as const) {
    const g = game(seed, seed % 2 ? 2 : 13, 'log_palisade');
    g.gate.pending = { id: 'e1', kind, day: 40 + seed, title: 'A crew', dossier: [], size: 12, armed: true, strength: 130, wants: { canned: 3 }, stances: ['defend'], temper: (['hard', 'desperate', 'savage'] as const)[seed % 3] } as never;
    const st = stageRaid(g, 'defend'); if (!st.report.entered) continue;
    const last = st.battles[st.battles.length - 1], dir = new LineDirector(5);
    out.push({ name: `seed ${seed} ${kind}`, b: prepared(last, g, 5), plan: planHouseAssault(decorateBreach(last, g.perimeter, { x: 0, z: 0 }, 5, false, dir), { box: HOUSE, blocked: yardSolid(g, [HOUSE]), seed: 5, dir }) });
  }
  return out;
}

describe('the crew in the rooms', () => {
  it('spreads over the floor: spots a step apart, on open floor, out of the doorways', () => {
    const g = game(1, 13), H = analyzeHouse(buildGrid({ box: HOUSE, blocked: yardSolid(g, [HOUSE]), seed: 1 })!)!;
    for (const r of H.rooms) {
      const l = crewSpots(H, floorOf(H, [r.id]), 6);
      expect(l.length).toBeGreaterThan(0);
      l.forEach((p, i) => { expect(H.free(p.x, p.z)).toBe(true); expect(H.roomAt(p.x, p.z)).toBe(r.id); for (const q of l.slice(i + 1)) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThanOrEqual(STAND_GAP - 1e-9); });
    }
    expect(standSpots(H, openFloor(H), 14).length).toBeGreaterThan(8);
  });
  it('keeps moving through the rooms it has cleared, and does not stand in a knot', { timeout: LONG_TEST_MS }, () => {
    const all = fights(); let searched = 0;
    expect(all.length).toBeGreaterThan(8);
    for (const { name, b, plan } of all) {
      const men = new Set(b.units.filter(u => u.side === 'raider').map(u => u.id)), indoors = (x: Battle) => x.events.filter((e): e is Extract<BattleEvent, { kind: 'move' }> => e.kind === 'move' && men.has(e.unit) && !!e.walk && e.x > HOUSE.x0 && e.x < HOUSE.x1 && e.z > HOUSE.z0 && e.z < HOUSE.z1);
      const walk = indoors(b);
      if (walk.length < 12) continue;   // (somebody of the family holds the only room)
      const t0 = Math.min(...walk.map(e => e.t)), t1 = Math.max(...walk.map(e => e.t));
      if (t1 - t0 < 6) continue;   // (the last room was cleared just before they leave)
      searched++;
      // (one man too many for the corners there are keeps watch at the door: he has no round)
      const rounds = (id: string): number => indoors(plan).filter(e => e.unit === id).length;
      for (const id of new Set(walk.map(e => e.unit).filter(q => rounds(q) > 1))) { const ts = [t0, ...walk.filter(e => e.unit === id).map(e => e.t), t1]; for (let i = 1; i < ts.length; i++) expect(ts[i] - ts[i - 1], `${name} ${id} stands about`).toBeLessThan(11); }
      // where each of them is headed at any time: apart
      const at = new Map<string, { x: number; z: number }>();
      let near = 0, looks = 0;
      for (const e of indoors(plan)) { at.set(e.unit, e); const l = [...at.values()]; looks++; if (l.some((p, i) => l.slice(i + 1).some(q => Math.hypot(p.x - q.x, p.z - q.z) < 0.12))) near++; }
      expect(near / looks, `${name}: ${looks} looks, ${JSON.stringify([...at.values()].map(p => [p.x, p.z]))}`).toBeLessThan(0.1);
    }
    expect(searched).toBeGreaterThan(4);
  });
});

describe('a round in the air', () => {
  const battle = (shot: number): Battle => ({ night: false, duration: 60, units: [{ id: 'h_p1', side: 'home', x: 6, z: 0, personId: 'p1' }, { id: 'r0', side: 'raider', x: 12, z: 0 }], fates: [{ unit: 'h_p1', fate: 'hid' }],
    raid: { reached: 'house' } as never,
    events: [{ t: 10, kind: 'breach', x: 9, z: 0 }, { t: 20.3, kind: 'move', unit: 'h_p1', x: 0, z: 0 }, { t: shot, kind: 'shot', from: 'r0', to: 'h_p1', hit: false }, { t: 50, kind: 'end', result: 'breached' }] });
  it('that lands just after somebody runs indoors does not put the crew in the house; one fired at him in there does', () => {
    expect(houseEntered(battle(20.9), { x: 0, z: 0 }, new Set())).toBe(false);
    expect(houseEntered(battle(21.6), { x: 0, z: 0 }, new Set())).toBe(false);
    expect(houseEntered(battle(33), { x: 0, z: 0 }, new Set())).toBe(true);
  });
});
