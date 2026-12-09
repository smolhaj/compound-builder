/**
 * The data side of school and trades (depth: skills): constants, the record's shape and the pure reads that skills.ts
 * needs. It imports no other sim module but state types, so skills.ts and schooling.ts can both use it without a cycle.
 */
import type { GameState } from './state';
import type { Person } from './family';
import type { Practiced } from './skills';

export const GRADE_HOURS = 540;
export const MAX_GRADE = 12;
export const SCHOOL_AGE = 5;
export const SCHOOL_TUNE = { poor: 0.7, room: 1.3, books: 1.15, catchUp: 1.25, literacy: 0.1 } as const;
export const TRADE_TUNE = { minMaster: 4, lead: 2, minAge: 12, maxAge: 30, perMaster: 2, boost: 1.15, hours: 600, journeyLevel: 4, journeyFloor: 4 } as const;
export const CEILING = { level: 5, rate: 0.7 } as const;

export interface Trade { pid: string; master: string; skill: Practiced; hours: number; start: number; journeyman?: true; at?: number }

/** These rules are Standard only (Cozy and Hardcore play as before). */
export const isStandard = (s: GameState): boolean => (s.disaster.difficulty ?? 'standard') === 'standard';

export const expectedGrade = (p: Pick<Person, 'age'>): number => Math.max(0, Math.min(MAX_GRADE, Math.floor(p.age) - SCHOOL_AGE));
/** Lesson hours kept for a child; a child with no record is on pace for their age (arrivals get a record on their first school day, see schooling.ts). */
export function schoolHours(s: GameState, p: Person): number {
  const rec = s.learning?.school?.[p.id];
  return rec ?? (p.kid ? expectedGrade(p) * GRADE_HOURS : MAX_GRADE * GRADE_HOURS);
}
/** Little schooling learns up to 10 % slower; full schooling is the plain rate (Standard only; adults count as schooled). */
export function literacy(s: GameState, p: Person): number {
  if (!isStandard(s)) return 1;
  return 1 - SCHOOL_TUNE.literacy * (1 - Math.min(1, schoolHours(s, p) / (MAX_GRADE * GRADE_HOURS)));
}
export const isJourneyman = (s: GameState, pid: string, k: Practiced): boolean => !!s.learning?.trades?.some(t => t.pid === pid && t.skill === k && t.journeyman);
