/**
 * "Is the compound operational?": a five-line checklist (shelter, water,
 * power, food, defense), each unmet item one line and at most one action.
 * Derived from the state only: no new mechanic, nothing is locked behind it.
 * The HUD draws it on top of the Build tab (sim/guidance.ts has the rest).
 */
import { runFinished, type Pt, UTILITY_LINES } from './perimeter';
import { homeBeds, isHome } from './blueprints';
import { daysOfFood, peopleHere, wholeFoodDays } from './needs';
import { foodNudge } from './spendGuard';
import { isFinished } from './construction';
import { defenseReport, type DefenseReport } from './defenseReport';
import { buildOff, type SuggestionAct } from './guidance';
import { POWER_BUILDINGS as POWER, hookupTone, notWorking, powerOnPlace } from './hookups';
import type { GameState } from './state';
import { stuckAction, stuckProject } from './stalls';
import { pluralize } from './words';
import { domeWellHousehold } from './dome/live';
import { crewNudge, foodCrewNudge } from './crewNudge';
import { homeAdvice } from './homeAdvice';
import { housingShortfall } from './housing';
import { once } from './readOnce';

export type OpId = 'shelter' | 'water' | 'power' | 'food' | 'defense';
export interface OpItem {
  id: OpId;
  /** One word: Shelter, Water, Power, Food, Defense. */
  label: string;
  done: boolean;
  /** One short line: what is in place, or what is missing. */
  line: string;
  /** Shown instead of a plain tick: the row is met (what counts is unchanged) but something about it still needs doing, in a few words. */
  caveat?: string;
  /** The one-click next step when it is not done (never a requirement). */
  act?: { label: string; act: SuggestionAct };
}

/**
 * A defense score at or above this ticks the checklist's Defense row. The tab's own "Guarded" label starts at 45; the row ticks at 40 because a
 * chain-link ring with the adults armed scores 43 and a first-timer could not otherwise reach the tick before the first hit (playtest 3: 1 %).
 */
export const DEFENSE_OK = 40;
/** The Food row ticks with something growing only when at least this many days of food are put by too. */
export const FOOD_OK_DAYS = 30;

const WATER = ['well_hand', 'well_drilled', 'cistern', 'water_tower'];
const FOOD = ['garden', 'field', 'greenhouse', 'greenhouse_heated', 'polytunnel', 'high_tunnel', 'orchard', 'orchard_grove', 'orchard_terraced', 'aquaponics'];

/** The Next-steps ids the checklist already covers (the Build tab and the compound board skip them). */
export const OP_COVERED: ReadonlySet<string> = new Set(['roof', 'beds', 'water', 'food', 'power']);

/** `report`: a defense report already worked out for this state (the board shares one instead of computing two). */
export const operational = (s: GameState, drive?: readonly Pt[], report?: DefenseReport): OpItem[] =>
  once(s, `operational|${drive ? drive.join(';') : ''}`, () => operationalNow(s, drive, report));   // (`report`, when given, is the same reading's own)
