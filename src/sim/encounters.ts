/**
 * People at the gate (GDS §4–5, decided with the user): named neighbor
 * households, arrivals asking to be taken in, and groups that come for what
 * you have. Combat is abstract: an encounter shows a dossier, the player
 * picks a stance (hide / parley / warn off / defend / trade), and the sim
 * resolves it from detection, deterrence, defense and people; the result is
 * a short vignette card.
 *
 * Visibility is a threat-type matrix: a fortress look deters opportunists
 * and draws organized groups; staying unseen avoids both but deters no one
 * who finds you. Gate choices move a humanity track the report card grades.
 *
 * The escape tunnel is never a way in (perimeter.canEnter): no outcome here
 * ever reaches the family through it. Pure and seeded.
 */
import { withKnownWalls } from './perimeter';
import { BUNKER_ENTRANCES } from './bunkerEntrances';
import { SMALL, coverOffered } from './smallFamily';
import { survivalDay } from './survivalCards';
import { dilemmaDay } from './dilemmas';
import { crewCeiling, savageHeld, trackHeld, waveHeads } from './crewCeiling';
import { bunkerFindChance, claustrophobia, drainStores, entranceOf, hideSupplies, resolveFound, stayDays, type BunkerResult } from './bunkerHide';
import { leaveAftermath } from './aftermath';
import { planOpener, scoutSpotted } from './raidOpeners';
import { FAIR, gentleCozy, gentleFirstWave } from './raidFairness';
import { raiderName } from './raiderStory';
import { captureOdds, driveOffDeters, type ScoutPlan } from './scoutPlans';
import { SHOOT_ENVOY_HUMANITY, asksPassage, bluffOdds, refusedAngry, shootEnvoy } from './parleyChoices';
import { crewKindOf } from './surrender';
import { nobodyHome } from './orphans';
import { ringPoints } from './rings';
import { terrainPoints } from './terrainFx';
import { mulberry32, pick } from './rng';
import { diffOf, type Difficulty } from './difficulty';
import { HOSTILE, WAVE, crewFactor, lullOf, thinOf, kitLevel, nextWaveDay, waveEndDay, phaseOf, waveDossier, warningSign, type WaveState } from './waves';
import { adaptation, adaptedHeads, defensiveStrength, adaptLevel, ADAPT, belowExtra, cadenceFactor, findBonus, followDays, probeHeads, probes, sinceHit, torchBonus, whyBigger } from './adaptive';
import { logGate } from './nag';
import { daysOfFood } from './needs';
import { recoverDay, inCalm, noteWave, wordDay, type Recover } from './recovery';
import { forewarned } from './radio';
import { gearPosture } from './gear';
import { domeRead } from './dome/watched';
import { domeBarrier } from './dome/siege';
import { domeImmune, shelterLine, type OutsideThreat } from './domeShelter';
import { grudgeCrewHands } from './neighborGrudge';
import { fxEncounterWeights, fxMakeExtra, fxResolveExtra, isExtraRaid } from './disasterFx';
import { deterrence, turnBackChance, lootPoints, lootK } from './deterrence';
import { fogSightK } from './fogFx';
import { fenceHold, watchDetection } from './daily';
import { armed, firepower } from './armory';
import { towerPosture } from './towers';
import { raiseAlert } from './lights';
import { applyBattle, planBattle, type RaiderTemper } from './battle';
import { breakInDay, resolveBreakIn } from './breakins';
import type { Aftermath, Prisoner } from './aftermath';
import { isHome } from './blueprints';
import { log } from './economy';
import { burnStructure, isFinished } from './construction';
import { raidPressure } from './opsec';
import { stageAttention } from './stageAttention';
import { PERIMETER, holdScale, peopleBlock, runFinished, runGrowth, wallLength } from './perimeter';
import { weakPenalty } from './wallTops';
import { gatePosture } from './gateSecurity';
import { enclosure } from './enclosure';
import { isTalk, talkRoll } from './negotiation';
import { addBurnScar, applyRaidDamage, damagePenalty } from './raidDamage';
import { contagion, infect } from './effects';
import type { Person, SkillId } from './family';
import { dayIndex, hourOf, type GameState } from './state';
import { MATERIALS, type MaterialId, type Stock } from './materials';
import type { Battle } from './battleTypes';
import { ruleWatch } from './rules';
import { gateLead, isAway, recordBattle, resolveRansom, type RansomTerms } from './rescue';
import { defenders } from './pact';
import { genSound, glowFactor } from './blackout';
import { chimneyPoints, nightNoiseTotal } from './stealth';
import { boltPassages, passageEntry } from './compounds';
import { resolveDigWarning } from './tunnelers';
import { addTool, stealTools, SWAP_KINDS, TOOLS, type ToolKind } from './tools';
import { resolveKin } from './kin';
import { sentenceName } from './kindName';
import type { StayKind } from './joinerHome';
import { emptyLooting, emptyNow, resolveMoveIn, resolveStranded } from './weekender';
import { raidTakesVehicles } from './vehicles';
import { practice } from './skills';
import { turbineNoise } from './renewables';
import { villageWatch } from './outposts';
import { guardPosture, resolveGuardStay } from './guards';
import { isGuardUnit } from './defenseTune';
import { hardness, opportunistK } from './reputation';
import { resolveInsider } from './insider';
import { resolveTrialEnd, startTrial, trialDay, type Character, type TrialCamp } from './trial';
import { vetArrival } from './gateVetting';
import { admitNewcomers, resolveShelter, strangerArrival, type Extras, type ShelterWhy } from './newcomers';
import { gallonsText } from './units';
import { pluralize, familyLabel, listText, materialCount, pluralSurname } from './words';
import { heldCost } from './raidFacts';
import { prepPosture } from './roadWarn';
import { markKind, takeMark } from './roadPassers';
import { letGoCard } from './catCare';
import { familyCard, familyCardStale } from './familyChoices';
import { lineFactor } from './watchcraft';
import { peaceRoadOpen, quietBetweenEras, resolveSeasonal, seasonalDay } from './seasonalEncounters';
import { once } from './readOnce';

// ─────────────────────────────────────────────────────────────────────────
// Neighbors
// ─────────────────────────────────────────────────────────────────────────

export type NeighborKind = 'old_farmer' | 'young_family' | 'prepper' | 'widow' | 'ranch' | 'loner';
export interface Neighbor {
  id: string;
  name: string;
  kind: NeighborKind;
  /** −100 (feud) … 100 (allies). */
  disposition: number;
  members: number;
  /** Direction and road distance (km), for flavor and how fast help comes. */
  dir: 'north' | 'south' | 'east' | 'west';
  km: number;
  /** Ham radio / CB: on the neighborhood net (warnings, help). */
  radio: boolean;
  /** Their own skill: what they're good for in a trade or a pinch. */
  skill: SkillId;
  status: 'home' | 'left' | 'gone' | 'joined';
}

const NEIGHBOR_NAMES = ['Henderson', 'Kowalski', 'Bauer', 'Ortiz', 'Lindqvist', 'McAllister', 'Petersen', 'Running Horse', 'Delgado', 'Whitaker', 'Novak', 'Brennan'];
const NEIGHBOR_KINDS: Array<[NeighborKind, SkillId, number]> = [
  ['old_farmer', 'gardener', 40], ['young_family', 'teacher', 20], ['prepper', 'radio', 0], ['widow', 'medic', 30], ['ranch', 'hunter', 25], ['loner', 'mechanic', -10],
];
export const NEIGHBOR_BLURB: Record<NeighborKind, string> = {
  old_farmer: 'Farmed here fifty years. Knows the weather and the soil; slow to trust.',
  young_family: 'Moved out from the city two years ago. Willing, green, scared.',
  prepper: 'Has a radio mast and a locked gate. Will trade, won\'t share.',
  widow: 'A retired nurse living alone since her husband passed.',
  ranch: 'Cattle and hay on the bench. Good shots, good with stock.',
  loner: 'Keeps to himself up the gully. Fixes anything with an engine.',
};

/** 4–6 households around the place (user), deterministic per seed. */
export function generateNeighbors(seed: number): Neighbor[] {
  const r = mulberry32(seed * 6151 + 3);
  const n = 4 + Math.floor(r() * 3);
  const names = [...NEIGHBOR_NAMES].sort(() => r() - 0.5);
  const kinds = [...NEIGHBOR_KINDS].sort(() => r() - 0.5);
  const dirs = ['north', 'south', 'east', 'west'] as const;
  return Array.from({ length: n }, (_, i) => {
    const [kind, skill, base] = kinds[i % kinds.length];
    return {
      id: `n${i + 1}`, name: `the ${pluralSurname(names[i])}`, kind, skill,
      disposition: base + Math.round((r() - 0.5) * 30),
      members: kind === 'young_family' ? 4 : kind === 'widow' || kind === 'loner' ? 1 : 2 + Math.floor(r() * 3),
      dir: dirs[Math.floor(r() * 4)], km: Math.round((0.8 + r() * 4) * 10) / 10,
      radio: kind === 'prepper' || r() < 0.35,
      status: 'home' as const,
    };
  });
}

// ─────────────────────────────────────────────────────────────────────────
// How the place looks and holds
// ─────────────────────────────────────────────────────────────────────────

export interface Posture {
  /** 0–100: how much it shows (buildings, lights at night, the generator, smoke). */
  visibility: number;
  /** 0–100: walls and the look of a place that will fight. */
  fortress: number;
  /** 0–100: how well the line holds people out. */
  barrier: number;
  /** 0–100: how early they're seen (walls you can see over, dogs/alarms later, a watch). */
  detection: number;
  /** Fighting adults, and how well armed (guns with ammo, skill, condition: 0.6 bare hands … ~1.6 well armed and trained). */
  fighters: number;
  armed: boolean;
  firepower: number;
  /** A bunker to hide in. */
  bunker: boolean;
  /** A guard dog's bark (warns them off), a safe room to hide in. */
  deter?: number;
  /** Signs of a live electric fence (and, later, of armed response): they deter opportunists only, never an organized crew (sim/wallTops.ts). */
  signs?: number;
  safeRoom?: boolean;
}

export const postureOf = (s: GameState): Posture => once(s, 'postureOf', () => postureNow(s));
function postureNow(s: GameState): Posture {
  const fin = s.structures.filter(isFinished);
  const homes = fin.filter(st => isHome(st.kind));
  const lit = s.utilities.lit.some(id => homes.some(h => h.id === id));
  const surface = fin.filter(st => !st.kind.startsWith('bunker_')).length;
  const visibility = Math.min(100, 12 + surface * 5 + (lit ? 18 * glowFactor(s) : 0) + (s.utilities.report.genKwh > 0.1 ? 15 * genSound(s) : 0) + (homes.length ? 8 : 0) + turbineNoise(s) + chimneyPoints(s) + nightNoiseTotal(s));
  // the line: barrier runs weighted by how much they stop people, against a ring of ≈ 240 m
  const line = enclosure(s);
  const domeLook = domeRead(s, 0);   // a dome is seen from the road and reads as a fortress (sim/dome/watched.ts; its attraction, which needs the road's hardness, is read in whoComes)
  let held = 0, look = 0, wall = 0;
  for (const r of s.perimeter) {
    const d = PERIMETER[r.kind];
    if (!runFinished(r) || d.blocks.people <= 0) continue;
    if (line.onLine.has(r.id)) { look += wallLength(r) * (d.height > 0.35 ? 1 : 0.3) * runGrowth(r, s.clock.t); continue; }   // the property line holds by whether it is closed (sim/enclosure.ts)
    const g = runGrowth(r, s.clock.t), len = wallLength(r);
    held += len * Math.max(0, peopleBlock(s, r) - weakPenalty(s, r)) * holdScale(r.kind) * g;   // (walls matter) times the tier's toughness: a palisade is not a concrete wall
    wall += len * g;
    look += len * (d.height > 0.35 ? 1 : 0.3) * g;
  }
  // a ring around the compound, or a closed line around the whole property (gaps, open gates and an unbarred creek let them in)
  // (balance pass) the ring needs ≈ 40 units of wall to close, and how good it is decides the rest: a ring of woven wire holds 50, a steel one 93,
  // so every tier up the chain raises the number (it used to be held / 40, which any 80 units of woven wire already maxed out)
  const ringQuality = wall > 0 ? held / wall : 0;
  const barrier = Math.max(0, Math.max(Math.min(1, wall / 40) * ringQuality * 100, line.barrier, domeBarrier(s, homes[0] ?? { x: 1e9, z: 1e9 })) * fenceHold(s) * lineFactor(s) - damagePenalty(s)), fortress = Math.min(100, look / 40 * 100 + (domeLook?.lookPts ?? 0));
  // anyone away (a rescue, a run, the market) isn't on the line
  const here = (i: number) => s.personState[i]?.needs.died == null && !isAway(s, s.people[i].id);
  const adults = s.people.filter((p, i) => !p.kid && here(i));
  const guards = guardPosture(s);   // contract guards at the gate (sim/guards.ts)
  const fighters = adults.length + s.people.filter((p, i) => p.kid && p.age >= 15 && here(i)).length * 0.5 + guards.fighters;
  const watch = Math.max(0, ...adults.map(p => p.skills.hunter));
  const radioNet = s.neighbors.some(n => n.radio && n.status === 'home' && n.disposition > 30);
  const gear = gearPosture(s, fighters);
  const tw = towerPosture(s);
  // fog (sim/fog.ts) takes what the eyes add: the watch's own score, the towers' view and the posted guard (the gear's share is already in gear.detection)
  const kEye = fogSightK(s, 'eye');
  const pre = prepPosture(s);
  const detection = Math.min(100, pre.detection + 25 + (watch * 5 + tw.detection + watchDetection(s)) * kEye + (radioNet ? 20 : 0) + (barrier > 50 ? 10 : 0) + gear.detection + guards.detection + forewarned(s) + villageWatch(s) + ruleWatch(s));
  return { visibility: Math.min(100, visibility + gear.visibility + tw.visibility + (domeLook?.visibilityPts ?? 0)), fortress, barrier: Math.min(100, barrier + gear.barrier + pre.barrier), detection, fighters: fighters + pre.fighters, deter: gear.deter, signs: gear.signs, safeRoom: gear.safeRoom, armed: armed(s), firepower: firepower(s) * gear.fight * tw.fire, bunker: fin.some(st => BUNKER_ENTRANCES.includes(st.kind)) };
}

