import { LONG_TEST_MS } from '../testTime';
import { describe, expect, it } from 'vitest';
import type { GameState } from './state';
import type { Difficulty } from './difficulty';
import { BLUEPRINTS } from './blueprints';
import { place, CREWS } from './raidTestKit';
import { resolve, type Encounter } from './encounters';
import { step } from './engine';
import { domeCover, domeSupplies, domeImmune, personInside, OUTSIDE_THREATS, SHELTER_LINES, shelterLine } from './domeShelter';
import { sniperDay } from './orderWorld';
import { fxOf } from './orderEncounters';
import { applyLevel } from './physical';
import { startCase } from './medical';
import { bitePerson } from './walkers';
import { hurtKid } from './wildlife';
import { frostChance } from './cold';
import { falloutDay } from './nuclear';
import { applyCasualties } from './battle';
import { kindOfCells, sizesOf, TIER } from './dome/tiers';
import type { Battle } from './battleTypes';

const DIFFS: Difficulty[] = ['cozy', 'standard', 'hardcore'];
const arcology = (g: GameState, kind = 'dome_arcology', at: [number, number] = [0, 0]) => {
  g.structures.push({ id: 'dome1', kind, x: at[0], z: at[1], rot: 0, stage: BLUEPRINTS[kind]?.stages.length ?? 5, done: 0, supplied: true, finishedAt: 0 });
  g.utilities.fittings.push({ building: 'dome1', kind: 'wire', done: 1, hours: 1, supplied: true, finishedAt: 0 });
  g.structures.push({ id: 'sol', kind: 'solar_array', x: 9, z: 9, rot: 0, stage: 9, done: 0, supplied: true, finishedAt: 0 });
  return g;
};
const under = (seed: number, diff: Difficulty, kind?: string): GameState => arcology(place(seed, diff, 'bare'), kind);
const alive = (g: GameState) => g.personState.filter(p => p.needs.died == null && !p.needs.left);
const unhurt = (g: GameState) => g.personState.every(p => p.needs.died == null && !p.needs.taken && p.needs.hurt.length === 0 && p.needs.dose === 0);

describe('the condition: standing, powered, barrier up, over the home', () => {
  it('a standing powered arcology over the home covers it', () => { expect(domeCover(under(1, 'hardcore'))).not.toBeNull(); });
  it('a sized arcology kind counts too', () => { expect(domeCover(under(1, 'standard', kindOfCells('arcology', sizesOf('arcology').at(-1)!)))).not.toBeNull(); });
  it('no dome, or a lower tier: no immunity', () => {
    expect(domeCover(place(1, 'hardcore', 'bare'))).toBeNull();
    for (const k of ['dome_earthen', 'dome_geodesic', 'dome_glass']) expect(domeCover(under(1, 'hardcore', k))).toBeNull();
  });
  it('a dome still going up gives nothing', () => { const g = under(1, 'hardcore'); const d = g.structures.find(s => s.id === 'dome1')!; d.finishedAt = null; d.stage = 2; expect(domeCover(g)).toBeNull(); });
  it('the arcology carries its own plant: no wiring, no solar array, no grid, shed or fried list can switch it off', () => {
    const g = under(1, 'hardcore'); g.utilities.fittings = []; g.structures = g.structures.filter(s => s.id !== 'sol'); g.disaster.tracks.grid = 0; g.utilities.fried.push('dome1');
    expect(domeCover(g)).not.toBeNull(); expect(domeSupplies(g)).toBe(true);
  });
  it('a panel down: the barrier is down', () => {
    const g = under(1, 'hardcore');
    g.raidDamage = [{ id: 'j', kind: 'panel', structure: 'dome1', x: 0, z: 0, hours: 10, done: 0, panels: 1 } as never];
    expect(domeCover(g)).toBeNull();
  });
  it('a dome out in the field, not over the home: no immunity', () => { expect(domeCover(arcology(place(1, 'hardcore', 'bare'), 'dome_arcology', [60, 60]))).toBeNull(); });
  it('someone out on a run, at work or taken is not inside', () => {
    const g = under(1, 'hardcore'), id = g.people[0].id;
    expect(personInside(g, id)).toBe(true);
    g.personState[0].task = 'away'; expect(domeImmune(g, 'raid', { personId: id })).toBe(false);
    g.personState[0].task = 'idle'; g.personState[0].needs.left = true; expect(domeImmune(g, 'raid', { personId: id })).toBe(false);
  });
  it('every threat kind has an in-world line', () => { for (const t of OUTSIDE_THREATS) { expect(SHELTER_LINES[t].length).toBeGreaterThan(20); expect(shelterLine(t)).toBeTruthy(); } });
});

