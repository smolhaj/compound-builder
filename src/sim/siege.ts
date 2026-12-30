/**
 * The raid cutscene's structure and clock (the user: "raiders/invaders should
 * have their own cutscene whenever they come. like if it's 2:15AM and invaders
 * are there, the time pauses until you hit 'watch' … real time still elapses,
 * but you're unable to build anything during that duration. architect how long
 * the battles/invasion attempts will last, but it should be realistic").
 *
 * Pure and seeded. This module decides
 *  - WHEN a raid arrives (an hour of the day by kind: gangs in the small hours,
 *    requisition teams in daylight), so the "Watch" prompt can say 2:15 AM;
 *  - HOW LONG it lasts: most raids are one scene of 2-8 minutes (a standoff, a
 *    rush, a retreat); an organized crew at night may run a SIEGE of 2-5 scenes
 *    (probing the line, harassing fire, fires set), with 10-90 minutes of game
 *    time skipped between scenes;
 *  - HOW THE CLOCK MOVES: the game clock advances by exactly the siege's length
 *    (gaps + scene lead-ins + the fights + the tails), once, when the cutscene
 *    commits (`commitDays`). While it plays, a virtual clock reads off the same
 *    timeline (`locate`), so the sim never double counts a minute.
 *
 * A scene is   lead-in (the approach or the standoff, time-lapsed)
 *            + the fight (played second for second, 1 playback s = 1 game s)
 *            + a tail (the lull, the raiders drawing off, the watch counting heads).
 */
import { nobodyHome } from './orphans';
import { emptyNow } from './weekender';
import { log } from './economy';
import type { Battle, BattleEvent, BattleUnit } from './battleTypes';
import { planBattle, type RaiderTemper } from './battle';
import { ORGANIZED, type Encounter, type EncounterKind, type Stance } from './encounters';
import { isExtraRaid } from './disasterFx';
import { isFinished } from './construction';
import { isHome } from './blueprints';
import { WAY, onWay, raidRoad, sideAngle, startRd, wayIn } from './roadSide';
import { crossings } from './roadGate';
import { solidRun } from './breachMeans';
import { mulberry32 } from './rng';
import { landSeen, trueToLand, type LandSeen } from './captionLand';
import { houseSeen, trueToHouse, type HouseSeen } from './houseSeen';
import { crewStyle, sceneStyle, sceneTactic, styleCaption, type CrewStyle, type Tactic } from './raiderKinds';
import { dayIndex, hourOf, type GameState } from './state';
import { pluralize } from './words';
import { beatReal, type LockPlan } from './lockdown';

// ─────────────────────────────────────────────────────────────────────────
// Which encounters are raids, and when they come
// ─────────────────────────────────────────────────────────────────────────

/** Kinds that arrive as an attack and get the cutscene (not traders, neighbors, refugees, a trial's end or a break-in). */
const RAID_KINDS: ReadonlySet<EncounterKind> = new Set(['looters', 'gang', 'militia', 'patrol', 'requisition', 'horde']);

/** Anything that plays as a cutscene: a raid, or a night break-in (a short single scene in the house). */
export function hasCutscene(e: Pick<Encounter, 'kind' | 'strength' | 'stances'> | null | undefined): boolean {
  return !!e && (e.kind === 'break_in' || isRaid(e));
}

/** An encounter that plays as a raid: an armed (or dead) crew at the gate that can be fought. */
export function isRaid(e: Pick<Encounter, 'kind' | 'strength' | 'stances'> | null | undefined): boolean {
  return !!e && (RAID_KINDS.has(e.kind) || isExtraRaid(e.kind)) && e.strength > 0 && e.stances.includes('defend');
}

/** Windows of the day [from, to) in hours, with weights, by kind. */
const WINDOWS: Record<string, Array<[number, number, number]>> = {
  looters: [[18, 22, 4], [9, 17, 3.5], [1, 4.5, 2.5]],
  gang: [[0, 5, 6], [20, 24, 2.5], [5, 7, 1.5]],
  militia: [[5, 8, 3], [9, 17, 5], [19, 23, 1.5]],
  patrol: [[8, 17, 8], [5, 8, 1.5], [20, 24, 0.5]],
  requisition: [[8, 17, 9], [17, 19, 1]],
  horde: [[0, 24, 1]],
  break_in: [[1.5, 3.5, 1]],
};

/** The hour of day (0-24, quarter hours) a raid of this kind arrives. Deterministic in the seed. */
export function arrivalHour(kind: EncounterKind, seed: number): number {
  const r = mulberry32(seed * 6271 + 13);
  const w = WINDOWS[kind] ?? WINDOWS.looters;
  let u = r() * w.reduce((a, x) => a + x[2], 0);
  let win = w[0];
  for (const x of w) { if (u < x[2]) { win = x; break; } u -= x[2]; }
  const h = win[0] + r() * (win[1] - win[0]);
  return Math.min(23.75, Math.floor(h * 4) / 4);
}

/** Hold a freshly rolled raid until its hour (it arrives at `incoming.at`, in game days). Returns false if it is due now (leave it pending). */
export function scheduleArrival(s: GameState, e: Encounter): boolean {
  const day = dayIndex(s.clock.t);
  const at = (day - 0.25) + arrivalHour(e.kind, s.seed * 31 + e.day) / 24;
  if (at <= s.clock.t + 1e-9) return false;
  s.gate.pending = null;
  s.gate.incoming = { e, at };
  return true;
}

/** Each sub-step: when the hour comes, the raid is at the gate. Returns the encounter that just arrived, or null. */
export function arrivalCheck(s: GameState): Encounter | null {
  const inc = s.gate.incoming;
  if (!inc || s.clock.t < inc.at - 1e-9 || s.gate.pending) return null;
  // nobody home (every adult gone, the children fostered): no cutscene with nobody to watch or defend it. The raid that was on its way finds the
  // place held as it stands and moves on; the stores are untouched (the same rule as gateDay's quiet gate). DECISIONS.md
  if (nobodyHome(s)) { s.gate.incoming = null; log(s, 'A crew that was headed for the place found nobody there and went on.'); return null; }
  // the others (sim/roadLead.ts) are not an alarm; if the family left for town on the way, they find a quiet gate and go on
  if (inc.from !== undefined && emptyNow(s)) { s.gate.incoming = null; return null; }
  s.gate.pending = inc.e;
  s.gate.incoming = null;
  return inc.e;
}

// ─────────────────────────────────────────────────────────────────────────
// Time words
// ─────────────────────────────────────────────────────────────────────────

/** "2:15 AM" from an hour of day (fractional hours). A minute is shown once it has begun, as on the HUD's clock (`ui/hud/dateText.ts`): rounded up, the raid report read a minute later than the clock behind the next card. */
export function clockLabel(hour: number): string {
  const m = Math.floor(((hour % 24) + 24) % 24 * 60 + 1e-4) % (24 * 60);
  const h24 = Math.floor(m / 60), mm = m % 60;
  return `${h24% 12 === 0 ? 12 : h24% 12}:${String(mm).padStart(2, '0')} ${h24 < 12 ? 'AM' : 'PM'}`;
}

