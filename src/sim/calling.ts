/**
 * The apprentice year, the data side (owner-approved 2026-12-29; the card and its days are sim/familyChoices.ts): what a child of 14
 * chose to learn and from whom. It is one optional record on the person (`Person.calling`, save v164). While the year runs the teacher
 * gives up a little of the day (`masterDrag`); until 18 the yearly step a child takes in the household's best trade goes to the chosen
 * trade instead (sim/lineage.ts), so the choice shapes the adult and adds nothing to that step. Imports types only (no cycles).
 */
import type { GameState } from './state';
import type { Practiced } from './skills';

export type CallingHow = 'home' | 'neighbor' | 'away' | 'none';
export interface Calling {
  how: CallingHow;
  /** What is learned (absent: left to go as it goes). */
  skill?: Practiced;
  /** The teacher: a person's id, a neighbor's id, or the kind of place for a season away. */
  who?: string;
  day: number;
  /** The last day of it. */
  until?: number;
  /** It was what the child had hoped for. */
  wish?: boolean;
  /** The level it began at, days of lessons so far, and how it ended. */
  from?: number;
  days?: number;
  done?: 'full' | 'short';
  /** The level it ended at. */
  to?: number;
}

export const CALLING = {
  /** The child asks at 14; a child already 15 or 16 (an older save, a long trouble) still asks. */
  AGE: 14, LATEST: 16,
  YEAR: 365, SEASON: 90,
  /** Lesson hours a day: beside a grown hand at home, at a neighbor's (two afternoons a week), on a season away (a working day). */
  HOURS: { home: 0.8, neighbor: 0.86, away: 5 },
  /** How much an hour is worth at a neighbor's and away (at home it is the teacher's own skill, sim/skills.ts `teach`). */
  QUALITY: { neighbor: 1.1, away: 1.3 },
  /** Neither takes a pupil past this. */
  CAP: { neighbor: 6, away: 7 },
  /** Learning the thing they had hoped for. */
  WISH: 1.25,
  /** A teacher at home: level at least this and this far ahead; the share of their work the year costs. */
  MASTER: 3, LEAD: 2, DRAG: 0.95,
  /** A season's board; the favor a neighbor's year uses, in ledger dollars. */
  BOARD_USD: 900, FAVOR: 120,
} as const;

/** A year or a season that is still running. */
export const callingOn = (c: Calling | undefined, day: number): c is Calling & { skill: Practiced; who: string; until: number } => !!c && !!c.skill && !c.done && (c.until ?? -1) >= day;
/** Work rate of a grown hand who is teaching a child this year (1: nobody). */
export const masterDrag = (s: GameState, pid: string): number => (s.people.some(p => p.kid && p.calling?.how === 'home' && p.calling.who === pid && callingOn(p.calling, Math.floor(s.clock.t))) ? CALLING.DRAG : 1);
/** The trade a child was set on, for the yearly step before 18 (null: the household's best, as ever). */
export const callingSkill = (p: { calling?: Calling }): Practiced | null => p.calling?.skill ?? null;
