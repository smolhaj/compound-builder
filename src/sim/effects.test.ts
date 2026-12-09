import { describe, expect, it } from 'vitest';
import { newGame, type GameState, type Structure } from './state';
import { DISASTERS, newDisaster, SURPRISE_POOL, type DisasterKind } from './disaster';
import { climate, effectsDay, wellYield } from './effects';
import { burnStructure } from './construction';
import { resolve } from './encounters';
import { postureOf, whoComes } from './encounters';
import { mulberry32 } from './rng';
import { shovelRoofs } from './disasters/ashShared';
import { ASH_WINTER_OPTS } from './ashState';

const run = (kind: DisasterKind, variant?: string, seed = 1) => newGame(seed, 105, 2027, { mode: 'scenario', peace: 'short', kind, variant });
const at = (g: GameState, days: number) => { g.clock.t = g.disaster.hitAt + days; return g; };
const built = (g: GameState, id: string, kind: string): Structure => { const st: Structure = { id, kind, x: 10, z: 10, rot: 0, stage: 5, done: 0, supplied: true, finishedAt: 0 }; g.structures.push(st); return st; };

describe('all sixteen disasters', () => {
  it('every one has a ruleset; Surprise rolls the grounded ones and, rarely, the six pulpy ones', () => {
    const all: DisasterKind[] = ['grid_down', 'financial', 'lawless', 'drought', 'pandemic', 'nuclear', 'solar_flare', 'wildfire', 'ash_winter', 'cyberattack', 'zombies', 'invasion', 'civil_war', 'bioweapon', 'asteroid', 'unknown'];
    for (const k of all) expect(DISASTERS[k], k).toBeDefined();
    expect(SURPRISE_POOL.every(k => DISASTERS[k])).toBe(true);
    for (const k of all.filter(k => DISASTERS[k]!.pulpy)) expect(SURPRISE_POOL, k).toContain(k);
    // the pulpy ones are rare: 40 seeds land on grounded kinds almost always
    let pulpy = 0;
    for (let s = 1; s < 41; s++) if (DISASTERS[newDisaster(s, 'surprise').kind!]!.pulpy) pulpy++;
    expect(pulpy).toBeLessThan(8);
  });

  it('drought: the hand-dug well fails first, the drilled well holds on; the garden needs stored water', () => {
    const g = at(run('drought'), 60);
    expect(wellYield(g, 'well_hand')).toBe(0);
    expect(wellYield(g, 'well_drilled')).toBeGreaterThan(0.5);
    expect(climate(g).grow).toBeLessThan(0.5);
    g.utilities.storedL = 8000;
    expect(climate(g).grow).toBeGreaterThan(0.5);
  });

  it('ash winter and an impact winter cut the growing season for years', () => {
    // (the shared winter engine, sim/winter.ts: the cold lasts years and thins out by half-lives, it does not switch off)
    expect(climate(at(run('ash_winter'), 100)).grow).toBeLessThan(0.5);
    expect(climate(at(run('ash_winter'), 800)).grow).toBeLessThan(1);
    expect(climate(at(run('ash_winter'), 800)).grow).toBeGreaterThan(climate(at(run('ash_winter'), 300)).grow);
    const rock = at(run('asteroid'), 400);
    (rock.disaster.fx ??= {}).asteroid = { impact: { variant: 'land', zone: 'the plains', miles: 900, band: 'regional', deflection: 'none', launch: -40, winter: 1 }, evacuated: false, deflected: false, shifted: false };
    expect(climate(rock).grow).toBeLessThan(0.3);
  });

  it('ash brings down long low roofs on a daily load clock, and shoveling spares them', () => {
    let fell = 0, shoveled = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const g = at(run('ash_winter', undefined, seed), 3), h = at(run('ash_winter', undefined, seed), 3);
      built(g, 'w', 'workshop'); built(h, 'w', 'workshop');
      for (let d = 3; d <= 12; d++) { g.clock.t = g.disaster.hitAt + d; effectsDay(g); h.clock.t = h.disaster.hitAt + d; shovelRoofs(h, ASH_WINTER_OPTS, 'crew'); h.money = 1e6; effectsDay(h); }
      if (g.structures[0].finishedAt === null) fell++;
      if (h.structures[0].finishedAt === null) shoveled++;
    }
    expect(fell).toBeGreaterThan(2);
    expect(shoveled).toBeLessThan(fell);
  });

  it('wildfire: buildings deep in the timber burn; cleared ground saves them', () => {
    let thick = 0, clear = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const a = at(run('wildfire', undefined, seed), 0.1), b = at(run('wildfire', undefined, seed), 0.1);
      built(a, 'c', 'timber_cabin'); built(b, 'c', 'timber_cabin');
      a.disaster.fuel = { c: 14 }; b.disaster.fuel = { c: 0 };
      for (const g of [a, b]) g.clock.t = g.disaster.hitAt + 7;   // (Standard resolves the front when the stand is taken or on day 6: sim/fireResponse.ts)
      effectsDay(a); effectsDay(b);
      if (a.structures[0].finishedAt === null) thick++;
      if (b.structures[0].finishedAt === null) clear++;
    }
    expect(thick).toBeGreaterThan(clear + 10);
  });

  it('pandemic: taking people in can bring it home', () => {
    let sick = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const g = at(run('bioweapon', undefined, seed), 20);
      g.gate.pending = { id: 'x', kind: 'arrival', day: 1, title: '', dossier: [], size: 1, armed: false, strength: 0, people: [], stances: ['take_in'] };
      resolve(g, 'take_in');
      if (g.personState.some(ps => ps.needs.hurt.some(h => h.what === 'fever'))) sick++;
    }
    expect(sick).toBeGreaterThan(8);
  });

  it('zombies bring hordes; the unknown event takes neighbors', () => {
    const z = at(run('zombies'), 20);
    z.disaster.tracks = { ...z.disaster.tracks, law: 0 };
    const r = mulberry32(3), p = postureOf(z);
    let hordes = 0;
    for (let i = 0; i < 500; i++) if (whoComes(z, p, r) === 'horde') hordes++;
    expect(hordes).toBeGreaterThan(100);
    const u = at(run('unknown'), 0.2);
    effectsDay(u);
    expect(u.neighbors.some(n => n.status === 'gone')).toBe(true);
  });
});

