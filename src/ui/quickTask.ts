/**
 * Per-person quick task menu (pure, no React): which tasks a person can be pinned to (sim/daily.ts `setFocus`), what each one needs
 * and what it would take them off, and the order the menu shows them in: the last choice first, then the three most used by this person
 * (then by the household), then the rest by how much work is waiting. Remembered choices are a UI preference (store/quickTaskStore.ts),
 * never part of a save.
 */
import { DUTIES, DUTY, DUTY_CHORES, CHORE_NAME, SKILL, canDo, choreRates, dailyOf, dutyAt, dutyApplies, dutyWants, type ChoreId, type Duty } from '../sim/daily';
import { SKILL_NAME, levelFor } from '../sim/skills';
import { hourOf, type GameState } from '../sim/state';
import { pinnedDuty } from '../sim/temperament';

/** Duties a person can be pinned to: work, not set up elsewhere (classes and drills have their own page, the road sets the post). */
export const PINNABLE: readonly Duty[] = DUTIES.filter(d => DUTY[d].work && d !== 'study' && d !== 'drill' && d !== 'post');

export interface Prefs {
  /** Times each person was given each task from the menu. */
  counts: Record<string, Partial<Record<Duty, number>>>;
  /** The last task each person was given. */
  last: Record<string, Duty>;
}
export const NO_PREFS: Prefs = { counts: {}, last: {} };

export interface QuickOption {
  duty: Duty;
  name: string;
  /** What the task is (the planner's hint). */
  hint: string;
  /** What it needs: the work waiting, or the plain fact that nothing is waiting. */
  needs: string;
  /** True when there is work of this kind waiting right now. */
  work: boolean;
  /** What they would leave to do it ("Garden, pinned" / "Cooking now"), or null when it changes nothing. */
  takesOff: string | null;
  /** The skill that counts, with their level ("gardening 3"), when one does. */
  skill: string | null;
  /** Others already pinned to it. */
  others: number;
  tag: 'last' | 'top' | null;
  /** True for the task they are pinned to now. */
  current: boolean;
}

/** The three most used by this person, ties and gaps filled from the household's counts, then the order of the work waiting. */
export function topThree(game: GameState, pid: string, prefs: Prefs): Duty[] {
  const mine = prefs.counts[pid] ?? {};
  const all: Partial<Record<Duty, number>> = {};
  for (const c of Object.values(prefs.counts)) for (const [d, n] of Object.entries(c)) all[d as Duty] = (all[d as Duty] ?? 0) + (n ?? 0);
  const waiting = new Map(dutyWants(game, choreRates(game)));
  const p = game.people.find(x => x.id === pid);
  const ok = PINNABLE.filter(d => !p || canDo(p, d));
  const score = (d: Duty) => (mine[d] ?? 0) * 1000 + (all[d] ?? 0) * 10 + (waiting.get(d) ?? 0);
  return [...ok].sort((a, b) => score(b) - score(a) || DUTIES.indexOf(a) - DUTIES.indexOf(b)).slice(0, 3);
}

/** Tasks someone has actually been given from the menu count as "most used"; with no history the menu just leads with the work waiting. */
function usedTop(game: GameState, pid: string, prefs: Prefs): Duty[] {
  const mine = prefs.counts[pid] ?? {}, all = Object.values(prefs.counts);
  return topThree(game, pid, prefs).filter(d => (mine[d] ?? 0) > 0 || all.some(c => (c[d] ?? 0) > 0));
}

/** The menu for one person, in display order: last choice, then the three most used, then the rest. Empty when they cannot be given a task. */
export function quickOptions(game: GameState, pid: string, prefs: Prefs = NO_PREFS): QuickOption[] {
  const i = game.people.findIndex(x => x.id === pid);
  if (i < 0) return [];
  const p = game.people[i], n = game.personState[i]?.needs;
  if (!n || n.died != null || n.taken || n.left) return [];
  const rates = choreRates(game), lv = dailyOf(game).chores.levels;
  const pinned = pinnedDuty(game, pid) as Duty | null, nowDuty = dutyAt(game, p, hourOf(game.clock.t));
  const top = usedTop(game, pid, prefs), waiting = new Map(dutyWants(game, rates)), last = prefs.last[pid] ?? null;
  const holders = (d: Duty) => Object.entries(dailyOf(game).plan.focus ?? {}).filter(([id, x]) => x === d && id !== pid && game.people.some(q => q.id === id)).length;
  const rows: QuickOption[] = PINNABLE.filter(d => canDo(p, d)).map(d => {
    const cs: ChoreId[] = (DUTY_CHORES[d] ?? []).filter(c => rates[c] > 0 || lv[c] > 5);
    const work = !DUTY_CHORES[d] ? true : dutyApplies(game, d, rates);
    const sk = SKILL[d];
    const needs = DUTY_CHORES[d]
      ? (cs.length ? `Waiting: ${cs.slice(0, 2).map(c => CHORE_NAME[c].toLowerCase()).join(', ')}${cs.length > 2 ? ` and ${cs.length - 2} more` : ''}` : 'Nothing waiting right now')
      : DUTY[d].hint.split(/[.:;]/)[0];
    // (off duty, in bed or at a meal, nothing is taken off: a pin only governs the working hours)
    const takesOff = pinned === d ? null : pinned ? `${DUTY[pinned].name} (pinned)` : nowDuty !== d && DUTY[nowDuty].work ? `${DUTY[nowDuty].name} (the planner's pick)` : null;
    return { duty: d, name: DUTY[d].name, hint: DUTY[d].hint, needs, work, takesOff, skill: sk ? `${SKILL_NAME[sk].toLowerCase()} ${Math.floor(levelFor(game, p, sk))}` : null, others: holders(d), tag: d === last ? 'last' : top.includes(d) ? 'top' : null, current: pinned === d };
  });
  const rank = (o: QuickOption) => (o.tag === 'last' ? 0 : o.tag === 'top' ? 1 + top.indexOf(o.duty) : 10 + (o.work ? 0 : 50) - Math.min(9, waiting.get(o.duty) ?? 0));
  return rows.sort((a, b) => rank(a) - rank(b) || PINNABLE.indexOf(a.duty) - PINNABLE.indexOf(b.duty));
}

/** The preferences after giving `pid` the task `duty` (a new object; the old one is untouched). */
export function remember(prefs: Prefs, pid: string, duty: Duty): Prefs {
  const mine = { ...(prefs.counts[pid] ?? {}) };
  mine[duty] = (mine[duty] ?? 0) + 1;
  return { counts: { ...prefs.counts, [pid]: mine }, last: { ...prefs.last, [pid]: duty } };
}

/** Tolerant parse of the saved preferences (anything odd gives the empty set). */
export function parsePrefs(raw: string | null): Prefs {
  try {
    const j = raw ? JSON.parse(raw) as Partial<Prefs> : null;
    if (!j || typeof j !== 'object') return NO_PREFS;
    const counts: Prefs['counts'] = {}, last: Prefs['last'] = {};
    for (const [id, c] of Object.entries(j.counts ?? {})) {
      const m: Partial<Record<Duty, number>> = {};
      for (const [d, v] of Object.entries(c ?? {})) if ((PINNABLE as readonly string[]).includes(d) && typeof v === 'number' && v > 0) m[d as Duty] = Math.min(v, 9999);
      counts[id] = m;
    }
    for (const [id, d] of Object.entries(j.last ?? {})) if ((PINNABLE as readonly string[]).includes(d as string)) last[id] = d as Duty;
    return { counts, last };
  } catch { return NO_PREFS; }
}
