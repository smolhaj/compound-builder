/**
 * Lock it down: the gate (or a dome's vehicle sally port) is SHUT and LATCHED while a raid is on the place, and the movie can show it being shut when it was
 * open for some ordinary reason. Pure, seeded, presentation only: nothing here changes a raid's odds, wounds or result, and no state is saved (the plan is
 * derived each time the raid is staged), so there is no save bump. docs/DECISIONS.md, 2026-11-28 "Sally port closed during a raid".
 *
 * What the sim already covers: a raid's fight treats every gate as a barrier (sim/perimeter, sim/rings), a sally port holds a crew in its chamber
 * (`SALLY_HOLD`), and the lock cycles one gate at a time (sim/dome/vehiclePort). It does not say whether a gate stood open when the crew arrived, so this
 * module decides that from the home as it stands, on its own seeded stream:
 *
 *   closed         a dome in air lockdown, a guard on shift at night, or simply the small hours with nobody expecting anyone: the gate is shut and latched
 *                  before the first frame; no beat, closed throughout.
 *   open           a family vehicle out on a run and due back (the gate is held for it), the working day (traffic in and out), or, rarely, a gate someone
 *                  forgot to shut. The crew sees it at the end of the approach and closes it: a short beat at the end of the first scene's lead-in.
 *
 * The beat is part of the first scene's lead-in (the crew is still on the road, frozen in the first frame of the fight), so it always lands before a raider
 * reaches the line: `real` playback seconds added to the lead, `game` seconds it stands for (20 to 40), none added to the game clock (the clock runs through
 * the lead as before). If the beat cannot be shown (no gate to shut, a parley at the gate, a break-in) nothing is added and the gate is drawn shut.
 *
 * Ask-before-inventing: the odds of "open" and the lines are PROPOSED, and no failure is staged (the sim has no raiders-inside-before-it-shuts case, so
 * the movie never shows the port failing to close).
 */
import { mulberry32 } from './rng';
import { domesOf } from './dome/live';
import { hasVehiclePort } from './dome/vehiclePort';
import { onDuty } from './guards';
import { hourOf, type GameState } from './state';

/** Why a gate stood open when the crew arrived. */
export type OpenReason = 'vehicle' | 'daytime' | 'left_open';

/** What the home looks like at the moment the raid arrives (read from the game state by `lockFacts`). */
export interface LockFacts {
  /** Hour of day the raid arrives (0-24). */
  hour: number;
  /** A gate or vehicle port exists to be shut (a finished wall with a gate, or a standing dome with a vehicle port). */
  gate: boolean;
  /** The dome is in air lockdown (sealed): everything is already shut. */
  sealed: boolean;
  /** Guards on shift at this hour. */
  guards: number;
  /** A family vehicle is out on a run (the gate is held open for it). */
  vehicleAway: boolean;
  /** A raid that plays as a fight at the line (false: a parley at the gate, a break-in). */
  fight: boolean;
  /** Seed (the raid's own). */
  seed: number;
}

/** Odds that a gate stands open at the moment a raid arrives (PROPOSED), by what is going on. */
export const OPEN_ODDS = {
  /** A vehicle out on a run, in the hours it would be coming home. */
  vehicle: 0.7,
  /** The working day (6 AM to 8 PM): traffic in and out. Less often with a guard on shift. */
  daytime: 0.55, daytimeGuarded: 0.25,
  /** After dark with nobody on the gate: someone forgot. */
  leftOpen: 0.12,
} as const;
/** The working day, in hours. */
export const DAY = { from: 6, to: 20 } as const;

/** Playback seconds of each stretch of the beat, and the game seconds the beat stands for. */
export const BEAT = {
  /** The call: the watch sees the gate standing open and says so. */
  call: 1.6,
  /** Someone runs to the control: seconds, by seed in [min, max]. */
  walk: [2.2, 3.6],
  /** The gate travels shut: [min, max]. */
  travel: [3, 5],
  /** The latch drops and the lamp turns red. */
  latch: 1.1,
  /** A beat after "Locked." before the scene goes on. */
  settle: 1.3,
  /** Game seconds the beat stands for [min, max]. */
  game: [20, 40],
} as const;

export interface LockLine { /** Seconds into the beat. */ at: number; /** Who says it: the caller or the one at the control. */ by: 'caller' | 'runner'; text: string }