// ─────────────────────────────────────────────────────────────────────────
// Encounters
// ─────────────────────────────────────────────────────────────────────────

export type EncounterKind = 'insider' | 'guard_stay' | 'arrival' | 'looters' | 'gang' | 'refugees' | 'requisition' | 'neighbor_help' | 'trader' | 'horde' | 'patrol' | 'militia' | 'break_in' | 'ransom' | 'trial_end' | 'tunnelers' | 'kin' | 'shelter' | 'move_in' | 'stranded' | 'seasonal';
export type Stance = 'hide' | 'cover' | 'parley' | 'warn' | 'defend' | 'trade' | 'take_in' | 'trial' | 'turn_away' | 'call_911' | 'shout' | 'confront' | 'pay' | 'refuse' | 'ambush' | 'flood' | 'collapse' | 'counter_hold' | 'counter_fall' | 'seal' | 'ignore' | 'build_first' | 'move_sell' | 'move_keep' | 'move_lease' | 'hold_on' | 'drive_now' | 'back_roads' | 'resupply' | 'dismiss' | 'neg_toll' | 'neg_aid' | 'neg_redirect' | 'flag_pay' | 'flag_pass' | 'flag_bluff' | 'flag_shoot' | 'opt_a' | 'opt_b' | 'opt_c' | 'opt_d';

export interface Encounter {
  /** A neighbor household, sore over a debt, rides with this crew (sim/neighborGrudge.ts). */
  grudge?: string;
  id: string;
  kind: EncounterKind;
  day: number;
  /** Who: a line for the dossier. */
  title: string;
  dossier: string[];
  size: number;
  armed: boolean;
  /** 0–100 how strong they are in a fight. */
  strength: number;
  /** Arrivals: who they are (taken in → join the family). */
  people?: Person[];
  /** What they bring (arrivals, traders) or want. */
  brings?: Partial<Stock>;
  /** A trader with a used tool for sale (instead of stores). */
  toolBrings?: ToolKind;
  wants?: Partial<Stock>;
  neighbor?: string;
  stances: Stance[];
  /** Raiders: what kind of people they are (battle.ts RaiderTemper); the dossier may or may not say. */
  temper?: RaiderTemper;
  /** How the raid begins (sim/raidOpeners.ts: scouts, a white-flag demand, an ambush of the people at work outside, a diversion). Rolled once when the raid is made; save v88. Absent: the plain way. */
  opener?: import('./raidOpeners').Opener;
  /** The plan chosen for scouts the watch spotted (sim/scoutPlans.ts). Set on the staged copy by the cutscene; read and cleared by `resolve`: never saved. */
  scoutPlan?: import('./scoutPlans').ScoutPlan;
  /** A crew's terms for a taken child (sim/rescue.ts). */
  ransom?: RansomTerms;
  /** The end of a month's trial: which camp (sim/trial.ts). */
  trial?: string;
  /** A crew coming back to a place they found empty and stripped. */
  back?: boolean;
  /** A crew a scout sent for (`scoutCrew`): more of them, and they look where the family hides and keeps things. */
  scouted?: string;
  /** Tunnelers (sim/tunnelers.ts): found digging under the wall (`warning`, the window to act), or up inside it (`inside`). */
  /** A contract guard asking to stay on when the world ends (sim/guards.ts): his id on the payroll. */
  guardId?: string;
  /** A guard or joiner working for someone else (sim/insider.ts): who. */
  suspect?: { kind: 'guard' | 'joiner'; id: string; name: string };
  /** A raid a bought guard opened the gate for: his name. The wall is already down when they come (sim/insider.ts). */
  insiderHelp?: string;
  /** A relative asking to join (sim/kin.ts): the savings they bring, and whether it is after the hit. */
  kin?: { savings: number; late: boolean };
  /** Strangers (sim/newcomers.ts): which kind of person, what they really are (hidden), what they say, the questions asked so far, what you noticed, a wound, tools and dogs they bring. */
  arche?: string;
  secret?: Character;
  said?: string[];
  asked?: number;
  tells?: string[];
  hurt?: { who: string; what: string; sev: number };
  extras?: Extras;
  /** Joiners (sim/joinerHome.ts): where they will sleep (the chosen option on the card; absent: the default), and whether the player will pick the pad for a rig. */
  stay?: StayKind;
  placeRig?: boolean;
  /** A neighbor household asking to shelter (or, for `settle`, to stay for good). */
  shelter?: { nid: string; why: ShelterWhy; days: number; settle?: boolean };
  dig?: { phase: 'warning' | 'inside'; id: string; /** Days left in the dig when it was found. */ lead: number; by?: string; /** The dome link the crew is digging toward (sim/dome/linkDefense.ts). */ link?: string };
  /** Hardcore (sim/adaptive.ts): how far this crew has learned the place, 0-1 (set when they are rolled; the battle and the gate card's odds read it). */
  adapt?: number;
  /** Hardcore: two or three men sent to test the wire; the crew they report to is `probe` (it turns up within a week or so, knowing where the line is thin). */
  probe?: { kind: EncounterKind; size: number; armed: boolean; temper?: RaiderTemper };
  /** The siege-wave clock (sim/waves.ts): which wave this crew is (1-based). */
  wave?: number;
  /** A seasonal card or a chain card (sim/seasonalEncounters.ts): its answers and who it is about. */
  seasonal?: import('./seasonalEncounters').SeasonalCard;
}

/** Crews that plan, carry more and might bring explosives (battle.ts `organized`). */
export const ORGANIZED: ReadonlySet<EncounterKind> = new Set(['gang', 'militia', 'patrol', 'requisition', 'tunnelers']);
/** A crew that found the place empty and stripped it: they know it's lived in and come back sooner. */
export interface ComeBack { kind: EncounterKind; size: number; armed: boolean; temper?: RaiderTemper; until: number; /** A scout who walked out and told them how the place lies (sim/newcomers.ts). */ guide?: string; /** A guard who sold the gate: the raid comes in with the wall down (sim/insider.ts). */ insider?: string; /** The crew the scout's report brought: bigger, and they know where the hides are. */ scouted?: boolean; /** The crew a probing raid reported to (sim/adaptive.ts). */ probed?: boolean }

/** What a betraying scout's report is worth to the crew: more hands, and they know where to look for the hide, the hatch and the stores below. */
export const SCOUT_CREW_BONUS = 2;
export const SCOUT_HIDE_BONUS = 25;
export const SCOUT_HATCH_FOUND = 3;
export const SCOUT_BELOW_EXTRA = 0.3;
/** A scout walked out: a crew is sent for the place, larger than a gang it would otherwise have met, knowing how it lies. */
export function scoutCrew(s: GameState, guide: string, r: () => number): void {
  const day = dayIndex(s.clock.t);
  const size = 5 + Math.floor(r() * 5) + SCOUT_CREW_BONUS + Math.floor(r() * 2);
  s.gate.comeBack = { kind: 'gang', size, armed: true, temper: 'hard', until: day + 40, guide, scouted: true };
  s.gate.next = Math.min(s.gate.next < 0 ? day + 6 : s.gate.next, day + 3 + Math.floor(r() * 6));
}

/**
 * How ruthless a crew is. Most are desperate people after food; some will kill
 * a wounded man to save a bullet; a few are what's left when it never comes
 * back (The Road, Mad Max): they leave nobody and take the children. The
 * longer and the more permanent the collapse, the more of those there are.
 */
export function raiderTemper(s: GameState, kind: EncounterKind, r: () => number): RaiderTemper {
  const d = s.disaster;
  const months = d.kind ? Math.max(0, (s.clock.t - d.hitAt) / 30) : 0;
  const permanence = d.fate === 'never' ? 1 : d.fate === 'partial' ? 0.5 : 0.2;
  const grim = permanence * Math.min(1, months / 12);
  const savage = (kind === 'gang' ? 0.06 : kind === 'militia' ? 0.02 : 0.02) + 0.3 * grim * (kind === 'gang' ? 1.2 : 0.7);
  const hard = 0.15 + 0.35 * grim;
  const u = r();
  if (u < savage && savageHeld(s)) return 'hard';   // (Hardcore's first year: sim/crewCeiling.ts HARD_OPEN)
  return u < savage ? 'savage' : u < savage + hard ? 'hard' : 'desperate';
}
const TEMPER_SIGN: Record<RaiderTemper, string[]> = {
  savage: ['There\'s something tied to the grille of the lead truck. It used to be a person.', 'Smoke from the Hendersons\' place two days ago. Nobody\'s seen the Hendersons since.', 'On the radio: a crew working the valley that leaves nobody standing. Kids missing from two farms.'],
  hard: ['They shot a man at the feed store who wouldn\'t give up his truck.', 'Hard men. They\'ve done this before.'],
  desperate: ['Thin, dirty, scared. More hungry than mean.', ''],
};

export interface Outcome { title: string; text: string; tone: 'good' | 'mixed' | 'bad'; lines: string[]; /** Hiding in the bunker: what happened below (sim/bunkerHide.ts); the cutscene reads it. */ bunker?: BunkerResult }

export interface GateState {
  /** Waiting for the player's stance (the game pauses). */
  pending: Encounter | null;
  /** The last result card (dismissed by the UI). */
  card: Outcome | null;
  /** Humanity: the family's sense of who they still are (0–100), and the tallies the report card reads. */
  humanity: number;
  tookIn: number;
  turnedAway: number;
  raidsHeld: number;
  raidsLost: number;
  /** Government after the collapse: help (aid, order back sooner) or hindrance (checkpoints, requisition). Rolled per run. */
  government: 'help' | 'hindrance';
  /** Day index of the last check, and the next encounter day. */
  day: number;
  next: number;
  history: Array<{ day: number; kind: EncounterKind; stance: Stance; tone: Outcome['tone'] }>;
  /** Talks held at the gate (sim/negotiation.ts; save v85): how many, how they ended. */
  talks?: { held: number; settled: number; ambushed: number; refused: number };
  /** The last fight at the compound, for playback (optional; not migrated). */
  battle?: Battle;
  /** The family's standing and timed orders for the fight being staged (sim/raidOrders.ts). Set on the staged copy by the cutscene, read and cleared by `resolve`: never saved. */
  orders?: import('./raidOrders').RaidOrder[];
  /** Where the guards look arrivals over when the household holds several rings (sim/gateVetting.ts); absent: nowhere. */
  vet?: import('./gateVetting').VetPolicy;
  /** The looks made on this day (they tie up the guards: sim/gateVetting `vetAttention`). */
  vetBusy?: { day: number; n: number };
  /** Raiders left wounded / dead on the drive after a fight the family won: a decision is waiting (sim/aftermath.ts). */
  aftermath?: Aftermath | null;
  /** Raiders held prisoner. */
  prisoners?: Prisoner[];
  /** Tallies: wounded raiders patched up and let go; executed. */
  mercy?: number;
  executed?: number;
  /** 0–1: word that this place shoots back (raids thin out); fades over months. */
  respect?: number;
  /** A prisoner told you how his crew comes in: they're spotted sooner. */
  forewarned?: boolean;
  /** Arrivals camped outside the wall on a month's trial (sim/trial.ts). */
  camps?: TrialCamp[];
  /** A crew that found nobody home and means to come back (they know someone lives here). */
  comeBack?: ComeBack | null;
  /** A raid rolled for today that has not arrived yet: it reaches the gate at `at` (game days), at its hour of the night or day (sim/siege.ts). */
  incoming?: { e: Encounter; at: number; /** When it was sighted (game days): the road draws the approach from here (sim/roadLead.ts). Absent on a raid, which is seen over the last LEAD days. */ from?: number; /** The family has seen them coming (game time; sim/roadWarn.ts). */ seen?: number } | null;
  /** Hardcore: the day of the last probing raid (sim/adaptive.ts). */
  lastProbe?: number;
  /** The siege-wave clock (sim/waves.ts): waves so far. Absent on a save from before v82: raids stay random. */
  waves?: WaveState;
  /** Seasonal encounters and the chains that carry state forward (sim/seasonalEncounters.ts; save v119). Absent: none yet. */
  seasonal?: import('./seasonalEncounters').SeasonalState;
  /** When the last quiet-year card went up (sim/quietCards.ts; save v164). Absent: none yet. */
  quiet?: import('./quietCards').QuietClock;
  /** Attrition recovery (sim/recovery.ts): the rebuilding window after a held wave and the families who come because word got out. Absent before v118. */
  recover?: Recover;
}

