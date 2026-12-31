/**
 * Plays a staged raid (sim/siege.ts plan + one Battle per scene): walks the
 * timeline, starts each scene's fight on the battle renderer, runs the camera
 * operator, and publishes the clock and captions for the overlay. It never touches
 * the sim: when the timeline is done it asks the store to commit (the clock
 * advances once, by the plan's length).
 */
import { domeShotGround, type DomeFloor } from './cameraObstacles';
import type { Shell } from './domeStruts';
import { useGameStore } from '../../store/gameStore';
import { useBattleStore } from '../../store/battleStore';
import { useCutsceneView } from '../../store/cutsceneStore';
import type { CutsceneState } from '../../store/gameStore';
import { captionForPoses } from '../../sim/captionPose';
import { hourAfter, locate, segments, sceneCaption, sceneTitle, sceneWindow, type SiegePlan } from '../../sim/siege';
import { lightLabel } from './lightLabel';
import { Director, auditPose, chestOf, poseAt, seenIn, type PoseAudit, type V3, type Box, type Shot } from './director';
import type { BattleRenderer } from './BattleRenderer';
import type { Battle } from '../../sim/battleTypes';
import { interiorShot, type CrewPos, type DoorBeat } from './interiorShot';
import { breachShot } from './breachShot';
import { freeEye, lensIn } from './eyeGuard';
import { liveBreach } from './liveBreach';
import { setViewPeel } from '../../engine/world/trees/viewPeel';
import { lockPose, type LockPlan, type LockPose } from '../../sim/lockdown';
import { lockShot, type GateSpot } from './lockShot';
import { captionFor, goingCaption, houseCaption, namedIn, shownIn, trueToCount } from '../../sim/captionShows';

export interface PlayerDeps {
  battle: BattleRenderer;
  ground: (x: number, z: number) => number;
  /** The home, where the family wakes. */
  house: () => V3;
  commit: () => void;
  seed: number;
  /** Buildings and walls the camera must keep out of (read once per cutscene; the game stands still). */
  obstacles?: () => Box[];
  /** The shut leaves of the plank gates: they hide who stands behind them (the captions ask). */
  leaves?: () => Box[];
  /** Is a spot by a gate, or by the fence or wall (a caption that puts the crew there is only true then)? */
  near?: { gate: (x: number, z: number) => boolean; wall: (x: number, z: number) => boolean };
  /** Domes on the place: the shot camera stays above the embankment under their feet. */
  domes?: () => DomeFloor[];
  /** The frame ribs of the domes standing (cameraObstacles / domeStruts): the camera keeps off them. */
  shells?: () => Shell[];
  /** Last-minute cinematic work on a scene's battle before it plays (the invasion's break and house fight: sim/breach.ts, sim/houseAssault.ts); cached per battle. */
  prepare?: (b: Battle) => Battle;
  /** The roofs off (the cutaway view) while the fight is inside the house, and back after. */
  cutaway?: (on: boolean) => void;
  /** The place's gates (lock it down, sim/lockdown.ts): `begin` makes every gate leaf a pivot standing open, `set` shuts them (0 open, 1 shut; `latched` turns the lamps red), `end` puts the plain gates back. */
  /** The finished buildings' real outlines in world space (top = the highest point of the roof, world y), to put flames on the actual ridge. */
  roofTops?: () => Array<{ x0: number; z0: number; x1: number; z1: number; top: number }>;
  gates?: { begin(): void; end(): void; set(closed: number, latched: boolean): void; stage(): GateSpot | null };
}

/** Seconds after a battle's last moment at which its scene goes on to the quiet after it. */
const FIGHT_OVER = 4.5;
/** The height of a cabin's walls (a storey of a residential building is about 0.5): where flames burn while the roof is cut away. */
const EAVES = 0.5;

export class CutscenePlayer {
  active = false;
  private _c: CutsceneState | null = null;
  private _real = 0;
  private _seen = false;
  /** Scenes whose between-scenes card has been shown. */
  private _offered = new Set<number>();
  /** Battle seconds to run the freshly swapped fight forward to (an order on the live playhead). */
  private _seekTo: number | null = null;
  private _wasPlaying = false;
  private _startedScene = -1;
  private _dir: Director;
  private _road = { x: 0, z: 1 };
  private _view = 0;
  private _done = false;
  private _lastKind = '';
  private _boxes: Box[] = [];
  /** The same with the plank gates' leaves shut. */
  private _shut: Box[] = [];
  private _drawn: Shot | null = null;
  private _roofs: Array<{ x0: number; z0: number; x1: number; z1: number; top: number }> = [];
  private _prepared = new WeakMap<Battle, Battle>();
  private _inside = false;
  /** Wall-clock seconds the player has run (the camera operator's time base). */
  private _time = 0;
  /** Game seconds since the arrival, for the sky and the clock while the scenes play. */
  clockGame = 0;

