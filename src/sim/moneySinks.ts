/**
 * Money sinks and the season's repair work (owner-approved 2026-11-30, after a playtest audit found $77,000 to $1.1 million idle and
 * about $200,000 by years 8 to 13). Property tax and insurance already ran (sim/paperwork.ts, and Cozy's reassessment in sim/estate.ts);
 * this adds what a place costs to keep. Pure and seeded; every number is on the page below.
 *
 *  Repair parts   At the start of each season, from the second year, the place wants parts: 3 percent a year of what the finished
 *                 buildings cost in materials (spring 40 %, summer 20 %, fall 30 %, winter 10 % of the year), $450 a year a vehicle,
 *                 and $14 an acre a year for land beyond the home forty (brush, fence lines, noxious weeds). The parts are bought
 *                 when the shops and banks work. A family with little in the bank is never pushed under: the bill is capped at
 *                 a tenth of the savings and the rest turns into hours of work.
 *  Labor          Each season also leaves hours of work (fences and roofs, the gear, the house) as chore backlog. The family can do it
 *                 (the hours come out of the roster) or hire it out at the going crew rate with a contractor's markup: money against
 *                 labor, each season. "Hire help" in the Paperwork panel does it by hand; "Hire help each season" does it when the savings
 *                 cover it four times over. Default: by hand.
 *  Standing toll  A fee a warlord's envoy was paid to keep the road quiet (sim/threatChains.ts) is billed each fall.
 *  Fuel, ammo     Their prices drift year to year (sim/priceDrift.ts).
 *
 * No state beyond `GameState.sinks` (save v113); everything else is read from the sim.
 */
import { MATERIALS, type MaterialId } from './materials';
import { blueprintOf, isFinished } from './construction';
import { totalBill } from './blueprints';
import { CLEAR_HOURS, dailyOf, type ChoreId } from './daily';
import { crewMarket } from './crews';
import { log, payWith } from './economy';
import { acresOf } from './land';
import { lineUpkeepYear } from './landLadder';
import { SEASON_START, type Season } from './newsPool';
import { calendarOf, dayIndex, type GameState } from './state';
import { pushLog } from './logDigest';

export const PARTS_RATE = 0.03;
export const SEASON_SHARE: Record<Season, number> = { spring: 0.4, summer: 0.2, fall: 0.3, winter: 0.1 };
export const VEHICLE_PARTS_YEAR = 450;
export const LAND_UPKEEP_ACRE_YEAR = 14;
/** The bill is never more than this share of the savings. */
export const SAVINGS_CAP = 0.1;
/** First billing: the first year is the new place's own. */
export const SINKS_FROM_DAY = 365;
/** Hours a season: a dollar of parts is about this many dollars an hour of work. */
export const HOURS_PER_USD = 1 / 200;
export const HOURS_MIN = 4, HOURS_MAX = 60;
/** A contractor's rate, $ per person-hour (a crew is $15 an hour a person; this is a licensed roofer with a truck). */
export const CONTRACTOR_RATE = 45;
/** The chores the season's work lands on, and the share of the hours each takes. */
export const WORK_SPLIT: ReadonlyArray<[ChoreId, number]> = [['fences', 0.5], ['gear', 0.3], ['house', 0.2]];
/** Hire-by-itself waits until the savings cover the cost this many times. */
export const AUTO_HIRE_COVER = 4;

export interface SeasonBill { parts: number; land: number; vehicles: number; hours: number; acres: number }
export interface SinksState {
  /** The season index (year * 4 + season) last billed. */
  done: number;
  /** The last bill and what happened to it (for the Paperwork panel). */
  last: { day: number; season: Season; parts: number; paid: number; short: number; hours: number; hired: boolean } | null;
  /** Chore backlog added by the season's work and not yet hired out, by chore. */
  added: Partial<Record<ChoreId, number>>;
  /** Hours of that work still owed. */
  owed: number;
  /** Hire the work out by itself when the savings cover it. */
  auto: boolean;
  /** A standing fee per year (a warlord's toll) and the year it was last billed. */
  toll: number;
  tollYear: number;
  /** Spent on parts, hired work and tolls, all told. */
  spent: number;
}
export const newSinks = (): SinksState => ({ done: -1, last: null, added: {}, owed: 0, auto: false, toll: 0, tollYear: -1, spent: 0 });
export const sinksOf = (s: GameState): SinksState => (s.sinks ??= newSinks());

/** What the finished buildings cost in materials, new. */
export function builtValue(s: GameState): number {
  let v = 0;
  for (const st of s.structures) {
    if (!isFinished(st)) continue;
    const bill = totalBill(blueprintOf(st));
    for (const [k, n] of Object.entries(bill) as Array<[MaterialId, number]>) v += (MATERIALS[k]?.price ?? 0) * n;
  }
  return v;
}

/** Acres of land we own beyond the home forty. */
export const outlandAcres = (s: GameState): number => s.land.parcels.reduce((a, p) => a + (p.owner === 'you' ? acresOf(p.rect) : 0), 0);

/** The season's bill, before the cap on savings. */
export function seasonBill(s: GameState, season: Season): SeasonBill {
  const share = SEASON_SHARE[season];
  const parts = Math.round(builtValue(s) * PARTS_RATE * share);
  const vehicles = Math.round((s.vehicles?.length ?? 0) * VEHICLE_PARTS_YEAR * share);
  const acres = outlandAcres(s);
  const land = Math.round((acres * LAND_UPKEEP_ACRE_YEAR + lineUpkeepYear(s)) * share);
  const usd = parts + vehicles + land;
  const hours = usd <= 0 ? 0 : Math.min(HOURS_MAX, Math.max(HOURS_MIN, Math.round(usd * HOURS_PER_USD)));
  return { parts, land, vehicles, hours, acres };
}