export interface LockBeat {
  /** Total playback seconds the beat adds to the first scene's lead-in. */
  real: number;
  /** Game seconds it stands for (20 to 40). */
  game: number;
  /** Seconds into the beat when each stretch starts: the run to the control, the gate moving, the latch, the end. */
  walkAt: number; closeAt: number; latchAt: number; lockedAt: number;
  /** How long the gate takes to travel shut. */
  travel: number;
  lines: LockLine[];
  /** The unit that runs to the control (home unit id) and the one who calls it, with their first names; absent: the lines are narration. */
  runner?: { id: string; name: string };
  caller?: { id: string; name: string };
}

export interface LockPlan {
  /** Whether there is a gate to show shut. */
  gate: boolean;
  /** Was it open when the raid arrived. */
  openAtStart: boolean;
  reason: OpenReason | null;
  /** The beat at the end of the first scene's lead-in (null: it was shut). */
  beat: LockBeat | null;
}

/** A home unit who could be at the gate: a person on the place who is on their feet. */
export interface LockCrew { id: string; name: string }

const r2 = (n: number): number => Math.round(n * 100) / 100;

/** QA only (the movie scripts): force the gate open or shut at the start of the raid whatever the rule says. */
export const lockdownOptions: { force: 'open' | 'shut' | null } = { force: null };

/** Did the gate stand open when the raid arrived, and why. Deterministic in the facts. */
export function gateWasOpen(f: LockFacts): { open: boolean; reason: OpenReason | null } {
  if (!f.gate || !f.fight) return { open: false, reason: null };
  if (lockdownOptions.force) return lockdownOptions.force === 'open' ? { open: true, reason: 'daytime' } : { open: false, reason: null };
  if (f.sealed) return { open: false, reason: null };
  const r = mulberry32(f.seed * 2713 + 41);
  const day = f.hour >= DAY.from && f.hour < DAY.to;
  const roll = r();
  if (f.vehicleAway && f.hour >= DAY.from && f.hour < 22 && roll < OPEN_ODDS.vehicle) return { open: true, reason: 'vehicle' };
  if (day) return roll < (f.guards > 0 ? OPEN_ODDS.daytimeGuarded : OPEN_ODDS.daytime) ? { open: true, reason: 'daytime' } : { open: false, reason: null };
  // after dark: a guard on the gate shuts it; with nobody there, one night in eight someone forgot
  return f.guards === 0 && roll < OPEN_ODDS.leftOpen ? { open: true, reason: 'left_open' } : { open: false, reason: null };
}

/** The lines of the beat: the watch calls it, the runner answers when it is done. */
function linesOf(reason: OpenReason, walkAt: number, lockedAt: number, r: () => number): LockLine[] {
  const call = {
    vehicle: ['Gate\'s still open for the truck. Close it. Now.', 'The gate\'s still open. Close it. Now.'],
    daytime: ['Gate\'s still open. Close it. Now.', 'Somebody left the gate open. Close it. Now.'],
    left_open: ['Gate\'s still open. Close it. Now.', 'Who left the gate open? Close it. Now.'],
  }[reason];
  return [
    { at: 0.1, by: 'caller', text: call[Math.floor(r() * call.length) % call.length] },
    { at: r2(walkAt + 0.2), by: 'runner', text: 'Going. Going.' },
    { at: r2(lockedAt - 0.6), by: 'runner', text: 'Locked.' },
  ];
}

/**
 * The plan for a raid. `crew` is the household's people on their feet at the start of the fight, in the battle's order: the first calls (the watch), the next runs
 * to the control (the same one when there is only one). Deterministic: the same home and seed give the same plan.
 */
