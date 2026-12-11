/**
 * Practice runs ("test your preps") and the who-can-use-it readout (docs/drills/practice_runs.md). Pure; Standard difficulty only.
 *
 * A drill is optional, costs an hour or two of each adult's day, resolves at once and reveals findings read from the live state. The
 * only reward is a small confidence edge (a morale term, capped) that fades, plus the gate drill's readiness; nothing hard-fails.
 * `untrainedGoods` lists what the place owns that nobody on it can run, so a bought kit never reads as fully ready.
 */
import { dayIndex, calendarOf, type GameState } from './state';
import { isStandard } from './schoolCore';
import { isFinished } from './construction';
import { log } from './economy';
import { bestHand, bestLevel, practice, SKILL_NAME, type Practiced } from './skills';
import { waterDaysStored } from './water';
import { needsHookup, backupPower } from './hookups';
import { chimneyState } from './upkeep';
import { homeBeds } from './blueprints';
import { bugOutPlan } from './bugout';
import { isAbsent } from './weekender';
import { drillAmmo, drillable, coursesOf } from './courses';
import { policyOf } from './autopilot';
import { seasonOf } from './newsPool';
import { householdsOf } from './quarters';

export type DrillId = 'fire' | 'water' | 'power' | 'gate' | 'bag';
export const DRILL_IDS: readonly DrillId[] = ['fire', 'water', 'power', 'gate', 'bag'];
export interface DrillDef { id: DrillId; name: string; blurb: string; /** Hours of each adult at home. */ hours: number }
export const DRILLS: Record<DrillId, DrillDef> = {
  fire: { id: 'fire', name: 'Fire and shelter-in-place', blurb: 'Everyone out, count heads, then back in: who gets to what.', hours: 1 },
  water: { id: 'water', name: 'Water-out day', blurb: 'Shut off the taps for a day and live on what is stored and treated.', hours: 2 },
  power: { id: 'power', name: 'Power-out night', blurb: 'Throw the main and run the night on batteries, the generator and lamps.', hours: 2 },
  gate: { id: 'gate', name: 'Gate and watch', blurb: 'Walk the alarm: who goes where, who has the radio, who has the ammunition.', hours: 1 },
  bag: { id: 'bag', name: 'Bug-out bag check', blurb: 'Open every bag, check the route and the vehicle.', hours: 1 },
};

/** Days before the same drill can be run again (a drill is a check, not a chore to grind). */
export const COOLDOWN_DAYS = 7;
/** Fatigue an adult picks up per drill hour. */
export const FATIGUE_PER_HOUR = 3;
/** The household morale a full set of fresh drills can give at most. */
export const MORALE_CAP = 2;
/** A confidence edge fades by this factor a day (about a 46-day half-life). */
export const EDGE_FADE = 0.985;
/** A skill level at or above this counts as someone who can run the thing. */
export const CAN_RUN = 2;
/** The autopilot suggests a drill only if it has not been run in this many days. */
export const SUGGEST_AFTER_DAYS = 90;

export interface DrillRun { day: number; /** Ids of the findings it turned up. */ found: string[] }
export interface DryRuns {
  last: Partial<Record<DrillId, DrillRun>>;
  /** Confidence 0 to 1 per drill. */
  edge: Partial<Record<DrillId, number>>;
  /** The year*4+season the autopilot last suggested one. */
  asked?: number;
  /** The generator was started under load at a power drill. */
  tested?: boolean;
  day?: number;
}
export const dryRunsOf = (s: GameState): DryRuns => (s.dryRuns ??= { last: {}, edge: {} });
export const drillsOn = (s: GameState): boolean => isStandard(s);

export interface Finding { id: string; text: string; fix: string }
const F = (id: string, text: string, fix: string): Finding => ({ id, text, fix });

const adultsHere = (s: GameState) => s.people.filter(p => (!p.kid || p.age >= 14) && !isAbsent(s, p.id) && s.personState.find(x => x.id === p.id)?.needs && (() => { const n = s.personState.find(x => x.id === p.id)!.needs; return n.died == null && !n.left && !n.taken; })());
const n = (s: GameState, k: string): number => (s.stock as unknown as Record<string, number>)[k] ?? 0;
const built = (s: GameState, ...kinds: string[]): boolean => s.structures.some(st => kinds.includes(st.kind) && isFinished(st));
const ids = (s: GameState): string[] => adultsHere(s).map(p => p.id);
const medicOk = (s: GameState) => bestLevel(s, 'medic', ids(s)) >= CAN_RUN;