export function newGate(seed: number): GateState {
  const r = mulberry32(seed * 811 + 5);
  return { pending: null, card: null, humanity: 70, tookIn: 0, turnedAway: 0, raidsHeld: 0, raidsLost: 0, government: r() < 0.5 ? 'help' : 'hindrance', day: -1, next: -1, history: [], aftermath: null, prisoners: [], camps: [], comeBack: null, incoming: null, waves: { n: 0 } };
}

/** How often someone comes (days between), from law and order outside and how much the place shows. */
export function cadence(s: GameState, p: Posture): number {
  const law = s.disaster.tracks.law;
  // playtest: every 3–6 days was relentless; real accounts are weeks between visits, more as order fails
  // after the first year the desperate have died, moved on or settled somewhere: the visits thin out (up to half as often by year three)
  const since = s.disaster.kind ? s.clock.t - s.disaster.hitAt : 0;
  const base = (45 - 30 * (1 - law)) * (1 + Math.max(0, Math.min(1, (since - 365) / 730)));
  return Math.max(10, base * (1.3 - p.visibility / 200) / raidPressure(s) * diffOf(s.disaster).cadence * cadenceFactor(adaptOf(s, p)));
}

/** How far the crews have learned this place, 0-1 (Hardcore only; sim/adaptive.ts): time since the hit and how well it is defended. */
export function adaptOf(s: GameState, p: Posture = postureOf(s), terrain?: number): number {
  const lvl = adaptLevel(s);
  // the ground's share of the defense (sim/terrainFx.ts) is one input to the shared strength, not a second scaling
  return lvl > 0 ? adaptation(lvl, sinceHit(s), { defense: defenseOf(p), foodDays: daysOfFood(s), terrain: terrain ?? terrainPoints(s) + ringPoints(s) }) : 0;
}

/** The shared defensive strength of this place, 0-1 (sim/adaptive.ts `defensiveStrength`): what the siege waves read. */
export function strengthOf(s: GameState, p: Posture = postureOf(s)): number {
  return defensiveStrength({ defense: defenseOf(p), foodDays: daysOfFood(s), terrain: terrainPoints(s) + ringPoints(s) });
}

/** What the battle sim is told about a crew: how they fight and how well they have learned this place. */
export const battleOpts = (e: Encounter, extra: { insideBreach?: boolean; angry?: boolean; deter?: number; scoutPlan?: import('./scoutPlans').ScoutPlan; orders?: import('./raidOrders').RaidOrder[] } = {}) => ({ raid: e.id, armed: e.armed, temper: e.temper, kind: e.kind, organized: ORGANIZED.has(e.kind), ...(e.opener ? { opener: e.opener } : {}), ...(extra.angry ? { angry: true } : {}), ...(extra.scoutPlan ? { scoutPlan: extra.scoutPlan } : {}), ...(e.adapt ? { adapt: e.adapt } : {}), ...extra });

/**
 * The threat matrix: who comes. Opportunists (looters) are put off by a
 * fortress look; organized groups (gangs, requisition) are drawn by it and by
 * visibility. Desperate refugees come to anyone they can see.
 */
export function whoComes(s: GameState, p: Posture, r: () => number): EncounterKind {
  const law = s.disaster.tracks.law;
  const hard = hardness(s, p).hard, dome = domeRead(s, hard);   // a dome draws the curious, scouts and hostile crews, less the better it is defended (sim/dome/watched.ts)
  const w: Array<[EncounterKind, number]> = [
    ['arrival', 30 * (dome?.curiousK ?? 1)],
    ['refugees', 12 * (p.visibility / 50)],
    ['looters', 30 * (1 - law) * (1 - p.fortress / 130) * (1 - 0.5 * (s.gate.respect ?? 0)) * opportunistK(hard) * (dome?.looterK ?? 1)],   // the compound's name on the county road (sim/reputation.ts): opportunists only
    ['gang', 18 * (1 - law) * (0.3 + p.fortress / 100 + p.visibility / 150) * (1 - 0.5 * (s.gate.respect ?? 0)) * (dome?.gangK ?? 1)],
    ['requisition', s.gate.government === 'hindrance' ? 10 * (0.5 + p.visibility / 100) : 0],
    ['trader', 10],
    ['neighbor_help', s.gate.government === 'help' ? 8 : 4],
  ];
  // each disaster has its own crowd at the gate
  fxEncounterWeights(s, w, p);   // (sim/disasters/<kind>.ts)
  const scale = (kind: EncounterKind, f: number) => { for (const e of w) if (e[0] === kind) e[1] *= f; };
  // OPSEC: the more the county knows, the more of them come for what you have
  const rp = raidPressure(s);
  for (const kind of ['looters', 'gang', 'requisition', 'horde', 'militia'] as EncounterKind[]) scale(kind, rp);
  const tot = w.reduce((a, [, x]) => a + Math.max(0, x), 0);
  let x = r() * tot;
  for (const [k, v] of w) { x -= Math.max(0, v); if (x <= 0) return k; }
  return 'arrival';
}

export function makeThreat(kind: EncounterKind, r: () => number, id: string, day: number, s: GameState): Encounter {
  const e = makeThreat0(kind, r, id, day, s);
  // a small family may take cover and send for help instead of fighting in the open (sim/smallFamily.ts)
  if (coverOffered(s, e) && e.stances.includes('defend') && !e.stances.includes('cover')) { const k = e.stances.indexOf('hide'); e.stances = [...e.stances.slice(0, k + 1), 'cover', ...e.stances.slice(k + 1)]; }
  if (kind === 'looters' || kind === 'gang' || kind === 'militia') {
    e.temper = raiderTemper(s, kind, r);
    // the signs aren't always there to read
    if (r() < (e.temper === 'savage' ? 0.65 : 0.5)) { const sign = pick(r, TEMPER_SIGN[e.temper]); if (sign) e.dossier.push(sign); }
  }
  return e;
}
function makeThreat0(kind: EncounterKind, r: () => number, id: string, day: number, s: GameState): Encounter {
  switch (kind) {
    case 'looters': {
      const size = 2 + Math.floor(r() * 4);
      return { id, kind, day, title: 'Looters on the county road', dossier: [`${size} men in a pickup, slowing at your drive.`, 'Opportunists: they want easy food and fuel, not a fight.'], size, armed: r() < 0.6, strength: size * 9, wants: { canned: 3, fuel: 2 }, stances: ['hide', 'warn', 'defend', 'parley'] };
    }
    case 'gang': {
      const size = 5 + Math.floor(r() * 8);
      return { id, kind, day, title: 'An armed crew', dossier: [`${size} of them, organized, rifles. They've been working the farms east of town.`, 'They know what they want, and they think you have it.'], size, armed: true, strength: size * 12, wants: { canned: 8, staples: 1, fuel: 4, meds: 1 }, stances: ['hide', 'parley', 'defend', 'trade'] };
    }
    case 'refugees': {
      const size = 6 + Math.floor(r() * 10);
      return { id, kind, day, title: 'A column of refugees', dossier: [`${pluralize(size, 'person')} walking out of the city, families, a few carts.`, 'Hungry and desperate. Most just want water and to keep moving.'], size, armed: r() < 0.2, strength: size * 3, wants: { canned: 2 }, stances: ['hide', 'parley', 'trade', 'warn'] };
    }
    case 'requisition': {
      return { id, kind, day, title: 'A county requisition team', dossier: ['A deputy and four National Guard in a Humvee, with a clipboard.', 'Emergency order: fuel, food and medical supplies "for the common good". They say they\'ll be back.'], size: 5, armed: true, strength: 70, wants: { fuel: 4, canned: 6, meds: 2 }, stances: ['hide', 'parley', 'trade', 'defend'] };
    }
    case 'trader': {
      const brings: Partial<Stock> = pick(r, [{ meds: 2 }, { fuel: 4 }, { staples: 1 }, { hardware: 2 }]);
      const wants: Partial<Stock> = pick(r, [{ canned: 4 }, { firewood: 3 }, { fresh: 10 }, { lumber: 3 }]);
      // now and then he has a used tool in the trailer instead (its own random stream: the rest is unchanged)
      const rt = mulberry32(s.seed * 5051 + day * 13 + 3), tool = rt() < 0.3 && s.disaster.hitAt <= day ? pick(rt, SWAP_KINDS) : undefined;
      const offer = tool ? `a used ${TOOLS[tool].name.toLowerCase()}` : Object.entries(brings).map(([k, n]) => `${n} ${k}`).join(', ');
      return { id, kind, day, title: 'A trader with a loaded truck', dossier: ['An old man with a stock trailer full of odds and ends.', `Offers ${offer} for ${Object.entries(wants).map(([k, n]) => `${n} ${k}`).join(', ')}.`], size: 1, armed: true, strength: 10, brings: tool ? {} : brings, ...(tool ? { toolBrings: tool } : {}), wants, stances: ['trade', 'turn_away'] };
    }
    case 'neighbor_help': {
      const n = s.neighbors.filter(x => x.status === 'home').sort((a, b) => b.disposition - a.disposition)[0];
      const name = n?.name ?? 'a neighbor';
      return { id, kind, day, title: `${name[0].toUpperCase()}${name.slice(1)} come by`, dossier: [n ? NEIGHBOR_BLURB[n.kind] : '', 'They\'re sharing what they\'ve heard on the radio and asking how you\'re fixed. A chance to swap news, food or a hand.'], size: n?.members ?? 2, armed: false, strength: 0, neighbor: n?.id, brings: { fresh: 5 }, wants: { canned: 1 }, stances: ['trade', 'parley', 'turn_away'] };
    }
    case 'horde': {
      const size = 15 + Math.floor(r() * 40);
      return { id, kind, day, title: 'A herd of the dead', dossier: [`${size} of them shambling up the county road, drawn by ${s.utilities.report.genKwh > 0.1 ? 'the generator' : 'something'}.`, "They don't talk and they don't stop. Noise and light pull them in; walls hold them; the bunker hides you."], size, armed: false, strength: Math.round(size * 2.2), wants: { fresh: 5, frozen: 2 }, stances: ['hide', 'defend', 'warn'] };
    }
    case 'patrol': {
      return { id, kind, day, title: 'An occupation patrol', dossier: ['Six soldiers and an armored car. They check papers, count heads, take what they like.', 'Resisting brings the rest of them back.'], size: 6, armed: true, strength: 95, wants: { fuel: 4, canned: 6, meds: 1 }, stances: ['hide', 'parley', 'trade', 'defend'] };
    }
    case 'militia': {
      const size = 6 + Math.floor(r() * 8);
      return { id, kind, day, title: 'Militia at the gate', dossier: [`${size} armed men from the Plains Alliance, a recruiter with a list.`, 'They want food, fuel, and a fighting-age man or woman for the line.'], size, armed: true, strength: size * 11, wants: { canned: 5, fuel: 3 }, stances: ['parley', 'trade', 'hide', 'defend'] };
    }
    default: return fxMakeExtra(s, kind, r, id, day) ?? strangerArrival(s, r, id, day);
  }
}

/**
 * (Hardcore, sim/adaptive.ts) A crew that comes to a place it has learned: now
 * and then two men first, to test the wire, with the real crew following
 * within the week; otherwise more heads, and a kit to match (the battle reads
 * `adapt`). The dossier says why. Seeded apart from the crew's own dice, so a
 * level that does not adapt is untouched.
 */
