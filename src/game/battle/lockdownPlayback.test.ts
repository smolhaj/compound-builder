/**
 * Lock it down, in playback (sim/lockdown.ts, game/battle/CutscenePlayer.ts): the gates are posed from the plan on every frame. A gate that stood open is shut and latched by the end of the
 * first scene's lead-in and stays so through every scene; one that was shut is shut from the first frame. The clock is not touched.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { newGame, hourOf, type GameState } from '../../sim/state';
import { planRun } from '../../sim/perimeter';
import { planSiege, segments } from '../../sim/siege';
import { lockdownOptions } from '../../sim/lockdown';
import { useGameStore } from '../../store/gameStore';
import { useBattleStore } from '../../store/battleStore';
import { CutscenePlayer } from './CutscenePlayer';
import type { BattleRenderer } from './BattleRenderer';

afterEach(() => { lockdownOptions.force = null; });

function siegeGame(): GameState {
  for (let seed = 1; seed < 40; seed++) for (let day = 1; day < 60; day++) {
    const g = newGame(seed, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down' });
    g.clock.t = Math.floor(g.disaster.hitAt + 20) + 0.25;
    g.disaster.tracks = { ...g.disaster.tracks, law: 0, stores: 0, deliveries: 0, banks: 0 };
    g.stock.canned = 20; g.stock.fuel = 10; g.stock.meds = 3;
    g.structures.push({ id: 'house', kind: 'farmhouse', x: 0, z: 0, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 });
    const r = planRun(g, 'container_wall', [[-10, -10], [10, -10], [10, 10], [-10, 10], [-10, -10]], [{ at: 5, w: 0.8 }]);
    r.done = r.hours; r.supplied = true; r.finishedAt = 0;
    for (const [i, p] of g.people.entries()) if (!p.kid || p.age >= 15) { g.armory.guns.push({ id: `g${i}`, model: 'sw_mp15', condition: 1, fired: 0, where: 'house', carrier: p.id }); g.armory.skill[p.id] = 6; }
    g.armory.ammo['556'] = 2000;
    g.gate.next = 99999;
    const SUB = 0.25 / 24;
    g.clock.t = Math.round((Math.floor(g.clock.t) - 0.25 + 1 / 24) / SUB) * SUB; g.clock.ticks = Math.round(g.clock.t / SUB);
    g.gate.pending = { id: 'e1', kind: 'gang', day, title: 'A crew', dossier: [], size: 12, armed: true, strength: 144, wants: { canned: 3 }, stances: ['hide', 'parley', 'defend'], temper: 'hard' } as never;
    const p = planSiege({ kind: 'gang', size: 12, temper: 'hard', hour: hourOf(g.clock.t), seed: g.seed * 131 + day * 7 + 1, fought: true, fightSeconds: 90 });
    if (p.scenes.length >= 3) return g;
  }
  throw new Error('no siege game');
}

function fakeBattle() {
  const fb = {
    playing: false, time: 0, hold: false, holdWalk: false, lines: [] as Array<{ who?: string; text: string }>, cur: null as null | { duration: number },
    actors: () => [], crewPostures: () => [], drainEvents: () => [], speak(who: string | undefined, text: string) { fb.lines.push({ who, text }); }, placeUnit() {}, walkTo() {}, restoreUnit() {},
    sync(dt: number) {
      const bs = useBattleStore.getState();
      if (bs.battle && bs.battle !== fb.cur) { fb.cur = bs.battle; fb.playing = true; fb.time = 0; }
      else if (!bs.battle && fb.playing) { fb.playing = false; fb.cur = null; }
      if (fb.playing && !fb.hold) { fb.time += dt; if (fb.time > fb.cur!.duration + 1) useBattleStore.getState().endBattle(); }
    },
  };
  return fb;
}

function play(force: 'open' | 'shut') {
  lockdownOptions.force = force;
  const g = siegeGame();
  useGameStore.setState({ game: g, cutscene: { phase: 'prompt', hour: hourOf(g.clock.t), narration: 'x', stance: null }, tool: null });
  useGameStore.getState().chooseStance('defend');
  useGameStore.getState().watchRaid();
  const c0 = useGameStore.getState().cutscene!, plan = c0.plan!;
  const fb = fakeBattle(), calls: Array<{ real: number; closed: number; latched: boolean; begun: boolean }> = [];
  let begun = 0, ended = 0, real = 0;
  const player = new CutscenePlayer({
    battle: fb as unknown as BattleRenderer, ground: () => 0, house: () => ({ x: 0, y: 0, z: 0 }), commit: () => useGameStore.getState().commitCutscene(), seed: g.seed,
    gates: { begin: () => { begun++; }, end: () => { ended++; }, set: (closed, latched) => { calls.push({ real, closed, latched, begun: begun > 0 }); }, stage: () => ({ x: 10, z: 0, ox: 1, oz: 0, control: { x: 9, z: 1 }, kind: 'wall' as const }) },
  });
  player.start(c0);
  for (let i = 0; i < 40_000 && player.active && useGameStore.getState().cutscene?.phase === 'playing'; i++) {
    player.update(0.1); real += 0.1; fb.sync(0.1);
    const c = useGameStore.getState().cutscene!;
    if (c.offer != null && i % 7 === 0) useGameStore.getState().midStance(null);
    if (c.phase !== 'playing') break;
  }
  player.stop();
  return { plan, calls, begun, ended, g, lines: fb.lines };
}

describe('lock it down in playback', () => {
  it('open at the start: the gate stands open through the approach, then is shut and latched before the fight and stays shut', () => {
    const { plan, calls, begun, ended, lines } = play('open');
    const lock = plan.scenes[0].lock!, beat = lock.beat!;
    expect(lock.openAtStart).toBe(true);
    expect(begun).toBe(1); expect(ended).toBe(1);
    const lead = segments(plan).find(s => s.scene === 0 && s.kind === 'lead')!, fight = segments(plan).find(s => s.scene === 0 && s.kind === 'fight')!;
    // the lead-in is longer by exactly the beat
    expect(lead.realLen).toBeGreaterThanOrEqual(beat.real);
    // before the beat: open (not latched). From the start of the fight on, in every later frame: shut and latched.
    const early = calls.filter(c => c.real < lead.realLen - beat.real - 0.3);
    expect(early.length).toBeGreaterThan(0);
    expect(early.every(c => c.closed === 0 && !c.latched)).toBe(true);
    // the first frames after the lead (the fight's) are shut: everything from there on
    const late = calls.filter(c => c.real > fight.real0 + 0.2);
    expect(late.length).toBeGreaterThan(20);
    expect(late.every(c => c.closed === 1 && c.latched)).toBe(true);
    // it passes through the in-between poses in order (never reopens)
    let prev = 0; for (const c of calls) { expect(c.closed).toBeGreaterThanOrEqual(prev - 1e-9); prev = c.closed; }
    expect(lines.map(l => l.text)).toContain('Locked.');
    // the clock is untouched: the lock beat adds playback seconds, no game seconds
    expect(plan.totalGame).toBe(plan.scenes.reduce((a, sc) => a + sc.gap + sc.lead + sc.fight + sc.tail, 0));
  });

  it('shut at the start: shut and latched on every frame, no beat, no lines', () => {
    const { plan, calls, lines } = play('shut');
    expect(plan.scenes[0].lock!.beat).toBeNull();
    expect(calls.length).toBeGreaterThan(50);
    expect(calls.every(c => c.closed === 1 && c.latched)).toBe(true);
    expect(lines.length).toBe(0);
  });
});
