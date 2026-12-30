/**
 * School, apprenticeships and the learning readout (depth: skills). Pure.
 *
 *  Schooling   a child's lesson hours (the Teach duty, daily.ts) are kept per
 *              child; 540 hours is a grade. Where the lessons are poor (no
 *              teacher at level 2) they count 0.7, in a schoolroom 1.3, with
 *              books 1.15. A child who started the game is assumed on pace.
 *              A child behind is a note and a lower literacy bonus; catch-up
 *              lessons count 1.25. Little schooling is up to 10 % slower learning.
 *  Apprentice  a named pairing of a master (level 4+, two levels ahead) and a
 *              pupil of 12 to 30. The Mentor duty teaches that trade first,
 *              at x1.15. 600 mentored hours and level 4 make a journeyman,
 *              whose skill never rusts below 4.
 *  Ceiling     Standard only: past level 5 a hand with no book, no better
 *              hand on the place and no course learns at x0.7.
 */
import { dayIndex, type GameState } from './state';
import { CEILING, GRADE_HOURS, MAX_GRADE, SCHOOL_AGE, SCHOOL_TUNE, TRADE_TUNE, expectedGrade, isJourneyman, isStandard, literacy, schoolHours, type Trade as CoreTrade } from './schoolCore';
import { isFinished } from './construction';
import { bestLevel, hasBooks, hoursFor, learningOf, levelOf, mentorSkill, PRACTICED, progressOf, SKILL_NAME, learnRate, schoolingRate, selfTaught, type Practiced } from './skills';
import { log } from './economy';
import { lessonBoost } from './legacyWorks';
import type { Person } from './family';

export { CEILING, GRADE_HOURS, MAX_GRADE, SCHOOL_AGE, SCHOOL_TUNE, TRADE_TUNE, expectedGrade, isJourneyman, literacy, schoolHours };

export type Trade = CoreTrade;
const hasSchoolroom = (s: GameState): boolean => s.structures.some(st => st.kind === 'schoolroom' && isFinished(st));
const std = isStandard;
const alive = (s: GameState, id: string) => { const n = s.personState.find(x => x.id === id)?.needs; return !!n && n.died == null && !n.taken && !n.left; };
const hashId = (t: string) => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
const person = (s: GameState, id: string) => s.people.find(p => p.id === id);

export const gradeOf = (s: GameState, p: Person): number => Math.min(MAX_GRADE, Math.floor(schoolHours(s, p) / GRADE_HOURS));
/** Years behind for a school-age child (0 when on pace or ahead). */
export const yearsBehind = (s: GameState, p: Person): number => (p.kid && p.age >= SCHOOL_AGE + 1 ? Math.max(0, expectedGrade(p) - gradeOf(s, p)) : 0);

/** How good a day's lessons are (0.7 to ~1.5): the teacher, the schoolroom, the books. */
export function lessonQuality(s: GameState): number {
  const t = bestLevel(s, 'teacher');
  const k = t >= 2 ? 1 + 0.03 * (t - 2) : SCHOOL_TUNE.poor;
  return k * (hasSchoolroom(s) ? SCHOOL_TUNE.room : 1) * (hasBooks(s, 'teacher') ? SCHOOL_TUNE.books : 1) * lessonBoost(s);
}

/** A day's lessons (`taught` Teach-duty hours): every school-age child gets the hours, scaled. Returns the quality used. Standard only keeps a record; the others still learn as before. */
export function schoolDay(s: GameState, taught: number): number {
  if (taught <= 0) return 0;
  const q = lessonQuality(s), L = learningOf(s);
  if (!std(s)) return 1;
  // the first school day seeds everyone then on the place at pace; a child with no record after that came from outside
  // (a joiner or an orphan taken in): their schooling is guessed from who they are, 0 to 3 years behind for their age
  const seeded = !!L.school;
  L.school ??= {};
  for (const p of s.people) {
    if (!p.kid || p.age < SCHOOL_AGE || p.age > 17 || !alive(s, p.id)) continue;
    if (L.school[p.id] === undefined) {
      const lag = seeded && p.age >= SCHOOL_AGE + 2 && !p.parents?.length ? hashId(p.id) % 4 : 0;
      L.school[p.id] = Math.max(0, expectedGrade(p) - lag) * GRADE_HOURS;
    }
    const behind = yearsBehind(s, p) > 0 ? SCHOOL_TUNE.catchUp : 1;
    const before = gradeOf(s, p);
    L.school[p.id] = Math.min(MAX_GRADE * GRADE_HOURS, schoolHours(s, p) + taught * q * behind);
    if (gradeOf(s, p) > before && gradeOf(s, p) % 2 === 0) log(s, `${p.first} finished grade ${gradeOf(s, p)}.`);
  }
  return q;
}
/** A school day's practice multiplier for the chosen skill (poor teaching teaches less; Standard only). */
export const lessonPractice = (s: GameState): number => std(s) ? Math.min(1.3, lessonQuality(s)) : 1;