function adaptCrew(s: GameState, e: Encounter, p: Posture, day: number): void {
  const a = adaptOf(s, p);
  if (a <= 0) return;
  const g = s.gate, r = mulberry32(s.seed * 3571 + day * 17 + 9);
  const probe = !e.back && probes(a, g.lastProbe, day, r());
  if (probe) {
    const n = probeHeads(r());
    e.probe = { kind: e.kind, size: Math.max(1, Math.round(e.size / diffOf(s.disaster).raid)), armed: e.armed, temper: e.temper };
    g.lastProbe = day;
    e.size = n; e.strength = n * 9; e.armed = true; e.adapt = a;
    e.title = 'Men testing your wire';
    e.dossier = [`${n} men on foot along your fence line at dusk, looking at the posts, the lights and the windows. Rifles slung.`, 'They are not here for your supplies yet. They are here to see what answers, and to go back and say.'];
    log(s, 'Word has gone round that this place holds. Men are walking your fence line, testing it for whoever sent them.');
    return;
  }
  const was = e.size, size = adaptedHeads(was, a);
  e.adapt = a;
  if (size !== was) {
    e.strength = Math.round(e.strength * size / Math.max(1, was));
    e.size = size; e.dossier = e.dossier.map((l, i) => i === 0 ? l.replace(String(was), String(size)) : l);
  }
  const why = whyBigger(a);
  if (why) e.dossier.push(why);
  if (logGate(s, 'adapt-word', 400)) log(s, 'The crews are adapting. A well-defended place draws bigger, better-armed crews than one that is not, and they come more often. Walls and rifles buy time, not immunity.');
}

/** A seasonal or chain card, if one is due and the gate is free (sim/seasonalEncounters.ts). */
function seasonalCard(s: GameState, day: number, _post: boolean): Encounter | null {
  if (nobodyHome(s) || emptyNow(s)) return null;
  const e = seasonalDay(s, day);
  if (e) s.gate.pending = e;
  return e;
}

/** Once a day after the hit: maybe someone comes. Returns the encounter set as pending (the UI pauses), or null. */
export function gateDay(s: GameState): Encounter | null {
  const day = dayIndex(s.clock.t);
  const g = s.gate;
  if (day === g.day) return null;
  g.day = day;
  for (const line of survivalDay(s)) log(s, line);   // the small-family and famine-year cards (sim/survivalCards.ts; the 14-day log line is gone)
  for (const line of dilemmaDay(s)) log(s, line);   // hard moral dilemmas: rare, Standard only (sim/dilemmas.ts)
  g.respect = (g.respect ?? 0) * 0.995;   // a reputation fades (half in ~4½ months)
  for (const line of trialDay(s)) log(s, line);
  if (g.comeBack && day > g.comeBack.until) g.comeBack = null;
  { const rl = recoverDay(s, day); if (rl) log(s, rl); }
  // a family card nobody answered (a run with no one at the desk): the steward's answer after three days, or it is left alone after a week (sim/familyChoices.ts)
  { const st = familyCardStale(s, g.pending, day); if (st) { resolve(s, st); g.card = null; } }
  // one card at a time: nothing new while one is up, or while a raid is on its way to the gate (it takes the gate at its hour)
  if (g.pending || g.incoming) return null;
  // the line is alive but the children are fostered: nobody home to answer the gate, so no cards queue until someone is back
  if (nobodyHome(s)) return null;
  const d = s.disaster;
  // while the law works (before the collapse, or once it's back): now and then a break-in (sim/breakins.ts)
  if (d.tracks.law >= 0.5) { const b = breakInDay(s, day); if (b) { g.pending = b; return b; } }
  // a pet that has suffered for days: the let-go card (sim/catCare.ts; Standard only)
  { const lg = letGoCard(s, day); if (lg) { g.pending = lg; return lg; } }
  // the personal cards of the quiet years: a courtship, a child of 14 (sim/familyChoices.ts asks sim/quietCards.ts whether one is due)
  { const fc = familyCard(s, day); if (fc) { g.pending = fc; return fc; } }
  // the quiet between eras: only the county road's seasonal visitors (sim/seasonalEncounters.ts quietBetweenEras); no raid, wave or threat
  if (quietBetweenEras(s)) return seasonalCard(s, day, true);
  // peace years 1 to 3 on Cozy and Standard: the low-stakes road visits only (sim/seasonalEncounters.ts peaceRoadOpen)
  if (peaceRoadOpen(s)) return seasonalCard(s, day, true);
  if (!d.kind || s.clock.t < d.hitAt + 1) return null;   // (seasonal cards wait for the hit: peacetime stays as quiet as the tests and the owner's pacing expect)
  // the family is in town and the place stands empty (sim/weekender.ts): nobody to answer the gate, only what the strangers take
  if (emptyNow(s)) { const l = emptyLooting(s, mulberry32(s.seed * 7907 + day * 31 + 5)); if (l) log(s, l); return null; }
  // fallout keeps everyone indoors for the first two weeks of a nuclear war
  if (d.kind === 'nuclear' && s.clock.t < d.hitAt + 14) return null;
  const r = mulberry32(s.seed * 7907 + day * 31);
  const p = postureOf(s);
  // the siege-wave clock (sim/waves.ts): signs on the road before a wave, and the wave itself on its day
  const wv = g.waves, lawOff = d.tracks.law < WAVE.LAW_END;
  const calmEnd = g.recover?.calmUntil ?? 0;
  const due0 = wv && lawOff ? Math.max(nextWaveDay(s.seed, Math.floor(d.hitAt), wv, lullOf(d), thinOf(d)), calmEnd) : Infinity;
  const due = due0 >= waveEndDay(d) ? Infinity : due0; // a Standard civil war's front has stalemated: no more waves
  const left = due - day;
  if (wv && left >= 1 && left <= WAVE.WARN) { const sign = warningSign(left, s.neighbors.some(n => n.radio && n.status === 'home') || (s.stock.sw_radio ?? 0) > 0); if (sign) log(s, sign); }
  let waveKind: EncounterKind | null = null;
  const sz = wv && left <= WAVE.WARN + 1 && left >= 0 ? null : seasonalCard(s, day, true);
  if (sz) return sz;
  if (wv && phaseOf(day, due) === 'arriving') {
    const rw = mulberry32(s.seed * 4231 + day * 29 + 3);
    for (let i = 0; i < 16 && !waveKind; i++) { const k = whoComes(s, p, rw); if (HOSTILE.has(k) || isExtraRaid(k)) waveKind = k; }
  }
  // word gets out (sim/recovery.ts): a hard, fed place with a bed to spare draws the occasional family; an ordinary arrival card
  if (!waveKind && !(wv && left >= 1 && left <= WAVE.WARN)) {
    const wd = wordDay(s, day, p);
    if (wd) { g.pending = wd; return wd; }
  }
  if (!waveKind) {
    if (g.next < 0) g.next = day + Math.round(cadence(s, p) * (0.4 + 0.6 * r()));
    if (day < g.next) return null;
    g.next = day + Math.round(cadence(s, p) * (0.6 + 0.8 * r()));
  }
  // a crew that found the place empty last time, back for the rest
  const cb = waveKind ? null : g.comeBack;
  const mk0 = waveKind || cb ? null : markKind(s, day);
  const kind = waveKind ?? (cb && (cb.probed || r() < 0.7) ? cb.kind : mk0 && r() < 0.85 ? mk0.kind : whoComes(s, p, r));
  // with the clock on, the waves are the hostile visits (a crew coming back to a place it stripped excepted); travelers stay away in the days before one
  // under the wave clock a mark (sim/roadPassers.ts) does not add a raid or grow a wave: it brings two or three men to look the place over, once
  const markProbe = !!wv && !waveKind && !cb && !!mk0 && kind === mk0.kind && (kind === 'looters' || kind === 'gang');
  if (wv && !waveKind && !(cb && kind === cb.kind) && !markProbe) {
    if (HOSTILE.has(kind) || isExtraRaid(kind)) return null;
    if (left >= 1 && left <= WAVE.WARN) return null;
  }
  // the rebuilding window (sim/recovery.ts): after a held wave the crews pull back, so no raid or threat roll reaches the gate
  if (inCalm(s, day) && (HOSTILE.has(kind) || isExtraRaid(kind))) return null;
  const e = makeThreat(kind, r, `e${s.nextId++}`, day, s);
  // a crew that looked the place over from the county road (sim/roadPassers.ts) comes in as the crew it saw
  if (markProbe && mk0) {
    const n = probeHeads(mulberry32(s.seed * 4157 + day * 23 + 7)());
    e.size = n; e.strength = n * 9; e.armed = true;
    e.title = 'Men who looked you over';
    e.dossier = [`${n} men on foot along the drive and the fence at dusk, looking at the lights, the windows and the gate. Rifles slung.`, mk0.line.replace(/ has come back\b.*$/, ' came back to look again.'), 'They are not here for your supplies yet. The raids come when they come; these are looking, and will go and say.'];
    takeMark(s);
  } else if (mk0 && kind === mk0.kind && e.strength) {
    const was = e.size;
    e.size = Math.max(was, mk0.size); e.strength = Math.round(e.strength * e.size / Math.max(1, was));
    e.dossier = [e.dossier[0]?.replace(String(was), String(e.size)) ?? '', mk0.line, ...e.dossier.slice(1)].filter(Boolean);
    takeMark(s);
  }
  if (cb && kind === cb.kind) {
    e.size = cb.size; e.armed = cb.armed; e.temper = cb.temper; e.back = true;
    if (cb.scouted && cb.guide) e.scouted = cb.guide;
    if (cb.insider) { e.insiderHelp = cb.insider; e.dossier = [...e.dossier, `${cb.insider}, who stood your gate, sold it to them. They know the hours of the watch and he left the latch off: there is no wall to get over.`]; }
    e.strength = Math.round(cb.size * (kind === 'gang' ? 12 : kind === 'militia' ? 11 : 9));
    e.title = `Back again: ${e.title[0].toLowerCase()}${e.title.slice(1)}`;
    e.dossier = [cb.probed ? `${cb.size} of them. The men who walked your wire got back to the rest and told them where it is thin: where the posts are, where the lights do not reach, how many guns answered. They are not testing anything this time.` : cb.guide ? `${cb.size} of them. ${cb.guide} told them how the place lies: the posts, the guns, the hours of the watch. They come in knowing where to go: more of them than a crew would send blind, and they will look in the woods, the storerooms and the hatches.` : `${cb.size} of them: the same ones who went through the place. They know somebody lives here now, and they mean to find them.`, ...e.dossier.slice(1, 2)];
    g.comeBack = null;
  }
  // the difficulty's crew size (the battle counts heads: `strength` is only the dossier's figure for them)
  if (e.strength) {
    // (a crew that comes back was already sized for the difficulty the first time: Hardcore's 1.7 used to be taken twice, 34 heads returning as 58)
    const k = e.back && diffOf(s.disaster).raid > 1 ? 1 : diffOf(s.disaster).raid * stageAttention(s).crew, was = e.size, size = Math.max(1, Math.round(was * k));
    e.strength = Math.round(e.strength * size / Math.max(1, was));
    if (size !== was) { e.size = size; e.dossier = e.dossier.map((l, i) => i === 0 ? l.replace(String(was), String(size)) : l); }
  }
  let gentle = false;
  if (waveKind && wv) {
    // a wave: bigger and better kitted with each one, a little more against a defended place (sim/waves.ts); it replaces the Hardcore adaptation of the same crew
    const n = wv.n + 1, w = diffOf(d).wave, ds = strengthOf(s, p);
    const was = e.size, rolled = Math.max(1, Math.round(was * crewFactor(n, ds, w))), held = waveHeads(s, rolled, wv.owed ?? 0), size = Math.max(1, held.size);
    if (held.owed > 0 || wv.owed) wv.owed = held.owed || undefined;
    e.strength = Math.round(e.strength * size / Math.max(1, was));
    e.size = size; e.armed = true; e.wave = n;
    e.dossier = [e.dossier[0]?.replace(String(was), String(size)) ?? '', waveDossier(n), ...e.dossier.slice(1)].filter(Boolean);
    e.adapt = Math.max(e.adapt ?? 0, kitLevel(n, ds, w)) || undefined;
    e.title = `Wave ${n}: ${e.title[0].toLowerCase()}${e.title.slice(1)}`;
    wv.n = n; wv.last = day;
    noteWave(s, e.size, day);
    // (raid fairness) wave 1 on Standard against a place with no defense is a scare, not a wipe: it opens with a demand (below), or is cut to a handful
    if (gentleFirstWave(n, d.difficulty, ds)) {
      gentle = true;
      if (!['looters', 'gang', 'militia', 'patrol', 'requisition'].includes(e.kind)) { const w0 = e.size; e.size = Math.max(1, Math.round(w0 * FAIR.GENTLE_CUT)); e.strength = Math.round(e.strength * e.size / Math.max(1, w0)); }
      else if (e.temper === 'savage') e.temper = 'hard';
    }
  }
  // (Hardcore) the world learns a defended place: a probing raid first, then bigger, better-equipped crews (sim/adaptive.ts)
  else if (e.strength && !markProbe && ['looters', 'gang', 'militia'].includes(e.kind)) adaptCrew(s, e, p, day);
  // (raid fairness, Cozy only) a place with no defense at all is a scare on every raid, not a wipe: a demand first, and a savage crew softens
  if (!gentle && ['looters', 'gang', 'militia', 'patrol', 'requisition'].includes(e.kind) && gentleCozy(d.difficulty, strengthOf(s, p))) { gentle = true; if (e.temper === 'savage') e.temper = 'hard'; }
  // how the raid begins: scouts ahead of it, a man under a white flag, an ambush of the people at work, a diversion (sim/raidOpeners.ts; its own random stream)
  if (['looters', 'gang', 'militia', 'patrol', 'requisition'].includes(e.kind) && !e.back && !e.dig && !e.insiderHelp) {
    const op = (gentle ? { kind: 'demand' as const } : null) ?? planOpener({ kind: crewKindOf(e.kind), temper: e.temper ?? 'desperate', size: e.size, armed: e.armed, difficulty: d.difficulty ?? 'standard', scoutK: domeRead(s, hardness(s, p).hard)?.scoutK }, mulberry32(s.seed * 977 + day * 13 + 5));
    if (op) {
      e.opener = op;
      if (op.kind === 'demand') {
        e.wants = e.wants && Object.keys(e.wants).length ? e.wants : { canned: Math.max(3, e.size), fuel: 1 };
        e.stances = [...e.stances.filter(st => !st.startsWith('flag_')), 'flag_pay', ...(asksPassage(crewKindOf(e.kind)) ? ['flag_pass' as const] : []), 'flag_bluff', 'flag_shoot'];
        e.dossier = [...e.dossier.filter(l => !/^A man walks up/.test(l)), demandLine(e.kind)];
      } else if (op.kind === 'scouts') {
        op.spotted = mulberry32(s.seed * 4057 + day * 11 + 3)() < scoutSpotted(p.detection, hourOf(s.clock.t) < 6 || hourOf(s.clock.t) >= 20);
        if (op.spotted) e.dossier = [...e.dossier, 'Two men were seen on the ridge, glassing the place, a while before the rest came.'];
      }
    }
  }
  // a neighbor the family left in debt too long may ride with the crew (sim/neighborGrudge.ts): a few more hands and a face they know
  if (['looters', 'gang', 'militia'].includes(e.kind) && !waveKind && !e.back && !e.dig && !e.insiderHelp) {
    const gh = grudgeCrewHands(s, day);
    if (gh) { const was = e.size; e.size += gh.hands; e.strength = Math.round(e.strength * e.size / Math.max(1, was)); e.dossier = [...e.dossier, gh.line]; e.grudge = gh.id; }
  }
  // the first two years on Standard and Cozy, the first six months on Hardcore: no hostile crew is bigger than the household could ever face (sim/crewCeiling.ts); a wave's overflow is owed, not lost
  if (e.strength && (HOSTILE.has(e.kind) || isExtraRaid(e.kind))) {
    const cap = crewCeiling(s);
    if (e.size > cap) { const was = e.size; e.strength = Math.round(e.strength * cap / Math.max(1, was)); e.size = cap; e.dossier = e.dossier.map((l, i) => i === 0 ? l.replace(String(was), String(cap)) : l); }
  }
  // an alarm: the passage hatches bolt themselves
  if (!['arrival', 'trader', 'neighbor_help'].includes(e.kind)) boltPassages(s);
  g.pending = e;
  raiseAlert(s);
  return e;
}

