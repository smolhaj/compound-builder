import { describe, expect, it } from 'vitest';

const basics = { done: false };
import { newGame, type GameState } from './state';
import { CLASSIC } from './site';
import { planStructure } from './construction';
import { migrate } from './save/migrations';
import { SAVE_VERSION } from './state';
import { drillsOpen, readinessLine } from './drillsGate';
import { COOLDOWN_DAYS, MORALE_CAP, confidenceMorale, drillProblem, dryRunsDay, dryRunsOf, findingsFor, openFindings, runDrill, untrainedGoods, CAN_RUN } from './drills';
import { setAutopilot } from './autopilot';
import { lifeMorale } from './daily';
import { learningOf } from './skills';

const withBasics = (g: GameState): GameState => { g.structures = []; for (const [k, x] of [['timber_cabin', -6], ['well_hand', 6]] as const) { const st = planStructure(g, k, x, 0, 0); if (st) { st.finishedAt = 0; st.stage = 99; } } g.people = g.people.slice(0, 1); g.personState = g.personState.slice(0, 1); g.stock.canned = 3000; g.stock.staples = 3000; basics.done = true; g.clock.t = 30; return g; };
const game = (): GameState => { const g = newGame(3, 105, 2027, { site: CLASSIC }); g.disaster.tracks.law = 1; return g; };
const skilled = (g: GameState, k: 'medic' | 'radio' | 'mechanic', v: number) => { for (const p of g.people) p.skills[k] = v; };

describe('practice runs', () => {
  it('a drill costs the adults an hour or two of fatigue, no money, and logs a line', () => {
    const g = game(); const money = g.money; const before = g.personState.map(p => p.fatigue ?? 0);
    const line = runDrill(g, 'water');
    expect(line).toMatch(/Water-out day drill/);
    expect(g.money).toBe(money);
    expect(g.personState.some((p, i) => (p.fatigue ?? 0) > before[i])).toBe(true);
    expect(g.log.some(l => l.text.includes('Water-out day drill'))).toBe(true);
  });

  it('reveals concrete findings from the state and a fixed gap drops off the open list', () => {
    const g = game(); skilled(g, 'medic', 0); g.stock.bugout_bag = 0;
    const f = findingsFor(g, 'bag');
    expect(f.some(x => x.id === 'bag_count')).toBe(true);
    runDrill(g, 'bag');
    expect(openFindings(g, 'bag').some(x => x.id === 'bag_count')).toBe(true);
    g.stock.bugout_bag = g.people.length;
    expect(openFindings(g, 'bag').some(x => x.id === 'bag_count')).toBe(false);
  });

  it('a power drill with a generator and fuel tests it; without fuel the gap shows', () => {
    const g = game(); g.stock.generator = 1; g.stock.fuel = 0;
    expect(findingsFor(g, 'power').map(x => x.id)).toContain('power_untested');
    expect(findingsFor(g, 'power').map(x => x.id)).toContain('power_fuel');
    g.stock.fuel = 3;
    runDrill(g, 'power');
    expect(dryRunsOf(g).tested).toBe(true);
    expect(findingsFor(g, 'power').map(x => x.id)).not.toContain('power_untested');
  });

  it('can be run once a week at most per kind, and not on Cozy or Hardcore', () => {
    const g = game(); runDrill(g, 'fire');
    expect(drillProblem(g, 'fire')).toMatch(/until the next/);
    g.clock.t += COOLDOWN_DAYS; expect(drillProblem(g, 'fire')).toBeNull();
    const c = game(); c.disaster.difficulty = 'cozy';
    expect(drillProblem(c, 'fire')).toMatch(/Standard/);
    expect(untrainedGoods(c)).toEqual([]);
    expect(confidenceMorale(c)).toBe(0);
  });

  it('the benefit is a small bounded morale term that fades', () => {
    const g = game(); for (const id of ['fire', 'water', 'power', 'gate', 'bag'] as const) { g.dryRuns = g.dryRuns ?? { last: {}, edge: {} }; g.dryRuns.edge[id] = 1; }
    expect(confidenceMorale(g)).toBeLessThanOrEqual(MORALE_CAP);
    expect(confidenceMorale(g)).toBeGreaterThan(0);
    const base = lifeMorale(g, 0); g.dryRuns!.edge = {}; expect(base - lifeMorale(g, 0)).toBeLessThanOrEqual(MORALE_CAP + 1e-9);
    g.dryRuns!.edge = { fire: 1 };
    for (let i = 0; i < 120; i++) { g.clock.t += 1; dryRunsDay(g); }
    expect(g.dryRuns!.edge.fire ?? 0).toBeLessThan(0.2);
  });

  it('a clean run earns more confidence than a run that found gaps', () => {
    const a = game(); a.stock.bugout_bag = 0; runDrill(a, 'bag');
    const b = game(); b.stock.bugout_bag = 99; skilled(b, 'medic', 5); runDrill(b, 'bag');
    expect(b.dryRuns!.edge.bag!).toBeGreaterThanOrEqual(a.dryRuns!.edge.bag!);
  });

  it('the autopilot suggests at most once a season, and never with it off', () => {
    const g = withBasics(game()); g.stock.bugout_bag = 0;
    expect(dryRunsDay(g, true)).toEqual([]);
    setAutopilot(g, 'caretaker');
    const first = dryRunsDay(g, true);
    expect(first.length).toBe(1);
    expect(dryRunsDay(g, true)).toEqual([]);
    expect(dryRunsDay(game(), false)).toEqual([]);
    basics.done = false;
  });

  it('is deterministic and keeps old saves loadable (optional field, version step)', () => {
    const a = game(), b = game(); runDrill(a, 'fire'); runDrill(b, 'fire');
    expect(JSON.stringify(a.dryRuns)).toBe(JSON.stringify(b.dryRuns));
    const old = { ...game(), version: SAVE_VERSION - 1 } as unknown as Record<string, unknown>; delete old.dryRuns;
    const m = migrate(old);
    expect(m.version).toBe(SAVE_VERSION); expect(m.dryRuns).toBeUndefined();
  });
});

