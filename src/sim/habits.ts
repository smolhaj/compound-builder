/**
 * Habits (people depth, stories): one small everyday quirk per person, seeded by their id, nothing stored. A habit
 * shows in how they learn, rest or lift a table, never in anything that kills. Four of them, and about one in five
 * people has none. Pure; imports nothing from skills.ts or mind.ts so both can read it.
 *
 *   tinkerer     learns mechanics and electrical work 25 percent faster (always taking something apart)
 *   bookworm     learns 20 percent faster while the shelf has a manual or a medical book
 *   storyteller  lifts everyone else's mood a little while they are up and about (stories at supper)
 *   loner        recovers with an afternoon of quiet (3+ hours of leisure) but weighs on them in a crowd (8+ at home)
 */
import type { Person } from './family';
import type { GameState } from './state';

/** Habits and household stories apply on Standard only (an undefined difficulty is Standard); Cozy and Hardcore play exactly as before. */
export const depthOn = (s: Pick<GameState, 'disaster'>): boolean => (s.disaster.difficulty ?? 'standard') === 'standard';

export type HabitId = 'tinkerer' | 'bookworm' | 'storyteller' | 'loner';
export interface Habit { id: HabitId; name: string; tip: string }
export const HABITS: Record<HabitId, Habit> = {
  tinkerer: { id: 'tinkerer', name: 'tinkerer', tip: 'Always taking something apart: learns mechanics and electrical work about 25 percent faster.' },
  bookworm: { id: 'bookworm', name: 'bookworm', tip: 'Reads everything on the shelf: learns about 20 percent faster while the place has a manual or a medical book.' },
  storyteller: { id: 'storyteller', name: 'storyteller', tip: 'Tells stories at supper: lifts everyone else\'s mood a little while they are up and about.' },
  loner: { id: 'loner', name: 'likes quiet', tip: 'Needs an afternoon to themselves (3 or more hours of leisure) and finds a full house (8 or more people) wearing.' },
};
const ORDER: HabitId[] = ['tinkerer', 'bookworm', 'storyteller', 'loner'];
export const HABIT_TUNE = { tinker: 1.25, book: 1.2, tale: 1, quiet: 1.5, crowd: 8, crowdWeighs: 1.5 } as const;

const hash = (t: string) => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };

/** The person's habit, or null (about one in five have none). Kids under 8 have none yet. */
export function habitFor(p: Pick<Person, 'id' | 'first' | 'age' | 'kid'>): Habit | null {
  if (p.kid && p.age < 8) return null;
  const h = hash(`${p.id}${p.first}habit`);
  if (h % 5 === 4) return null;
  return HABITS[ORDER[(h >>> 7) % ORDER.length]];
}
export const hasHabit = (p: Pick<Person, 'id' | 'first' | 'age' | 'kid'>, id: HabitId): boolean => habitFor(p)?.id === id;

/** Learning-speed multiplier from the habit for one skill (1 = none). `books`: the shelf has a manual or a medical book. */
export function habitLearn(p: Pick<Person, 'id' | 'first' | 'age' | 'kid'>, skill: string, books: boolean): number {
  const h = habitFor(p);
  if (!h) return 1;
  if (h.id === 'tinkerer' && (skill === 'mechanic' || skill === 'electrical')) return HABIT_TUNE.tinker;
  if (h.id === 'bookworm' && books) return HABIT_TUNE.book;
  return 1;
}

/** Mood points a person's own habit adds to the daily reading. */
export function habitReading(p: Person, leisureHours: number, atHome: number): { weighs: Array<[string, number]>; helps: Array<[string, number]> } {
  const weighs: Array<[string, number]> = [], helps: Array<[string, number]> = [];
  if (hasHabit(p, 'loner')) {
    if (leisureHours >= 3) helps.push(['a bit of quiet', HABIT_TUNE.quiet]);
    if (atHome >= HABIT_TUNE.crowd) weighs.push(['a crowded house', HABIT_TUNE.crowdWeighs]);
  }
  return { weighs, helps };
}

/** Mood a storyteller at home gives each other person (at most 1.5 however many there are). */
export function tellersHelp(tellers: number): number { return Math.min(1.5, tellers * HABIT_TUNE.tale); }