/** "40 minutes later", "an hour and 10 minutes later". */
export function gapLabel(seconds: number): string {
  const min = Math.max(1, Math.round(seconds / 60));
  if (min < 60) return `${pluralize(min, 'minute')} later`;
  const h = Math.floor(min / 60), m = min % 60;
  return `${h === 1 ? 'An hour' : `${pluralize(h, 'hour')}`}${m ? ` and ${pluralize(m, 'minute')}` : ''} later`;
}

/** Night is when it is dark enough to need lamps: 8 PM to 6 AM (the same line battle.ts draws). */
export const isNight = (hour: number) => hour < 6 || hour >= 20;

// ─────────────────────────────────────────────────────────────────────────
// The plan: scenes and their lengths
// ─────────────────────────────────────────────────────────────────────────

export type SceneKind = 'gate' | 'probe' | 'harass' | 'fires' | 'assault';

export interface Scene {
  index: number;
  kind: SceneKind;
  label: string;
  /** Game seconds skipped (the clock runs through them) between the end of the last scene and the start of this one; 0 for the first. */
  gap: number;
  /** Game seconds of approach / standoff, time-lapsed in playback. */
  lead: number;
  /** Game seconds of the fight itself, played 1:1. */
  fight: number;
  /** Game seconds of the lull after, time-lapsed. */
  tail: number;
  /** How much the approach and the quiet after are stretched in the playback: 1 a skirmish (about a minute whole), more for a serious raid (3-4 min) and a full invasion (up to about 6; sim/raidLength.ts). */
  pace?: number;
  /** Who is drawn and how the scene is played (sim/raiderKinds.ts); absent on a scene from before. */
  style?: CrewStyle;
  tactic?: Tactic;
  /** Battle seconds of a wake after the fight (sim/raidDrama.ts): the tail plays at least that long, in real time. Cosmetic: the game clock is untouched. */
  wake?: number;
  /** Lock it down (sim/lockdown.ts): whether the gate stood open when the crew came and the beat that shuts it, at the end of this scene's lead-in. Presentation only; set on the first scene. */
  lock?: LockPlan;
  /** How the fight ended (the battle's own result): the tail's words and the poses at the end agree with it (sim/raidEnding.ts). */
  ending?: 'repelled' | 'fled' | 'breached' | 'overrun';
  /** With the line broken: did they get into the house, or only as far as the yard and the door (sim/houseAssault.ts `houseEntered`)? */
  entered?: boolean;
  /** The scene is the man under the white flag at the gate (sim/parleyChoices.ts): its words and its pictures are about him, not about an assault. Presentation only. */
  envoy?: boolean;
}

export interface SiegePlan {
  scenes: Scene[];
  /** What kind of encounter this is (captions differ for a break-in). */
  crew: EncounterKind;
  /** The hour of day the raid arrived. */
  startHour: number;
  night: boolean;
  /** Game seconds from arrival to the end of the last scene. */
  totalGame: number;
  /** Playback seconds if nothing is skipped (gaps shown as a 3-second card each). */
  totalReal: number;
  /** The crew's style (null: the dead, or a plan from before). */
  style?: CrewStyle | null;
  /** What stands on the place (sim/captionLand.ts): the captions name nothing else. Absent: an old plan, or one made without a place. */
  /** The rooms of the family's house (sim/houseSeen.ts): the captions name no other. */
  house?: HouseSeen;
  land?: LandSeen;
  /** False when no fence or wall stands on the place: captions then never say "along the fence". Absent (an old plan): fenced. */
  fenced?: boolean;
}

export interface SiegeInput {
  kind: EncounterKind;
  size: number;
  temper: RaiderTemper;
  hour: number;
  seed: number;
  /** Whether the stance led to a fight (the planned battle exists). */
  fought: boolean;
  /** The planned battle's length in seconds (its `duration`), if fought. */
  fightSeconds: number | null;
  /** Hunted for the family in the dark (organized crews with a taste for it); default from kind. */
  organized?: boolean;
  /** Whether the crew is armed (decides families vs opportunists). */
  armed?: boolean;
  /** Whether a fence or wall stands (default true): decides whether a caption may say "the fence". */
  fenced?: boolean;
}

/** A caption line for a place with no fence or wall: the fence and wire become the line of the land, the ditch and the field. */
export function unfenced(line: string): string {
  return line
    .replace(/along the far fence/gi, m => m[0] === 'A' ? 'Along the far edge of the field' : 'along the far edge of the field')
    .replace(/the fence line/gi, 'the property line').replace(/along the fence/gi, 'along the property line')
    .replace(/touch the wire and wait/gi, 'step onto the land and wait').replace(/feels along the wire while the other keeps watch/gi, 'watches the house while the other looks for a way across the field')
    .replace(/the wire/gi, 'the property line').replace(/the corner post/gi, 'the corner stake').replace(/leave the fence together/gi, 'leave the field together')
    .replace(/rushes the fence/gi, 'rushes the house').replace(/the fence/gi, 'the property line').replace(/\bfence\b/gi, 'property line');
}

/** The longest the approach before talk at the gate plays (real seconds): two or three shots of a crew that stands and watches (it ran 40 s of near still pictures). */
export const GATE_LEAD_MAX = 9;
/** The longest the walk-up of an envoy under a white flag plays (real seconds). */
export const ENVOY_LEAD_MAX = 9;

/** How long a scene's lead-in, fight and tail take in the playback (real seconds). */
export function playbackLengths(sc: Scene): { lead: number; fight: number; tail: number } {
  const k = sc.pace ?? 1;
  return {
    // (the envoy scene: the lead-in is one man walking up the road, so it is held to a few seconds however slow the raid's pace; it ran 25 to 33 s on a gang)
    lead: (sc.lead > 0 ? Math.min(sc.envoy ? ENVOY_LEAD_MAX : sc.kind === 'gate' ? Math.min(GATE_LEAD_MAX, 9 * k) : 9 * k, Math.max(3, sc.lead / 22 * k)) : 0) + beatReal(sc.lock),
    fight: sc.fight,
    tail: Math.max(sc.tail > 0 ? Math.min(6 * k, Math.max(2, sc.tail / 18 * k)) : 0, sc.wake ? sc.wake + 3 : 0),
  };
}
/** The card shown over a skipped gap, in playback seconds. */
export const GAP_CARD_SECONDS = 3;

const sceneGame = (sc: Pick<Scene, 'lead' | 'fight' | 'tail'>) => sc.lead + sc.fight + sc.tail;
export const sceneGameSeconds = sceneGame;

const SCENE_LABEL: Record<SceneKind, string> = {
  gate: 'At the gate', probe: 'Probing the line', harass: 'Harassing fire', fires: 'Night fires', assault: 'The assault',
};

/** The heading over a scene: the quiet after a death (the wake, the grave, the cleanup) is not 'The assault'. */
export function sceneTitle(sc: Pick<Scene, 'label' | 'wake'>, part: SegmentKind): string {
  return part === 'tail' && sc.wake ? 'The wake' : sc.label;
}

/** Chance an organized crew settles in for a night siege instead of one rush. */
function siegeChance(kind: EncounterKind, size: number, night: boolean, temper: RaiderTemper): number {
  if (size < 4) return 0;
  const base = kind === 'gang' ? 0.7 : kind === 'militia' ? 0.4 : kind === 'patrol' || kind === 'requisition' ? 0.2 : kind === 'looters' ? 0.08 : 0;
  const t = temper === 'savage' ? 1.15 : temper === 'hard' ? 1.05 : 1;
  return Math.min(0.9, (night ? base : base * 0.18) * t);
}

