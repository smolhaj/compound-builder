/**
 * Birthdays in the log (pure). Every year of every kin and kid used to write a line (the party call, the cake, the
 * chronicle supper, and at 18 the coming-of-age line as well). Now only the milestone ages get a line of their own,
 * and everyone else's birthday is one yearly digest on the last days of the year. The party itself (the morale lift)
 * is unchanged: only the words are folded (the same idea as logDigest.ts: say it once, with the count).
 */
import type { Person } from './family';

/** Ages that get a line: a first birthday, starting school, the teens, coming of age, forty, retirement age. */
export const MILESTONE_AGES: readonly number[] = [1, 6, 12, 18, 40, 65];
export const isMilestoneAge = (age: number): boolean => MILESTONE_AGES.includes(age);
/** Age 18 belongs to the lineage's coming-of-age line (lineage.ts), so the supper story and the party call never repeat it. */
export const birthdayLineAge = (age: number): boolean => isMilestoneAge(age) && age !== 18;

/** Day of the year the digest is written (the last week of December). */
export const DIGEST_DOY = 360;

/** The year's other birthdays in one line: "This year's birthdays: Rosa (9), Eli (41)". Null when there is nothing to fold. */
export function birthdayDigest(living: Person[]): string | null {
  const rows = living.filter(p => (p.kin || p.kid) && !isMilestoneAge(p.age) && p.age >= 1).sort((a, b) => (a.bday ?? 0) - (b.bday ?? 0) || (a.id < b.id ? -1 : 1));
  if (!rows.length) return null;
  const shown = rows.slice(0, 8).map(p => `${p.first} (${p.age})`).join(', ');
  return `This year's birthdays: ${shown}${rows.length > 8 ? `, and ${rows.length - 8} more` : ''}. Cake when there was flour for it.`;
}