/**
 * The line that says how a crew opens with a demand, written for who they are:
 * a requisition team or a patrol is officials with an order, not a man with a
 * rag asking for a toll (the dossier used to say both).
 */
export function demandLine(kind: string): string {
  switch (kind) {
    case 'requisition': return 'The deputy walks up the drive alone, clipboard in hand, and reads the order. He wants a share, and says nobody has to get hurt.';
    case 'patrol': return 'An officer steps down from the armored car and walks up the drive alone, hands open. He wants a share, and says nobody has to get hurt.';
    case 'militia': return 'A recruiter walks up the drive alone with a list and a white cloth on his rifle. He wants supplies and a place on the line, and says nobody has to get hurt.';
    default: return 'A man walks up the drive alone with a white rag on a stick. He wants a toll, and says nobody has to get hurt.';
  }
}

// ─────────────────────────────────────────────────────────────────────────
// Resolution
// ─────────────────────────────────────────────────────────────────────────

/** "3 face cords of firewood", as every other screen counts it (the lines read "Gave: 3 firewood"). */
const goodsWord = (k: keyof Stock, n: number): string => (MATERIALS[k as MaterialId] ? materialCount(k as MaterialId, n, MATERIALS[k as MaterialId].name) : `${n} ${k}`);
const take = (s: GameState, what: Partial<Stock>, share = 1): string[] => {
  const out: string[] = [];
  for (const [k, n] of Object.entries(what) as Array<[keyof Stock, number]>) {
    const t = Math.min(s.stock[k], Math.ceil(n * share));
    if (t > 0) { s.stock[k] -= t; out.push(goodsWord(k, t)); }
  }
  return out;
};
const give = (s: GameState, what: Partial<Stock>) => { for (const [k, n] of Object.entries(what) as Array<[keyof Stock, number]>) s.stock[k] += n; };
const hasAllOf = (s: GameState, what: Partial<Stock>) => (Object.entries(what) as Array<[keyof Stock, number]>).every(([k, n]) => s.stock[k] >= n);

/** Someone of the family gets hurt (adults first); maybe dies on a bad day (never on Cozy). */
function wound(s: GameState, r: () => number, sev: number, what: string): string {
  const idx = s.people.map((_, i) => i).filter(i => !s.people[i].kid && s.personState[i]?.needs.died == null);
  if (!idx.length) return '';
  const i = idx[Math.floor(r() * idx.length)];
  const n = s.personState[i].needs;
  sev = Math.round(sev * diffOf(s.disaster).wound);
  n.hurt.push({ what, sev });
  n.health = Math.max(s.disaster.difficulty === 'cozy' ? 5 : 0, n.health - sev * 0.5);
  if (n.health <= 0) { n.died = Math.floor(s.clock.t); n.cause = 'raid'; return `${s.people[i].first} was killed.`; }
  return `${s.people[i].first}: ${what}.`;
}

/** The family's fighting strength against a group (0–100+). */
export function defenseOf(p: Posture): number {
  return p.barrier * 0.45 + p.fighters * 9 * (p.firepower ?? (p.armed ? 1.4 : 1)) + p.detection * 0.15;
}

/** Who rides over when there's shooting: radio allies, pact members, the militia (sim/pact.ts). The gate card's odds count them too. */
const alliesOf = defenders;
/** How many come at the line once the allies are there (about one fewer per two of them). */
const raidersAfterHelp = (e: Encounter, help: number) => Math.max(1, e.size - Math.floor(help / 12));

/**
 * Hiding stops being free (balance pass "hide vs defend"): a flat 10-12 % find chance whatever the crew, the wave or the number of times it had worked.
 * Every wave that has come is a crew that has learned the county (WAVE points each, to WAVE_MAX waves); each time a crew already found the place
 * hiding in the last REPEAT_DAYS days they know somebody lives here and look harder (REPEAT points each, to REPEAT_MAX finds), on top of the
 * +20 for a crew that came back.
 */
export const HIDE = { WAVE: 2, WAVE_MAX: 10, REPEAT: 10, REPEAT_MAX: 3, REPEAT_DAYS: 120 } as const;
/**
 * Where the new hide costs apply (HIDE's wave and repeat-find points, STRIP's bigger share): Cozy and Standard take them in full; Hardcore keeps hiding as it
 * was (it already adds +12 to the find chance and 1.5x wounds, and the owner's rule for this pass is that Hardcore gets no harsher than today: its
 * best hiding bots survived about a third of runs and must stay there).
 */
export const HIDE_COST_K: Record<Difficulty, number> = { cozy: 1, standard: 1, hardcore: 0 };
/** Times a hiding family was found by a crew in the recent past (counts the gate history, so no new state). */
export function repeatFinds(s: GameState, e: Pick<Encounter, 'day'>): number {
  const n = s.gate.history.filter(h => h.stance === 'hide' && h.tone === 'bad' && e.day - h.day <= HIDE.REPEAT_DAYS && e.day - h.day >= 0).length;
  return HIDE.REPEAT * Math.min(HIDE.REPEAT_MAX, n);
}

/** Extra standing in the county (0-1) for a raid that ended 'repelled': the wall held and none of them got over it. */
export const REPELLED_RESPECT = 0.15;
/**
 * A crew that finds the place while the family hides still has to get at the stores: a closed ring that holds (the posture's wall strength, which now
 * reads the tier) keeps them out of most of it. The share they carry off is cut by up to `MAX` when the barrier is `FULL` or more, and not at all
 * at `FROM` or less. A palisade ring (barrier ~30) saves almost nothing, a steel or concrete one most of it.
 */
export const HIDE_WALL = { FROM: 25, FULL: 90, MAX: 0.65 } as const;
export const holdOutK = (barrier: number): number => 1 - HIDE_WALL.MAX * Math.max(0, Math.min(1, (barrier - HIDE_WALL.FROM) / (HIDE_WALL.FULL - HIDE_WALL.FROM)));

/** The chance a crew finds the place lived in if the family hides (it shows; a savage crew looks hard; a crew come back knows). */
export function hideFoundChance(s: GameState, e: Encounter, p: Posture = postureOf(s)): number {
  const hunt = diffOf(s.disaster).hunt;
  if (e.kind === 'horde') return Math.min(0.95, p.visibility * 0.6 / 100);
  return Math.max(0, Math.min(0.95, (p.visibility * 0.6 + (e.temper === 'savage' ? 25 : 0) + (e.back ? 20 : 0) + HIDE_COST_K[s.disaster.difficulty ?? 'standard'] * (HIDE.WAVE * Math.min(HIDE.WAVE_MAX, e.wave ?? 0) + repeatFinds(s, e)) + (e.scouted ? SCOUT_HIDE_BONUS : 0) + (e.dig ? 40 : 0) + hunt + findBonus(e.adapt ?? 0) + HIDE_COST_K[s.disaster.difficulty ?? 'standard'] * lootPoints(s)) / 100));
}

/** The share of the stores a crew carries off from a place where the family hid and was found: BASE + PER_HEAD per man, to CAP (it was 8 % + 1.5 %, to 30 %). */
export const STRIP = { BASE: 0.15, PER_HEAD: 0.02, CAP: 0.45 } as const;
/** The same on Hardcore (unchanged by the balance pass: see HIDE_COST_K). */
export const STRIP_HARDCORE = { BASE: 0.08, PER_HEAD: 0.015, CAP: 0.3 } as const;
/**
 * Hiding when they find the place (round 4, playtest Q3: hiding cost nothing
 * and the prepper hid its way through every run): nobody is there to stop
 * them, so they go through the house and the sheds for more than they came
 * for; an angry or a cruel crew may torch an outbuilding; and they know
 * somebody lives here, so they come back sooner, often with friends. The
 * bunker keeps part of the stores below with the family.
 */
function stripEmpty(s: GameState, e: Encounter, p: Posture, r: () => number, lost: string[]): string[] {
  const out: string[] = [];
  if (e.kind === 'horde') { if (lost.length) out.push(`Lost: ${lost.join(', ')}`); return out; }
  const crew = e.kind === 'looters' || e.kind === 'gang' || e.kind === 'militia';
  // the bunker's stores room keeps most of it below with the family; refugees on foot carry little
  const belowBase = s.structures.some(st => st.kind === 'bunker_stores' && isFinished(st)) ? 0.3 : p.bunker ? 0.6 : 1;
  // a scout counted the doors: they know there is a stores room below, and dig for it
  const below = Math.min(1, belowBase + (e.scouted ? SCOUT_BELOW_EXTRA : 0) + belowExtra(e.adapt ?? 0));
  const strip = s.disaster.difficulty === 'hardcore' ? STRIP_HARDCORE : STRIP, share = Math.min(strip.CAP, strip.BASE + strip.PER_HEAD * e.size) * (e.temper === 'savage' || e.temper === 'hard' ? 1.3 : 1) * below * holdOutK(p.barrier) * (HIDE_COST_K[s.disaster.difficulty ?? 'standard'] ? lootK(s) : 1) * (crew ? 1 : e.kind === 'refugees' ? 0.3 : 0.5);
  for (const k of ['fresh', 'canned', 'staples', 'frozen', 'fuel', 'meds'] as const) {
    const t = Math.floor((s.stock[k] ?? 0) * share);
    if (t > 0) { s.stock[k] -= t; lost.push(`${t} ${k}`); }
  }
  const merged = new Map<string, number>();
  for (const l of lost) { const [n, ...k] = l.split(' '); merged.set(k.join(' '), (merged.get(k.join(' ')) ?? 0) + Number(n)); }
  if (merged.size) out.push(`Lost: ${[...merged].map(([k, n]) => `${n} ${k}`).join(', ')}`);
  // a crew that goes through the place takes the tools out of the shed (a locked workshop or a safe keeps most of them)
  if (crew) out.push(...stealTools(s, e.temper === 'savage' || e.temper === 'hard' ? 0.35 : 0.2, 1).lines);
  if (!crew) return out;
  // a torch to the shed or the coop: spite, or to smoke out whoever's hiding
  const burnable = s.structures.filter(st => isFinished(st) && !isHome(st.kind) && !st.kind.startsWith('bunker_') && !st.kind.startsWith('well_') && !['root_cellar', 'field', 'garden', 'septic', 'cistern', 'solar_array'].includes(st.kind));
  if (burnable.length && r() < (e.temper === 'savage' ? 0.4 : e.temper === 'hard' ? 0.2 : 0.08) + torchBonus(e.adapt ?? 0)) {
    const st = pick(r, burnable);
    if (burnStructure(s, st)) { out.push(`They set fire to the ${sentenceName(st.kind)} on the way out. It burned to the ground.`); addBurnScar(s, st.x, st.z, sentenceName(st.kind)); }
  }
  // they'll be back (once: a crew that came back and found nobody again gives the place up)
  const g = s.gate;
  if (!e.back && r() < (e.temper === 'savage' ? 0.85 : e.temper === 'hard' ? 0.7 : 0.5)) {
    g.comeBack = { kind: e.kind, size: e.size + (r() < 0.5 ? 1 + Math.floor(r() * 2) : 0), armed: e.armed || r() < 0.5, temper: e.temper, until: e.day + 45 };
    g.next = Math.min(g.next, e.day + 10 + Math.floor(r() * 15));
    out.push('Warm beds, a watered garden: they know somebody lives here. They\'ll be back.');
  }
  return out;
}

