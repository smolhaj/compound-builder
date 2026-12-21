/**
 * The wood stove (GDS §2.4 heat): the tent's (later the cabin's) stove burns
 * firewood on cold days. Mountain West heating season ≈ October–April; a
 * small cabin burns ~4–5 cords a winter (≈ 0.12 rick a day in January).
 * Running out is logged (comfort / health effects come with needs). Pure.
 */
import { slowWoodK } from './slowClimate';
import { log } from './economy';
import { burnRick } from './upkeep';
import { calendarOf, dayIndex, type GameState } from './state';
import { climate } from './effects';

import { roofLoss } from './improvements';
import { isHome } from './blueprints';
import { isFinished } from './construction';
import { regionFor } from './climate';
import { domeHeatK } from './dome/live';
import { heatFactor } from './housingStyles';
import { heatWindK } from './microclimate';
import { insulationHeat, woodK } from './stealthState';
import { iceRoomK } from './iceStormPrep';
import { sentenceName } from './kindName';

/** Heating demand 0–1 by day of year (peaks mid-January, nil June–August). */
export function heatDemand(doy: number): number {
  const c = 0.5 + 0.5 * Math.cos(2 * Math.PI * (doy - 15) / 365);
  return Math.max(0, (c - 0.3) / 0.7);
}

/** Days between reminders while the woodpile stays empty. */
export const OUT_REMINDER_DAYS = 14;

/** Ricks burned per day at full demand. */
export const BURN_PER_DAY = 0.12;

/** Today's heating demand (0 = none, ~1.6 = a bitter cold snap), with a leaky roof. */
export function demandNow(s: GameState): number {
  return Math.min(2, (heatDemand(calendarOf(s.clock).doy) * regionFor(s.site).cold + climate(s).cold) * roofLoss(s) * heatFactor(s) * heatWindK(s) * insulationHeat(s) * domeHeatK(s) * slowWoodK(s));
}

/** Burn `days` worth of firewood (called each sub-step). */
export function burnFirewood(s: GameState, days: number): void {
  const d = demandNow(s);
  if (d <= 0) return;
  s.heat.burned += d * BURN_PER_DAY * days * woodK(s) * iceRoomK(s);
  while (s.heat.burned >= 1) {
    if (!burnRick(s)) {
      s.heat.burned = 1;
      const day = dayIndex(s.clock.t);
      // (in the house once there is one: the line used to say "at camp" for years after the cabin went up)
      const home = s.structures.find(x => isHome(x.kind) && isFinished(x));
      // once, then a reminder every two weeks (the daily line used to fill the log for whole winters); a change of place says it again
      const place = home ? `in the ${sentenceName(home.kind)}` : 'at camp';
      const prev = [...s.log].reverse().find(e => e.text.startsWith('Out of firewood'));
      if (s.heat.warned !== day && (s.heat.warned < 0 || day - s.heat.warned >= OUT_REMINDER_DAYS || !prev || !prev.text.includes(place))) {
        const again = s.heat.warned >= 0 && !!prev && prev.text.includes(place);
        s.heat.warned = day;
        log(s, `${again ? 'Out of firewood still' : 'Out of firewood'}: a cold night ${place}. Order a few face cords in the Shop (Heat), or mark trees to fell: green wood needs about nine months to season.`);
      }
      return;
    }
    s.heat.burned -= 1;
  }
}

/** Ricks the stove burns `k` days after day-of-year `doy` in a region with this cold factor. */
const burnOnDay = (doy: number, k: number, cold: number): number => heatDemand(((doy - 1 + k) % 365) + 1) * cold * BURN_PER_DAY;

/**
 * How many calendar days the seasoned wood in hand would keep the stove going with no more cut or bought, burning at
 * the season's pace (the same curve `firewoodOutlook` uses). `endless`: it lasts the whole year ahead, or the region
 * never needs a fire.
 */
export function firewoodDays(s: GameState, horizon = 365): { days: number; endless: boolean } {
  const doy = calendarOf(s.clock).doy, cold = regionFor(s.site).cold;
  let left = Math.max(0, s.stock.firewood);
  for (let k = 0; k < horizon; k++) {
    const b = burnOnDay(doy, k, cold);
    if (b >= left && b > 0) return { days: k + left / b, endless: false };
    left -= b;
  }
  return { days: horizon, endless: true };
}

/** Face cords a winter's worth of cold needs from far off (the stove, a leaky roof, a hard snap): the plain curve with a quarter over. */
export const WINTER_MARGIN = 1.25;
/** Before the hit: a winter and a half (an ash winter or an ice age may be what is coming, and the shop will not sell more). */
export const WARNING_MARGIN = 1.6;
/** Green wood burns half again as much for the same heat (sim/upkeep.ts), so a green rick counts for two thirds of a seasoned one. */
export const GREEN_VALUE = 2 / 3;
/** Days ahead the long look reaches: a spring felling is seasoned by the next winter (sim/upkeep.ts SEASON_DAYS is 270). */
export const LEAD_DAYS = 270;

/**
 * The long look at the woodpile, for the warning signs and the collapse (GDS 10.5; playtest "late wipes": a household with food for years and
 * cash in the bank froze in the first ash winter of its second era, because the shop closed in summer, green wood takes nine months to season,
 * and the two-month look of `firewoodOutlook` only ever saw the cold when it was a week away). Wood in hand (green counted at two thirds)
 * against the cold of the next LEAD_DAYS. Pure.
 */
export function firewoodLead(s: GameState, horizon = LEAD_DAYS): { have: number; need: number; short: number } {
  const doy = calendarOf(s.clock).doy, cold = regionFor(s.site).cold;
  let need = 0;
  for (let k = 0; k < horizon; k++) need += burnOnDay(doy, k, cold);
  // after the hit the cold the collapse brought is known (an ash winter or an ice age adds to every day of the year, sim/effects.ts climate): count it over the look;
  // before it nobody knows how hard the winter will be, so the warning keeps a second winter's worth in hand
  const hit = s.clock.t >= s.disaster.hitAt;
  if (hit) need += climate(s).cold * BURN_PER_DAY * horizon;
  need *= hit ? WINTER_MARGIN : WARNING_MARGIN;
  const have = Math.max(0, s.stock.firewood) + GREEN_VALUE * s.upkeep.green.reduce((a, g) => a + g.ricks, 0);
  return { have, need, short: Math.max(0, need - have) };
}

/** Is the long look in order: the warning signs are up, or the collapse has come and the first years are on (the shop closes at the hit). */
export function leadWatch(s: GameState): boolean {
  const d = s.disaster;
  return !!d.kind && d.phase !== 'peace' && s.clock.t >= d.warnAt && s.clock.t < d.hitAt + 4 * 365;
}

/**
 * Where the woodpile stands against the next two months of cold: ricks in
 * hand (seasoned only: green wood is not ready for months), ricks the stove
 * will burn, and what is short. Pure; drives the "Most pressing" firewood prompt.
 */
export function firewoodOutlook(s: GameState, horizon = 60): { have: number; need: number; short: number; coldNow: boolean } {
  const doy = calendarOf(s.clock).doy, cold = regionFor(s.site).cold;
  let need = 0;
  for (let k = 0; k < horizon; k++) need += burnOnDay(doy, k, cold);
  const have = s.stock.firewood;
  return { have, need, short: Math.max(0, need - have), coldNow: demandNow(s) > 0 };
}
