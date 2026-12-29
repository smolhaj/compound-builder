/**
 * "Your house is ready about May 14" (docs/review/PLAY_FINDINGS.md, early-game session: the card never said the house was coming).
 * Once the player has set the home going (supplies ordered, a crew hired, or work begun) the card and the Build tab say when it
 * should be done: the county review days left, any delivery still on the road (the two run side by side), then the labor hours left
 * over the crew (four people, weekdays) or over the family's own pace, whichever is building it. An estimate, not a promise. Pure (tested).
 */
import { isHome } from './blueprints';
import { blueprintOf, isFinished } from './construction';
import { CREW_WEEK, crewsOn, hoursLeft } from './crews';
import { hasAll, type MaterialId } from './materials';
import { paceOf, weeksUntil } from './pace';
import { permitHold } from './paperwork';
import { calendarOf, type GameState, type Structure } from './state';
import { pluralize } from './words';
import { sentenceName } from './kindName';

export interface HomeEta {
  id: string;
  name: string;
  /** Days of county review still to wait (0: none). */
  permitDays: number;
  /** Days until the last load it waits for lands, when the stage under way still lacks goods (0: in hand). */
  deliveryDays: number;
  /** Person-hours of labor left, and the person-hours a week that does it: a crew of four, or the family's own pace. */
  hoursLeft: number;
  perWeek: number;
  crewed: boolean;
  /** Whole days from now until it should be finished. */
  days: number;
  /** "May 14". */
  date: string;
  /** "Your house is ready about May 14 (23 days)". */
  line: string;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_START = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];

/** "May 14": the calendar date `days` from now; "Apr 23, 2028" when it is half a year off or more and in another year ("Apr 23" on Apr 12 read as next week, regress160). */
export function dateAfter(s: GameState, days: number): string {
  const { doy, year } = calendarOf(s.clock, s.clock.t + days);
  let m = 11;
  while (m > 0 && doy <= MONTH_START[m]) m--;
  return `${MONTHS[m]} ${doy - MONTH_START[m]}${days >= 180 && year !== calendarOf(s.clock).year ? `, ${year}` : ''}`;
}

/** A home the player has set going: ordered for, crewed, supplied or begun. A home that is only staked is not (the nudge to order comes first). */
export function homeSetGoing(s: GameState, st: Structure): boolean {
  return s.orders.some(o => o.status === 'ordered') || st.supplied || st.stage > 0 || st.done > 0 || crewsOn(s, st.id) > 0;
}

/**
 * Days until each load on the road that this building waits for. Only the orders that carry something its remaining stages lack count (review 161: mud season sends the heavy goods of an
 * order a month after the rest, so a water tank ordered with the lumber put a month on a house that needs no tank); when none of them does, every load on the road.
 */
export function goodsDue(s: GameState, st: Structure): number[] {
  const need = new Map<MaterialId, number>(), open = s.orders.filter(o => o.status === 'ordered');
  blueprintOf(st).stages.slice(st.stage).forEach((g, i) => { if (i > 0 || !st.supplied) for (const [m, n] of Object.entries(g.materials) as Array<[MaterialId, number]>) need.set(m, (need.get(m) ?? 0) + n); });
  const lacks = (m: MaterialId): boolean => (need.get(m) ?? 0) > (s.stock[m] ?? 0), carrying = open.filter(o => o.lines.some(l => lacks(l.material)));
  return (carrying.length ? carrying : open).map(o => o.dueAt - s.clock.t);
}

/** The estimate for one home. Null when it cannot be told: nobody free to build and no crew. */
export function etaFor(s: GameState, st: Structure): HomeEta | null {
  const hours = hoursLeft(st), crewed = crewsOn(s, st.id) > 0;
  const pace = paceOf(s), perWeek = crewed ? CREW_WEEK * crewsOn(s, st.id) : pace.perWeek;
  const weeks = weeksUntil(s, st.id, pace);   // (a crew's own hours, or the family's queue up to this building)
  if (weeks === null) return null;
  const hold = permitHold(s, st), permitDays = hold ? Math.max(0, Math.ceil((st.permitAt ?? 0) - s.clock.t)) : 0;
  const stage = blueprintOf(st).stages[st.stage];
  const due = goodsDue(s, st);
  const deliveryDays = !st.supplied && stage && !hasAll(s.stock, stage.materials) && due.length ? Math.max(0, Math.ceil(Math.max(...due))) : 0;
  // goods the stage lacks with nothing on the road (logs to fell, stone to haul): no date can be told. The line used to say "ready about <date>" for years while the home waited on logs (playthru 92).
  if (stage && !st.supplied && !hasAll(s.stock, stage.materials) && !due.length) return null;
  const days = Math.max(1, Math.ceil(Math.max(permitDays, deliveryDays) + weeks * 7));
  const date = dateAfter(s, days);
  return { id: st.id, name: sentenceName(st.kind), permitDays, deliveryDays, hoursLeft: Math.round(hours), perWeek: Math.round(perWeek), crewed, days, date,
    line: `Your house is ready about ${date} (${pluralize(days, 'day')})` };
}

/** The home the player has set going that finishes soonest. Null when none is going up. */
export function homeEta(s: GameState): HomeEta | null {
  let best: HomeEta | null = null;
  for (const st of s.structures) {
    if (!isHome(st.kind) || st.unplaced || st.pre || isFinished(st) || !homeSetGoing(s, st)) continue;
    const e = etaFor(s, st);
    if (e && (!best || e.days < best.days)) best = e;
  }
  return best;
}