/**
 * The scenes of a raid. A peaceful stance (hide, parley, a warning that worked) is one scene at the
 * gate. A fight is one scene of 2-8 minutes, or, for an organized crew mostly at night, a siege of
 * 2-5 scenes whose last is the assault the battle sim fought, with 10-90 minutes between them.
 */
export function planSiege(inp: SiegeInput): SiegePlan {
  const r = mulberry32(inp.seed * 9173 + inp.size * 31 + 7);
  const night = isNight(inp.hour);
  const organized = inp.organized ?? ORGANIZED.has(inp.kind);
  const rabble = !organized && inp.size < 5;
  const crew = crewStyle(inp.kind, inp.size, inp.temper, inp.armed ?? true, inp.seed);
  const leadOf = () => (rabble ? 25 + r() * 80 : organized ? 110 + r() * 190 : 55 + r() * 130);
  const tailOf = () => 35 + r() * 85;
  const scenes: Scene[] = [];
  const mk = (kind: SceneKind, fight: number, gap: number): Scene => {
    const house = inp.kind === 'break_in';
    let lead = house ? 40 + r() * 50 : leadOf(), tail = house ? 40 + r() * 50 : tailOf();
    // a scene is never under two minutes whole, and (the fight aside) never over eight (a break-in: four)
    const total0 = lead + fight + tail, cap = house ? 240 : 480;
    if (total0 < 120) lead += 120 - total0;
    else if (total0 > cap) { const cut = Math.min(total0 - cap, lead + tail - 40); const k = (lead + tail - cut) / (lead + tail); lead *= k; tail *= k; }
    const base = { index: scenes.length, kind, label: SCENE_LABEL[kind], gap: Math.round(gap), lead: Math.round(lead), fight: Math.round(fight), tail: Math.round(tail) };
    return crew ? { ...base, style: sceneStyle(crew, kind), tactic: sceneTactic(crew, kind, inp.seed * 31 + scenes.length) } : base;
  };
  const finalFight = Math.max(20, Math.round(inp.fightSeconds ?? 45 + r() * 60));
  const siege = inp.fought && r() < siegeChance(inp.kind, inp.size, night, inp.temper);
  if (!siege) {
    scenes.push(mk(inp.fought ? 'assault' : 'gate', finalFight, 0));
  } else {
    const n = night
      ? Math.min(5, 2 + Math.floor(r() * (inp.size >= 12 ? 4 : inp.size >= 6 ? 3 : 2)))
      : 2;
    const pool: SceneKind[] = night && organized ? ['probe', 'harass', 'fires', 'harass', 'probe'] : ['probe', 'harass', 'probe'];
    // probe first, then a mix; every kind at most twice
    for (let i = 0; i < n - 1; i++) {
      const kind: SceneKind = i === 0 ? 'probe' : pool[(1 + Math.floor(r() * (pool.length - 1))) % pool.length];
      const gap = i === 0 ? 0 : (10 + r() * 80) * 60;
      scenes.push(mk(kind, 18 + r() * 52, gap));
    }
    scenes.push(mk('assault', finalFight, (10 + r() * 80) * 60));
    // the whole night fits in seven hours: shrink gaps (never under ten minutes) until it does
    const span = () => scenes.reduce((a, sc) => a + sc.gap + sceneGame(sc), 0);
    const cap = 7 * 3600;
    if (span() > cap) {
      const gaps = scenes.reduce((a, sc) => a + sc.gap, 0), fixed = span() - gaps;
      const k = Math.max(0, (cap - fixed) / Math.max(1, gaps));
      for (const sc of scenes) if (sc.gap > 0) sc.gap = Math.max(600, Math.round(sc.gap * k));
    }
  }
  const plan = finishPlan(inp.kind, inp.hour, scenes, crew);
  return inp.fenced === false ? { ...plan, fenced: false } : plan;
}

/** Totals for a list of scenes (also used to splice a plan after a mid-siege change of stance). */
export function finishPlan(crew: EncounterKind, startHour: number, list: Scene[], style?: CrewStyle | null): SiegePlan {
  const scenes = list.map((sc, i) => ({ ...sc, index: i, gap: i === 0 ? 0 : sc.gap }));
  const totalGame = scenes.reduce((a, sc) => a + sc.gap + sceneGame(sc), 0);
  const totalReal = scenes.reduce((a, sc) => { const p = playbackLengths(sc); return a + (sc.gap > 0 ? GAP_CARD_SECONDS : 0) + p.lead + p.fight + p.tail; }, 0);
  return { scenes, crew, startHour, night: isNight(startHour), totalGame, totalReal, ...(style !== undefined ? { style } : {}) };
}

/**
 * What a night under siege does to the family: lost sleep (hours owed, wears off 3 a day) and
 * morale. Scales with the scenes and how long it ran; a single short scene costs a little.
 */
export function siegeStrain(plan: SiegePlan): { sleep: number; morale: number } {
  const hours = plan.totalGame / 3600, extra = plan.scenes.length - 1;
  const asleep = plan.night ? 1 : 0.35;
  return { sleep: Math.round(Math.min(8, (0.6 + hours * 0.9 + extra * 0.4) * asleep) * 10) / 10, morale: Math.round(Math.min(16, 1 + extra * 2.5 + hours * 1.6)) };
}

// ─────────────────────────────────────────────────────────────────────────
// The clock: one timeline, read two ways
// ─────────────────────────────────────────────────────────────────────────

export type SegmentKind = 'gap' | 'lead' | 'fight' | 'tail';
export interface Segment {
  kind: SegmentKind;
  scene: number;
  /** Game seconds since the arrival at the start of the segment, and how many it spans. */
  game0: number;
  gameLen: number;
  /** Playback seconds at the start, and how long. */
  real0: number;
  realLen: number;
}

/** Every stretch of the siege in order, with its game and playback extents. */
export function segments(plan: SiegePlan): Segment[] {
  const out: Segment[] = [];
  let g = 0, p = 0;
  const push = (kind: SegmentKind, scene: number, gameLen: number, realLen: number) => {
    if (gameLen <= 0 && realLen <= 0) return;
    out.push({ kind, scene, game0: g, gameLen, real0: p, realLen });
    g += gameLen; p += realLen;
  };
  for (const sc of plan.scenes) {
    const pl = playbackLengths(sc);
    if (sc.gap > 0) push('gap', sc.index, sc.gap, GAP_CARD_SECONDS);
    push('lead', sc.index, sc.lead, pl.lead);
    push('fight', sc.index, sc.fight, pl.fight);
    push('tail', sc.index, sc.tail, pl.tail);
  }
  return out;
}

export interface Located {
  segment: Segment;
  /** 0-1 through the segment. */
  f: number;
  /** Game seconds since the arrival. */
  game: number;
  done: boolean;
}

/** Where playback second `real` sits on the timeline, and what the game clock reads there. */
export function locate(plan: SiegePlan, real: number): Located {
  const segs = segments(plan);
  const last = segs[segs.length - 1];
  if (real >= last.real0 + last.realLen) return { segment: last, f: 1, game: plan.totalGame, done: true };
  const seg = segs.find(sg => real < sg.real0 + sg.realLen) ?? last;
  const f = seg.realLen > 0 ? Math.max(0, Math.min(1, (real - seg.real0) / seg.realLen)) : 1;
  return { segment: seg, f, game: seg.game0 + seg.gameLen * f, done: false };
}

