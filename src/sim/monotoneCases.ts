/**
 * The user's rule: a lot with strong defenses must make a raid HARDER, never easier. Every defensive element is added to an armed lot in turn
 * and 150 seeded raids are fought on both; the breach rate (breached or overrun) with the element must not be higher than without it
 * beyond sampling noise (two standard deviations of the difference). The cases live here; monotone.test.ts runs the crew of 6, monotone10 the crew of 10,
 * monotoneLots the rings, the campaign and the big late crews (each case once; a lot's fights are remembered within its file).
 */
import { describe, expect, it } from 'vitest';
import { newGame, type GameState, type Structure } from './state';
import { applyBattle, planBattle } from './battle';
import { planRun, type Pt } from './perimeter';
import { DEFAULT_FORTRESS, layFortress, planFortress } from './fortress';
import { BLUEPRINTS } from './blueprints';
import { adoptDog } from './pets';
import { syncParking } from './parking';
import { sapperChance } from './corridors';
import { subscribe } from './armedResponse';
import { foundWatch } from './watch';
import { hireGuard } from './guards';
import { isGuardUnit } from './defenseTune';
import type { Difficulty } from './difficulty';

const N = 150;
const built = (g: GameState, id: string, kind: string, x: number, z: number): Structure => { const st: Structure = { id, kind, x, z, rot: 0, stage: 9, done: 0, supplied: true, finishedAt: 0 }; g.structures.push(st); return st; };
const finishAll = (g: GameState) => { for (const r of g.perimeter) { r.finishedAt = 0; r.done = r.hours; } for (const st of g.structures) st.stage = BLUEPRINTS[st.kind].stages.length; };
function base(night = true, seed = 3): GameState {
  const g = newGame(seed, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down' });
  g.site = { ...g.site, creek: false };
  built(g, 'h', 'timber_cabin', 30, 30);
  g.disaster.tracks = { ...g.disaster.tracks, law: 0, stores: 0, deliveries: 0, banks: 0 };
  for (const [i, p] of g.people.entries()) if (!p.kid || p.age >= 15) { g.armory.guns.push({ id: `g${i}`, model: 'sw_mp15', condition: 1, fired: 0, where: 'house', carrier: p.id }); g.armory.skill[p.id] = 5; }
  g.armory.ammo['556'] = 3000;
  g.clock.t = Math.floor(g.disaster.hitAt + 60) + (night ? 0.8 : 0.25);
  return g;
}
/**
 * The N seeded fights on a lot, once per (lot, crew): the breach rate and the defender deaths read the same planBattle calls, and the "rate" and the "deaths" tests
 * of one element each build the same lot. planBattle is a pure function of the game it plans on (it does not touch it), so the lot's JSON is the cache key (the whole string: no hash to collide).
 */
const fightMemo = new Map<string, Array<{ breach: boolean; hDeaths: number }>>();
const fights = (g: GameState, crew: number): Array<{ breach: boolean; hDeaths: number }> => {
  const key = crew + '|' + JSON.stringify(g);
  let v = fightMemo.get(key);
  if (!v) {
    v = [];
    for (let seed = 1; seed <= N; seed++) { const b = planBattle(g, crew, seed); v.push({ breach: b.result === 'breached' || b.result === 'overrun', hDeaths: b.events.filter(e => e.kind === 'death' && e.unit.startsWith('h_') && !isGuardUnit(e.unit)).length }); }
    fightMemo.set(key, v);
  }
  return v;
};
const rate = (g: GameState, crew: number): number => fights(g, crew).filter(f => f.breach).length / N;
/** Family killed a raid (hired guards are not family: sim/defenseTune.ts isGuardUnit), mean and the standard error of the mean. */
const deaths = (g: GameState, crew: number): { mean: number; se: number } => {
  const xs = fights(g, crew).map(f => f.hDeaths);
  const mean = xs.reduce((a, b) => a + b, 0) / N;
  return { mean, se: Math.sqrt(xs.reduce((a, x) => a + (x - mean) ** 2, 0) / (N - 1) / N) };
};
/** The bare lot's numbers, once per crew size: every element below is compared against the same seeded baseline (planBattle does not touch the game it plans on). */
const bareRates = new Map<number, number>(), bareDeaths = new Map<number, { mean: number; se: number }>();
const bareRate = (crew: number): number => { let v = bareRates.get(crew); if (v === undefined) { v = rate(base(), crew); bareRates.set(crew, v); } return v; };
const bareDeath = (crew: number): { mean: number; se: number } => { let v = bareDeaths.get(crew); if (v === undefined) { v = deaths(base(), crew); bareDeaths.set(crew, v); } return v; };
/** A baseline lot's rate and deaths, once per (lot label, crew): the same seeded raids against the same lot every time. */
const lotMemo = new Map<string, { rate?: number; deaths?: { mean: number; se: number } }>();
const lotNumbers = (label: string, mk: () => GameState, crew: number) => {
  const k = `${label}|${crew}`; let m = lotMemo.get(k); if (!m) { m = {}; lotMemo.set(k, m); }
  return { rate: () => (m.rate ??= rate(mk(), crew)), deaths: () => (m.deaths ??= deaths(mk(), crew)) };
};
/** Not worse beyond noise: with = without + 2 sigma of the difference. */
const notWorse = (without: number, withEl: number) => {
  const sd = Math.sqrt((without * (1 - without) + withEl * (1 - withEl)) / N);
  expect(withEl).toBeLessThanOrEqual(without + 2 * sd + 1e-9);
};

/** A finished moat ring around the camp (half-width `h` from (30,30)), and a finished covered bridge across its south side. */
function moat(g: GameState, h = 14): void {
  const r = planRun(g, 'moat', [[30 - h, 30 - h], [30 + h, 30 - h], [30 + h, 30 + h], [30 - h, 30 + h], [30 - h, 30 - h]] as Pt[]);
  r.finishedAt = 0; r.done = r.hours; r.supplied = true;
}
/** Contract guards hired before the collapse closed the agencies: every third one is on shift, the others come up late. */
function hire(g: GameState, n: number): void {
  const tr = g.disaster.tracks, money = g.money;
  g.disaster.tracks = { ...tr, law: 1, banks: 1 }; g.money = 100000;
  for (let i = 0; i < n; i++) hireGuard(g);
  g.disaster.tracks = tr; g.money = money;
  expect(g.guards?.staff.length).toBe(n);
}
function bridge(g: GameState): void {
  const r = planRun(g, 'covered_bridge', [[30, 47], [30, 41]] as Pt[]);
  r.finishedAt = 0; r.done = r.hours; r.supplied = true;
}

const ELEMENTS: Array<[string, (g: GameState) => void]> = [
  ['three watchtowers', g => { [[27, 36], [33, 36], [30, 40]].forEach(([x, z], i) => built(g, `t${i}`, 'watchtower_wood', x, z)); finishAll(g); }],
  ['one watchtower', g => { built(g, 't0', 'watchtower_wood', 30, 38); finishAll(g); }],
  ['a container wall', g => { const r = planRun(g, 'container_wall', [[20, 20], [40, 20], [40, 40], [20, 40], [20, 20]] as Pt[]); r.finishedAt = 0; r.done = r.hours; r.supplied = true; }],
  ['a stone wall and towers', g => { const r = planRun(g, 'stone_wall', [[20, 20], [40, 20], [40, 40], [20, 40], [20, 20]] as Pt[]); r.finishedAt = 0; r.done = r.hours; r.supplied = true; built(g, 't0', 'watchtower_wood', 30, 38); finishAll(g); }],
  ['a guard dog', g => { adoptDog(g, { ageYears: 3, training: 80, guard: true }); }],
  ['one contract guard', g => { hire(g, 1); }],
  ['three contract guards', g => { hire(g, 3); }],
  ['floodlights', g => { g.stock.floodlights = 3; }],
  ['sandbags', g => { g.stock.sandbags = 3; }],
  ['window bars', g => { g.stock.window_bars = 1; }],
  ['house hardening (window bars and ballistic panels)', g => { g.stock.window_bars = 1; g.stock.ballistic_panels = 1; }],
  ['a hardened gate house', g => { g.stock.gate_house = 1; }],
  ['a clinic suite and a radio mast', g => { g.stock.clinic_suite = 1; g.stock.radio_mast = 1; g.stock.sw_radio = 1; }],
  ['security (trellis) gates on the doors', g => { g.stock.trellis_gates = 1; }],
  ['an intercom and gate camera (lit)', g => { g.utilities.lit = ['h']; g.stock.gate_intercom = 1; }],
  ['a caged gate motor', g => { g.stock.gate_motor = 1; }],
  ['a double gate (vehicle sally port)', g => { g.stock.sally_gate = 1; }],
  ['steel bollards across the approach (turn a ram truck)', g => { g.stock.bollards = 1; }],
  ['the whole gate kit with a gate house, lit', g => { g.utilities.lit = ['h']; g.stock.gate_intercom = 1; g.stock.gate_motor = 1; g.stock.sally_gate = 1; g.stock.trellis_gates = 1; g.stock.gate_house = 1; }],
  ['an armed-response subscription (the law is gone: nothing answers)', g => { g.money = 9999; g.disaster.tracks.banks = 1; g.disaster.tracks.law = 1; subscribe(g); g.disaster.tracks.banks = 0; g.disaster.tracks.law = 0; }],
  ['a road watch with the neighbors', g => { g.money = 9999; for (const n of g.neighbors) { n.disposition = 40; n.status = 'home'; n.members = Math.max(1, n.members); n.km = 1.5; } foundWatch(g); }],
  ['mines', g => { g.stock.mines = 6; }],
  ['a moat (rain and seep only)', g => { moat(g); }],
  ['a pond-fed moat', g => { built(g, 'pd', 'pond', 52, 30); moat(g); }],
  ['a moat with a covered bridge', g => { built(g, 'pd', 'pond', 52, 30); moat(g); bridge(g); }],
  ['a vehicle yard outside the walls', g => { built(g, 'vy', 'vehicle_yard', 56, 30); syncParking(g); }],
  ['a vehicle yard, a moat and a stone wall', g => { built(g, 'vy', 'vehicle_yard', 56, 30); syncParking(g); moat(g, 12); const r = planRun(g, 'stone_wall', [[24, 24], [36, 24], [36, 36], [24, 36], [24, 24]] as Pt[]); r.finishedAt = 0; r.done = r.hours; r.supplied = true; finishAll(g); }],
  ['a moat behind a stone wall and a tower', g => { moat(g, 12); const r = planRun(g, 'stone_wall', [[24, 24], [36, 24], [36, 36], [24, 36], [24, 24]] as Pt[]); r.finishedAt = 0; r.done = r.hours; r.supplied = true; built(g, 't0', 'watchtower_wood', 30, 38); finishAll(g); }],
  // raid depth: the tunnel itself is a way in (see the sappers block below, which compares against a lot that already has the tunnel)
  ['per-ring vetting chosen at the gates (nobody is at the gate that day)', g => { g.gate.vet = 'both'; }],
];

export const elementCases = (crew: number) => describe('every defensive element is monotone: a raid is never easier with it', () => {
  for (const [name, add] of ELEMENTS) {
    it(`${name} (crew of ${crew})`, () => {
      const b = base();
      add(b);
      notWorse(bareRate(crew), rate(b, crew));
    }, 120000);
    it(`${name} does not get more defenders killed (crew of ${crew})`, () => {
      const b = base();
      add(b);
      const da = bareDeath(crew), db = deaths(b, crew);
      expect(db.mean).toBeLessThanOrEqual(da.mean + 2 * Math.hypot(da.se, db.se) + 1e-9);
    }, 120000);
  }
});

export const ringCases = () => describe('every ring is monotone: a raid is never easier with more of them', () => {
  it('rings: three manned rings against one, with and without sally ports', { timeout: 240000 }, () => {
    const ringed = (rings: number, sally: boolean): GameState => {
      const g = base(); g.people.forEach(p => { p.kid = false; });
      layFortress(g, planFortress(g, { roadGate: [g.site.home.x1, 30] as Pt }, { ...DEFAULT_FORTRESS, rings, ringSally: sally, passage: false }));
      finishAll(g);
      return g;
    };
    const one = rate(ringed(1, false), 10), three = rate(ringed(3, false), 10), sally = rate(ringed(3, true), 10);
    notWorse(one, three);
    notWorse(three, sally);
  });
});


export const campaignCases = () => describe('the campaign: a fortress is never worse for the family than a bare lot', () => {
  /** Six raids in a row on one lot, growing crews, written into the game each time (people killed or hurt stay so); how many of the family are alive after. */
  const campaign = (fortress: boolean, seed: number): number => {
    const g = base(true, seed);
    g.people.forEach(p => { p.kid = false; });
    if (fortress) {
      layFortress(g, planFortress(g, { roadGate: [g.site.home.x1, 30] as Pt }, { ...DEFAULT_FORTRESS, passage: false }));
      finishAll(g);
    }
    for (let k = 0; k < 6; k++) { applyBattle(g, planBattle(g, 5 + 2 * k, seed * 31 + k)); g.clock.t += 20; }
    return g.personState.filter(ps => ps.needs.died == null).length;
  };
  it('over many seeds the fortress family has at least as many survivors, and fewer total deaths', () => {
    let fort = 0, bare = 0;
    for (let seed = 1; seed <= 30; seed++) { fort += campaign(true, seed); bare += campaign(false, seed); }
    expect(fort).toBeGreaterThan(bare);
  }, 240000);
});

export const tunnelCases = (crew: number) => describe('a tunnel-bridge on the lot: the counters at its portal only make a raid harder than the bare tunnel', () => {
  const tunnel = (g: GameState): void => { const r = planRun(g, 'tunnel_bridge', [[60, 24], [60, 36]] as Pt[]); r.finishedAt = 0; r.done = r.hours; r.supplied = true; };
  const ADD: Array<[string, (g: GameState) => void]> = [
    ['guard posts at the portal', g => { built(g, 't0', 'watchtower_wood', 58, 30); built(g, 't1', 'watchtower_wood', 62, 30); finishAll(g); }],
    ['listening posts', g => { g.stock.ground_sensor = 4; }],
    ['a collapsed portal (rubble in the way)', g => { g.perimeter[0].collapsed = { at: 0, rubbleM3: 640, clearsAt: null }; }],
  ];
  for (const [name, add] of ADD) it(`${name} (crew of ${crew})`, () => {
    const b = base();
    tunnel(b); add(b);
    notWorse(lotNumbers('tunnel', () => { const a = base(); tunnel(a); return a; }, crew).rate(), rate(b, crew));
  }, 120000);
});

export const sapperCases = () => describe('sappers and the portal: every counter only lowers the chance a tunnel is brought down', () => {
  it('a blast door, guard posts and listening posts never raise it, in any combination', () => {
    const mk = (kind: 'tunnel_bridge' | 'rock_tunnel', towers: number, sensors: number): GameState => {
      const g = base();
      const r = planRun(g, kind, [[60, 24], [60, 36]] as Pt[]); r.finishedAt = 0; r.done = r.hours; r.supplied = true;
      for (let i = 0; i < towers; i++) built(g, `tw${i}`, 'watchtower_wood', 58 + 2 * i, 30);
      g.stock.ground_sensor = sensors;
      return g;
    };
    for (const kind of ['tunnel_bridge', 'rock_tunnel'] as const) for (const charges of [1, 3, 9]) for (const result of ['breached', 'overrun'] as const) {
      let prev = Infinity;
      for (const [tw, se] of [[0, 0], [1, 0], [2, 0], [3, 0], [3, 4]] as const) {
        const g = mk(kind, tw, se), id = g.perimeter[0].id;
        const p = sapperChance(g, id, charges, result);
        expect(p).toBeLessThanOrEqual(prev + 1e-12);
        prev = p;
      }
    }
  });
});

export const wallTopCases = (crew: number) => describe('wall tops on a stone wall: every top only makes a raid harder than the bare wall', () => {
  const stone = (g: GameState): void => { const r = planRun(g, 'stone_wall', [[20, 20], [40, 20], [40, 40], [20, 40], [20, 20]] as Pt[]); r.finishedAt = 0; r.done = r.hours; r.supplied = true; };
  const lit = (g: GameState): void => { g.utilities.lit = ['h']; };
  const ADD: Array<[string, (g: GameState) => void]> = [
    ['razor coils', g => { g.perimeter[0].razor = true; }],
    ['a live electric fence', g => { lit(g); g.perimeter[0].electric = true; }],
    ['a live electric fence with a battery backup', g => { lit(g); g.perimeter[0].electric = true; g.perimeter[0].backup = true; }],
    ['a dark electric fence (no power, no battery)', g => { g.perimeter[0].electric = true; }],
    ['a live electric fence choked in brush', g => { lit(g); g.perimeter[0].electric = true; g.perimeter[0].brush = 1; }],
  ];
  for (const [name, add] of ADD) it(`${name} (crew of ${crew})`, () => {
    const b = base();
    stone(b); add(b);
    const bare = lotNumbers('stone', () => { const a = base(); lit(a); stone(a); return a; }, crew);
    notWorse(bare.rate(), rate(b, crew));
    const da = bare.deaths(), db = deaths(b, crew);
    expect(db.mean).toBeLessThanOrEqual(da.mean + 2 * Math.hypot(da.se, db.se) + 1e-9);
  }, 120000);
});

export const guardCases = () => describe('guards on a walled lot against a big late crew with grenades (docs/review/guards-monotone.md)', () => {
  /** The balance review's base site (scripts/raidBalance.test.ts): two armed adults, a container wall, a tower, sandbags. */
  const site = (seed: number, diff: Difficulty, guards: number): GameState => {
    const g = newGame(seed, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down' });
    g.disaster.difficulty = diff;
    g.clock.t = Math.floor(g.disaster.hitAt + 200) + 0.5;
    g.disaster.tracks = { ...g.disaster.tracks, law: 0, stores: 0, deliveries: 0, banks: 0 };
    built(g, 'house', 'farmhouse', 0, 0).stage = 99;
    for (const [i, p] of g.people.entries()) if (!p.kid || p.age >= 15) { g.armory.guns.push({ id: `g${i}`, model: 'sw_mp15', condition: 1, fired: 0, where: 'house', carrier: p.id }); g.armory.skill[p.id] = 6; }
    g.armory.ammo['556'] = 2000;
    const r = planRun(g, 'container_wall', [[-15, -15], [15, -15], [15, 15], [-15, 15], [-15, -15]] as Pt[]); r.finishedAt = 0; r.done = r.hours; r.supplied = true;
    built(g, 'tw', 'watchtower_wood', 6, 9); g.stock.sandbags = 3;
    hire(g, guards);
    return g;
  };
  const M = 320, MILITIA14 = { temper: 'hard', kind: 'militia', organized: true, adapt: 0.7 } as const;
  const run = (diff: Difficulty, heads: number, guards: number) => {
    const lots = Array.from({ length: 8 }, (_, i) => site(1 + i, diff, guards));
    let held = 0, thrown = 0, unexplained = 0;
    for (let i = 0; i < M; i++) {
      const b = planBattle(lots[i % 8], heads, 100 + i, MILITIA14);
      if (b.result === 'repelled' || b.result === 'fled') held++;
      thrown += b.events.filter(e => e.kind === 'throw' && e.from.startsWith('r')).length;
      // only a truck, a satchel or a rocket opens a wall: every wall-wrecking blast has a rocket a second before it or a planted charge
      const rockets = b.events.filter(e => e.kind === 'rocket').length, charges = b.events.filter(e => e.kind === 'charge').length;
      unexplained += Math.max(0, b.events.filter(e => e.kind === 'explosion' && e.wrecks === 'wall').length - rockets - charges);
    }
    return { held: held / M, thrown, unexplained };
  };
  for (const [diff, heads] of [['cozy', 10], ['standard', 14], ['hardcore', 18]] as Array<[Difficulty, number]>) it(`${diff}: a militia of ${heads} is held at least as often with one or three guards, and no hand grenade opens the wall`, { timeout: 240000 }, () => {
    const none = run(diff, heads, 0);
    for (const n of [1, 3]) {
      const some = run(diff, heads, n);
      const sd = Math.sqrt((none.held * (1 - none.held) + some.held * (1 - some.held)) / M);
      expect(some.held, `${n} guards`).toBeGreaterThanOrEqual(none.held - 2 * sd - 1e-9);
      expect(some.thrown).toBeGreaterThan(0);
      expect(some.unexplained).toBe(0);
    }
  });
});
