/**
 * How a run ends, and the report card (GDS §1 and §4, decided with the
 * user: "Rescue, new equilibrium or wipe"; "Newspaper-style + specific
 * lines"). Stats are kept from the day it hits; the run ends when the
 * outside world comes back, when the place has fed itself for a year, or
 * when the family is gone. The card grades the run and calls out what
 * actually mattered: the cistern, the bunker, first aid, who was turned away.
 * Pure.
 */
import { VEHICLES } from './vehicles';
import { isFinished } from './construction';
import { isHome } from './blueprints';
import { DISASTERS, TRACKS, fallDoneDay, trackSettled } from './disaster';
import { dayIndex, type GameState } from './state';

export interface RunStats {
  /** Days since the hit that were tallied. */
  days: number;
  hungryDays: number;
  dryDays: number;
  darkDays: number;
  kcalNeed: number;
  kcalGrown: number;
  wounds: number;
  maxDose: number;
  /** The peak headcount (arrivals count). */
  peak: number;
  /** Day the outside world was last back to normal (all tracks ≥ 0.9), or −1. */
  okSince: number;
  /** Consecutive days the place fed itself (grown ≥ need). */
  selfFed: number;
  /** The last year of food grown and needed (kcal; sums that fade over a year, so a winter of eating the harvest counts). */
  grownYear: number;
  needYear: number;
  /** The bug-out that ended the run (sim/bugout.ts). */
  bugOut?: { day: number; going: number; left: number; vehicles: string[]; foodDays: number; rangeKm: number; covered: boolean; /** The kept town house, as somewhere to go (sim/weekender.ts). */ fallback?: string;
    /** The trip (sim/bugout.ts): on foot or by vehicle, where to, the route risk and how it went, who was lost on the way, and the food days on arrival. Optional: saves from before have none. */
    mode?: 'vehicle' | 'foot'; dest?: 'cache' | 'town' | 'open'; destName?: string; miles?: number; risk?: number; outcome?: 'clean' | 'late' | 'robbed' | 'lost_one'; lost?: string; arrivedFoodDays?: number; bags?: number };
}

export const emptyStats = (): RunStats => ({ days: 0, hungryDays: 0, dryDays: 0, darkDays: 0, kcalNeed: 0, kcalGrown: 0, wounds: 0, maxDose: 0, peak: 0, okSince: -1, selfFed: 0, grownYear: 0, needYear: 0 });

/** The place feeds everyone: over the last year (and at least 13 months in) it grew 95 % of what was eaten. */
export const selfSufficient = (st: RunStats) => st.days >= 400 && st.grownYear >= 0.95 * st.needYear;

export type EndKind = 'recovered' | 'new_normal' | 'equilibrium' | 'wipe' | 'bug_out' | 'founded';
export interface Ending { kind: EndKind; day: number; continued: boolean }

import { placeLine } from './settlement';
import { isGod } from './godMode';
import { RICH_START } from './richStart';
import { domeRunning } from './dome/runningLine';
import { compactUsd } from './richStartCard';
import { declareWipe, wipeSummary } from './wipe';
import { CAUSE_TEXT, inferCause } from './deaths';
import { pluralize } from './words';
import { kmText, remText } from './units';
const living = (s: GameState) => s.personState.filter(ps => ps.needs.died == null).length;

