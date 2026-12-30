/**
 * The civic kit pieces of a growing place (docs/DECISIONS.md, "Meeting hall and clinic"): two buildings the peace years add, each with one
 * real effect on a system that already exists. Pure; no state of its own (they are read off the finished structures).
 *
 *  Meeting hall  The table meets under a roof. House rules (sim/rules.ts): a vote can be called sooner (HALL.VOTE_GAP, HALL.RULE_GAP days
 *                instead of 30 and 90), the overruled side is less sore (HALL.SORE instead of -2 morale) and the winners gladder (HALL.GLAD
 *                instead of +1.5), and everybody grown or small feels a little less alone: HALL.MORALE a day.
 *  Clinic        A medical bay for the whole place (sim/richSinks.ts `medicalBay`, which sim/medical.ts and sim/outbreak.ts already read):
 *                wounds heal faster, infections are rarer, an epidemic spreads a quarter as fast; the sick are put to bed in its cots.
 *                Over and above that, a clinic and a medic are the clinic corner of the peace-year projects (sim/peaceProjects.ts).
 *
 * Neither makes anything worse: with the building gone, every number returns to what it was (monotone, tested in civic.test.ts).
 */
import { isFinished } from './construction';
import type { GameState } from './state';

export const HALL = {
  /** Days between votes: any rule, and the same rule. */
  VOTE_GAP: 20, RULE_GAP: 60,
  /** Morale (strain points) the overruled side feels for two weeks, and the winners (the defaults are -2 and +1.5). */
  SORE: -1, GLAD: 2,
  /** Morale a day for everyone with a hall to meet in. */
  MORALE: 0.3,
} as const;

const finishedKind = (s: GameState, kind: string): boolean => s.structures.some(x => x.kind === kind && isFinished(x) && !x.unplaced);

/** Somewhere to meet: the hall, or the stone chapel (sim/legacyWorks.ts), which the table may vote in as well. */
export const hasMeetingHall = (s: GameState): boolean => finishedKind(s, 'meeting_hall') || finishedKind(s, 'stone_chapel');
/** The clinic building (a clinic suite fitted in the house is `hasClinic` in sim/richSinks.ts; both make a medical bay). */
export const hasClinicBuilding = (s: GameState): boolean => finishedKind(s, 'clinic');

/** One line for the Spotlight / board: what the hall gives, or null without one. */
export const hallLine = (s: GameState): string | null => (hasMeetingHall(s) ? `The hall: votes can come every ${HALL.VOTE_GAP} days, the overruled feel it less, and everyone is a little less alone.` : null);