describe('round 4: a wildfire doesn\'t take the bore', () => {
  it('a drilled well that burns keeps its bore and pump; only the pump house is redone', () => {
    let burned = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const g = at(run('wildfire', undefined, seed), 0.1);
      const w = built(g, 'w', 'well_drilled');
      g.disaster.fuel = { w: 14 };
      g.clock.t = g.disaster.hitAt + 7;
      const pumps = g.stock.pump, hw = g.stock.hardware;
      const lines = effectsDay(g);
      if (w.finishedAt !== null) continue;
      burned++;
      expect(w.stage).toBe(2);   // the pump-house frame: the drilling (stage 1) stands
      expect(g.stock.pump).toBe(pumps + 1);   // the submersible comes up out of the hole fine
      expect(g.stock.hardware).toBe(hw);   // the controls burned
      expect(lines.join(' ')).toMatch(/bore/);
    }
    expect(burned).toBeGreaterThan(5);
  });

  it('a hand-dug well keeps its stoned shaft and hand pump', () => {
    const g = at(run('wildfire'), 0.1);
    const w = built(g, 'w', 'well_hand');
    w.stage = 5;
    const hw = g.stock.hardware;
    expect(burnStructure(g, w)).toBe(true);
    expect(w.stage).toBe(3);
    expect(g.stock.hardware).toBe(hw + 1);
    // a septic system is underground
    expect(burnStructure(g, built(g, 'sp', 'septic'))).toBe(false);
  });
});