/** Once a day after the hit: tally, then see whether the run is over. */
export function tallyDay(s: GameState): Ending | null {
  const d = s.disaster;
  // the last of them gone ends the run whenever it happens: in the quiet years between eras, or after a card that was played on (sim/wipe.ts: nobody alive on the property)
  const wiped = declareWipe(s);
  if (wiped) return wiped;
  if (!d.kind || s.clock.t < d.hitAt || (s.ending && !s.ending.continued)) return null;
  const st = s.stats, day = Math.floor(s.clock.t - d.hitAt);
  if (day <= st.days - 1) return null;
  st.days = day + 1;
  const f = s.food;
  st.kcalNeed += f.needKcal; st.kcalGrown += f.producedKcal;
  if (f.ateKcal < f.needKcal * 0.9) st.hungryDays++;
  if (s.utilities.report.shortL > 0) st.dryDays++;
  const homes = s.structures.filter(x => isFinished(x) && isHome(x.kind));
  if (homes.length && !homes.some(h => s.utilities.lit.includes(h.id))) st.darkDays++;
  st.wounds = Math.max(st.wounds, s.personState.reduce((a, ps) => a + ps.needs.hurt.length, 0));
  st.maxDose = Math.max(st.maxDose, ...s.personState.map(ps => ps.needs.dose));
  st.peak = Math.max(st.peak, living(s));
  st.selfFed = f.producedKcal >= f.needKcal * 0.9 ? st.selfFed + 1 : 0;
  st.grownYear = st.grownYear * (1 - 1 / 365) + f.producedKcal;
  st.needYear = st.needYear * (1 - 1 / 365) + f.needKcal;
  // back as far as it's coming: all the way, or (a partial recovery) where it settles
  // (and not before the last track has stopped falling: a mild drought dip sits above a partial ceiling from day 0, and must not read as "settled" at day 90)
  const ok = d.fate === 'never' || day < fallDoneDay(d) ? false : TRACKS.every(k => trackSettled(d, k));
  if (!ok) st.okSince = -1; else if (st.okSince < 0) st.okSince = day;
  if (s.ending) return null;          // playing on after the card
  // the run ends: the world back for a month (and at least three months in); a year and more feeding yourselves
  let kind: EndKind | null = null;
  if (ok && st.okSince >= 0 && day - st.okSince >= 30 && day >= 90) kind = d.fate === 'partial' ? 'new_normal' : 'recovered';
  else if (selfSufficient(st)) kind = 'equilibrium';
  if (!kind) return null;
  s.ending = { kind, day: Math.floor(s.clock.t), continued: false };
  return s.ending;
}

export interface ReportCard { masthead: string; date: string; headline: string; sub: string; grade: string; score: number; lines: string[]; facts: Array<[string, string]> }

/** The report card: a grade and the lines that tell what this build did. */
/** The local paper's name by region (procedural text; US spelling). Unknown regions keep the old default. */
export const MASTHEADS: Record<string, string> = {
  mountain_west: 'The Range Gazette', appalachia: 'The Hollow Herald', desert: 'The Mesa Dispatch', north_woods: 'The Northwoods Pioneer', plains: 'The Prairie Sentinel',
  pnw: 'The Cascade Chronicle', upper_midwest: 'The Lakeland Ledger', new_england: 'The Granite Register', ozarks: 'The Ozark Mountaineer', hill_country: 'The Hill Country Bulletin', rust_belt: 'The Valley Courier',
};
export const mastheadOf = (region?: string): string => (region && MASTHEADS[region]) || 'The Valley Courier';