const lower = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);
function operationalNow(s: GameState, drive?: readonly Pt[], report?: DefenseReport): OpItem[] {
  const fin = (kinds: string[]) => s.structures.some(st => kinds.includes(st.kind) && isFinished(st));
  const staked = (kinds: string[]) => s.structures.some(st => kinds.includes(st.kind));
  const stake = (kind: string, label: string): OpItem['act'] => (buildOff(s, kind) ? undefined : { label, act: { type: 'stake', kind } });
  const out: OpItem[] = [];

  // shelter: a finished home with a bed for everyone
  const people = peopleHere(s), beds = homeBeds(s), homes = s.structures.filter(st => isHome(st.kind));
  const stuck = stuckProject(s), nudge = crewNudge(s), adv = homeAdvice(s);
  const shelterDone = homes.some(isFinished) && beds >= people;
  out.push({ id: 'shelter', label: 'Shelter', done: shelterDone,
    line: shelterDone ? `${pluralize(beds, 'bed')} for ${people}` : homes.length === 0 ? 'No roof yet' : !homes.some(isFinished) ? (homes.some(h => h.roofLost) ? 'The roof is going back on' : 'Home going up') : `${housingShortfall(s).noBed || people - beds} without a bed`,
    ...(shelterDone ? {} : homes.length === 0 ? { act: stake(adv?.kind ?? 'timber_cabin', `Stake a ${adv?.name ?? 'cabin'}`) } : homes.some(isFinished) ? { act: stake(adv?.kind ?? 'cottage', `Add a ${adv?.name ?? 'cottage'}`) } : stuck?.at && homes.some(h => h.id === stuck.at) ? { act: { label: stuckAction(stuck), act: { type: 'order' as const, lines: stuck.lines } } } : nudge && homes.some(h => h.id === nudge.id) ? { act: { label: nudge.lines.length ? `Order and hire a crew (~$${nudge.totalUsd.toLocaleString('en-US')})` : `Hire a crew (~$${nudge.usd.toLocaleString('en-US')})`, act: { type: 'crew' as const, id: nudge.id, ...(nudge.lines.length ? { lines: nudge.lines } : {}) } } } : { act: { label: 'Projects', act: { type: 'select' as const, id: homes[0].id } } }) });

  // water
  // a source standing is not water in the house when it was meant to reach it: a pump with no power, or a home with no running water, keeps the tick off (QA run 4: the tick lied)
  // (a hand well or a cistern is water without a pipe: only a drilled well or tower promises running water)
  const dryHome = fin(WATER) ? notWorking(s, 'plumb') : null, dryPump = fin(WATER) ? notWorking(s, 'pump_power') : null;
  const wet = dryHome && (dryHome.hook.tool !== null || dryHome.hook.unsafe) ? { id: dryHome.id, line: dryHome.hook.unsafe ? `No running water: ${lower(dryHome.hook.text.split(':')[0])}` : 'The home has no running water' }
    : dryPump ? { id: dryPump.id, line: dryPump.hook.state === 'underway' ? `The well pump ${dryPump.hook.text.replace(/^waiting/, 'is waiting')}` : dryPump.hook.text } : undefined;
  const domeWell = domeWellHousehold(s).fitted;   // a bought dome deep well is a drilled well too
  const waterDone = (fin(WATER) && !wet) || domeWell;
  out.push({ id: 'water', label: 'Water', done: waterDone, line: waterDone ? 'A working source' : wet ? wet.line : staked(WATER) ? 'Well going in' : 'No water on the place',
    ...(waterDone ? {} : wet ? { act: { label: 'Show me', act: { type: 'select' as const, id: wet.id } } } : staked(WATER) ? {} : { act: stake(s.site.gwDepth > 9 ? 'well_drilled' : 'well_hand', s.site.gwDepth > 9 ? 'Drill a well' : 'Dig a well') }) });

  // power
  const powerDone = powerOnPlace(s);
  // power made on the place is not power in the house: a home it does not reach keeps the tick (what counts is unchanged) but the row says so
  const dark = powerDone ? notWorking(s, 'wire') : null, unwired = dark && !hookupTone(s, [{ id: dark.id, kind: 'wire' }]).optional ? dark.hook : null;
  // (UX 113: a drilled well whose pump stood dry also kept a plain tick beside "0 kW" and "Pump has no power": say so)
  const pumpDry = powerDone && !unwired ? notWorking(s, 'pump_power')?.hook ?? null : null;
  const caveat = unwired ? 'the house is not wired' : pumpDry ? (pumpDry.state === 'underway' ? 'the pump is not on yet' : 'the pump has no power') : null;
  const darkLine = !unwired ? '' : unwired.unsafe ? `the house has ${lower(unwired.text.split(':')[0]).replace(/^old wiring unsafe$/, 'unsafe old wiring')}` : unwired.state === 'missing' ? 'no power reaches the house yet' : unwired.state === 'ready' ? 'the house is wired at the next midnight' : 'the house is being wired';
  out.push({ id: 'power', label: 'Power', done: powerDone, ...(caveat ? { caveat } : {}), line: powerDone ? (unwired ? `Power on the place, but ${darkLine}` : pumpDry ? `Power on the place, but the well pump ${pumpDry.state === 'underway' ? pumpDry.text : pumpDry.tool ? 'is too far from it' : 'runs short'}` : 'Power on the place') : staked(POWER) ? 'Power going in' : 'No power',
    ...(powerDone || staked(POWER) ? {} : { act: stake('solar_array', 'Stake solar') }) });

  // food: something growing, or ninety days put by
  const left = daysOfFood(s), days = wholeFoodDays(s), put = Number.isFinite(left) ? `${days} ${days === 1 ? 'day' : 'days'} of food on hand` : 'nobody left to feed';
  // (balance 2026-12) a finished garden alone no longer ticks Food: a household with under a month on the shelf and one garden went hungry in most
  // of the audit's hunger wipes, so the tick wants a month put by as well, and the row offers the shelf at any shortfall below it
  const growing = fin(FOOD), thin = days < FOOD_OK_DAYS;
  const foodDone = days >= 90 || (growing && !thin);
  const shelf = !foodDone && thin && (growing || staked(FOOD) || days < 1) && foodNudge(s, FOOD_OK_DAYS) ? { act: { label: 'Stock some food', act: { type: 'shop' as const, tab: 'food' as const } } } : null;
  // a garden staked and not going up (the family's hours are short) is the crew's job, as for the home
  const fc = !foodDone && !growing && staked(FOOD) && days >= 14 ? foodCrewNudge(s) : null;
  const crew = fc ? { act: { label: `Hire a crew to finish the planting (~$${fc.usd.toLocaleString('en-US')})`, act: { type: 'crew' as const, id: fc.id, ...(fc.lines.length ? { lines: fc.lines } : {}) } } } : null;
  out.push({ id: 'food', label: 'Food', done: foodDone, line: foodDone ? (growing ? 'Growing' : put) : growing ? `Growing, but only ${days} ${days === 1 ? 'day' : 'days'} on hand` : staked(FOOD) ? `Planting; ${put}` : `Nothing growing; ${put}`,
    ...(foodDone ? {} : crew ? crew : shelf ? shelf : growing || staked(FOOD) ? {} : { act: stake('garden', 'Stake a garden') }) });

  // defense: guarded or better
  const d = report ?? defenseReport(s, drive);
  const defDone = d.score >= DEFENSE_OK;
  out.push({ id: 'defense', label: 'Defense', done: defDone, line: defenseLine(s, d, defDone),
    ...(defDone ? {} : d.barrier < 40 && !buildOff(s, 'chain_link') ? { act: { label: 'Fence the compound (chain link)', act: { type: 'tool' as const, tool: 'chain_link' } } } : { act: { label: 'Defense', act: { type: 'open' as const, right: 'defense' as const } } }) });

  return out;
}

/** The Defense row's words: the score, and while it is under the tick, the one thing most missing (read from the same report, so it never says "to do" without saying what). */
export function defenseLine(s: GameState, d: DefenseReport, done: boolean): string {
  const head = `${d.label}, ${d.score} of 100`;
  if (done) return head;
  const open = d.walls.find(c => c.id === 'line' && !c.ok);
  // (the pipe and cable of a house that came with the land are runs too, and are no fence: play 189 read "the fence has gaps" on open ground)
  const lines = s.perimeter.filter(r => !UTILITY_LINES.includes(r.kind));
  const gap = !lines.some(r => runFinished(r)) ? (lines.length ? 'the fence is going up' : 'no fence yet')
    : open ? 'the fence has gaps'
    : d.detection < 30 ? 'nobody on watch'
    : d.fight.some(c => !c.ok) ? 'too few armed'
    : 'the fence is weak';
  return `${head}: ${gap}`;
}

/** Items still to do, and how many are done. */
export const operationalCount = (items: OpItem[]) => ({ done: items.filter(i => i.done).length, total: items.length });