/** What the battle sim says about standing and fighting (the gate card and the bot read it). */
export interface FightOdds {
  /** Share of fights the family holds (they're driven off or break and run). */
  win: number;
  /** Share of fights where someone of the family is killed or taken. */
  loseSomeone: number;
  /** Killed or taken, on average. */
  lost: number;
  tries: number;
  /** Share of crews that turn back before a shot (already counted in win and loseSomeone) and the place's deterrence score 0-0.9 (sim/deterrence.ts). */
  turnBack?: number;
  deter?: number;
}
const ODDS_CACHE = new Map<string, FightOdds>();
/**
 * Honest odds (round 4, playtest Q2: the old defense number didn't predict
 * the fight): the battle itself, played a couple of dozen times with other
 * seeds against this crew, now, as things stand (cached per encounter).
 * A couple of dozen tries for a crew (about 60 ms); fewer for a herd of
 * fifty, whose fights are long and lopsided.
 */
/** Who comes on if it is a fight, and how easily they are scared: what the headline odds and the order odds both rehearse. */
export function fightParty(s: GameState, e: Encounter): { size: number; opts: { deter: number; insideBreach?: boolean }; turnBack: number } {
  const help = alliesOf(s).reduce((a, n) => a + n.members * 6, 0), inside = !!(e.dig || e.insiderHelp), deter = deterrence(s, postureOf(s)).score;
  return { size: raidersAfterHelp(e, help), opts: { deter, ...(inside ? { insideBreach: true } : {}) }, turnBack: inside ? 0 : turnBackChance(deter, e) };
}
/** The headline odds in words. A crew that may turn round at the sight of the place is said apart from the fight itself (play 189: "you hold about 7 in 10" stood over three orders that each read "Odds: grim"). */
export function holdWords(o: Pick<FightOdds, 'win' | 'turnBack'>, inTen: (p: number) => string): string {
  const tb = o.turnBack ?? 0;
  return tb < 0.1 || tb > 0.95 ? `you hold ${inTen(o.win)}` : `they turn back ${inTen(tb)}; if they come on, you hold ${inTen(Math.max(0, (o.win - tb) / (1 - tb)))}`;
}
export function fightOdds(s: GameState, e: Encounter, tries = Math.max(10, Math.min(24, Math.round(240 / Math.max(10, e.size))))): FightOdds {
  if ((SHIELDED_KINDS[e.kind as string] || e.kind === 'refugees') && domeImmune(s, 'raid')) return { win: 1, loseSomeone: 0, lost: 0, tries: 0, turnBack: 1, deter: 0.9 };
  const living = s.personState.filter(ps => ps.needs.died == null).length;
  const key = `${s.seed}|${e.id}|${s.clock.ticks}|${living}|${s.armory.guns.length}|${s.structures.filter(isFinished).length}`;
  const hit = ODDS_CACHE.get(key);
  if (hit) return hit;
  let win = 0, loseSomeone = 0, lost = 0;
  const { size, opts, turnBack: tb } = fightParty(s, e), d = opts.deter;
  for (let i = 0; i < tries; i++) {
    const b = planBattle(s, size, 7_919 + i * 104_729 + e.day, battleOpts(e, opts));
    if (b.result === 'repelled' || b.result === 'fled') win++;
    const n = b.events.filter(x => (x.kind === 'death' || x.kind === 'taken') && x.unit.startsWith('h_') && !isGuardUnit(x.unit)).length;
    if (n) loseSomeone++;
    lost += n;
  }
  const o = { win: tb + (1 - tb) * win / tries, loseSomeone: (1 - tb) * loseSomeone / tries, lost: (1 - tb) * lost / tries, tries, turnBack: tb, deter: d };
  if (ODDS_CACHE.size > 64) ODDS_CACHE.clear();
  ODDS_CACHE.set(key, o);
  return o;
}

/** Encounter kinds a standing, powered arcology turns back (hostile crews, the draft and the requisition), and the threat each one is (sim/domeShelter.ts). */
const SHIELDED_KINDS: Record<string, OutsideThreat> = {
  looters: 'raid', gang: 'raid', militia: 'raid', patrol: 'raid', horde: 'zombies', tunnelers: 'siege', break_in: 'raid',
  deserters: 'raid', reprisal: 'raid', posse: 'raid', quota: 'requisition', draft_notice: 'draft',
};