describe('gating', () => {
  it('nothing shows in the first days or before the basics are done', () => {
    const g = game(); g.stock.ham_rig = 1;
    expect(drillsOpen(g)).toBe(false);
    g.clock.t = 30; expect(drillsOpen(g)).toBe(false);   // two weeks in, but no roof, water or food yet
    withBasics(g); expect(drillsOpen(g)).toBe(true); g.clock.t = 3; expect(drillsOpen(g)).toBe(false); basics.done = false;
    expect(readinessLine(g)).toBeNull();
    expect(dryRunsDay(g)).toEqual([]);
  });
});

describe('who can use it', () => {
  it('owned goods with nobody trained show, and a trained hand clears the row', () => {
    const g = game(); skilled(g, 'radio', 0); skilled(g, 'medic', 0); g.stock.ham_rig = 1; g.stock.ifak = 2;
    const u = untrainedGoods(g);
    expect(u.map(x => x.id)).toEqual(expect.arrayContaining(['radio', 'medical']));
    expect(readinessLine(g)).toBeNull();   // gated: day 0, no basics yet
    g.people[0].skills.radio = CAN_RUN; g.people[0].skills.medic = CAN_RUN;
    expect(untrainedGoods(g).some(x => x.id === 'radio' || x.id === 'medical')).toBe(false);
  });
  it('a quick-bought kit does not read as ready without a user', () => {
    const g = game(); skilled(g, 'mechanic', 0); for (const p of g.people) { p.skills.mechanic = 0; learningOf(g).extra[p.id] = { electrical: 0 }; } g.stock.generator = 1;
    expect(untrainedGoods(g).find(x => x.id === 'generator')?.fix).toMatch(/course/);
  });
  it('a child alone does not count as a trained user', () => {
    const g = game(); g.stock.ifak = 1;
    for (const p of g.people) { p.skills.medic = 0; if (p.kid) p.skills.medic = 9; }
    expect(untrainedGoods(g).some(x => x.id === 'medical') || g.people.every(p => p.kid)).toBe(true);
  });
});