describe.each(DIFFS)('%s: every outside threat is turned back under a standing arcology', diff => {
  it('hostile crews, the draft and the requisition: nobody hurt, taken, drafted or robbed, at any size', () => {
    for (const kind of ['looters', 'gang', 'militia', 'patrol', 'horde', 'tunnelers', 'break_in', 'quota', 'draft_notice', 'deserters', 'reprisal', 'posse'] as const) {
      for (let seed = 1; seed <= 6; seed++) for (const stance of ['defend', 'hide', 'parley', 'pay'] as const) {
        const g = under(seed, diff), stock = JSON.stringify(g.stock);
        g.gate.pending = { id: `e${seed}`, kind, day: Math.floor(g.clock.t), title: 'A crew', dossier: [], size: 14, armed: true, strength: 99, wants: { canned: 5 }, stances: [stance], temper: 'savage', people: [g.people[0]] } as unknown as Encounter;
        const o = resolve(g, stance);
        expect(o.title, `${kind}/${stance}`).toBe('The shell held');
        expect(unhurt(g), `${kind}/${stance}`).toBe(true);
        expect(alive(g).length).toBe(g.people.length);
        expect(JSON.stringify(g.stock)).toBe(stock);
      }
    }
  });
  it('a column of refugees the family hides from or fights is turned back; one it feeds is not touched by the rule', () => {
    for (const stance of ['hide', 'defend'] as const) {
      const g = under(2, diff); g.gate.pending = { id: 'r', kind: 'refugees', day: Math.floor(g.clock.t), title: 'Refugees', dossier: [], size: 14, armed: false, strength: 40, wants: { canned: 5 }, stances: [stance], temper: 'desperate' } as unknown as Encounter;
      expect(resolve(g, stance).title).toBe('The shell held'); expect(unhurt(g)).toBe(true);
    }
    const g = under(2, diff); g.gate.pending = { id: 'r', kind: 'refugees', day: Math.floor(g.clock.t), title: 'Refugees', dossier: [], size: 4, armed: false, strength: 40, wants: { canned: 5 }, stances: ['trade'], temper: 'desperate' } as unknown as Encounter;
    expect(resolve(g, 'trade').title).not.toBe('The shell held');
  });
  it('without the dome the same crew can hurt (control)', () => {
    let harmed = 0;
    for (let seed = 1; seed <= 8; seed++) for (const c of CREWS) {
      const g = place(seed, diff, 'bare');
      g.gate.pending = { id: `e${seed}`, kind: c.kind, day: Math.floor(g.clock.t), title: 'A crew', dossier: [], size: 14, armed: true, strength: 99, wants: { canned: 5 }, stances: ['defend'], temper: 'savage' } as unknown as Encounter;
      resolve(g, 'defend'); if (!unhurt(g)) harmed++;
    }
    expect(harmed).toBeGreaterThan(0);
  });
  it('a battle written into the state never wounds, takes or kills someone under the shell', () => {
    const g = under(2, diff), ids = g.people.map(p => p.id);
    const units = ids.map((id, i) => ({ id: `h_${i}`, side: 'home', personId: id }));
    const events = [...units.flatMap(u => [{ kind: 'wound', unit: u.id, sev: 60, t: 1 }, { kind: 'death', unit: u.id, t: 2 }, { kind: 'taken', unit: u.id, t: 3 }])];
    const out = applyCasualties(g, { units, events } as unknown as Battle);
    expect(unhurt(g)).toBe(true);
    expect(out.join(' ')).toMatch(/shell|panels/);
    g.personState[0].task = 'away';   // a person out on a run is not under it
    applyCasualties(g, { units, events } as unknown as Battle);
    expect(g.personState[0].needs.died !== null || g.personState[0].needs.hurt.length > 0).toBe(true);
    expect(g.personState.slice(1).every(p => p.needs.died == null && p.needs.hurt.length === 0)).toBe(true);
  });
  it('the ridge sniper', () => {
    const g = under(3, diff); g.disaster.kind = 'civil_war'; const f = fxOf(g); f.sniperFrom = 0; f.sniperUntil = 9999;
    const ctx = { r: () => 0, day: 5, once: () => true } as never;
    const lines = sniperDay(g, ctx);
    expect(lines.join(' ')).toMatch(/panel/); expect(unhurt(g)).toBe(true);
  });
  it('a quake, flood, wind, fire or blast does not break a building under the shell, nor hurt a person', () => {
    const g = under(4, diff);
    const house = g.structures.find(s => s.id === 'house')!;
    for (const hz of ['quake', 'flood', 'blast', 'ash_load', 'wind', 'fire', 'emp'] as const) {
      const text = applyLevel(g, house, 3, hz, 'It hit.');
      expect(text).toMatch(/It hit\./); expect(house.finishedAt).not.toBeNull(); expect(house.stage).toBe(99);
    }
    for (const k of ['wound', 'burn', 'fracture', 'frostbite'] as const) expect(startCase(g, g.people[0].id, k, 60)).toBe(false);
    expect(unhurt(g)).toBe(true);
  });
  it('a storm outside, outbuildings out of the shell are still hit (a loss outside the footprint)', () => {
    const g = under(4, diff); g.structures.push({ id: 'far', kind: 'barn', x: 80, z: 80, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 });
    expect(domeImmune(g, 'storm', { structure: g.structures.find(s => s.id === 'far')! })).toBe(false);
    expect(startCase(g, g.people[0].id, 'flu', 30)).toBe(true);   // illness is not an outside threat
  });
  it('the dead walking, the wild animals, the cold and the dust', () => {
    const g = under(5, diff);
    expect(bitePerson(g, 0, () => 0, 'on the wall')).toBeNull();
    expect(hurtKid(g, 40, 'bear attack')).toBeNull();
    expect(frostChance(g, g.people[0])).toBe(0);
    g.disaster.kind = 'nuclear'; g.disaster.variant = 'nearby' as never; g.clock.t = g.disaster.hitAt + 2;
    falloutDay(g);
    expect(g.personState.every(p => p.needs.dose === 0)).toBe(true);
  });
  it('a dome with a panel down gives no immunity and no supply: the same threats get through again', () => {
    const g = under(5, diff); g.raidDamage = [{ id: 'j', kind: 'panel', structure: 'dome1', x: 0, z: 0, hours: 10, done: 0, panels: 1 } as never];
    expect(domeImmune(g, 'raid')).toBe(false); expect(domeSupplies(g)).toBe(false);
    expect(startCase(g, g.people[0].id, 'wound', 60)).toBe(true);
  });
  it('nobody under a standing arcology starves or goes thirsty with an empty pantry, no well and no power plant', { timeout: LONG_TEST_MS }, () => {
    let g = under(6, diff); g.structures = g.structures.filter(s => s.id !== 'sol'); g.utilities.fittings = [];
    Object.assign(g.stock, { canned: 0, staples: 0, frozen: 0, fresh: 0, fuel: 0, meds: 0 });
    for (let d = 0; d < 150; d++) { g = step(g, 1); g.stock.canned = 0; g.stock.staples = 0; g.stock.frozen = 0; g.stock.fresh = 0; }
    for (const ps of g.personState) { if (ps.needs.died != null) expect(['starvation', 'thirst']).not.toContain(ps.needs.cause); expect(ps.needs.hunger).toBeLessThan(5000); }
    // control: the same house with no dome goes hungry
    let c = place(6, diff, 'bare'); Object.assign(c.stock, { canned: 0, staples: 0, frozen: 0, fresh: 0 });
    for (let d = 0; d < 40; d++) c = step(c, 1);
    expect(c.personState.some(ps => ps.needs.hunger > 5000 || ps.needs.died != null || ps.needs.rescued != null)).toBe(true);
  });
  it('the largest arcology (134 cells, the whole 40 acres) feeds and waters everyone under it for a month too', { timeout: LONG_TEST_MS }, () => {
    let g = under(6, diff, kindOfCells('arcology', TIER.arcology.maxCells)); g.structures = g.structures.filter(s => s.id !== 'sol'); g.utilities.fittings = [];
    expect(domeCover(g)).not.toBeNull();
    Object.assign(g.stock, { canned: 0, staples: 0, frozen: 0, fresh: 0, fuel: 0, meds: 0 });
    for (let d = 0; d < 30; d++) { g = step(g, 1); g.stock.canned = 0; g.stock.staples = 0; g.stock.frozen = 0; g.stock.fresh = 0; }
    for (const ps of g.personState) { if (ps.needs.died != null) expect(['starvation', 'thirst']).not.toContain(ps.needs.cause); expect(ps.needs.hunger).toBeLessThan(5000); }
  });
});