/** Where game second `game` since the arrival falls in a scene's fight, as battle seconds (the fight is played 1:1), or null when it is not in a fight. */
export function fightClock(plan: SiegePlan, game: number): { scene: number; t: number } | null {
  for (const sg of segments(plan)) if (sg.kind === 'fight' && game >= sg.game0 - 1e-6 && game <= sg.game0 + sg.gameLen + 1e-6) return { scene: sg.scene, t: Math.max(0, Math.round((game - sg.game0) * 2) / 2) };
  return null;
}

/** Playback second at which a scene starts (its gap card, if any, first), and the second at which it ends. */
export function sceneWindow(plan: SiegePlan, scene: number): { start: number; end: number } {
  const segs = segments(plan).filter(sg => sg.scene === scene);
  return { start: segs[0].real0, end: segs[segs.length - 1].real0 + segs[segs.length - 1].realLen };
}

/** Game days to put on the clock when the cutscene commits: exactly the siege's length, once. */
export function commitDays(plan: SiegePlan): number {
  return plan.totalGame / 86_400;
}

/** The hour of day on the clock, `game` seconds after the arrival. */
export const hourAfter = (plan: SiegePlan, game: number) => (plan.startHour + game / 3600) % 24;

// ─────────────────────────────────────────────────────────────────────────
// What you see and hear
// ─────────────────────────────────────────────────────────────────────────

const pickOf = <T,>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length) % xs.length];
/** One exchange of a parley: [seconds after the start, speaker key, line]. Gaps are pauses; two lines a second apart are people talking over each other. */
type Beat = readonly [number, 'f' | 'o' | 'e' | 'm' | 'x', string];

/** What the picture behind the gate card has to show for the line under it (sim/promptScene.ts draws it): where the crew has got to and what it came in. Null: nothing out on the road (a break-in). */
export interface PromptPicture { stop: 'mailbox' | 'drive' | 'gate'; trucks: 0 | 1 | 2 }
/** The line for the Watch prompt with the picture it speaks of. */
export function promptView(s: GameState, e: Pick<Encounter, 'kind' | 'size' | 'id'>, hour: number): { line: string; picture: PromptPicture | null } {
  const r = mulberry32(s.seed * 41 + e.size * 3 + e.id.length);
  const night = isNight(hour);
  const dog = (s.stock.dog ?? 0) >= 1;
  const few = e.size <= 3, many = e.size >= 8;
  const see = (line: string, stop: PromptPicture['stop'], trucks: PromptPicture['trucks']): { line: string; picture: PromptPicture | null } => ({ line, picture: { stop, trucks } });
  if (e.kind === 'horde') return see(night
    ? pickOf(r, ['A low moan from the road, and the dog will not stop. Something is dragging itself up the drive.', 'Figures on the county road, a lot of them, walking slowly. You can hear them from the porch.'])
    : pickOf(r, ['A crowd shuffles along the county road toward the noise of the house.', 'Dozens of them, coming up the road in the heat.']), 'mailbox', 0);
  if (e.kind === 'break_in') return { picture: null, line: trueToHouse(pickOf(r, [
    dog ? 'The dog barks downstairs, and then glass breaks.' : 'A floorboard creaks downstairs. Someone is in the kitchen.',
    'Footsteps in the hall, then a drawer pulled out. The bedroom door is shut.',
  ]), houseSeen(s)) };
  const lines = night ? [
    see(dog ? 'The dog is at the window, hackles up. Headlights turn off the county road and slow at the mailbox.' : 'Headlights cross the ceiling. An engine idles at the end of the drive.', 'mailbox', 1),
    few ? see('One truck, lights off, rolls up the gravel with the window down.', 'drive', 1) : many ? see('Headlights at the end of the road. More than one truck.', 'mailbox', 2) : see('Two vehicles at the end of the drive. Doors shut, men talking low.', 'mailbox', 2),
    see(dog ? 'The dog barks at the end of the drive, then a man shouts from the road: "Hey! Anybody home?"' : 'A man shouts from the road: "Hey! We know somebody\'s in there!"', 'mailbox', 1),
  ] : [
    few ? see('A pickup turns in at the mailbox and rolls up the drive. The men in it are watching the house.', 'mailbox', 1) : see('Trucks at the mailbox. Men get out and spread to both sides of the drive.', 'mailbox', 2),
    see(dog ? 'The dog is barking at the gate. A truck is coming up the drive, trailing dust.' : 'A vehicle turns into the drive, trailing dust.', 'drive', 1),
    see('A man at the gate shouts for whoever lives here to come out where he can see them.', 'gate', 1),
  ];
  const v = pickOf(r, lines);
  return { ...v, line: trueToLand(v.line, landSeen(s), unfenced) };
}
/** One line for the Watch prompt: what you can see and hear from the porch. */
export const promptNarration = (s: GameState, e: Pick<Encounter, 'kind' | 'size' | 'id'>, hour: number): string => promptView(s, e, hour).line;

/** Captions for the time-lapsed lead-in and tail of a scene. */
export function sceneCaption(plan: SiegePlan, scene: Scene, part: 'lead' | 'tail' | 'gap' | 'fight', seed: number): string {
  const line = sceneCaptionRaw(plan, scene, part, seed);
  const l = plan.house ? trueToHouse(line, plan.house) : line;
  return plan.land ? trueToLand(l, plan.land, unfenced) : plan.fenced === false ? unfenced(l) : l;
}