/** What a drill turns up right now (read from the live state; nothing is changed). */
export function findingsFor(s: GameState, id: DrillId): Finding[] {
  const out: Finding[] = [], heads = s.people.length;
  if (id === 'fire') {
    if (chimneyState(s) !== 'clean') out.push(F('fire_chimney', 'The chimney is not clean. A creosote fire is the usual way a house burns in winter.', 'Sweep the chimney (Upkeep).'));
    if (homeBeds(s) < heads) out.push(F('fire_beds', `The house has beds for ${homeBeds(s)} of ${heads}: the rest would have no sheltered place to count off.`, 'Add a bed or a home.'));
    if (waterDaysStored(s) < 1) out.push(F('fire_water', 'Less than a day of water is stored. There is nothing to fight a small fire with.', 'Add a cistern or jugs.'));
    if (!medicOk(s)) out.push(F('fire_burn', 'Nobody is trained in first aid. A burn or smoke case would be treated by guesswork.', 'A first-aid course (Family, Courses).'));
  } else if (id === 'water') {
    const days = waterDaysStored(s);
    if (days < 3) out.push(F('water_stored', `Stored water covers about ${Math.floor(days)} ${Math.floor(days) === 1 ? 'day' : 'days'}. A dry pump means a hard second day.`, 'Add a cistern, a tote or jugs.'));
    if (needsHookup(s).some(h => h.kind === 'pump_power')) out.push(F('water_pump', 'The pump has no power cable. The tap runs only while something else does.', 'Run a power cable to the pump.'));
    if (!built(s, 'well_hand') && !(n(s, 'water_filter') >= 1 || n(s, 'water_bleach') >= 1 || n(s, 'ro_system') >= 1)) out.push(F('water_treat', 'Nothing here treats water: no filter, bleach or reverse osmosis unit, and no hand pump.', 'Buy a filter or bleach (Shop).'));
  } else if (id === 'power') {
    const bp = backupPower(s);
    if (!bp.ok) out.push(F('power_backup', `The backup does not work: ${bp.detail}.`, 'Build a source and run a cable to the house.'));
    const gen = n(s, 'generator') >= 1 || built(s, 'generator_shed');
    if (gen && !dryRunsOf(s).tested) out.push(F('power_untested', 'The generator has never been started under load. Whether it runs is still a guess.', 'Run this drill once it has fuel and a hand who knows it.'));
    if (gen && n(s, 'fuel') < 1) out.push(F('power_fuel', 'The generator has no fuel.', 'Buy fuel (Shop, Fuel and hire).'));
    if (gen && Math.max(bestLevel(s, 'mechanic', ids(s)), bestLevel(s, 'electrical', ids(s))) < CAN_RUN) out.push(F('power_hand', 'Nobody can start or mend the generator if it balks at night.', 'A small-engines or wiring course.'));
    if (built(s, 'battery_shed', 'battery_bank') && s.utilities.report.batteryPct < 0.25) out.push(F('power_battery', `The battery bank is at ${Math.round(s.utilities.report.batteryPct * 100)} percent. A night would drain it.`, 'Add panels or charge it.'));
  } else if (id === 'gate') {
    const gunner = adultsHere(s).filter(p => drillable(s, p));
    if (!s.armory.guns.length) out.push(F('gate_guns', 'Nobody on the place is armed. The alarm has nothing to answer it.', 'Armory.'));
    else {
      const am = drillAmmo(s);
      if (am && am.have <= 0) out.push(F('gate_ammo', `No ${am.cal} ammunition on hand.`, 'Buy ammunition (Armory).'));
      const ready = gunner.length ? gunner.reduce((a, p) => a + (coursesOf(s).drills.ready[p.id] ?? 0), 0) / gunner.length : 0;
      if (ready < 0.3) out.push(F('gate_untrained', 'Nobody has drilled the alarm. People freeze or go the wrong way.', 'Set a weekly Drill (Family).'));
      if (bestLevel(s, 'shooting', ids(s)) < CAN_RUN) out.push(F('gate_shot', 'Nobody shoots well. The guns are there and nobody can use them.', 'Range time or a hunter-safety course.'));
    }
    if (n(s, 'radios') + n(s, 'sw_radio') + n(s, 'ham_rig') < 1) out.push(F('gate_radio', 'No radio. The watch cannot reach the house, and the house cannot hear the road.', 'Buy radios (Shop).'));
  } else {
    const plan = bugOutPlan(s);
    const bags = n(s, 'bugout_bag');
    if (bags < heads) out.push(F('bag_count', `${Math.floor(bags)} bug-out ${Math.floor(bags) === 1 ? 'bag' : 'bags'} for ${heads} people.`, 'Buy bags (Shop).'));
    if (plan.route.vehicleBlocked) out.push(F('bag_route', `By vehicle: ${plan.route.vehicleBlocked}.`, 'Clear the way or plan to go on foot.'));
    else if (!plan.vehicles.length && !plan.seats) out.push(F('bag_vehicle', 'No running vehicle with fuel. The whole family would go on foot.', 'Fuel a vehicle (Shop) or pack for foot.'));
    if (plan.left.length) out.push(F('bag_seats', `The vehicles seat ${plan.seats} of ${heads}.`, 'Add a vehicle or take foot bags.'));
    if (!medicOk(s)) out.push(F('bag_first_aid', 'Nobody on the road would know what is in the first-aid kit.', 'A first-aid course (Family, Courses).'));
  }
  return out;
}

