/**
 * Goal rows that age out (playthru 92: "A year of food put by (365 to go)" and "Mark trees for 40 logs" led the goal card for 8+ years).
 * The tier goal that leads the card ("Settle in", the peace projects, the elder years) is remembered in the existing `stalls` table under
 * `goal:<id>` (the day it first led; no new saved field). Once it has led for a season and is still open, the card moves on to the next open goal
 * (or none), so a goal the player is plainly not doing stops holding the top row; the goals page still lists it. Presentation only: no rule changes.
 */
import type { FirstHour, FirstHourGoal } from './firstHour';
import { midGoals, midOpen } from './midGoals';
import { peaceGoals, peaceOpen } from './peaceProjects';
import { elderGoals, elderOpen } from './elderYears';
import type { GameState } from './state';

/** A tier goal that has led the card this many days and is still open moves off the card. */
export const GOAL_AGE_DAYS = 90;
export const GOAL_KEY = 'goal:';

/** The tier that leads the card once Get operational is all ticked (the same choice `whatToDo` makes), with the tier it came from. */
export function activeTier(s: GameState, first: FirstHour, chainUp: boolean, dismissed: boolean): FirstHour {
  const mid = !chainUp && first.complete && !dismissed && midOpen(s) ? midGoals(s) : null;
  const peace = mid && !dismissed && peaceOpen(s) ? peaceGoals(s) : null;
  const elder = mid && !dismissed && elderOpen(s) && (!peace || peace.done >= peace.total - 2) ? elderGoals(s) : null;
  return elder && !elder.complete ? elder : peace && !peace.complete ? peace : mid && !mid.complete ? mid : first;
}

export const isTierHeading = (h: string | undefined): boolean => !!h && h !== 'Get operational';

export const goalAged = (s: GameState, id: string): boolean => {
  const m = s.stalls?.[GOAL_KEY + id];
  return !!m && s.clock.t - m.since >= GOAL_AGE_DAYS;
};

/** The card's current goal once aged ones are skipped: the first open goal with a button that has not aged out (else none). */
export function freshCurrent(s: GameState, fh: FirstHour): FirstHourGoal | null {
  if (!isTierHeading(fh.heading) || !fh.current) return fh.current;
  if (!goalAged(s, fh.current.id)) return fh.current;
  const open = fh.goals.filter(g => g.status !== 'done' && !goalAged(s, g.id));
  return open.find(g => g.status === 'todo' && g.act && !g.act.off) ?? open.find(g => g.status === 'underway') ?? open.find(g => g.status === 'todo') ?? null;
}

/** Once a day: remember when each tier goal first led the card; forget the ones that are done or no longer lead. */
export function noteGoalAges(s: GameState, first: FirstHour): void {
  const table = s.stalls ??= {};
  const fh = activeTier(s, first, false, false);
  const cur = isTierHeading(fh.heading) ? freshCurrent(s, fh) : null;
  const keep = new Set<string>(fh.goals.filter(g => g.status !== 'done').map(g => GOAL_KEY + g.id));
  for (const k of Object.keys(table)) if (k.startsWith(GOAL_KEY) && !keep.has(k)) delete table[k];
  if (cur && !table[GOAL_KEY + cur.id]) table[GOAL_KEY + cur.id] = { since: s.clock.t };
}