function sceneCaptionRaw(plan: SiegePlan, scene: Scene, part: 'lead' | 'tail' | 'gap' | 'fight', seed: number): string {
  const partCode = part === 'lead' ? 1 : part === 'tail' ? 2 : part === 'fight' ? 4 : 3;
  const base = mulberry32(seed * 53 + partCode * 101)();   // (the same for every scene of the raid; the scene index walks it along the pool)
  const pickOf = <T,>(_rr: () => number, xs: readonly T[]): T => xs[(Math.floor(base * xs.length) + scene.index) % xs.length];   // (shifted by the scene so two scenes of one raid do not read alike)
  const r = mulberry32(seed * 53 + scene.index * 7 + (part === 'lead' ? 1 : part === 'tail' ? 2 : part === 'fight' ? 4 : 3));
  if (part === 'gap') return gapLabel(scene.gap);
  // (dark or light by the hour the part is on screen at, not the hour the raid began: a siege that starts at 3 AM ends in daylight)
  const seg = segments(plan).find(sg => sg.scene === scene.index && sg.kind === part);
  const night = isNight(hourAfter(plan, seg ? seg.game0 + seg.gameLen / 2 : 0));
  if (part === 'tail' && scene.wake && scene.ending !== 'breached' && scene.ending !== 'overrun') {
    // (the wake after a death: the words are about the family and the fallen, never the crew's retreat; the grave's own narration lines replace this while they play)
    return pickOf(r, night
      ? ['The family stays close to the lantern, around the one they lost.', 'Nobody talks. The lamp burns low over the place where he fell.']
      : ['The family stays close, around the one they lost.', 'Nobody talks. The yard is quiet where he fell.']);
  }
  if (scene.envoy) {
    // (the white-flag scene: the words are about the man at the gate, whatever the crew's style says about a fence)
    return pickOf(r, part === 'lead'
      ? ['One man leaves the others at the road and comes up the drive alone, a white cloth on a stick over his head.', 'A man walks toward the gate with both hands up and a white cloth tied to a stick.']
      : part === 'tail'
        ? ['The man at the gate has his answer. The rest of his crew waits where it stopped.', 'The gate is quiet. Nobody on the road moves yet.']
        : night
          ? ['The envoy stops at the gate, the white cloth raised in the lamplight, and waits for an answer.', 'A man comes up to the gate under a white flag and asks to talk, the rest of his crew coming up the road behind him.']
          : ['The envoy stops at the gate, the white cloth still raised, and waits for an answer.', 'A man comes up to the gate under a white flag and asks to talk, the rest of his crew coming up the road behind him.']);
  }
  // (talk at the gate, nobody has fired: a crew's lines for a fight, one pair moving while the other shoots, are not for it)
  if (plan.crew !== 'break_in' && scene.style && !(part === 'fight' && scene.kind === 'gate' && scene.style !== 'families')) {
    const sl = styleCaption(scene.style, scene.tactic ?? 'rushing', part, night, seed * 53 + scene.index, scene.index, seed * 53);
    // (a crew that broke the line is on the place: its style's lines about going home are for the one that did not)
    if (sl && !(part === 'tail' && (scene.ending === 'breached' || scene.ending === 'overrun'))) return sl;
  }
  if (part === 'fight') {
    // (the one line under the picture while nobody in the fight is speaking)
    if (plan.crew === 'break_in') return pickOf(r, ['Boots in the hall. A flashlight beam crosses the ceiling.', 'A man is shouting downstairs. Nobody answers him.']);
    switch (scene.kind) {
      case 'gate': return pickOf(r, ['They call to the house with their rifles low and wait for an answer.', 'Voices at the gate. Nobody lowers a weapon.', 'A man at the gate calls for the owner by name.']);
      case 'probe': return pickOf(r, night
        ? ['Two men at the fence, testing the line. A flashlight crosses the wire and goes out.', 'Something moves at the edge of the light. The watch stops talking.']
        : ['Two men work along the fence, looking for the weak spot.', 'Two scouts in the ditch, close enough to count the people on the place.', 'One man points at the tower and the other writes it down.']);
      case 'harass': return pickOf(r, night
        ? ['Shots from the treeline, none of them aimed. The family stays low.', 'A shout from the treeline, then one muzzle flash. Nobody gets a shot off.']
        : ['Single shots from the treeline, one every few seconds.', 'Fire from the ditch, then nothing for a minute.']);
      case 'fires': return pickOf(r, ['A fire in the ditch, smoke across the drive. The watch cannot see the road.', 'Flames out by the road, and somebody moving behind them.', 'Smoke from a fire in the ditch drifts over the field.']);
      default: return pickOf(r, night
        ? ['The crew reaches the fence all at once.', 'Muzzle flashes along the whole treeline.']
        : ['The crew rushes the fence, firing as they come.', 'Men break from the treeline and run for the wall.']);
    }
  }
  if (plan.crew === 'break_in') return part === 'lead' ? pickOf(r, ['A step on the stairs. A line of light under the door.', 'Glass crunches in the kitchen. Then a drawer opens.']) : pickOf(r, ['The back door bangs. A car starts on the county road.', 'The house is quiet. Somebody checks the doors.']);
  // the tail agrees with how the fight ended (sim/raidEnding.ts): a crew that broke the line is inside, a beaten one is running or down
  if (part === 'tail' && scene.ending && scene.kind === 'assault') {
    if (scene.ending === 'breached' || scene.ending === 'overrun') return pickOf(r, scene.entered
      ? ['The line is gone. Men go through the house and take what they can carry.', 'They are in the house, and they take what they can carry.']
      : ['The crew is inside the wire and taking what it can carry. The house is shut.', 'The line is gone. Men go through the yard and the sheds.']);
    if (scene.ending === 'fled') return pickOf(r, ['The crew is running for the road. The wall stays manned.', 'Boots on gravel, going away. Somebody counts who is hurt.']);
  }
  if (part === 'lead') {
    switch (scene.kind) {
      case 'gate': return pickOf(r, ['They stand at the gate, looking at the house.', 'Someone walks the fence line and tries the latch.', 'Two men stand at the gate and read the sign.']);
      case 'probe': return pickOf(r, night
        ? ['Two men at the edge of the field, crouched, looking at the line.', 'Something moves along the far fence and stops.']
        : ['A man walks the road ditch with binoculars.', 'Two of them go to look at the fence.', 'A man stops at the corner post and shakes it.']);
      case 'harass': return pickOf(r, ['Single shots from the treeline, none of them aimed.', 'A voice from the treeline calls names and tells someone to come out.', 'A shot into the air from the road, then another.']);
      case 'fires': return pickOf(r, ['Orange light out by the road. Somebody has lit a fire.', 'A fire in the ditch, then a second one. Smoke drifts across the drive.', 'Something burns at the far end of the field.']);
      default: return pickOf(r, night
        ? ['Engines cut off, one after another. The men stop talking.', 'Every dog down the road has stopped barking. Then something moves along the treeline.']
        : ['The men stop talking and fan out along the fence.', 'One whistle from the road, and the crew moves.', 'The men check their rifles and spread out along the ditch.']);
    }
  }
  return pickOf(r, scene.kind === 'assault'
    ? ['The shooting stops. Somebody counts heads.', 'Somebody starts to cry. Nobody leaves their post yet.', 'Somebody pulls a hurt man behind the wall and calls for the kit.']
    : ['They draw back out of sight. The wall stays manned.', 'The shooting stops. Someone counts what is left of the ammunition.', 'The watch changes. Nobody sits down.']);
}

// ─────────────────────────────────────────────────────────────────────────
// The scenes' battles (what the world plays)
// ─────────────────────────────────────────────────────────────────────────

/**
 * Home and the way in by the road (the same geometry battle.ts uses). `at` is measured out from the line the family talks over: a few units from the
 * house where nothing stands on the drive, else the gate in the wall across it, so the crew stops outside the gate and not in the yard. Further out than
 * the last stretch it follows the drive and the county road.
 */
