import { JOB_POOL } from '../../sim/family';
import { COURSES, COURSE_IDS, COURSE_MODE_NAME, TEACH_LEVEL } from '../../sim/courses';
import { EXTRA_SKILLS, PRACTICED, RUST_GRACE, RUST_PER_YEAR, SKILL_NAME, hoursFor } from '../../sim/skills';
import { MATERIALS } from '../../sim/materials';
import { bullets, table } from '../md';
import { usd } from './common';

/** The occupations a family can start with. */
export function jobs(): string {
  return table(['Job', 'Pay a day', 'Trains', 'Degree', 'What it is good for'],
    JOB_POOL.map(j => [j.title, usd(j.wage), j.lead.map(k => SKILL_NAME[k]).join(', '), j.degree ? 'yes' : 'no', j.good]));
}

/** The thirteen skills, how long a level takes and how fast each one rusts. */
export function skills(): string {
  const levels = [0, 1, 2, 3, 4].map(l => `level ${l} to ${l + 1}: ${Math.round(hoursFor(l))} hours`).join('; ');
  return `${bullets([`Hours to climb a level (practice, work and lessons all count): ${levels}, each level about 1.45 times the last.`,
    `${EXTRA_SKILLS.map(k => SKILL_NAME[k]).join(', ')} are kept on the household rather than the person sheet.`])}\n\n${table(['Skill', 'Starts to slip after', 'Levels lost a year after that'],
    PRACTICED.map(k => [SKILL_NAME[k], `${RUST_GRACE[k]} days without practice`, String(RUST_PER_YEAR[k])]))}`;
}

/** The ten courses: hours, price online, book and what the certificate guarantees. */
export function courses(): string {
  const ms = Object.values(COURSE_MODE_NAME), mode = `${ms.slice(0, -1).join(', ')} or ${ms[ms.length - 1]}`;
  const rows = COURSE_IDS.map(id => {
    const c = COURSES[id], book = MATERIALS[c.book];
    return [c.name, SKILL_NAME[c.skill], `${c.hours} hours`, `${usd(c.online)} online; ${usd(book.price ?? 0)} for the book set`, `age ${c.minAge}+`, `level ${c.floor}`, c.blurb];
  });
  return `Each course can be taken ${mode}. A person at level ${TEACH_LEVEL} or better in the skill can teach it at home.\n\n${table(['Course', 'Skill', 'Study time', 'Cost', 'Minimum age', 'Certificate guarantees', 'What it gives'], rows)}`;
}
