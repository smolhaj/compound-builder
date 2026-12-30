/**
 * "Your house is ready about May 14" (docs/review/PLAY_FINDINGS.md, early-game session: the card never said the house was coming).
 * Once the player has set the home going (supplies ordered, a crew hired, or work begun) the card and the Build tab say when it
 * should be done: the county review days left, any delivery still on the road (the two run side by side), then the labor hours left
 * over the crew (four people, weekdays) or over the family's own pace, whichever is building it. An estimate, not a promise. Pure (tested).
 */
import { isHome } from './blueprints';
import { blueprintOf, isFinished } from './construction';
import { CREW_WEEK, crewsOn, hoursLeft } from './crews';
import { MATERIALS, type MaterialId } from './materials';
import { canTake, freeStock } from './setAside';
import { paceOf, weeksUntil } from './pace';
import { permitHold } from './paperwork';
import { calendarOf, type GameState, type Structure } from './state';
import { pluralize } from './words';
import { sentenceName } from './kindName';
import { atTheRoad } from './economy';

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
  /** What the date hangs on, when it is not only work: goods a stage has to wait for ("Work waits for the concrete, due about Jun 4"), or goods a later stage wants that nobody has ordered ("Still to get: logs"). */
  note?: string;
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

/** One stage still to do: its work hours, the goods it lacks that are on the road (days until the last of them lands), and those nobody has ordered. */
interface StageWait { hours: number; due: number; what: MaterialId | null; short: MaterialId[] }

/**
 * What each remaining stage waits for, first to last. The shelf and the loads on the road (soonest first) are handed out in building order, so the concrete the footings want is seen while the
 * pad is still being leveled (homework 163: the date looked at the stage under way only, and in mud season it jumped a month the day the pad was done).
 */
function stageWaits(s: GameState, st: Structure): StageWait[] {
  const used = new Map<MaterialId, number>(), stock = freeStock(s, `s:${st.id}`), open = s.orders.filter(o => o.status === 'ordered').sort((a, b) => a.dueAt - b.dueAt);
  return blueprintOf(st).stages.slice(st.stage).map((g, i) => {
    const out: StageWait = { hours: Math.max(0, g.hours - (i === 0 ? st.done : 0)), due: 0, what: null, short: [] };
    if (i === 0 && st.supplied) return out;
    for (const [m, n] of Object.entries(g.materials) as Array<[MaterialId, number]>) {
      const want = (used.get(m) ?? 0) + n; used.set(m, want);
      let have = stock[m] ?? 0, due = 0;
      for (const o of open) { if (have >= want) break; for (const l of o.lines) if (l.material === m) { have += l.qty; due = o.dueAt - s.clock.t; } }
      if (have < want) out.short.push(m); else if (due > out.due) { out.due = due; out.what = m; }
    }
    return out;
  });
}

/** A wait shorter than this is in the date but not worth a line of its own. */
const NOTE_WAIT_DAYS = 5;
const goods = (m: MaterialId): string => (m === 'hardware' ? 'door and window kits' : MATERIALS[m].name.toLowerCase());

/** The estimate for one home. Null when it cannot be told: nobody free to build and no crew. */
export function etaFor(s: GameState, st: Structure): HomeEta | null {
  const hours = hoursLeft(st), crewed = crewsOn(s, st.id) > 0;
  const pace = paceOf(s), perWeek = crewed ? CREW_WEEK * crewsOn(s, st.id) : pace.perWeek;
  const weeks = weeksUntil(s, st.id, pace);   // (a crew's own hours, or the family's queue up to this building)
  if (weeks === null) return null;
  const hold = permitHold(s, st), permitDays = hold ? Math.max(0, Math.ceil((st.permitAt ?? 0) - s.clock.t)) : 0;
  const stage = blueprintOf(st).stages[st.stage];
  const waits = stageWaits(s, st), first = waits[0], lacking = !st.supplied && !!stage && !canTake(s, `s:${st.id}`, stage.materials), road = goodsDue(s, st);
  // goods the stage lacks with nothing on the road (logs to fell, stone to haul): no date can be told. The line used to say "ready about <date>" for years while the home waited on logs (playthru 92).
  if (lacking && !road.length) return null;
  // (what this stage lacks is not in any load: the last load on the road is the best guess there is)
  const deliveryDays = lacking ? Math.max(0, Math.ceil(first.short.length ? Math.max(...road) : first.due)) : 0;
  // walk the stages: the review and the first load run side by side, then the work ahead in the family's queue, then each stage in turn, held up where its goods land after the work gets there
  const own = crewed ? weeks : Math.min(weeks, hours / perWeek), perHour = hours > 0 ? own * 7 / hours : 0;
  let at = Math.max(permitDays, deliveryDays) + (weeks - own) * 7, held = 0, heldFor: MaterialId | null = null, left = hours;
  waits.forEach((w, i) => {
    const start = i === 0 ? at : Math.max(at, w.due), wait = i === 0 ? deliveryDays - permitDays : start - at;
    if (w.what && wait > held) { held = wait; heldFor = w.what; }
    at = start + w.hours * perHour; left -= w.hours;
  });
  at += Math.max(0, left) * perHour;   // (repairs still owed on it)
  const days = Math.max(1, Math.ceil(at - 1e-6));
  const short = [...new Set(waits.flatMap(w => w.short))], dueOf = heldFor ? Math.ceil(Math.max(...waits.filter(w => w.what === heldFor).map(w => w.due))) : 0;
  // (bought and dropped at the road is not "to get": the family is carrying it in)
  const carry = short.filter(m => atTheRoad(s, m)), owed = short.filter(m => !carry.includes(m));
  const notes = [...(heldFor && held >= NOTE_WAIT_DAYS ? [`Work waits for the ${goods(heldFor)}, due about ${dateAfter(s, dueOf)}`] : []), ...(owed.length ? [`Still to get: ${owed.map(goods).join(', ')}`] : []), ...(carry.length ? [`Still to carry in from the road: ${carry.map(goods).join(', ')}`] : [])];
  const date = dateAfter(s, days);
  return { id: st.id, name: sentenceName(st.kind), permitDays, deliveryDays, hoursLeft: Math.round(hours), perWeek: Math.round(perWeek), crewed, days, date,
    line: `${st.roofLost ? 'The new roof is on' : 'Your house is ready'} about ${date} (${pluralize(days, 'day')})`, ...(notes.length ? { note: `${notes.join('. ')}.` } : {}) };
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
