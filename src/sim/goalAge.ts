/**
 * Goal rows that age out (playthru 92: "A year of food put by (365 to go)" and "Mark trees for 40 logs" led the goal card for 8+ years).
 * The tier goal that leads the card ("Settle in", the peace projects, the elder years) is remembered in the existing `stalls` table under
 * `goal:<id>` (the day it first led; no new saved field). Once it has led for a season and is still open, the card moves on to the next open goal
 * (once all have had a turn they rotate, a season each), so a goal the player is plainly not doing stops holding the top row; the goals page still
 * lists it. Presentation only: no rule changes.
 */
import type { FirstHour, FirstHourGoal } from './firstHour';
import { midGoals, midOpen } from './midGoals';
import { peaceGoals, peaceOpen } from './peaceProjects';
import { elderGoals, elderOpen } from './elderYears';
import { dayIndex, type GameState } from './state';

/** A tier goal that has led the card this many days and is still open moves off the card. */
export const GOAL_AGE_DAYS = 90;
export const GOAL_KEY = 'goal:';

/** From this day on a first-hour goal that has led for a season no longer holds the whole card shut (years 2 to 20: "A fence around the yard" led for 20 years). */
export const FIRST_YEAR = 365;

const isOpen = (g: FirstHourGoal): boolean => g.status !== 'done';
/** After the first year, a first-hour goal that has led the card for a season is plainly not being done: the later tiers open around it. */
export const firstStuck = (s: GameState, first: FirstHour): boolean => dayIndex(s.clock.t) >= FIRST_YEAR && !first.complete && !!first.current && goalAged(s, first.current.id);

/** The tier that leads the card once Get operational is all ticked (the same choice `whatToDo` makes), with the tier it came from. */
export function activeTier(s: GameState, first: FirstHour, chainUp: boolean, dismissed: boolean): FirstHour {
  const stuck = !chainUp && firstStuck(s, first);
  // (a save opened in another browser has no goal memory: every basic already stands, so the list is empty, not done, and the later tiers never opened there)
  const none = first.goals.length === 0 && dayIndex(s.clock.t) >= FIRST_YEAR;
  const mid = !chainUp && (first.complete || stuck || none) && !dismissed && midOpen(s) ? midGoals(s) : null;
  const peace = mid && !dismissed && peaceOpen(s) ? peaceGoals(s) : null;
  const elder = mid && !dismissed && elderOpen(s) && (!peace || peace.done >= peace.total - 2) ? elderGoals(s) : null;
  const tier = elder && !elder.complete ? elder : peace && !peace.complete ? peace : mid && !mid.complete ? mid : first;
  // the unmet basics stay in the rotation behind the tier's own goals (the count under the card is still the tier's)
  const more = stuck && tier !== first ? first.goals.filter(isOpen) : [];
  // every open Settle-in goal has had its season and too few are done for the peace-year tier to open: its projects join the turn all the same, so the
  // card has something new to say (when they open for points is unchanged, sim/peaceProjects.ts)
  const calm = s.disaster.phase !== 'impact' && s.disaster.phase !== 'survival';
  if (mid && tier === mid && !peace && calm && dayIndex(s.clock.t) >= FIRST_YEAR && mid.goals.filter(isOpen).every(g => goalAged(s, g.id))) more.unshift(...peaceGoals(s).goals.filter(isOpen));
  return more.length ? { ...tier, goals: [...tier.goals, ...more] } : tier;
}

export const isTierHeading = (h: string | undefined): boolean => !!h && h !== 'Get operational';

export const goalAged = (s: GameState, id: string): boolean => {
  const m = s.stalls?.[GOAL_KEY + id];
  return !!m && s.clock.t - m.since >= GOAL_AGE_DAYS;
};

/** The first tick of the season-long rotation the aged goals share: a stateless turn that moves on every GOAL_AGE_DAYS. */
const turn = (s: GameState, n: number): number => Math.floor(s.clock.t / GOAL_AGE_DAYS) % n;

/**
 * The card's current goal once aged ones are skipped: the first open goal with a button that has not aged out. When every one has had its season
 * they take turns, a season each, so the row changes instead of one goal holding it (or the row going blank) for the rest of the game.
 */
export function freshCurrent(s: GameState, fh: FirstHour): FirstHourGoal | null {
  if (!isTierHeading(fh.heading) || !fh.current) return fh.current;
  if (!goalAged(s, fh.current.id)) return fh.current;
  const all = fh.goals.filter(isOpen), open = all.filter(g => !goalAged(s, g.id));
  const fresh = open.find(g => g.status === 'todo' && g.act && !g.act.off) ?? open.find(g => g.status === 'underway') ?? open.find(g => g.status === 'todo');
  if (fresh) return fresh;
  const doable = all.filter(g => g.status === 'todo' && g.act && !g.act.off), pool = doable.length ? doable : all;
  return pool.length ? pool[turn(s, pool.length)] : null;
}

/**
 * Once a day: remember when each goal first led the card; forget the ones that are done. The card's own tier can be ahead of `first` here (the HUD
 * keeps a goal that was met once as done, the sim does not: a family that outgrew its beds reopened "roof" here while the card showed the later
 * tiers, so those never aged), so after the first year both the first-hour goal and the tier behind it are kept.
 */
export function noteGoalAges(s: GameState, first: FirstHour): void {
  const table = s.stalls ??= {}, late = dayIndex(s.clock.t) >= FIRST_YEAR;
  const fh = activeTier(s, late ? { ...first, complete: true } : first, false, false);
  const cur = isTierHeading(fh.heading) ? freshCurrent(s, fh) : null;
  const keep = new Set<string>([...fh.goals, ...first.goals].filter(isOpen).map(g => GOAL_KEY + g.id));
  for (const k of Object.keys(table)) if (k.startsWith(GOAL_KEY) && !keep.has(k)) delete table[k];
  for (const g of [cur, late && !first.complete ? first.current : null]) if (g && isOpen(g) && !table[GOAL_KEY + g.id]) table[GOAL_KEY + g.id] = { since: s.clock.t };
}