export function reportCard(s: GameState): ReportCard {
  const d = s.disaster, st = s.stats, g = s.gate;
  const fin = s.structures.filter(isFinished);
  const has = (k: string) => fin.some(x => x.kind === k);
  const alive = living(s), total = s.personState.filter(p => !p.needs.left).length + (s.lineage?.wards?.length ?? 0);   // (children fostered out are still of the family)
  const lost = s.people.filter((_, i) => s.personState[i]?.needs.died != null && !s.personState[i]?.needs.left);
  const def = d.kind ? DISASTERS[d.kind] : undefined;
  const name = def?.name ?? 'The collapse';
  const end = s.ending?.kind ?? 'recovered';
  const days = st.days;
  // the grade: who lived, how they lived, who they were at the end
  const survival = total ? alive / total : 0;
  const fed = st.days ? 1 - st.hungryDays / st.days : 1;
  const score = Math.round(100 * (0.5 * survival + 0.2 * fed + 0.15 * (g.humanity / 100) + 0.15 * (g.raidsHeld + g.raidsLost ? g.raidsHeld / (g.raidsHeld + g.raidsLost) : 1)));
  const sandbox = isGod(s), rich = !!s.richStart;
  // a rich start is a sandbox-like convenience (sim/richStart.ts): not graded, so a family that began with millions is not scored against one that did not
  const grade = sandbox ? 'S' : rich ? 'R' : end === 'wipe' ? 'F' : score >= 90 ? 'A' : score >= 80 ? 'B' : score >= 65 ? 'C' : score >= 50 ? 'D' : 'F';
  const family = s.people[0]?.last ?? 'The family';
  const wipe = wipeSummary(s), away = wipe.elsewhere;
  /** The run ended before the collapse hit: no days are tallied after it. */
  const hit = !!d.kind && s.clock.t >= d.hitAt;
  const starved = wipe.roll.filter(x => x.cause === 'starvation' || x.cause === 'thirst').length;
  const bo = st.bugOut;
  const headline = end === 'bug_out' ? `The ${family} family bugged out`
    : end === 'wipe' ? (away.length ? `The ${family} place is empty; the family lives on elsewhere` : `No one left at the ${family} place`)
    : end === 'founded' ? `The ${family} place is founded`
    : end === 'recovered' ? `${family} family came through ${name.toLowerCase()}`
    : end === 'new_normal' ? `A thinner world: ${family} family settles in after ${name.toLowerCase()}`
    : `${family} homestead feeds itself a year on`;
  const sub = end === 'bug_out' ? `They left on day ${bo?.day ?? 0} with ${bo?.going ?? 0} of ${(bo?.going ?? 0) + (bo?.left ?? 0)}. ${bo?.dest === 'cache' ? 'They made for the buried cache.' : bo?.dest === 'town' ? 'They made for the town house.' : 'They had nowhere particular to go.'} ${bo?.outcome === 'lost_one' ? `${bo.lost ?? 'One of them'} did not make the trip. ` : ''}The rest is the next chapter, and it is not written yet.`
    : end === 'wipe' ? `${hit ? `${pluralize(days, 'day')} after it hit` : 'Before the collapse came'}, the last person on the place was gone.${away.length ? ` ${wipe.text}` : ''}`
    : end === 'founded' ? `${pluralize(Math.floor(dayIndex(s.clock.t) / 365), 'year')} on the place, two generations at the table, and the land feeds them. ${alive} of ${total} are here.`
    : end === 'recovered' ? `${pluralize(days, 'day')} after it hit, the lights are back on in the valley. ${alive} of ${total} made it.`
    : end === 'new_normal' ? `${pluralize(days, 'day')} on, the power runs some hours and the store opens some days. It won't be like before. ${alive} of ${total} made it.`
    : `A year without a store. ${pluralize(alive, 'person')} live off what the place grows.`;
  const lines: string[] = [];
  if (bo) {
    if (bo.mode === 'foot') lines.push(`${bo.going} left on foot${bo.bags ? `, ${bo.bags} with a packed bug-out bag` : ', with whatever they could snatch'}.`);
    else lines.push(`${bo.going} aboard ${bo.vehicles.length} vehicle${bo.vehicles.length === 1 ? '' : 's'} (${bo.vehicles.map(k => VEHICLES[k as keyof typeof VEHICLES]?.name.toLowerCase() ?? k).join(', ')}), loaded ${bo.covered ? 'under cover, by the passage from the house to the garage' : 'in the open, in plain view of the road'}.`);
    lines.push(`${pluralize(bo.foodDays, 'day')} of food and water ${bo.mode === 'foot' ? 'on their backs' : 'aboard'} and ${bo.mode === 'foot' ? 'a walk of' : 'fuel for'} about ${kmText(bo.rangeKm)}.`);
    if (bo.destName) lines.push(`Bound for ${bo.destName}${bo.miles ? `, ${pluralize(bo.miles, 'mile')}; the way carried a ${Math.round((bo.risk ?? 0) * 100)}% chance of trouble` : ''}. ${bo.outcome === 'robbed' ? 'They were stopped on the road and lost half of what they carried.' : bo.outcome === 'late' ? 'It took longer than planned and some of the food was gone.' : bo.outcome === 'lost_one' ? 'The trip took one of them.' : 'The way was clear.'}${bo.arrivedFoodDays !== undefined ? ` They arrived with ${pluralize(bo.arrivedFoodDays, 'day')} of food${bo.dest === 'cache' ? ' (the cache included)' : ''}.` : ''}`);
    if (bo.left) lines.push(`${bo.left} had no seat and stayed behind to hold the place.`);
    if (bo.fallback) lines.push(`They had somewhere to go: ${bo.fallback} was kept for this, with the lights still paid for.`);
  }
  // water
  const water = has('well_drilled') || has('well_hand') || has('cistern') || has('water_tower');
  if (st.dryDays === 0 && water) lines.push(has('cistern') ? 'Your cistern kept the water coming every day.' : 'The well never went dry.');
  else if (!water) lines.push('No well, no cistern: water came by the bucket from the creek.');
  else if (st.dryDays > 7) lines.push(`${pluralize(st.dryDays, 'day')} without enough water.`);
  // power
  const solar = has('solar_array') || has('garage_solar') || has('lodge_solar'), battery = has('battery_shed');
  if (d.kind === 'grid_down' || d.kind === 'nuclear') {
    if (solar && !battery && s.utilities.grid) lines.push('The solar was grid-tied: when the grid died, so did the panels.');
    else if (st.darkDays === 0 && solar && battery) lines.push('The batteries kept the lights and the freezer on.');
    else if (st.darkDays > 30) lines.push(`${pluralize(st.darkDays, 'night')} by lamplight.`);
  }
  // shelter and fallout
  if (d.kind === 'nuclear') {
    if (st.maxDose < 0.1) lines.push('The shelter held: nobody took more than a chest X-ray\'s worth of radiation.');
    else if (st.maxDose > 1) lines.push(`Radiation sickness: the worst dose was ${remText(st.maxDose)}.`);
    if (s.utilities.fried.length) lines.push('The EMP fried the electronics and there were no spares to put in.');
  }
  // food
  const grown = st.kcalNeed ? st.kcalGrown / st.kcalNeed : 0;
  if (end === 'wipe' && starved > 0 && st.hungryDays === 0) lines.push(`${starved} ${starved === 1 ? 'person' : 'people'} died for lack of food or water.`);
  else if (st.hungryDays === 0) lines.push('Nobody went hungry.');
  else lines.push(`${pluralize(st.hungryDays, 'hungry day')}.`);
  if (grown > 0.05) {
    const src = [has('field') && 'the fields', has('garden') && 'the garden', has('chicken_coop') && 'the hens'].filter(Boolean) as string[];
    const what = src.length ? src.slice(0, -1).join(', ') + (src.length > 1 ? ' and ' : '') + src[src.length - 1] : 'what the place grew';
    const cap = what[0].toUpperCase() + what.slice(1);
    lines.push(grown > 2 ? `${cap} grew more than the family ate.` : `${cap} covered ${Math.round(grown * 100)}% of what everyone ate.`);   // (a huge percent reads as a typo: past 200 it says so in words)
  }
  // people
  const medic = Math.max(0, ...s.people.filter((_, i) => s.personState[i]?.needs.died == null).map(p => p.skills.medic));
  if (st.wounds > 0 && medic < 3 && !has('bunker_medical')) lines.push('No one knew first aid.');
  else if (st.wounds > 0 && (medic >= 5 || has('bunker_medical'))) lines.push('Every wound was dressed and healed.');
  // (a wipe lists everyone, with day and cause, under "Who we lost" on the ending screen)
  if (end !== 'wipe') for (const p of lost) lines.push(s.personState.find(ps => ps.id === p.id)?.needs.taken ? `${p.first} ${p.last} was taken. Nobody knows where.` : `${p.first} ${p.last} ${CAUSE_TEXT[inferCause(s.personState.find(ps => ps.id === p.id)!.needs)]}.`);
  if (g.tookIn) lines.push(`You took in ${g.tookIn} ${g.tookIn === 1 ? 'person' : 'people'}.`);
  {
    // the neighbors and strangers who came to stay (sim/newcomers.ts)
    const stayed = s.people.filter((p, i) => p.origin && p.origin.kind !== 'guest' && s.personState[i]?.needs.died == null).length;
    const left = s.newcomers?.departed.filter(x => x.kind !== 'guest').length ?? 0;
    if (g.tookIn && (stayed || left)) lines.push(`${stayed} ${stayed === 1 ? 'of them was' : 'of them were'} still at the table at the end${left ? `; ${left} had left` : ''}.`);
  }
  if (g.turnedAway) lines.push(`You turned away ${g.turnedAway}.`);
  if (g.raidsHeld) lines.push(`The line held ${g.raidsHeld} ${g.raidsHeld === 1 ? 'time' : 'times'}${g.raidsLost ? `, and broke ${g.raidsLost}` : ''}.`);
  else if (g.raidsLost) lines.push(`They got in ${g.raidsLost} ${g.raidsLost === 1 ? 'time' : 'times'}.`);
  if (s.perimeter.some(r => r.kind === 'escape_tunnel' && r.finishedAt !== null)) lines.push('The tunnel was never needed.');
  if (end === 'founded') {
    lines.push(`${pluralize(s.lineage.eras.length, 'era')} weathered, and the dynasty score stands at ${Math.round(s.lineage.points).toLocaleString('en-US')}.`);
    lines.push('The place can go on without you: retire here, or keep playing and see what the next generation makes of it.');
  }
  lines.push(placeLine(s, end === 'wipe'));
  if (sandbox) lines.push('Sandbox run: unlimited money, so this card is not graded.');
  else if (rich) lines.push(`Rich start (${RICH_START[s.richStart!].name}): this run began with ${compactUsd(s.startFunds?.budget ?? RICH_START[s.richStart!].budget)}, so this card is not graded and the dynasty score and milestones do not count.`);
  { const dr = domeRunning(s); if (dr.length) lines.push(`The ${dr.length === 1 ? 'dome' : `${dr.length} domes`} cost about ${compactUsd(dr.reduce((a, x) => a + x.totalUsd, 0))} a year to run (${compactUsd(dr.reduce((a, x) => a + x.upkeepUsd, 0))} upkeep, the rest power).${dr.some(x => x.owedUsd > 0) ? ' Upkeep was behind.' : ''}`); }
  const allies = s.neighbors.filter(n => n.disposition > 50 && n.status === 'home');
  if (allies.length) lines.push(`${allies.map(n => n.name[0].toUpperCase() + n.name.slice(1)).join(' and ')} stood with you.`);
  return {
    masthead: mastheadOf(s.site?.region), date: end === 'wipe' && !hit ? 'Before the collapse' : !hit ? `Day ${dayIndex(s.clock.t)} on the place` : `Day ${days} after ${name.toLowerCase()}`,   // (playthru 92: a free-build Founded card said "Day 0 after the collapse")
    headline, sub, grade, score, lines,
    facts: [[end === 'wipe' ? 'Alive on the place' : 'Survived', `${alive} of ${total}`], ['Humanity', `${Math.round(g.humanity)}`], [hit ? 'Days since the hit' : 'Days on the place', `${hit ? days : dayIndex(s.clock.t)}`], end === 'wipe' && away.length ? ['Alive elsewhere', `${away.length}`] : ['Hungry days', `${st.hungryDays}`]],
  };
}