  private readonly d: PlayerDeps;
  constructor(d: PlayerDeps) {
    this.d = d; this._dir = new Director(d.seed);
    // fires start at the roof of the building they burn in (a barn's flames are seen over its ridge, not hidden inside its walls)
    if (d.battle.props) d.battle.props.roofAt = (x, z) => d.battle.props?.boxAt(x, z)?.h ?? 0;
    // (the arson point is at the wall, often a hair outside the footprint box: look 1.5 units around it, nearest building first)
    if (d.battle.props) d.battle.props.boxAt = (x, z) => this._boxes.reduce<{ x0: number; x1: number; z0: number; z1: number; h: number; d: number } | null>((m, b) => { if (b.kind !== 'building' || !b.id) return m; const dd = Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1)); return dd < 1.5 && (!m || dd < m.d) ? { x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1, h: this._ridge(b), d: dd } : m; }, null);
  }

  /** The roof height of a building box above its ground: from the real geometry (the box's own height is a generous camera bound, well over the ridge). */
  private _ridge(b: Box): number {
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, r = this._roofs.find(t => cx >= t.x0 && cx <= t.x1 && cz >= t.z0 && cz <= t.z1);
    const top = r ? Math.max(0.2, r.top - this.d.ground(cx, cz)) : b.h;
    // (while the house is in the cutaway the roof is off: flames at the ridge hung in the air above the open walls, so they burn along the wall tops instead)
    return this._inside ? Math.min(top, EAVES) : top;
  }

  start(c: CutsceneState): void {
    this._c = c;
    this.clockGame = 0; this._offered.clear();
    this._real = 0; this._startedScene = -1; this._done = false; this._time = 0; this._lastKind = '';
    this._dir = new Director(this.d.seed);
    this._boxes = this.d.obstacles?.() ?? []; this._roofs = this.d.roofTops?.() ?? []; this._shut = [...this._boxes, ...(this.d.leaves?.() ?? [])];
    this._dir.setObstacles(this._boxes, this.d.shells?.() ?? []);
    this.active = true;
    this._lockRunner = null; this._lockLine = '';
    this.d.gates?.begin(); this.d.gates?.set(c.plan && !c.plan.scenes[0]?.lock?.openAtStart ? 1 : 0, !c.plan?.scenes[0]?.lock?.openAtStart);
    liveBreach.clear();
    this._publish(true);
  }

  stop(): void {
    if (this.active && useBattleStore.getState().battle) useBattleStore.getState().endBattle();
    this.active = false; this._c = null;
    this.d.battle.lightNight = null; this.d.battle.quiet = false;
    liveBreach.clear(); this._setInside(false); setViewPeel(null);
    this._endLock(); this.d.gates?.end();
    useCutsceneView.getState().set(null);
  }

  skipScene(): void {
    const c = this._c; if (!c?.plan || this._done || c.offer != null) return;
    const loc = locate(c.plan, this._real);
    this._endBattle();
    this._real = sceneWindow(c.plan, loc.segment.scene).end + 1e-6;
  }

  /** QA (scripts/cutSceneSet.mjs --scene/--seek): jump to battle second `t` of scene `scene`'s fight (a negative `t` plays the lead-in from its start); the cast of the fight is the timeline's own. */
  qaSeek(scene: number, t: number): boolean {
    const c = this._c; if (!c?.plan || this._done || c.offer != null) return false;
    const segs = segments(c.plan), fight = segs.find(sg => sg.kind === 'fight' && sg.scene === scene), lead = segs.find(sg => sg.kind === 'lead' && sg.scene === scene);
    if (!fight) return false;
    this._endBattle(); this._startedScene = -1; this._seen = false;
    if (t < 0 && lead) { this._real = lead.real0 + 1e-6; return true; }
    this._real = fight.real0 + 1e-6; this._seekTo = Math.max(0, t); this._dir.shot = null;
    return true;
  }

  skipAll(): void {
    const c = this._c; if (!c?.plan || this._done) return;
    this._endBattle();
    if (c.offer != null) useGameStore.getState().midStance(null);
    this._real = (useGameStore.getState().cutscene?.plan ?? c.plan).totalReal + 1;
  }

  private _endBattle(): void {
    if (useBattleStore.getState().battle) useBattleStore.getState().endBattle();
  }

  /** Advance by dt; returns the camera pose to use this frame. */
  update(dt: number): { eye: V3; look: V3; fov: number } | null {
    // a change of stance between scenes swaps the plan (the part already played is identical)
    const live = useGameStore.getState().cutscene;
    if (live?.phase === 'playing') this._c = live;
    const c = this._c;
    if (!c?.plan || !c.battles) return null;
    const plan = c.plan;
    // the card between scenes holds everything still until it is answered
    if (c.offer != null) {
      this._time += dt;
      this.d.gates?.set(1, true);
      this._endBattle(); setViewPeel(null);
      // (the picture behind the card is its own frame, from the compound's own side, not the last shot of the scene before: the card can stay up a while)
      const house = this.d.house(), k = c.offer;
      if (this._lastKind !== `offer${k}`) { this._dir.variant = 2 * (k + 1) + 1; this._dir.establish(this._time, house, this._road, this.d.ground, { x: house.x, y: 0, z: house.z }, 2 * (k + 1) + 1); this._lastKind = `offer${k}`; }
      this._publish(true);
      return this._freed(this._dir.shot!);
    }
    this._time += dt;
    const { battle } = this.d;
    const ground = domeShotGround(this.d.ground, this.d.domes?.() ?? []);
    let loc = locate(plan, this._real);
    const seg = loc.segment;
    // the lead-in shows the cast in place, frozen at the first frame (so the shots have someone to show), then the fight runs from there
    if (!loc.done && seg.kind === 'lead' && this._startedScene !== seg.scene) {
      this._startedScene = seg.scene; this._seen = false;
      // (dark clothes and moonlight only while the sky is dark: a raid that runs into the dawn is drawn in the dawn's light)
      battle.lightNight = lightLabel(hourAfter(plan, seg.game0 + seg.gameLen / 2)) === 'Night';
      battle.holdNext = true;
      useBattleStore.getState().playBattle(this._ready(c.battles[seg.scene]));
    }
    battle.hold = !loc.done && seg.kind === 'lead';
    battle.linger = !loc.done && (seg.kind === 'fight' || seg.kind === 'tail');   // (the picture runs from the fight into the quiet after it: no empty frame in between)
    const envoyNow = !loc.done && !!plan.scenes[seg.scene]?.envoy;
    if (this._dir.envoy !== envoyNow) { this._dir.envoy = envoyNow; this._dir.shot = null; }
    if (this._dir.leadIn !== battle.hold) { this._dir.leadIn = battle.hold; this._dir.shot = null; }
    // the fight is driven by the renderer's own clock, so the picture and the timeline agree
    if (!loc.done && seg.kind === 'fight') {
      if (this._startedScene !== seg.scene) {
        this._startedScene = seg.scene; this._seen = false;
        battle.lightNight = lightLabel(hourAfter(plan, seg.game0 + seg.gameLen / 2)) === 'Night';
        useBattleStore.getState().playBattle(this._ready(c.battles[seg.scene]));
        // the white-flag scene starts a few seconds before the flag goes up (the crew's long walk in from the road is a field of specks)
        if (plan.scenes[seg.scene]?.envoy) {
          const flagAt = c.battles[seg.scene].events.find(e => e.kind === 'flag')?.t;
          if (flagAt !== undefined && flagAt > 6) this._seekTo = flagAt - 4;
        }
      }
      // an order given on the live playhead (store.giveRaidOrderNow): the fight was replanned from that second with the same seeded stream, so the part already
      // shown is identical; play the new one and run it forward to where the picture was
      if (c.swap && c.swap.scene === seg.scene && this._startedScene === seg.scene) {
        const at = c.swap.t;
        useGameStore.getState().clearSwap();
        useBattleStore.getState().playBattle(this._ready(c.battles[seg.scene]));
        this._seekTo = at;
      }
      if (this._seekTo !== null && battle.playing) { battle.seek(this._seekTo); this._seekTo = null; }
      if (battle.playing) this._seen = true;
      const bt = battle.playing ? battle.time : this._seen ? seg.realLen : 0;
      this._real = Math.max(this._real, seg.real0 + Math.min(seg.realLen, bt));
      if ((this._seen && !battle.playing) || bt >= Math.min(seg.realLen, (battle.battle?.duration ?? Infinity) + FIGHT_OVER)) this._real = Math.max(this._real, seg.real0 + seg.realLen + 1e-6);
    } else {
      if (!loc.done) this._real += dt;
    }
    loc = locate(plan, this._real);
    this.clockGame = loc.game;
    // reaching the gap before a later scene: offer one change of stance (until it has been used)
    if (!loc.done && loc.segment.kind === 'gap' && !c.changed && !this._offered.has(loc.segment.scene)) {
      this._offered.add(loc.segment.scene);
      this._real = loc.segment.real0; this.clockGame = loc.segment.game0;
      this._endBattle();
      useGameStore.getState().offerChange(loc.segment.scene - 1);
      // (read the card back: publishing from the old state would flash the end of the gap for a frame, then fall back to the end of the scene)
      this._c = useGameStore.getState().cutscene ?? this._c;
      this._publish(true);
      return this.update(0);
    }
    // a fight ends with its tail (bodies stay down, the alarm dies); the next scene starts clean
    if (loc.segment.scene !== seg.scene || loc.done) this._endBattle();
    if (loc.done) {
      if (!this._done) { this._done = true; this._publish(true); this.d.commit(); }
      return null;
    }
    // lock it down: the gate's pose for this moment (shut from the fight on), and the beat at the end of the first scene's lead-in
    const lock = this._lockStep(plan.scenes[0]?.lock, loc.segment, this._real - loc.segment.real0, battle);
    // camera
    const house = this.d.house();
    const b = c.battles[loc.segment.scene];
    const raiders = b.units.filter(u => u.side === 'raider');
    if (raiders.length) {
      const rx = raiders.reduce((a, u) => a + u.x, 0) / raiders.length - house.x, rz = raiders.reduce((a, u) => a + u.z, 0) / raiders.length - house.z, l = Math.hypot(rx, rz) || 1;
      this._road = { x: rx / l, z: rz / l };
    }
    this._dir.night = lightLabel(hourAfter(plan, loc.game)) === 'Night'; this._dir.variant = loc.segment.scene; this._dir.sealed = !!b.sealed;
    { const gs = this.d.gates?.stage() ?? null; this._dir.gate = gs?.kind === 'wall' ? gs : null; }
    // the words on screen and what they name: the operator shows that
    { const part = loc.segment.kind, checked = this._checked(plan, loc.segment);
      this._dir.tail = checked && part === 'tail'; this._dir.about = checked && (part === 'lead' || part === 'tail') ? namedIn(this._lineOf(plan, loc.segment.scene, part)) : null;
      this._dir.marks = { trucks: battle.trucks ?? [], fires: b.burn ?? [] }; }
    let shot;
    if (battle.playing !== this._wasPlaying) { this._wasPlaying = battle.playing; this._dir.shot = null; this._lastKind = ''; }
    const inner = battle.playing ? (interiorShot(battle.battle?.invasion, battle.time, ground, this._boxes, this._focusOf(battle), this._doorBeats(battle), this._crewOf(battle), battle.actors().filter(a => !a.gone).map(a => ({ x: a.x, y: ground(a.x, a.z) + a.y + 0.14, z: a.z }))) ?? breachShot(battle.battle?.invasion, battle.time, ground, this._boxes)) : null;
    this._setInside(inner?.kind === 'house');
    this._peel(battle, ground);
    if (lock.shot) {
      this._dir.shot = lock.shot; this._lastKind = 'lock';
      shot = lock.shot;
    } else if (inner) {
      this._dir.shot = inner; this._lastKind = 'interior'; this._dir.missed(battle.drainEvents());
      shot = inner;
    } else if (battle.playing) {
      if (this._lastKind === 'lock') { this._dir.shot = null; this._lastKind = ''; }
      if (this._lastKind === 'interior') { this._dir.shot = null; this._lastKind = ''; }
      shot = this._dir.update(this._time, battle.actors(), battle.drainEvents(), house, ground);
    } else {
      if (!this._dir.shot || this._lastKind !== `est${loc.segment.scene}`) { this._dir.establish(this._time, house, this._road, ground, undefined, 2 * loc.segment.scene); this._lastKind = `est${loc.segment.scene}`; }
      shot = this._dir.shot!;
    }
    battle.quiet = this._dir.quiet;
    this._publish(shot !== this._drawn);   // (the words change with the picture, on the same frame)
    this._drawn = shot;
    return this._freed(shot, inner?.kind === 'house' ? battle.battle?.invasion?.house : undefined);
  }

  /**
   * The pose of a shot, with the lens out of everything solid (`eyeGuard.ts`): whatever chose the shot, the picture is never the inside of a tent or a stack. The
   * shot itself is moved, so it stands still where it was put. `open`: the house drawn with its roof off, which the camera looks into.
   */
  private _freed(shot: Shot, open?: { x0: number; x1: number; z0: number; z1: number }): { eye: V3; look: V3; fov: number } {
    const p = poseAt(shot, this._time), g = this.d.ground;
    const at = this.guard ? lensIn(p.eye, this._boxes, g) : null;
    if (!at) return p;
    const boxes = open ? this._boxes.filter(b => b.what !== undefined || !(b.kind === 'building' && b.x0 <= open.x1 + 0.05 && b.x1 >= open.x0 - 0.05 && b.z0 <= open.z1 + 0.05 && b.z1 >= open.z0 - 0.05)) : this._boxes;
    const e = freeEye(p.eye, p.look, boxes, g);
    if (e === p.eye) return p;
    this.freed.push(`${shot.kind}@${this._time.toFixed(1)}: ${at.what ?? at.id ?? at.kind}`);
    shot.eye = { x: shot.eye.x + e.x - p.eye.x, y: shot.eye.y + e.y - p.eye.y, z: shot.eye.z + e.z - p.eye.z };
    return poseAt(shot, this._time);
  }
  /** Is the picture the inside of the house (its roof off)? */
  get indoors(): boolean { return this._inside; }
  /** QA: false plays the shots as they were picked. */
  guard = true;
  /** QA: the shots whose lens stood in something and were moved out of it. */
  freed: string[] = [];

  private _said: { key: string; line: string } = { key: '', line: '' };
  /** The scene's own line for a part of it (worked out once: it is the same for as long as the part lasts). */
  private _lineOf(plan: SiegePlan, scene: number, part: 'lead' | 'fight' | 'tail'): string {
    const key = `${scene}|${part}|${plan.totalGame}|${plan.scenes[scene].ending ?? ''}`;
    if (this._said.key !== key) this._said = { key, line: trueToCount(sceneCaption(plan, plan.scenes[scene], part, this.d.seed), this._c?.battles?.[scene]?.units.filter(u => u.side === 'raider' && !u.machine).length ?? 0) };
    return this._said.line;
  }
  /** Are this part's words checked against the picture? (The wake, the envoy, a break-in in the house and the gate being shut have pictures of their own.) */
  private _checked(plan: SiegePlan, sg: { kind: string; scene: number }): boolean {
    const sc = plan.scenes[sg.scene];
    return sg.kind !== 'gap' && plan.crew !== 'break_in' && !sc.envoy && !(sg.kind === 'tail' && sc.wake) && !this._dir.quiet;
  }
  /** A shot that has shown what its line names keeps the line to its end: the words do not flicker when a man steps behind a post. */
  /** Counts the shots with checked words: a plain line is a new one at every cut, in turn. */
  private _plainFor: Shot | null = null; private _plainK = 0;
  private _trueFor: { shot: Shot; line: string } | null = null;
  private _caption(plan: SiegePlan, sg: { kind: 'lead' | 'fight' | 'tail'; scene: number }, line: string): string {
    const shot = this._dir.shot, { battle } = this.d;
    if (sg.kind === 'lead' && (this.lastLock?.beatT ?? -1) >= 0) return '';   // (the gate is being shut: the family's own lines are the words)
    if (this._inside && sg.kind === 'fight' && plan.crew !== 'break_in') return houseCaption(Math.floor(battle.time / 9));
    { const e = plan.scenes[sg.scene].ending; if (sg.kind === 'tail' && !this._inside && this._dir.going && (e === 'breached' || e === 'overrun')) return goingCaption(!!shot?.retreat, this._dir.loaded); }
    if (!line || !this._checked(plan, sg) || this._inside) return line;
    if (!shot) return '';
    if (this._plainFor !== shot) { this._plainFor = shot; this._plainK++; }
    if (this._trueFor?.shot === shot && this._trueFor.line === line) return line;
    const seen = seenIn(poseAt(shot, this._time), battle.playing ? battle.actors() : [], { ...this._dir.marks, near: this.d.near }, (this.lastLock?.closed ?? 1) > 0.9 && !battle.battle?.invasion?.breach ? this._shut : this._boxes, this.d.ground);
    if (shownIn(namedIn(line), seen)) { this._trueFor = { shot, line }; return line; }
    const end = plan.scenes[sg.scene].ending;
    return captionFor(line, seen, sg.kind, end === 'breached' || end === 'overrun', sg.kind === 'fight' ? this._plainK : sg.scene + Math.floor(shot.since / 7));   // (a long approach has its words turn over every second shot or so)
  }

  /** QA: the gate's pose the last frame (sim/lockdown.ts lockPose). */
  lastLock: LockPose | null = null;
  private _lockRunner: { id: string; x0: number; z0: number } | null = null;
  private _lockLine = '';
  private _lockShotCache: Shot | null = null;
  /** The pose of the gates now: drives the world's gate leaves, the runner, the lines and (during the beat) the camera. */
  private _lockStep(plan: LockPlan | undefined, seg: { kind: 'gap' | 'lead' | 'fight' | 'tail'; scene: number; realLen: number }, t: number, battle: BattleRenderer): { pose: LockPose; shot: Shot | null } {
    const pose = lockPose(plan, seg.scene, seg.kind, t, seg.realLen);
    this.lastLock = pose;
    this.d.gates?.set(pose.closed, pose.latched);
    const b = plan?.beat;
    if (!b || pose.beatT < 0 || pose.beatT >= b.real) {
      // outside the beat: put the runner back where the battle placed him, and clear the beat's lines before the fight speaks
      if (this._lockRunner) { battle.holdWalk = false; battle.restoreUnit(this._lockRunner.id); this._lockRunner = null; battle.lines = []; this._lockLine = ''; }
      this._lockShotCache = null;
      return { pose, shot: null };
    }
    const stage = this.d.gates?.stage() ?? null;
    // the runner: within a few steps of the control, then walking to it over the walk
    if (stage && b.runner && !this._lockRunner && pose.beatT >= b.walkAt) {
      const u = battle.actors().find(a => a.id === b.runner!.id);
      if (u) {
        this._lockRunner = { id: u.id, x0: u.x, z0: u.z };
        const dx = stage.control.x - u.x, dz = stage.control.z - u.z, d = Math.hypot(dx, dz), reach = 2.2;
        if (d > reach) battle.placeUnit(u.id, stage.control.x - dx / d * reach, stage.control.z - dz / d * reach);
        battle.holdWalk = true;
        battle.walkTo(u.id, stage.control.x, stage.control.z, Math.min(1.6, Math.min(d, reach) / Math.max(0.5, b.closeAt - b.walkAt - 0.2)));
      }
    }
    // the lines, in the speaker's own name
    const text = pose.line ? `${pose.line.by}|${pose.line.text}` : '';
    if (text !== this._lockLine) {
      this._lockLine = text;
      if (pose.line) battle.speak(pose.line.by === 'caller' ? b.caller?.id : b.runner?.id, pose.line.text);
    }
    if (!stage) return { pose, shot: null };
    return { pose, shot: (this._lockShotCache ??= lockShot(stage, this._time, this.d.ground, this._boxes)) };
  }
  private _endLock(): void { this._lockRunner = null; this._lockShotCache = null; this._lockLine = ''; this.d.battle.holdWalk = false; }

  /** Tell the forest where the people are, so crowns between the lens and them shrink out of the way (viewPeel). */
  private _peel(battle: BattleRenderer, ground: (x: number, z: number) => number): void {
    const live = battle.actors().filter(u => !u.dead && !u.gone);
    if (!live.length) { setViewPeel(null); return; }
    setViewPeel({ targets: live.slice(0, 24).map(u => chestOf(u, ground)) });
  }

  private _ready(b: Battle): Battle {
    if (!this.d.prepare) return b;
    let out = this._prepared.get(b);
    if (!out) { out = this.d.prepare(b); this._prepared.set(b, out); }
    return out;
  }

  /** Cutaway on while the fight is inside the house. */
  private _setInside(on: boolean): void {
    if (on === this._inside) return;
    this._inside = on;
    this.d.cutaway?.(on);
  }

  private _doorsFor: unknown = null; private _doors: DoorBeat[] = [];
  /** The kicks, charges and shots at the house door in this battle's timeline (cached per battle). */
  private _doorBeats(battle: BattleRenderer): DoorBeat[] {
    const b = battle.battle; if (!b) return [];
    if (this._doorsFor !== b) {
      this._doorsFor = b;
      this._doors = b.events.flatMap(e => e.kind === 'house_door' && (e.action === 'kick' || e.action === 'charge') ? [{ t: e.t, x: e.x, z: e.z, nx: e.nx, nz: e.nz }] : []);
    }
    return this._doors;
  }

  /** The live raiders and whether each is inside the house (the door-level shot follows them). */
  private _crewOf(battle: BattleRenderer): CrewPos[] {
    const h = battle.battle?.invasion?.house; if (!h) return [];
    return battle.actors().filter(u => u.side === 'raider' && !u.dead && !u.gone).map(u => ({ x: u.x, z: u.z, inside: u.x > h.x0 && u.x < h.x1 && u.z > h.z0 && u.z < h.z1 }));
  }

  /** Where the action is inside the house: the middle of the live fighters near it. */
  private _focusOf(battle: BattleRenderer): V3 | undefined {
    const h = battle.battle?.invasion?.house; if (!h) return undefined;
    const a = battle.actors().filter(u => !u.dead && !u.gone && u.x > h.x0 && u.x < h.x1 && u.z > h.z0 && u.z < h.z1);
    if (!a.length) return undefined;
    return { x: a.reduce((s, u) => s + u.x, 0) / a.length, y: 0, z: a.reduce((s, u) => s + u.z, 0) / a.length };
  }

  /** The buildings and walls the camera keeps out of (the name labels test their line of sight against them). */
  get obstacleBoxes(): readonly Box[] { return this._boxes; }

  /** QA: where the camera is and what is in front of it right now (independent of how the shot was picked). */
  audit(): (PoseAudit & { kind: string; eye: V3; look: V3; fallbacks: number; fallbackLog: string[] }) | null {
    const shot = this._dir.shot; if (!shot) return null;
    const p = poseAt(shot, this._time);
    return { ...auditPose(p.eye, p.look, p.fov, this._dir.night ? this._boxes.filter(b => b.kind !== 'brush') : this._boxes, this.d.battle.actors(), this.d.ground), kind: shot.kind, eye: p.eye, look: p.look, fallbacks: this._dir.fallbacks, fallbackLog: this._dir.fallbackLog.slice(-4) };
  }

  private _publish(force: boolean): void {
    const c = this._c; if (!c?.plan) return;
    this._view += 1;
    if (!force && this._view % 6 !== 0) return;
    const plan = c.plan, loc = locate(plan, this._real), sc = plan.scenes[loc.segment.scene];
    const kind = loc.segment.kind;
    // (the lead-in holds the crew still: its line says how they are drawn; the frame before they are, it says nothing)
    const crew = kind === 'lead' ? this.d.battle.crewPostures() : [], spoken = kind === 'gap' ? '' : this._lineOf(plan, loc.segment.scene, kind);
    const line = kind === 'gap' ? sceneCaption(plan, sc, 'gap', this.d.seed) : this._caption(plan, { kind, scene: loc.segment.scene }, spoken), caption = crew ? captionForPoses(line, crew) : '';
    useCutsceneView.getState().set({
      scene: sc.index, scenes: plan.scenes.length, sceneLabel: sceneTitle(sc, kind), seg: kind,
      hour: hourAfter(plan, kind === 'gap' && c.offer == null ? loc.segment.game0 + loc.segment.gameLen : loc.game), game: loc.game, caption,
      gap: kind === 'gap' ? sceneCaption(plan, sc, 'gap', this.d.seed) : null,
      progress: Math.min(1, this._real / Math.max(1, plan.totalReal)),
      wake: kind === 'tail' && !!sc.wake,
      lock: kind === 'lead' && (this.lastLock?.beatT ?? -1) >= 0,
    });
  }
}