/** Apply the player's stance. Returns the vignette card. */
export function resolve(s: GameState, stance: Stance): Outcome {
  s.perimeter = withKnownWalls(s).perimeter;   // odd wall data (an unknown kind) reads as the weakest known one, never throws
  const e = s.gate.pending;
  if (e && stance === 'take_in' && nobodyHome(s)) return { title: 'Nobody home', text: 'There is no one at the place to take anyone in.', tone: 'mixed', lines: [] };
  if (!e) return { title: '', text: '', tone: 'mixed', lines: [] };
  const r = mulberry32(s.seed * 92821 + e.day * 7 + stance.length);
  const p = postureOf(s);
  const g = s.gate;
  const negotiator = Math.max(0, ...s.people.filter((x, i) => !x.kid && s.personState[i]?.needs.died == null).map(x => x.skills.negotiator));
  // every answer given at the gate is practice for whoever does the talking (sim/skills.ts)
  { const talker = s.people.filter((x, i) => !x.kid && s.personState[i]?.needs.died == null).sort((a, b) => b.skills.negotiator - a.skills.negotiator)[0];
    if (talker) { practice(s, talker.id, 'negotiator', 1.5); practice(s, talker.id, 'leadership', 0.5); } }
  const lines: string[] = [];
  let bunkerOut: BunkerResult | undefined;
  let title = '', text = '', tone: Outcome['tone'] = 'mixed';
  // a standing, powered arcology over the home turns every hostile crew, draft and requisition back at the shell (sim/domeShelter.ts)
  // (refugees are no threat until the family hides from them or fights them: then the crowd at the shell is a crowd at a wall it cannot pass)
  const shield = SHIELDED_KINDS[e.kind as string] ?? (e.kind === 'refugees' && ['hide', 'defend', 'warn', 'ambush'].includes(stance) ? 'raid' as const : undefined);
  const shielded = !!shield && domeImmune(s, shield);
  const extra = shielded ? null : fxResolveExtra(s, e, stance);   // (an extra kind a disaster adds, sim/disasters/<kind>.ts resolveExtra; null = the generic threat path)
  if (shielded) {
    title = 'The shell held'; text = shelterLine(shield); tone = 'good';
    if (!['quota', 'draft_notice'].includes(e.kind as string)) { g.respect = Math.min(1, (g.respect ?? 0) + 0.1); g.next = Math.max(g.next, e.day + Math.round(15 + 35 * g.respect)); g.raidsHeld++; }
    lines.push('Nobody under the shell was hurt, taken or robbed.');
  } else if (extra) { title = extra.title; text = extra.text; tone = extra.tone; lines.push(...extra.lines); } else if (e.kind === 'ransom') {
    const o = resolveRansom(s, e, stance);
    title = o.title; text = o.text; tone = o.tone; lines.push(...o.lines);
  } else if (e.kind === 'break_in') {
    const o = resolveBreakIn(s, e, stance);
    title = o.title; text = o.text; tone = o.tone; lines.push(...o.lines);
  } else if (e.kind === 'tunnelers' && e.dig?.phase === 'warning') {
    const o = resolveDigWarning(s, e, stance, r);
    title = o.title; text = o.text; tone = o.tone; lines.push(...o.lines);
  } else if (e.kind === 'trial_end') {
    const o = resolveTrialEnd(s, e, stance);
    title = o.title; text = o.text; tone = o.tone; lines.push(...o.lines);
  } else if (e.kind === 'insider') {
    const o = resolveInsider(s, e, stance);
    title = o.title; text = o.text; tone = o.tone; lines.push(...o.lines);
  } else if (e.kind === 'guard_stay') {
    const o = resolveGuardStay(s, e, stance);
    title = o.title; text = o.text; tone = o.tone; lines.push(...o.lines);
  } else if (e.kind === 'kin') {
    const o = resolveKin(s, e, stance);
    title = o.title; text = o.text; tone = o.tone; lines.push(...o.lines);
  } else if (e.kind === 'shelter') {
    const o = resolveShelter(s, e, stance);

    title = o.title; text = o.text; tone = o.tone; lines.push(...o.lines);
  } else if (e.kind === 'move_in') {
    const o = resolveMoveIn(s, stance);
    title = o.title; text = o.text; tone = o.tone; lines.push(...o.lines);
  } else if (e.kind === 'seasonal') {
    const o = resolveSeasonal(s, e, stance);
    title = o.title; text = o.text; tone = o.tone; lines.push(...o.lines);
  } else if (e.kind === 'stranded') {
    const o = resolveStranded(s, stance);
    title = o.title; text = o.text; tone = o.tone; lines.push(...o.lines);
  } else if (e.kind === 'arrival') {
    if (stance === 'trial') {
      // (round 4) a real trial: a camp outside the wall for a month, fed from the family's stores (sim/trial.ts)
      const o = startTrial(s, e);
      title = o.title; text = o.text; tone = o.tone; lines.push(...o.lines);
    } else if (stance === 'take_in' && (() => { const v = vetArrival(s, e.secret, mulberry32(s.seed * 5171 + e.day * 13 + (e.people?.length ?? 0))); if (!v.caught) return false; lines.push(...v.lines); g.turnedAway++; title = 'Turned back at the gate'; text = 'The guards looked them over before they were let through.'; tone = 'good'; return true; })()) {
      // (per-ring vetting, sim/gateVetting.ts: a bad one caught at the outer or the inner gate is never admitted)
    } else if (stance === 'take_in') {
      // everyone who joins goes through sim/newcomers.ts: a bond (loyalty, hidden character), a bedroll, what they carry
      lines.push(...admitNewcomers(s, e.people ?? [], { kind: e.neighbor ? 'neighbor' : 'stranger', neighbor: e.neighbor, arche: e.arche, secret: e.secret, brings: e.brings, extras: e.extras, hurt: e.hurt, tells: e.tells, stay: e.stay, placeRig: e.placeRig }));
      g.humanity = Math.min(100, g.humanity + 6);
      title = e.neighbor ? 'They\'re staying' : 'They\'re family now';
      text = `You open the gate. ${e.size} more at the table tonight.`;
      tone = 'good';
    } else if (stance === 'trade') {
      give(s, e.brings ?? {});
      title = 'A meal and the road'; text = 'You trade a hot meal and a jug of water for what they carry, and point them north.'; tone = 'mixed';
      g.humanity = Math.max(0, g.humanity - 1);
    } else {
      g.turnedAway += e.size; g.humanity = Math.max(0, g.humanity - 8);
      title = 'The gate stays shut'; text = 'You watch them walk on until they\'re out of sight. Nobody says much at supper.'; tone = 'bad';
    }
  } else if (e.kind === 'trader' || e.kind === 'neighbor_help') {
    if (stance === 'trade' && e.wants && hasAllOf(s, e.wants)) {
      lines.push(`Gave: ${take(s, e.wants).join(', ')}`); give(s, e.brings ?? {}); lines.push(`Got: ${e.toolBrings ? `a used ${TOOLS[addTool(s, e.toolBrings, 0.45 + 0.4 * r(), 0.4 + 0.4 * r(), r() < 0.3 ? 'pro' : 'cheap').kind].name.toLowerCase()}` : (Object.entries(e.brings ?? {}) as Array<[keyof Stock, number]>).map(([k, n]) => goodsWord(k, n)).join(', ')}`);
      title = 'A fair trade'; text = 'Handshakes at the gate.'; tone = 'good';
      { const l = gateLead(s, e.kind === 'trader' ? 'trader' : 'neighbor', e.kind === 'trader' ? 'The trader' : e.title.replace(/ come by$/, ''), r); if (l) lines.push(l); }
      if (e.neighbor) { const n = s.neighbors.find(x => x.id === e.neighbor); if (n) n.disposition = Math.min(100, n.disposition + 10); }
    } else if (stance === 'parley') {
      title = 'News over the fence'; text = 'An hour of talk: who\'s left, who\'s gone, where the trouble is.'; tone = 'good';
      { const l = gateLead(s, e.kind === 'trader' ? 'trader' : 'neighbor', e.kind === 'trader' ? 'The trader' : e.title.replace(/ come by$/, ''), r); if (l) lines.push(l); }
      if (e.neighbor) { const n = s.neighbors.find(x => x.id === e.neighbor); if (n) n.disposition = Math.min(100, n.disposition + 6); }
    } else {
      title = 'Not today'; text = stance === 'trade' ? 'You don\'t have what they want.' : 'You wave them off.'; tone = 'mixed';
      if (e.neighbor) { const n = s.neighbors.find(x => x.id === e.neighbor); if (n) n.disposition = Math.max(-100, n.disposition - 8); }
    }
  } else {
    // a threat: looters, a gang, refugees, a requisition team
    // allies on the radio net, pact members and the militia ride over to help when there's shooting (sim/pact.ts)
    const allies = alliesOf(s);
    const help = allies.reduce((a, n) => a + n.members * 6, 0);
    let talkAmbush = false;
    if (isTalk(stance)) {
      // (sim/negotiation.ts) a talk at the gate: paid for in stores or in humanity, never free and never sure
      const o = talkRoll(s, e, stance, p, r);
      const tally = (g.talks ??= { held: 0, settled: 0, ambushed: 0, refused: 0 });
      tally.held++;
      for (const [k, n] of Object.entries(o.stock) as Array<[keyof Stock, number]>) s.stock[k] = Math.max(0, s.stock[k] - n);
      lines.push(...o.lines);
      if (o.result === 'settled') {
        tally.settled++;
        title = o.title; text = o.text; tone = o.tone;
        g.humanity = Math.max(0, Math.min(100, g.humanity + o.humanity));
        if (o.neighborHit) for (const n of s.neighbors.filter(x => x.status === 'home').sort((a, b) => a.km - b.km).slice(0, 2)) n.disposition = Math.max(-100, n.disposition - 10);
        if (o.cameBack) { g.comeBack = { kind: e.kind, size: e.size + 1, armed: e.armed, temper: e.temper, until: e.day + 30 }; g.next = Math.min(g.next < 0 ? e.day + 12 : g.next, e.day + 8 + Math.floor(r() * 8)); }
        g.respect = Math.max(0, (g.respect ?? 0) - 0.05);
      } else {
        if (o.result === 'ambush') { tally.ambushed++; talkAmbush = true; } else tally.refused++;
        stance = 'defend';
        lines.push(`${o.title}. ${o.text}`);
      }
    }
    // the man under the white flag (sim/parleyChoices.ts) and the scouts the watch spotted (sim/scoutPlans.ts)
    let angry = false, skipFight = false;
    const bestTalker = Math.max(0, ...s.people.filter((x, i) => !x.kid && s.personState[i]?.needs.died == null).map(x => x.skills.negotiator));
    const crewK = crewKindOf(e.kind), tmp = e.temper ?? 'desperate';
    if (stance === 'flag_pass') {
      title = 'They passed through'; text = 'The man with the white rag asked only for the road. You let them by; they walked the drive in file, eyes front, and were gone.'; tone = 'good';
      g.respect = Math.max(0, (g.respect ?? 0) - 0.05);
    }
    if (stance === 'flag_bluff') {
      const o = bluffOdds({ negotiator: bestTalker, fortress: p.fortress, fighters: p.fighters, armed: p.armed, kind: crewK, temper: tmp, talk: diffOf(s.disaster).talk });
      if (r() < o) { title = 'They backed off'; text = 'You told the man under the flag how many guns were behind the wall and where. He looked at the wall a long time, then went back down the drive.'; tone = 'good'; g.respect = Math.min(1, (g.respect ?? 0) + 0.1); skipFight = true; if (r() < 0.3) { g.comeBack = { kind: e.kind, size: e.size, armed: e.armed, temper: e.temper, until: e.day + 30 }; g.next = Math.min(g.next < 0 ? e.day + 12 : g.next, e.day + 10 + Math.floor(r() * 8)); } }
      else { lines.push('He did not believe a word of it. He walked back down the drive and the crew came on, angrier.'); stance = 'defend'; angry = true; }
    }
    if (stance === 'flag_shoot') {
      g.humanity = Math.max(0, g.humanity - SHOOT_ENVOY_HUMANITY);
      e.size = Math.max(1, e.size - 1);
      const o = shootEnvoy({ kind: crewK, temper: tmp, fortress: p.fortress }, r);
      lines.push('Someone shot the man under the white flag on the drive. It will be talked about.');
      if (o.flees) { title = 'They ran'; text = 'The man with the rag went down in the gravel. The rest scattered for the trees and did not come back that day.'; tone = 'mixed'; skipFight = true; g.respect = Math.min(1, (g.respect ?? 0) + 0.1); }
      else { stance = 'defend'; angry = o.enraged; if (o.enraged) lines.push('They came up the drive screaming.'); }
    }
    if (stance === 'defend' && e.opener?.kind === 'demand' && !angry && refusedAngry(tmp, mulberry32(s.seed * 733 + e.day * 5 + 1))) { angry = true; lines.push('You sent the man back with nothing. The crew that came after him was angrier.'); }
    // scouts the watch spotted: the plan chosen on the card
    let scoutPlan: ScoutPlan | undefined;
    if ((stance === 'defend' || stance === 'warn') && e.opener?.kind === 'scouts' && e.opener.spotted && e.scoutPlan) {
      scoutPlan = e.scoutPlan; delete e.scoutPlan;
      const sc = { fortress: p.fortress, fighters: p.fighters, armed: p.armed, kind: crewK, temper: tmp, night: night0(s) };
      if (scoutPlan === 'drive_off') {
        const cal = (Object.keys(s.armory.ammo) as Array<keyof typeof s.armory.ammo>).sort((a, b) => (s.armory.ammo[b] ?? 0) - (s.armory.ammo[a] ?? 0))[0];
        if (cal && (s.armory.ammo[cal] ?? 0) >= 6) { s.armory.ammo[cal] = (s.armory.ammo[cal] ?? 0) - 6; lines.push('Six rounds over their heads. The scouts ran.'); } else lines.push('You shouted and waved. The scouts ran.');
        if (r() < driveOffDeters(sc)) { title = 'They thought better of it'; text = 'A shot over the ridge and two men running. The crew behind them turned around in the road.'; tone = 'good'; skipFight = true; g.respect = Math.min(1, (g.respect ?? 0) + 0.15); }
      } else if (scoutPlan === 'capture') {
        if (r() < captureOdds(sc)) {
          (g.prisoners ??= []).push({ id: `pr${s.nextId++}`, name: raiderName(s.seed + e.day), since: e.day, sev: Math.round(r() * 12), talked: false, trust: 10 });
          e.size = Math.max(3, e.size - 2); e.opener = undefined; scoutPlan = undefined;
          lines.push('You took one of the scouts alive. The other got away to tell the crew, which is two men short now. He is in the shop, zip-tied.');
        } else { lines.push(wound(s, r, 25, 'hurt in a scuffle with a scout') || 'The grab failed.'); angry = true; lines.push('The scouts got away, and the crew knows you are watching.'); }
      } else if (scoutPlan === 'prepare') lines.push('The defenders shifted to the near side and the gates were chained before the crew came up.');
      else lines.push('You let them look.');
    }
    if (stance === 'flag_pay') {
      // the man under the white flag is paid what he asked: certain, and the crew goes (it knows the place pays)
      const paid = take(s, e.wants ?? {}, 1);
      title = 'The toll is paid'; text = `The man with the white rag took ${paid.length ? paid.join(', ') : 'what little there was'} and walked back down the drive. Nobody fired a shot.`; tone = 'mixed';
      if (paid.length) lines.push(`Paid: ${paid.join(', ')}`);
      g.respect = Math.max(0, (g.respect ?? 0) - 0.15);
      if (r() < 0.4) { g.comeBack = { kind: e.kind, size: e.size + 1, armed: e.armed, temper: e.temper, until: e.day + 30 }; g.next = Math.min(g.next < 0 ? e.day + 12 : g.next, e.day + 8 + Math.floor(r() * 8)); lines.push('A place that pays is a place that gets asked again.'); }
    }
    if (stance === 'cover') {
      // everyone into the house (the bunker or safe room if there is one), the phone or radio out, the yard to the crew (sim/smallFamily.ts)
      const hard = s.disaster.difficulty === 'hardcore';
      const allyN = s.neighbors.filter(n => n.status === 'home' && (n.radio || n.disposition >= 50)).length;
      const helped = r() < Math.min(SMALL.HELP_CAP, SMALL.HELP_BASE + SMALL.HELP_ALLY * allyN + (e.armed ? 0 : 0.1) - (hard ? 0.15 : 0));
      const lost = take(s, e.wants ?? {}, SMALL.COVER_TAKE * (hard ? 1.4 : 1) * holdOutK(p.barrier) * (helped ? 0.5 : 1));
      lines.push(helped ? 'Word went out on the phone and the radio, and help was on the road. The crew heard it and loaded up short.' : 'Word went out, but nobody was close enough to come.');
      if (!p.bunker && !p.safeRoom && r() < SMALL.HURT * (hard ? 2 : 1)) lines.push(wound(s, r, 20, 'hurt when the door was kicked'));
      title = helped ? 'Help came, and they left' : 'They took the yard'; tone = 'mixed';
      text = `${p.bunker ? 'Everyone went down the hatch' : 'Everyone got into the house and barricaded the door'}. Nobody fired a shot and nobody was lost. ${lost.length ? 'The yard was theirs for an hour.' : 'There was little to take.'}`;
      g.respect = Math.max(0, (g.respect ?? 0) - 0.1);
      if (r() < (hard ? 0.4 : 0.25)) { g.comeBack = { kind: e.kind, size: e.size + 1, armed: e.armed, temper: e.temper, until: e.day + 30 }; g.next = Math.min(g.next < 0 ? e.day + 14 : g.next, e.day + 10 + Math.floor(r() * 8)); lines.push('A place that gives up the yard is a place that gets asked again.'); }
    }
    if (stance === 'hide') {
      // everyone underground (or in the timber); they take what's lying about. Nobody gets in by the tunnel: it only opens from inside.
      let found = r() < hideFoundChance(s, e, p);
      // the bunker costs stores for every day below, and a crew that finds the place may find the way down (sim/bunkerHide.ts)
      let bunkerRes: BunkerResult | undefined, bunkerDone = false;
      if (p.bunker) {
        const sup = hideSupplies(s);
        if (!sup.viable) { stance = 'defend'; lines.push('There was nothing stored to eat or drink down there. They could not hide.'); found = true; bunkerDone = true; }
        else {
          const stay = found ? stayDays(e) : 1, can = Math.min(stay, Math.floor(sup.days)), forced = stay > sup.days;
          const used = drainStores(s, can);
          { const hit = claustrophobia(s, can); if (hit > 0) lines.push(hit >= 12 ? 'Days sealed in the dark wore on everyone: the kids cried, the old man would not speak, and morale is low.' : 'A day sealed in the dark: nobody slept, and morale is down.'); }
          lines.push(`Below for ${pluralize(can, 'day')}: ${Math.round(used.kcal / 6000)} cases of food and ${gallonsText(used.liters)} of water used.`);
          if (found) {
            let foundDay = 0;
            const ent = entranceOf(s), fc = bunkerFindChance(s, e, can, ent);
            for (let d = 0; d < can && !foundDay; d++) if (r() < fc.perDay[d]) foundDay = d + 1;
            if (forced && !foundDay) foundDay = can + 1;
            if (foundDay) {
              const o = resolveFound(s, e, foundDay, can, forced && foundDay > can, r);
              title = o.title; text = o.text; tone = o.tone; lines.push(...o.lines); bunkerRes = o.result; bunkerDone = true;
              if (o.left.wounded || o.left.dead) leaveAftermath(s, o.left.wounded, o.left.dead);
              if (o.held) { g.respect = Math.min(1, (g.respect ?? 0) + 0.25 + 0.1 * (o.left.wounded + o.left.dead)); g.next = Math.max(g.next, e.day + Math.round(15 + 35 * g.respect)); g.raidsHeld++; }
              else if (o.tone === 'bad') g.raidsLost++;
            }
          }
        }
      }
      if (bunkerRes) bunkerOut = bunkerRes;
      if (e.scouted && !bunkerDone) lines.push(found ? `${e.scouted} had walked your fence line and told them where you would hide. They knew where to look.` : `${e.scouted} told them where you would hide. They looked, and did not find it.`);
      const hidden = p.bunker || p.safeRoom;
      // a savage crew doesn't stop at the stores: they hunt for whoever lives here; so does a crew come back for them
      // (a crew of hungry men back for more stores takes them; a hard one back for whoever lives here looks harder)
      if (bunkerDone) { /* settled below ground (sim/bunkerHide.ts) */ } else if (found && !hidden && ((e.temper === 'savage' && r() < 0.6) || (e.back && e.temper === 'hard' && !trackHeld(s) && r() < 0.35))) {
        stance = 'defend';
        lines.push(e.back ? 'This time they came looking. They found the trail into the timber.' : 'They didn\'t stop at the house. They came into the trees after you, with dogs.');
      } else if (!found) { title = 'They never knew'; text = p.bunker ? 'Lights out, everyone down the hatch. Boots on the porch, voices, then the truck pulls away.' : 'Everyone into the timber, flat in the deadfall. Boots on the porch, voices, then the truck pulls away.'; tone = 'good'; }
      else {
        // (round 4) nobody home to stop them: they go through the place at their leisure, not only for what they came for
        const lost = take(s, e.wants ?? {}, (p.bunker ? 1 : 1.5) * holdOutK(p.barrier));
        lines.push(...stripEmpty(s, e, p, r, lost));
        title = 'They took what they found'; text = p.bunker ? 'From the bunker you hear them go through the house and the shop.' : 'From the trees you watch them load your supplies into the truck.'; tone = 'bad';
        if (!p.bunker && !p.safeRoom && r() < 0.3) lines.push(wound(s, r, 30, 'hurt running for the timber'));
        if (!p.bunker && p.safeRoom) lines.push('Everyone sat it out behind the safe-room door.');
      }
    } else if (stance === 'parley' || stance === 'trade') {
      const calm = r() * 100 < 35 + negotiator * 7 + gatePosture(s).parley + (e.kind === 'refugees' ? 30 : 0) + (e.kind === 'requisition' ? 15 : 0) - (e.kind === 'gang' ? 15 : 0) - (e.temper === 'savage' ? 45 : e.temper === 'hard' ? 10 : 0);
      if (calm) {
        const paid = take(s, e.wants ?? {}, stance === 'trade' ? 0.5 : 0.3);
        title = 'Talked down'; text = `${negotiator >= 5 ? 'A good talker at the gate. ' : ''}They leave with something, and nobody fired a shot.`; tone = 'mixed';
        if (paid.length) lines.push(`Paid: ${paid.join(', ')}`);
        if (e.kind === 'refugees') g.humanity = Math.min(100, g.humanity + 4);
      } else {
        stance = 'defend';
        lines.push('Talks broke down.');
      }
    }
    if (stance === 'warn') {
      const deterred = r() * 100 < p.fortress * 0.6 + (p.deter ?? 0) + (ORGANIZED.has(e.kind) ? 0 : p.signs ?? 0) + (p.armed ? 15 : -10) + (e.armed ? 0 : 25) + (e.kind === 'looters' ? 20 : 0) - (e.kind === 'gang' ? 25 : 0);
      if (deterred) { title = 'They thought better of it'; text = 'A shot over the truck and the walls behind it. They turn around in the road.'; tone = 'good'; if (e.kind === 'refugees') g.humanity = Math.max(0, g.humanity - 5); }
      else stance = 'defend';
    }
    const deterAll = stance === 'defend' && !skipFight ? deterrence(s, p) : null;
    const deter = deterAll?.score ?? 0;
    if (stance === 'defend' && !skipFight) {
      // the fight itself, second by second (sim/battle.ts); the world can play it back from g.battle
      // a crew up inside the wall (tunnelers), or one that finds a hatch outside it (an underground passage's way in): no wall to get over
      // first contact (sim/deterrence.ts): guards, dogs, cameras, the wall and towers can turn the crew back before a shot
      if (!e.dig && !e.insiderHelp && !talkAmbush && r() < turnBackChance(deter, e, angry)) {
        title = 'They thought better of it'; tone = 'good'; text = `They looked the place over from the road${deterAll?.lines.length ? `: ${deterAll.lines.join(', ')}` : ''}, and the crew turned around. No shot was fired.`;
        g.respect = Math.min(1, (g.respect ?? 0) + 0.12); g.next = Math.max(g.next, e.day + Math.round(12 + 30 * g.respect)); g.raidsHeld++;
        skipFight = true;
      }
    }
    if (stance === 'defend' && !skipFight) {
      boltPassages(s);
      const via = e.dig ? null : passageEntry(s, r, ORGANIZED.has(e.kind), e.scouted ? SCOUT_HATCH_FOUND : 1);
      if (via && e.scouted) lines.push(`${e.scouted} had marked the hatch on the way in.`);
      if (via) lines.push(via.forced ? 'They found a steel hatch in the leaf litter out in the trees and blew the blast door. They are in the passage.' : 'They found a steel hatch out in the trees, left unbolted. They are in the passage.');
      const raiders = via ? Math.min(raidersAfterHelp(e, help), 4 + Math.floor(e.size / 4)) : raidersAfterHelp(e, help);
      const orders = g.orders; delete g.orders;
      const b = planBattle(s, raiders, s.seed * 131 + e.day * 7 + 1, battleOpts(e, { deter, ...(e.dig || via || e.insiderHelp || talkAmbush ? { insideBreach: true } : {}), ...(orders?.length ? { orders } : {}), ...(angry ? { angry: true } : {}), ...(scoutPlan ? { scoutPlan } : {}) }));
      if (via) { const run = s.perimeter.find(x => x.id === via.runId); if (run) run.revealed = true; }
      g.battle = b;
      const stockBefore = stockTotal(s);
      const hurtBefore = new Set(s.personState.filter(ps => ps.needs.died == null && ps.needs.hurt.length > 0).map(ps => ps.id));
      const aliveBefore = new Set(s.personState.filter(ps => ps.needs.died == null).map(ps => ps.id));
      const battleLines = applyBattle(s, b);
      lines.push(...battleLines);
      recordBattle(s, b, e.size, e.temper);
      if (b.result === 'repelled' || b.result === 'fled') {
        // honest about the cost: the fence held, but not everyone on the place walked away whole
        const hurtNew = s.personState.filter(ps => ps.needs.died == null && ps.needs.hurt.length > 0 && !hurtBefore.has(ps.id)).length;
        const lostNew = s.personState.filter(ps => ps.needs.died != null && aliveBefore.has(ps.id)).length;   // killed in the fight: the card must not read as a clean hold
        const cost = heldCost(hurtNew, lostNew);
        title = `The fence held${cost.title}`; text = `${help ? `${listText(allies.map((a, i) => familyLabel(a.name).replace(/^the/, i ? 'the' : 'The')))} came over when they heard the shooting. ` : ''}${b.result === 'fled' ? 'They broke off and ran.' : 'None of them got past the fence.'}${cost.text}`; tone = hurtNew + lostNew > 0 ? 'mixed' : 'good';
        if (b.raid?.linePassed) lines.push(...applyRaidDamage(s, b, false, r));   // they were in the yard once: the gap stays in the wall
        if (b.raid?.ending) { title = b.raid.ending.kind === 'tribute' ? 'They took terms' : 'They passed through'; text = b.raid.text; tone = 'mixed'; }
        else if (b.raid?.beatenBack) { title = 'Driven back out'; text = b.raid.text; tone = 'mixed'; }
        for (const n of allies) n.disposition = Math.min(100, n.disposition + 5);
        // word gets around: this place shoots back (more so if they left people on the drive)
        const downed = (b.leftBehind?.wounded ?? 0) + (b.leftBehind?.dead ?? 0) + (b.leftBehind?.surrendered ?? 0);
        // (walls/hide balance pass) a wall that held with nobody across is the best word to leave on the county road: standing is not only the costly choice
        const heldFirm = b.result === 'repelled' ? REPELLED_RESPECT : 0;
        g.respect = Math.min(1, (g.respect ?? 0) + 0.25 + 0.1 * downed + heldFirm);
        g.next = Math.max(g.next, e.day + Math.round(15 + 35 * g.respect));
      } else {
        // (round 4: no second take of their wants here: applyBattle has already taken its 30–90 % share of the stores)
        const extra: string[] = [];
        if (e.kind === 'looters' || e.kind === 'gang' || e.kind === 'militia') extra.push(...stealTools(s, 0.3, 2).lines);
        extra.push(...raidTakesVehicles(s, ORGANIZED.has(e.kind)));
        lines.push(...extra);
        lines.push(...applyRaidDamage(s, b, b.result === 'overrun', r));
        title = b.result === 'overrun' ? 'They overran the place' : b.raid?.reached === 'yard' || b.raid?.reached === 'house' ? 'They broke through' : 'They got in';
        text = breachText(b.result === 'overrun', { lostStock: stockBefore - stockTotal(s) > 0 || extra.length > 0, harmed: b.events.some(x => x.kind === 'wound' || x.kind === 'death' || x.kind === 'taken'), fought: battleLines.some(l => /rounds fired/.test(l)) });
        if (b.raid) text = b.raid.text;
        tone = 'bad';
        // picked over: for a while there's not much left worth coming for; but the place is known to be soft
        g.respect = Math.max(0, (g.respect ?? 0) - 0.3);
        g.next = Math.max(g.next, e.day + 30);
      }
      if (e.kind === 'refugees') g.humanity = Math.max(0, g.humanity - 10);
    }
  }
  // a sickness abroad: anyone you let close may bring it in
  const c = contagion(s);
  const close = (e.kind === 'arrival' && stance !== 'turn_away') || ((stance === 'trade' || stance === 'parley' || stance === 'neg_aid') && e.kind !== 'horde');
  if (c.contact > 0 && close && r() < c.contact) { const l = infect(s, r, e.kind === 'arrival' ? 'they brought it in' : 'from the trade at the gate'); if (l) lines.push(l); }
  // (Hardcore) the men who tested the wire go back and say what they saw: the crew behind them follows within the week
  if (e.probe) {
    g.comeBack = { kind: e.probe.kind, size: e.probe.size + ADAPT.PROBE_FOLLOW_BONUS, armed: true, temper: e.probe.temper, until: e.day + 30, probed: true };
    g.next = Math.min(g.next, e.day + followDays(r()));
    lines.push('Whoever was out there will tell the rest. Expect them back, and more of them.');
  }
  g.history.push({ day: e.day, kind: e.kind, stance, tone });
  g.pending = null;
  const out: Outcome = { title, text, tone, lines: lines.filter(Boolean), ...(bunkerOut ? { bunker: bunkerOut } : {}) };
  g.card = out;
  log(s, `${e.title}: ${title}.`);
  return out;
}