// ── apprenticeships ──
export const tradesOf = (s: GameState): Trade[] => (learningOf(s).trades ??= []);
export const tradeOf = (s: GameState, pid: string): Trade | undefined => learningOf(s).trades?.find(t => t.pid === pid && !t.journeyman);
/** Why an apprenticeship cannot start, or null. */
export function tradeProblem(s: GameState, pid: string, master: string, k: Practiced): string | null {
  if (!isStandard(s)) return 'apprenticeships are not part of this difficulty';
  const p = person(s, pid), m = person(s, master);
  if (!p || !m || p === m) return 'no such pair';
  if (!alive(s, pid) || !alive(s, master)) return 'one of them is not here';
  if (p.age < TRADE_TUNE.minAge || p.age > TRADE_TUNE.maxAge) return `${p.first} is outside the ages for an apprenticeship (${TRADE_TUNE.minAge} to ${TRADE_TUNE.maxAge})`;
  if (tradeOf(s, pid)) return `${p.first} is already apprenticed`;
  if (tradesOf(s).filter(t => t.master === master && !t.journeyman).length >= TRADE_TUNE.perMaster) return `${m.first} has two apprentices already`;
  const ml = levelOf(s, master, k), pl = levelOf(s, pid, k);
  if (k === 'shooting' || k === 'teacher') return 'that is not a trade to be taught this way';
  if (ml < TRADE_TUNE.minMaster) return `${m.first} is only level ${Math.floor(ml)} at ${SKILL_NAME[k].toLowerCase()}; a master is ${TRADE_TUNE.minMaster} or more`;
  if (ml - pl < TRADE_TUNE.lead) return `${m.first} is not two levels ahead of ${p.first}`;
  return null;
}
export function takeApprentice(s: GameState, pid: string, master: string, k: Practiced): string | null {
  const why = tradeProblem(s, pid, master, k);
  if (why) return why;
  tradesOf(s).push({ pid, master, skill: k, hours: 0, start: dayIndex(s.clock.t) });
  log(s, `${person(s, pid)!.first} is ${person(s, master)!.first}'s apprentice in ${SKILL_NAME[k].toLowerCase()}.`);
  return null;
}
export function endApprenticeship(s: GameState, pid: string): void {
  const L = learningOf(s);
  L.trades = (L.trades ?? []).filter(t => !(t.pid === pid && !t.journeyman));
}
/** The apprentices a master teaches. */
export const apprenticesOf = (s: GameState, master: string): Trade[] => (learningOf(s).trades ?? []).filter(t => t.master === master && !t.journeyman);
/** The skill a master should teach a pupil: their trade if they have one with this master, else the usual choice. */
export function mentorPick(s: GameState, master: string, pupil: string, prefer: readonly Practiced[]): { skill: Practiced; boost: number } | null {
  const t = isStandard(s) ? tradeOf(s, pupil) : undefined;
  if (t && t.master === master && levelOf(s, master, t.skill) > levelOf(s, pupil, t.skill)) return { skill: t.skill, boost: TRADE_TUNE.boost };
  if (t && t.master !== master) return null;
  const k = mentorSkill(s, master, pupil, prefer);
  return k ? { skill: k, boost: 1 } : null;
}
/** Hours of mentoring in the trade; the master's name goes on the journeyman note. */
export function tradeHours(s: GameState, pid: string, hours: number): void {
  const t = tradeOf(s, pid);
  if (!t) return;
  t.hours += hours;
  if (t.hours >= TRADE_TUNE.hours && levelOf(s, pid, t.skill) >= TRADE_TUNE.journeyLevel) {
    t.journeyman = true; t.at = dayIndex(s.clock.t);
    const p = person(s, pid), m = person(s, t.master);
    log(s, `${p?.first} is a journeyman in ${SKILL_NAME[t.skill].toLowerCase()} now. ${m ? `${m.first} says so.` : ''}`);
  }
}
/** Once a day: an apprenticeship ends when either is gone or the pupil outgrows the master. */
export function tradesDay(s: GameState): string[] {
  const out: string[] = [], L = learningOf(s);
  if (!L.trades?.length) return out;
  L.trades = L.trades.filter(t => {
    if (t.journeyman) return true;
    const ok = alive(s, t.pid) && alive(s, t.master);
    if (!ok) { const p = person(s, t.pid); if (p && alive(s, t.pid)) out.push(`${p.first} has no master to learn from now.`); return false; }
    return true;
  });
  return out;
}

// ── the readout ──
export interface LearnRow { skill: Practiced; level: number; progress: number; hoursToNext: number; rate: number; note?: string }
export function learningRows(s: GameState, p: Person, n = 4): LearnRow[] {
  const L = learningOf(s), day = dayIndex(s.clock.t), used = L.used[p.id] ?? {};
  return PRACTICED.filter(k => levelOf(s, p.id, k) < 10 && used[k] !== undefined && day - used[k]! <= 14 && levelOf(s, p.id, k) >= 1)
    .map(k => {
      const lv = levelOf(s, p.id, k), rate = learnRate(s, p, k) * schoolingRate(s, p, k);
      const note = selfTaught(s, p, k) ? 'nobody to learn from: a book, a course or a better hand would speed it' : tradeOf(s, p.id)?.skill === k ? 'apprenticed' : undefined;
      return { skill: k, level: lv, progress: progressOf(s, p.id, k), hoursToNext: Math.max(0, Math.ceil((1 - progressOf(s, p.id, k)) * hoursFor(lv) / Math.max(0.1, rate))), rate, note };
    })
    .sort((a, b) => b.level - a.level).slice(0, n);
}