/** What hiring the season's work out costs now (0 when none is owed). */
export const hireCost = (s: GameState): number => Math.round(sinksOf(s).owed * CONTRACTOR_RATE * crewMarket(s).rateMult);

export function hireProblem(s: GameState): string | null {
  const k = sinksOf(s);
  if (k.owed <= 0) return 'no season work is waiting';
  if (!crewMarket(s).open) return 'nobody is hiring out now';
  if (s.money < hireCost(s)) return 'not enough money';
  return null;
}

/** Hire the season's work out: the backlog it left comes off the chores. Returns why not, or null. */
export function hireHelp(s: GameState): string | null {
  const why = hireProblem(s);
  if (why) return why;
  const k = sinksOf(s), cost = hireCost(s), lv = dailyOf(s).chores.levels;
  s.money -= cost; k.spent += cost;
  for (const [c, u] of Object.entries(k.added) as Array<[ChoreId, number]>) lv[c] = Math.max(0, lv[c] - u);
  log(s, `Hired help for the season's repairs: ${Math.round(k.owed)} hours, $${cost.toLocaleString('en-US')}. The roofs, fences and gear are caught up.`);
  if (k.last) k.last.hired = true;
  k.added = {}; k.owed = 0;
  return null;
}

export const setAutoHire = (s: GameState, on: boolean): void => { sinksOf(s).auto = on; };

/** The family has worked some of the backlog off: what is still owed shrinks with the chores (so an old season does not stay on the books). */
function settleOwed(s: GameState): void {
  const k = sinksOf(s);
  if (k.owed <= 0) return;
  const lv = dailyOf(s).chores.levels;
  let left = 0, was = 0;
  for (const [c, u] of Object.entries(k.added) as Array<[ChoreId, number]>) { was += u; const keep = Math.min(u, lv[c]); k.added[c] = keep; left += keep; }
  k.owed = was > 0 ? k.owed * (left / was) : 0;
  if (k.owed < 0.5) { k.owed = 0; k.added = {}; }
}

const SEASON_BY_DOY = (Object.entries(SEASON_START) as Array<[Season, number]>).map(([n, d]) => [d, n] as const);

/** Once a day: bill the season on its first day, the toll in the fall, and let the owed work shrink as the family does it. Returns log lines. */
export function sinksDay(s: GameState): string[] {
  const out: string[] = [];
  const k = sinksOf(s), day = dayIndex(s.clock.t);
  settleOwed(s);
  if (day < SINKS_FROM_DAY) return out;
  const { doy, year } = calendarOf(s.clock);
  const season = SEASON_BY_DOY.find(([d]) => d === doy)?.[1];
  if (!season) return out;
  const idx = year * 4 + ['winter', 'spring', 'summer', 'fall'].indexOf(season);
  if (idx <= k.done) return out;
  k.done = idx;
  const say = (t: string) => { pushLog(s.log, s.clock.t, t); out.push(t); };

  // the standing toll, once a year in the fall
  if (season === 'fall' && k.toll > 0 && k.tollYear !== year) {
    k.tollYear = year;
    const pay = Math.min(k.toll, Math.max(0, s.money));
    s.money -= pay; k.spent += pay;
    say(pay >= k.toll ? `The toll rider came by for the year's fee: $${pay.toLocaleString('en-US')}.` : `The toll rider took what there was, $${pay.toLocaleString('en-US')}, and said he would be back for the rest.`);
  }

  const b = seasonBill(s, season), usd = b.parts + b.vehicles + b.land;
  if (usd <= 0) return out;
  const works = payWith(s) !== null;    // the yard delivers and somebody takes the money
  const cap = Math.max(0, s.money) * SAVINGS_CAP;
  const paid = works ? Math.min(usd, cap) : 0, short = usd - paid;
  s.money -= paid; k.spent += paid;
  // what the money did not cover is done by hand, at a premium (scrounged and cut down parts take longer)
  const hours = Math.min(HOURS_MAX * 1.5, b.hours + short / 60);
  const lv = dailyOf(s).chores.levels;
  for (const [c, share] of WORK_SPLIT) {
    const u = hours * share * 100 / CLEAR_HOURS[c], add = Math.max(0, Math.min(100 - lv[c], u));
    lv[c] += add; k.added[c] = (k.added[c] ?? 0) + add;
  }
  k.owed += hours;
  k.last = { day, season, paid, parts: usd, short, hours, hired: false };
  const bits = [b.parts > 0 ? `roofs, siding and systems $${b.parts.toLocaleString('en-US')}` : '', b.vehicles > 0 ? `vehicle parts $${b.vehicles.toLocaleString('en-US')}` : '', b.land > 0 ? `${b.acres} acres of fence line and brush $${b.land.toLocaleString('en-US')}` : ''].filter(Boolean).join(', ');
  say(works
    ? `${season === 'spring' ? 'Spring' : season === 'summer' ? 'Summer' : season === 'fall' ? 'Fall' : 'Winter'} repairs: ${bits}. Paid $${Math.round(paid).toLocaleString('en-US')}${short > 0 ? `; the rest is scrounged and patched by hand` : ''}. About ${Math.round(hours)} hours of work wait on the roster${season === 'fall' ? ' before the freeze' : ''}.`
    : `Repair season, and nobody is selling parts or taking money. ${Math.round(hours)} hours of patching wait on the roster (${bits}).`);
  if (k.auto && hireProblem(s) === null && s.money >= hireCost(s) * AUTO_HIRE_COVER) hireHelp(s);
  return out;
}