export function planLockdown(f: LockFacts, crew: readonly LockCrew[] = []): LockPlan {
  const { open, reason } = gateWasOpen(f);
  if (!f.gate || !open || !reason) return { gate: f.gate, openAtStart: false, reason: null, beat: null };
  const r = mulberry32(f.seed * 7919 + 17);
  const span = (a: readonly [number, number]): number => a[0] + (a[1] - a[0]) * r();
  const walk = r2(span(BEAT.walk)), travel = r2(span(BEAT.travel)), game = Math.round(span(BEAT.game));
  const walkAt = BEAT.call, closeAt = r2(walkAt + walk), latchAt = r2(closeAt + travel), lockedAt = r2(latchAt + BEAT.latch);
  const caller = crew[0], runner = crew.length > 1 ? crew[1 + Math.floor(r() * (crew.length - 1)) % (crew.length - 1)] : crew[0];
  const beat: LockBeat = {
    real: r2(lockedAt + BEAT.settle), game, walkAt, closeAt, latchAt, lockedAt, travel,
    lines: linesOf(reason, walkAt, lockedAt, r),
    ...(caller ? { caller: { id: caller.id, name: caller.name } } : {}),
    ...(runner ? { runner: { id: runner.id, name: runner.name } } : {}),
  };
  return { gate: true, openAtStart: true, reason, beat };
}

/** How the gate looks at one moment of the cutscene. */
export interface LockPose {
  /** 0 standing open, 1 shut. Smooth between (the gate eases both ways). */
  closed: number;
  /** The latch has dropped (the lamp is red, the bolt is home). */
  latched: boolean;
  phase: 'open' | 'call' | 'walk' | 'closing' | 'latch' | 'locked';
  /** 0-1 along the runner's walk to the control (0 not started). */
  walk: number;
  /** The line to show now (speaker role and text), if any is current. */
  line: { by: 'caller' | 'runner'; text: string } | null;
  /** Seconds into the beat, or -1 outside it. */
  beatT: number;
}

const ease = (x: number): number => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
/** How long a line stays up (seconds). */
export const LINE_HOLD = 1.9;

/**
 * The gate's pose. `scene` and `seg` say where the playback is; `t` is the playback seconds into that segment and `len` its length. The beat sits at the end of the first
 * scene's lead-in; from there on, and in every later scene, the gate is shut and latched. Before the beat (the time-lapsed approach) a gate that was open stands open.
 */
export function lockPose(plan: LockPlan | null | undefined, scene: number, seg: 'gap' | 'lead' | 'fight' | 'tail', t: number, len: number): LockPose {
  const shut: LockPose = { closed: 1, latched: true, phase: 'locked', walk: 1, line: null, beatT: -1 };
  if (!plan || !plan.gate || !plan.openAtStart || !plan.beat) return shut;
  if (scene > 0 || seg !== 'lead') return shut;
  const b = plan.beat, bt = t - (len - b.real);
  if (bt < 0) return { closed: 0, latched: false, phase: 'open', walk: 0, line: null, beatT: -1 };
  const closed = ease((bt - b.closeAt) / b.travel);
  const phase: LockPose['phase'] = bt >= b.lockedAt ? 'locked' : bt >= b.latchAt ? 'latch' : bt >= b.closeAt ? 'closing' : bt >= b.walkAt ? 'walk' : 'call';
  const walk = Math.max(0, Math.min(1, (bt - b.walkAt) / Math.max(0.01, b.closeAt - b.walkAt)));
  const cur = [...b.lines].reverse().find(l => bt >= l.at && bt < l.at + LINE_HOLD) ?? null;
  return { closed, latched: bt >= b.latchAt, phase, walk, line: cur ? { by: cur.by, text: cur.text } : null, beatT: bt };
}

/** Playback seconds the plan adds to the first scene's lead-in (0 when there is no beat). */
export const beatReal = (plan: LockPlan | null | undefined): number => plan?.beat?.real ?? 0;

/** Read the facts from the game as it stands when the raid arrives (never mutates it). */
export function lockFacts(g: GameState, o: { hour?: number; seed: number; fight: boolean }): LockFacts {
  const hour = o.hour ?? hourOf(g.clock.t);
  const wallGate = g.perimeter.some(r => r.finishedAt !== null && r.gates.some(x => !x.garage && !x.breach));
  const domes = domesOf(g), port = domes.some(d => hasVehiclePort(d.tier));
  const sealed = domes.length > 0 && domes.every(d => (g.domes?.[d.st.id] ?? (g.dome && (g.dome.id === d.st.id || !g.dome.id) ? g.dome : null))?.lockdown === true);
  return { hour, gate: wallGate || port, sealed, guards: onDuty(g, hour).length, vehicleAway: !!g.vehicles?.some(v => v.away), fight: o.fight, seed: o.seed };
}