/** Why a drill cannot be run now, or null. */
export function drillProblem(s: GameState, id: DrillId): string | null {
  if (!drillsOn(s)) return 'Drills are a Standard game feature.';
  if (s.ending && !s.ending.continued) return 'The run is over.';
  if (!adultsHere(s).length) return 'Nobody is at home to run it.';
  const last = s.dryRuns?.last[id];
  const day = dayIndex(s.clock.t);
  if (last && day - last.day < COOLDOWN_DAYS) return `Run this week (${COOLDOWN_DAYS - (day - last.day)} ${COOLDOWN_DAYS - (day - last.day) === 1 ? 'day' : 'days'} until the next).`;
  if (id === 'gate' && !s.armory.guns.length && n(s, 'radios') + n(s, 'sw_radio') + n(s, 'ham_rig') < 1) return 'No guns and no radio: nothing to rehearse yet.';
  return null;
}

/** Run a drill: costs the adults' time, turns up findings, leaves a fading confidence edge. Returns the result line (also in the log). */
export function runDrill(s: GameState, id: DrillId): string | null {
  if (drillProblem(s, id)) return null;
  const D = dryRunsOf(s), def = DRILLS[id], day = dayIndex(s.clock.t);
  const who = adultsHere(s);
  let found = findingsFor(s, id);
  for (const p of who) { const ps = s.personState.find(x => x.id === p.id); if (ps) ps.fatigue = Math.max(0, Math.min(100, (ps.fatigue ?? 0) + def.hours * FATIGUE_PER_HOUR)); }
  // the power drill starts the generator under load: with fuel on hand it is tested now
  if (id === 'power' && (n(s, 'generator') >= 1 || built(s, 'generator_shed')) && n(s, 'fuel') >= 1) { D.tested = true; found = found.filter(f => f.id !== 'power_untested'); }
  D.last[id] = { day, found: found.map(f => f.id) };
  D.edge[id] = Math.max(D.edge[id] ?? 0, found.length ? 0.5 : 1);
  if (id === 'power') { const k: Practiced = bestLevel(s, 'electrical', ids(s)) >= bestLevel(s, 'mechanic', ids(s)) ? 'electrical' : 'mechanic'; const h = bestHand(s, k); if (h) practice(s, h.id, k, 1); }
  if (id === 'gate') for (const p of who) if (drillable(s, p)) { const r = coursesOf(s).drills.ready; r[p.id] = Math.min(1, (r[p.id] ?? 0) + 0.1); }
  const line = found.length
    ? `${def.name} drill: ${found.length === 1 ? 'one gap' : `${found.length} gaps`} found. ${found[0].text}${found.length > 1 ? ` (and ${found.length - 1} more.)` : ''}`
    : `${def.name} drill: it went smoothly. Nobody could find a gap, and the household is steadier for it.`;
  log(s, line);
  return line;
}

/** Findings from the last run of a drill that are still true now (a fixed gap drops off the list). */
export function openFindings(s: GameState, id: DrillId): Finding[] {
  const last = s.dryRuns?.last[id];
  if (!last || !last.found.length) return [];
  const now = new Map(findingsFor(s, id).map(f => [f.id, f]));
  return last.found.map(f => now.get(f)).filter((f): f is Finding => !!f);
}

/** The household morale from fresh drills (0 to MORALE_CAP). */
export function confidenceMorale(s: GameState): number {
  const e = s.dryRuns?.edge;
  if (!e || !drillsOn(s)) return 0;
  return Math.min(MORALE_CAP, Object.values(e).reduce((a, v) => a + (v ?? 0), 0) * 0.8);
}

// ── who can use it ──