const night0 = (s: GameState): boolean => { const h = hourOf(s.clock.t); return h < 6 || h >= 20; };
const stockTotal = (s: GameState): number => Object.values(s.stock).reduce((a: number, v) => a + (typeof v === 'number' ? v : 0), 0);

/** The aftermath line of a raid that got in, tied to what actually happened (stores / tools / vehicles gone, people hurt or taken). */
export function breachText(overrun: boolean, o: { lostStock: boolean; harmed: boolean; fought: boolean }): string {
  const how = overrun ? 'They overran the place' : 'They broke through the line';
  if (o.lostStock && o.harmed) return `${how}, took what they could carry and left people hurt behind them.`;
  if (o.lostStock) return `${how} and took what they came for.`;
  if (o.harmed) return `${how} and hurt people, but found nothing they could carry off.`;
  return o.fought ? `${how}, but found nothing worth taking and left.` : `${how}, looked the place over, found nothing worth taking and left without a fight.`;
}

/** Warning-phase gossip from the neighbors (a line for the ticker/log), sometimes. */
export function neighborGossip(s: GameState, r: () => number): string | null {
  const home = s.neighbors.filter(n => n.status === 'home');
  if (!home.length || r() > 0.15) return null;
  const n = pick(r, home);
  const N = n.name[0].toUpperCase() + n.name.slice(1);
  return pick(r, [
    `${N} are buying feed and fuel by the pickup load.`,
    `${N} say their cousin in the city can't get cash out of the bank.`,
    `${N} have been digging something behind their barn.`,
    `${N} are talking about going to family in Idaho.`,
    `${N} asked if you'd heard anything on the radio.`,
  ]);
}