const GATE_LINE = 5.2;   // (faces stand at 4.5, the envoy stops at 6.2: the gate is between them)
function stage(s: GameState, seed: number, raid: string) {
  const r = mulberry32(seed * 2654435 + 977);
  const fin = s.structures.filter(isFinished);
  const home = fin.find(st => isHome(st.kind)) ?? fin[0] ?? { x: 0, z: 0 };
  const C = { x: home.x, z: home.z }, w = wayIn(raidRoad(s, raid), C, s.perimeter), ang = w.ang + (w.cross ? 0 : sideAngle(w, r()));
  const ax = Math.cos(ang), az = Math.sin(ang), lx = -az, lz = ax, out = w.cross ? Math.max(0, w.cross.dist - GATE_LINE) : 0;
  const raw = (d: number, lat: number) => ({ x: home.x + ax * d + lx * lat, z: home.z + az * d + lz * lat });
  const walls = s.perimeter.filter(solidRun), beyond = (p: { x: number; z: number }): boolean => { const l = Math.hypot(p.x - C.x, p.z - C.z) || 1, q: Array<[number, number]> = [[C.x, C.z], [p.x - (p.x - C.x) / l * 0.5, p.z - (p.z - C.z) / l * 0.5]]; return walls.some(r => crossings(r.pts, q).length > 0); };
  const at = (d: number, lat: number): { x: number; z: number } => {
    const inYard = d < 4 ? 0 : out;   // (the crew that goes through the place goes to the house itself)
    let dd = d + inYard;
    let p = raw(dd, lat);
    if (d > 9 && !w.far) { const rd = w.cross ? w.cross.rd + dd - w.cross.dist : startRd(w, C, d, d); if (rd > w.leaveRd) p = onWay(w, rd, Math.max(-2.5, Math.min(2.5, lat))); }
    // (outside is outside: a wall that runs slantwise to the way in, or one the drive never crosses, had men who wait at the gate standing in the yard)
    if (d >= 6 && !beyond(p) && beyond(raw(WAY.WALL_MAX, lat))) { do { dd += 0.4; p = raw(dd, lat); } while (dd < WAY.WALL_MAX && !beyond(p)); }
    return p;
  };
  return { C, at, raw, out };
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * A short fight that costs nothing: a pair of scouts testing the line, harassing fire, or fires lit
 * to draw the watch off. It is a real `planBattle` (so the family answers as they would) with the
 * blood taken out: hits become near misses, nobody is wounded or dies, and the rounds spent are
 * the only cost (applied by the caller from `spent`).
 */
export function probeBattle(s: GameState, kind: SceneKind, size: number, seed: number, raid?: string): Battle & { spent: PlannedSpent } {
  const n = kind === 'probe' ? 2 : kind === 'fires' ? 2 : Math.min(4, Math.max(2, Math.round(size / 3)));
  // the seed whose fight the family wins fastest with fewest rounds
  let best: ReturnType<typeof planBattle> | null = null;
  for (let i = 0; i < 6; i++) {
    const b = planBattle(structuredClone(s), n, seed * 17 + i * 101, { armed: true, organized: false, grenades: 0, rockets: 0, ...(raid !== undefined ? { raid } : {}) });
    if (!best || (b.result === 'repelled' || b.result === 'fled' ? b.duration : 1e9) < best.duration) best = b;
  }
  const b = best!;
  const keep = new Set(['alarm', 'lights', 'move', 'shot', 'say', 'cover', 'reload', 'flee', 'snag', 'door', 'fallback', 'carry']);
  const events: BattleEvent[] = b.events
    .filter(e => keep.has(e.kind))
    .map(e => (e.kind === 'shot' ? { ...e, hit: false } : e))
    .slice(0)
    .filter(e => e.t < 70);
  const end = Math.max(25, Math.min(70, ...[events.length ? events[events.length - 1].t + 3 : 25]));
  // raiders break off at the end: a flee for each
  for (const u of b.units) if (u.side === 'raider') events.push({ t: r2(end - 3), kind: 'flee', unit: u.id });
  events.push({ t: end, kind: 'end', result: 'fled' });
  events.sort((a, c) => a.t - c.t);
  // (a pair testing the line stays low: down on a knee whenever they are not on the move)
  const units = kind === 'probe' ? b.units.map(u => (u.side === 'raider' ? { ...u, low: true } : u)) : b.units;
  const spent: PlannedSpent = {};
  for (const [cal, k] of Object.entries(b.spent) as Array<[string, number]>) spent[cal] = Math.round(k * (end / Math.max(1, b.duration)));
  // (the fire they came to light: on the ground a few steps from where they start, on the house side, so the captions' smoke and flames are there to see)
  const men = units.filter(u => u.side === 'raider'), home = units.filter(u => u.side === 'home');
  const mean = (l: readonly BattleUnit[]) => ({ x: l.reduce((a, u) => a + u.x, 0) / l.length, z: l.reduce((a, u) => a + u.z, 0) / l.length });
  let burn: Battle['burn'];
  if (kind === 'fires' && men.length && home.length) { const m = mean(men), h = mean(home), d = Math.hypot(h.x - m.x, h.z - m.z) || 1, ux = (h.x - m.x) / d, uz = (h.z - m.z) / d; burn = [{ x: r2(m.x + ux * 1.1 - uz * 0.7), z: r2(m.z + uz * 1.1 + ux * 0.7) }]; }
  return { night: b.night, units, events, duration: end, spent, ...(burn ? { burn } : {}) };
}
export type PlannedSpent = Record<string, number>;

/**
 * The scene for a stance that wasn't a fight (hide, parley, a warning that worked, a trade for
 * peace): the crew comes up to the gate, says its piece, and goes, or goes through the place.
 * `tone` is the outcome card's: good = they leave, mixed = they leave with something, bad = they
 * go through the house.
 */
export function gateScene(s: GameState, e: Pick<Encounter, 'size' | 'kind' | 'id'>, stance: Stance, tone: 'good' | 'mixed' | 'bad', seed: number, bunker?: { fight: string }): Battle {
  const r = mulberry32(seed * 7717 + 3);
  const { C, at, raw, out } = stage(s, seed, e.id);
  const n = Math.max(2, Math.min(8, e.size));
  const night = isNight(hourOf(s.clock.t));
  const units: BattleUnit[] = [];
  const ev: BattleEvent[] = [];
  const say = (t: number, text: string, who?: string) => ev.push({ t: r2(t), kind: 'say', text, ...(who ? { who } : {}) });
  const adults = s.people.filter((p, i) => !p.kid && s.personState[i]?.needs.died == null);
  const hiding = stance === 'hide' || stance === 'cover';
  const faces = hiding ? [] : adults.slice(0, 2);
  const wall = at(4.5, 0);
  faces.forEach((p, i) => {
    const by = at(4.5, (i - 0.5) * 1.6), x = r2(by.x), z = r2(by.z);
    // (a gate a long way down the drive: they are already most of the way to it when the scene opens)
    const from = out > 3 ? raw(1.5 + out, (i - 0.5) * 1.6) : { x: C.x + (i - 0.5), z: C.z + 0.5 };
    units.push({ id: `h_${p.id}`, side: 'home', personId: p.id, x: r2(from.x), z: r2(from.z), post: 'open' });
    ev.push({ t: 1 + i, kind: 'move', unit: `h_${p.id}`, x, z });
  });
  const start = 34;
  for (let i = 0; i < n; i++) {
    const p = at(start + r() * 4, (r() - 0.5) * 7);
    units.push({ id: `r${i}`, side: 'raider', x: r2(p.x), z: r2(p.z), post: 'open' });
  }
  ev.push({ t: 0, kind: 'alarm', what: (s.stock.dog ?? 0) >= 1 ? 'dog' : 'watch' });
  if (night) ev.push({ t: 2, kind: 'lights' });
  // the approach to the gate in two bounds
  for (let i = 0; i < n; i++) {
    const a = at(12 + r() * 3, (i - (n - 1) / 2) * 1.4), b = at(6 + r() * 2, (i - (n - 1) / 2) * 1.1);
    ev.push({ t: r2(4 + r() * 2), kind: 'move', unit: `r${i}`, x: r2(a.x), z: r2(a.z) });
    ev.push({ t: r2(14 + r() * 3), kind: 'move', unit: `r${i}`, x: r2(b.x), z: r2(b.z) });
  }
  if (hiding) {
    say(16, pickOf(r, ['Anybody here? Lights were on an hour ago.', 'Somebody lives here. Check the house.', 'Garden\'s been worked. Somebody\'s here.']), 'r0');
    if (n > 1) say(18.5, pickOf(r, ['Or they left.', 'Or they\'re watching us right now.', 'Keep your voice down.']), 'r1');
    if (tone === 'bad') {
      say(24, pickOf(r, ['Shop first. Cans, all of it. Fuel too.', 'Load the truck. Anything with a label.']), 'r0');
      for (let i = 0; i < n; i++) { const p = at(1.2 + (i % 3) * 0.6, (i - (n - 1) / 2) * 0.8); ev.push({ t: r2(28 + r() * 8), kind: 'move', unit: `r${i}`, x: r2(p.x), z: r2(p.z) }); }
      if (bunker && bunker.fight !== 'hidden') {
        // they found the way down: the crew gathers at the house, and what is said at the hatch is the scene (the fight below is on the outcome card)
        say(34, pickOf(r, ['Hatch. There\'s a hatch under the rug.', 'Here. Steel door. Somebody\'s down there.', 'Stairs. Under us. Look.']), 'r1');
        say(42, bunker.fight === 'door_held' ? pickOf(r, ['It won\'t move. Forget it.', 'Solid steel. We\'re wasting time.']) : bunker.fight === 'shootout' ? pickOf(r, ['Open it. Go.', 'On three. One at a time.']) : pickOf(r, ['Open it. They\'ve got nothing down there.', 'Get the door. Everybody out.']), 'r0');
      }
      for (let i = 0; i < n; i++) { const p = at(start, (i - 3) * 1.8); ev.push({ t: r2(52 + r() * 8), kind: 'move', unit: `r${i}`, x: r2(p.x), z: r2(p.z) }); }
    } else {
      say(26, pickOf(r, ['Nobody. Empty. Let\'s go.', 'Nothing here. Truck.']), 'r0');
      for (let i = 0; i < n; i++) { const p = at(start, (i - 3) * 1.8); ev.push({ t: r2(30 + r() * 6), kind: 'move', unit: `r${i}`, x: r2(p.x), z: r2(p.z) }); }
    }
  } else if (stance.startsWith('flag_')) {
    // the man under the white flag (sim/parleyChoices.ts): he walks up alone with a white cloth on a stick; what the family does with it decides the rest
    const envoy = 'r0', who = faces[0] ? `h_${faces[0].id}` : undefined, other = faces[1] ? `h_${faces[1].id}` : undefined;
    ev.push({ t: 14, kind: 'flag', unit: envoy });
    const gate = at(6.2, 0), meet = at(5.0, 0);
    ev.push({ t: 15, kind: 'move', unit: envoy, x: r2(gate.x), z: r2(gate.z), walk: true });
    // the rest of the crew waits where it stopped, down on a knee
    for (let i = 1; i < n; i++) { const p = at(11 + r() * 2, (i - (n - 1) / 2) * 1.2); ev.push({ t: r2(15 + r() * 2), kind: 'cover', unit: `r${i}`, x: r2(p.x), z: r2(p.z) }); }
    // the speakers: f the first at the gate, o the second (or the first again), e the envoy, m a man of his crew, x another of his
    const spk = { f: who, o: other ?? who, e: envoy, m: n > 1 ? 'r1' : envoy, x: n > 2 ? 'r2' : n > 1 ? 'r1' : envoy };
    const play = (beats: readonly Beat[]) => { for (const [t, k, text] of beats) say(t, text, spk[k]); };
    play(pickOf(r, [
      [[16, 'f', 'Far enough. Stop there.'], [17.4, 'e', 'I\'m not armed. We just want to...'], [18.2, 'f', 'Stop. I said stop.'], [19.4, 'e', 'Okay. Okay, I\'m stopped.'], [20.8, 'o', 'How many of you?'], [21.5, 'm', 'Six. Tell him, Mack.']],
      [[16, 'o', 'Somebody\'s coming up the drive. One man. White cloth.'], [17.2, 'f', 'Hold your fire. Hold it.'], [18.4, 'e', 'Hey! Don\'t shoot! I want to talk!'], [19.6, 'f', 'Then talk. From there.'], [20.8, 'e', 'From here? That\'s a long way to shout.'], [21.6, 'f', 'Shout, then.']],
      [[16, 'f', 'White cloth. Who is he?'], [17.5, 'o', 'Don\'t know. Hands look empty.'], [18.7, 'e', 'Can I come closer?'], [19.7, 'f', 'No.'], [20.5, 'e', 'Okay. Okay. Is there anybody else I can...'], [21.4, 'f', 'You\'re talking to me.']],
    ] as Beat[][]));
    if (stance === 'flag_pay') {
      play(pickOf(r, [
        [[22.1, 'f', 'Here. That\'s what you asked for. Go.'], [23.4, 'e', 'That\'s... that\'s all of it?'], [24.4, 'f', 'It\'s what you asked for.'], [25.5, 'm', 'Take it, Mack. Come on.']],
        [[22.1, 'f', 'Take it. Don\'t come back.'], [23.3, 'e', 'Thank you. I mean it.'], [24.5, 'f', 'Just go.']],
      ] as Beat[][]));
      if (who) ev.push({ t: 23, kind: 'move', unit: who, x: r2(meet.x), z: r2(meet.z), walk: true });
      ev.push({ t: 26, kind: 'loot', by: envoy, what: 'food and fuel', n: 1, from: 'yard' });
      say(27.4, pickOf(r, ['That\'s fair. You won\'t see us again.', 'Okay. Okay. We\'re going.', 'We\'re going. We\'re going now.']), envoy);
      for (let i = 0; i < n; i++) { const p = at(start, (i - 3) * 1.8); ev.push({ t: r2(30 + r() * 5), kind: 'move', unit: `r${i}`, x: r2(p.x), z: r2(p.z) }); }
      if (who) ev.push({ t: 29, kind: 'move', unit: who, x: r2(wall.x), z: r2(wall.z), walk: true });
    } else if (stance === 'flag_pass') {
      play(pickOf(r, [
        [[22.1, 'f', 'You want the road. Take it.'], [23.2, 'e', 'Just the road? That\'s all?'], [24.2, 'f', 'Past the fence, not near it.'], [25.6, 'e', 'Single file. Eyes front.'], [27, 'm', 'Is this a trick?'], [28, 'e', 'Quiet. Walk.']],
        [[22.1, 'o', 'Let them by. Nobody shoots.'], [23.3, 'e', 'You mean it?'], [24.3, 'f', 'Keep to the road.'], [26, 'e', 'Eyes front. Nobody looks at the house.']],
      ] as Beat[][]));
      for (let i = 0; i < n; i++) { const a = at(11, 7 + i * 0.7), b = at(11, -9 - i * 0.7); ev.push({ t: r2(24 + i * 0.8), kind: 'move', unit: `r${i}`, x: r2(a.x), z: r2(a.z), walk: true }); ev.push({ t: r2(34 + i * 1.2), kind: 'move', unit: `r${i}`, x: r2(b.x), z: r2(b.z), walk: true }); }
    } else if (stance === 'flag_bluff') {
      play(pickOf(r, [
        [[22.1, 'f', 'Look at the wall. The tower. Count us.'], [23.4, 'e', '...I count a tower. One.'], [24.5, 'o', 'Count again.']],
        [[22.1, 'f', 'You see the barn? The roof? There\'s more of us than you think.'], [23.5, 'e', 'You\'re saying that to scare me.'], [24.6, 'o', 'Am I?']],
      ] as Beat[][]));
      // the defenders show themselves along the wall: more of them than the crew saw
      [who, other].forEach((id, i) => { if (!id) return; const p = at(4.6, (i ? 3.5 : -3.5)); ev.push({ t: 21 + i, kind: 'move', unit: id, x: r2(p.x), z: r2(p.z) }); });
      say(27, tone === 'good' ? pickOf(r, ['Too many. Back to the truck.', 'Okay. Okay, we\'re leaving. Nobody shoot.']) : pickOf(r, ['They\'re bluffing. Probably.', 'They\'re bluffing. ...Probably. Hold here.']), envoy);
      for (let i = 0; i < n; i++) { const p = at(start, (i - 3) * 1.8); ev.push({ t: r2(30 + r() * 5), kind: 'move', unit: `r${i}`, x: r2(p.x), z: r2(p.z) }); }
    } else {
      // flag_shoot: someone shoots the man under the flag. It is not a fight yet; it is a murder in the road, and the crew runs for cover
      if (who) { ev.push({ t: 22, kind: 'shot', from: who, to: envoy, hit: true }); }
      ev.push({ t: 22.2, kind: 'death', unit: envoy, executed: true });
      say(22.8, 'Mack? Mack!', 'r1');
      say(23.6, 'He had a flag! He had a white flag!', 'r1');
      say(24.2, 'Get down! Down!', 'r2');
      say(25.2, 'Back to the truck. Go. Go!', 'r2');
      for (let i = 1; i < n; i++) { const p = at(start, (i - 3) * 1.8); ev.push({ t: r2(26 + r() * 4), kind: 'move', unit: `r${i}`, x: r2(p.x), z: r2(p.z) }); }
    }
  } else {
    const who = faces[0] ? `h_${faces[0].id}` : undefined;
    const line = stance === 'neg_toll' ? 'Here. That\'s what we can spare. Take it and go.' : stance === 'neg_aid' ? 'There\'s food on the fence post. Eat. Then move on.' : stance === 'neg_redirect' ? 'Next place up the road has more than we do. Try there.' : stance === 'warn' ? 'This is private property. Turn around.' : stance === 'trade' ? 'We can trade. Nobody has to get hurt.' : stance === 'parley' ? 'What do you need? Stay where you are.' : 'Stay where you are.';
    say(18, line, who);
    if (stance === 'neg_toll' || stance === 'neg_aid' || stance === 'neg_redirect') {
      say(19.6, pickOf(r, ['What? Say that again.', 'Wait. Which one of you is in charge?', 'That\'s it?']), 'r0');
      say(21, stance === 'neg_aid' ? pickOf(r, ['Thank you. God. Thank you.', 'Is it... can the kids have some?']) : stance === 'neg_toll' ? pickOf(r, ['That\'ll do. We were never here.', 'That\'s less than we asked. ...It\'ll do.']) : pickOf(r, ['Up the road? How far?', 'How far up the road? Is it guarded?']), 'r0');
      if (n > 1) say(22.6, pickOf(r, ['Don\'t thank them. Just go.', 'Mack. Mack, come on.']), 'r1');
      say(27, stance === 'neg_redirect' ? 'Come on. Truck.' : 'Let\'s go. Nobody talks about this.', 'r0');
    } else {
      say(19.4, pickOf(r, ['Who? Me?', 'What do we need? Food. We\'re hungry. That\'s all.', 'We don\'t want trouble.']), 'r0');
      say(21, tone === 'bad' ? pickOf(r, ['Open the gate. Last time.', 'Open it. I mean it.']) : pickOf(r, ['We\'re not looking for trouble. Whatever you can spare.', 'Easy. We can talk.']), 'r0');
      if (who) say(22.4, pickOf(r, ['Talk, then. Stay there.', 'We\'re not opening anything.']), who);
      if (n > 1) say(23.6, pickOf(r, ['He\'s lying.', 'Just ask him again.']), 'r1');
      say(27, tone === 'good' ? pickOf(r, ['Forget it. Not worth it. Come on.', 'They\'re ready for us. Truck.']) : pickOf(r, ['Put it by the gate. We go. Slow.', 'Put it down there. Then we go.']), 'r0');
    }
    for (let i = 0; i < n; i++) { const p = at(start, (i - 3) * 1.8); ev.push({ t: r2(32 + r() * 6), kind: 'move', unit: `r${i}`, x: r2(p.x), z: r2(p.z) }); }
  }
  const duration = 64;
  ev.push({ t: duration, kind: 'end', result: tone === 'bad' ? 'breached' : 'fled' });
  ev.sort((a, c) => a.t - c.t);
  return { night, units, events: ev, duration };
}

/**
 * A break-in that isn't a fight (shouting, or hiding on the phone with dispatch): the intruders are
 * in the house, go through it, and go out to the road. `tone` good = they run, bad = they take things.
 */
export function breakInScene(s: GameState, e: Pick<Encounter, 'size'>, stance: Stance, tone: 'good' | 'mixed' | 'bad', seed: number): Battle {
  const r = mulberry32(seed * 6113 + 5);
  const { C, at } = stage(s, seed, 'break_in');
  const n = Math.max(1, Math.min(3, e.size));
  const units: BattleUnit[] = [];
  const ev: BattleEvent[] = [];
  const say = (t: number, text: string, who?: string) => ev.push({ t: r2(t), kind: 'say', text, ...(who ? { who } : {}) });
  for (let i = 0; i < n; i++) { const p = at(2.2 + r(), (i - (n - 1) / 2) * 1.2); units.push({ id: `r${i}`, side: 'raider', x: r2(p.x), z: r2(p.z), post: 'open' }); }
  ev.push({ t: 0, kind: 'alarm', what: (s.stock.dog ?? 0) >= 1 ? 'dog' : 'watch' });
  if (stance === 'shout') {
    ev.push({ t: 2, kind: 'lights' });
    say(3, 'Lights on! I\'m on the phone with the sheriff!');
    say(4.6, 'What? Who said that?', 'r0');
    say(5.4, 'Upstairs. He said sheriff.', n > 1 ? 'r1' : 'r0');
    say(6.4, 'Shit. Go, go. Out!', 'r0');
  } else {
    say(5, 'Quiet. Kitchen first. Look for guns.', 'r0');
    say(18, 'Laptop. Tools in the shop. Come on.', 'r0');
  }
  for (let i = 0; i < n; i++) {
    const door = at(0.5 + i * 0.4, (i - 1) * 0.7), out = at(36, (i - 1) * 2);
    ev.push({ t: r2(stance === 'shout' ? 3 + r() : 8 + r() * 4), kind: 'move', unit: `r${i}`, x: r2(door.x), z: r2(door.z) });
    ev.push({ t: r2(stance === 'shout' ? 8 + r() * 2 : tone === 'bad' ? 24 + r() * 6 : 16 + r() * 4), kind: 'move', unit: `r${i}`, x: r2(out.x), z: r2(out.z) });
  }
  void C;
  const duration = stance === 'shout' ? 30 : 46;
  ev.push({ t: duration, kind: 'end', result: tone === 'bad' ? 'breached' : 'fled' });
  ev.sort((a, c) => a.t - c.t);
  return { night: true, units, events: ev, duration };
}