export interface Untrained { id: string; /** What the place owns. */ own: string; skill: Practiced; best: number; line: string; fix: string }
interface Row { id: string; own: string; has: (s: GameState) => boolean; skills: Practiced[]; fix: string }
const ROWS: Row[] = [
  { id: 'medical', own: 'medical supplies', has: s => ['ifak', 'splints', 'antibiotics', 'medical_books', 'clinic_suite'].some(k => n(s, k) >= 1), skills: ['medic'], fix: 'a first-aid course (Family, Courses)' },
  { id: 'radio', own: 'the ham radio', has: s => n(s, 'ham_rig') >= 1 || n(s, 'radio_mast') >= 1 || built(s, 'radio_mast'), skills: ['radio'], fix: 'the ham license guide (Shop) and radio time' },
  { id: 'generator', own: 'the generator', has: s => n(s, 'generator') >= 1 || built(s, 'generator_shed'), skills: ['mechanic', 'electrical'], fix: 'a small-engines or wiring course' },
  { id: 'solar', own: 'the solar and batteries', has: s => built(s, 'solar_array', 'solar_farm', 'garage_solar', 'lodge_solar', 'battery_shed', 'battery_bank') || n(s, 'inverter') >= 1, skills: ['electrical'], fix: 'a wiring and solar course' },
  { id: 'guns', own: 'the guns', has: s => s.armory.guns.length > 0, skills: ['shooting'], fix: 'range time, a drill or a hunter-safety course' },
  { id: 'garden', own: 'the garden', has: s => built(s, 'garden', 'field', 'greenhouse', 'greenhouse_heated'), skills: ['gardener'], fix: 'a gardening course or a book' },
  { id: 'animals', own: 'the animals', has: s => built(s, 'chicken_coop', 'barn', 'sheep_barn'), skills: ['husbandry'], fix: 'a husbandry course or a book' },
];

/** Goods and buildings the place owns that nobody at home can run (Standard only). */
export function untrainedGoods(s: GameState): Untrained[] {
  if (!drillsOn(s)) return [];
  const who = ids(s);
  if (!who.length) return [];
  const out: Untrained[] = [];
  for (const r of ROWS) {
    if (!r.has(s)) continue;
    const best = Math.max(...r.skills.map(k => bestLevel(s, k, who)));
    if (best >= CAN_RUN) continue;
    const k = r.skills[0];
    out.push({ id: r.id, own: r.own, skill: k, best: Math.floor(best), line: `Owned, but nobody here can run ${r.own} (${r.skills.map(x => SKILL_NAME[x].toLowerCase()).join(' or ')} ${Math.floor(best)} of ${CAN_RUN} needed).`, fix: r.fix });
  }
  return out;
}

/** The one-line readout beside Get operational, or null when every owned thing has a trained hand. */
export function readinessLine(s: GameState): string | null {
  const u = untrainedGoods(s);
  return u.length ? `Owned, nobody trained: ${u.map(x => x.own.replace(/^the /, '')).join(', ')}` : null;
}

// ── once a day ──

/** The edge fades; the autopilot may suggest one drill, at most once a season. Returns log lines. */
export function dryRunsDay(s: GameState): string[] {
  const D = s.dryRuns;
  const day = dayIndex(s.clock.t);
  if (D && D.day !== day) {
    D.day = day;
    for (const k of Object.keys(D.edge) as DrillId[]) { D.edge[k] = (D.edge[k] ?? 0) * EDGE_FADE; if ((D.edge[k] ?? 0) < 0.02) delete D.edge[k]; }
  }
  if (!drillsOn(s)) return [];
  const heads = householdsOf(s.people);
  if (!heads.length || !heads.some(h => policyOf(s, h.id) !== 'off')) return [];
  const { doy, year } = calendarOf(s.clock);
  const seasonKey = year * 4 + ['winter', 'spring', 'summer', 'fall'].indexOf(seasonOf(doy));
  if (s.dryRuns?.asked === seasonKey) return [];
  let best: { id: DrillId; n: number } | null = null;
  for (const id of DRILL_IDS) {
    if (drillProblem(s, id)) continue;
    const last = s.dryRuns?.last[id];
    if (last && day - last.day < SUGGEST_AFTER_DAYS) continue;
    const c = findingsFor(s, id).length;
    if (c > 0 && (!best || c > best.n)) best = { id, n: c };
  }
  if (!best) return [];
  dryRunsOf(s).asked = seasonKey;
  return [`The standing orders suggest a ${DRILLS[best.id].name.toLowerCase()} drill when there is an hour to spare (Projects). It costs nothing but time, and is optional.`];
}
