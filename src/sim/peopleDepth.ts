/**
 * People depth, round 2 (pure; the Family drawer reads it).
 *
 *  Best for      the one thing each person is the household's best hand at.
 *  Gaps          what nobody on the place can do well yet (first weeks and after),
 *                with the quickest way to close it.
 *  Trial read    two things you can see of a camp on trial: hours worked per
 *                adult and what they ate (never the hidden character itself).
 *  Courtship     odds a year of an adult partnering and of a couple having a
 *                child, shared by the lineage rules and the family-planning card.
 *  Mood          a mid-tier morale (35-55) slows the watch a little and has a
 *                one-line read.
 */
import type { Person } from './family';
import { bestHand, levelFor, SKILL_NAME, type Practiced } from './skills';
import { dayIndex, type GameState } from './state';
import { NEED_ADULT } from './needs';
import type { TrialCamp } from './trial';

const here = (s: GameState, pid: string) => { const n = s.personState.find(x => x.id === pid)?.needs; return !!n && n.died == null && !n.taken && !n.left; };

/** "Best for" words: what the household's best hand at this skill is put to. */
const ROLE: Partial<Record<Practiced, string>> = {
  builder: 'building', gardener: 'the garden', medic: 'the sick', mechanic: 'repairs and the pump', hunter: 'hunting', cooking: 'the kitchen',
  husbandry: 'the animals', electrical: 'power and solar', teacher: 'teaching', radio: 'the radio', negotiator: 'talks at the gate', shooting: 'the watch',
};
const ROLE_ORDER: Practiced[] = ['medic', 'mechanic', 'gardener', 'builder', 'cooking', 'husbandry', 'electrical', 'hunter', 'shooting', 'teacher', 'radio', 'negotiator'];
export const BEST_FOR_MIN = 3;

/** Per person: up to two jobs they are the household's best hand at (level 3 or more, and not a tie with the one before). */
export function bestForMap(s: GameState): Record<string, string[]> {
  const out: Record<string, Array<[number, string]>> = {};
  for (const k of ROLE_ORDER) {
    const h = bestHand(s, k);
    if (!h) continue;
    const v = levelFor(s, h, k);
    if (v < BEST_FOR_MIN) continue;
    (out[h.id] ??= []).push([v, `${ROLE[k]} ${Math.floor(v)}`]);
  }
  return Object.fromEntries(Object.entries(out).map(([id, xs]) => [id, xs.sort((a, b) => b[0] - a[0]).slice(0, 2).map(x => x[1])]));
}

export interface Gap { skill: Practiced; need: number; best: number; who: Person | null; text: string; fix: string }
/** What a household needs somebody to be able to do, and why. */
const NEEDS: Array<{ skill: Practiced; need: number; text: (best: number) => string }> = [
  { skill: 'medic', need: 3, text: b => `Nobody has medicine 3 (best ${b}): fevers, wounds and births go worse.` },
  { skill: 'mechanic', need: 3, text: b => `Nobody can service the pump, the engines and the panels well (mechanics best ${b}): repairs run slow and fail more.` },
  { skill: 'gardener', need: 3, text: b => `Nobody is a good gardener yet (best ${b}): the harvest comes in light.` },
  { skill: 'builder', need: 3, text: b => `Nobody builds well yet (carpentry best ${b}): every job on the place goes slow.` },
];
/** Skills the household lacks (empty when each has someone at the bar). Practice, a book or a class closes it. */
export function skillGaps(s: GameState): Gap[] {
  const out: Gap[] = [];
  for (const n of NEEDS) {
    const h = bestHand(s, n.skill);
    const b = h ? Math.floor(levelFor(s, h, n.skill)) : 0;
    if (b >= n.need) continue;
    // the closest hand to learn it: the best one who is not already the best at something else
    const who = h && b >= 1 ? h : null;
    out.push({ skill: n.skill, need: n.need, best: b, who, text: n.text(b), fix: who ? `${who.first} is closest: put ${who.first} on ${n.skill === 'medic' ? 'medic' : n.skill === 'mechanic' ? 'repairs' : n.skill === 'gardener' ? 'the garden' : 'building'} hours, or study it (Family, classes).` : `Take on someone who knows ${SKILL_NAME[n.skill].toLowerCase()}, or start a class.` });
  }
  return out;
}
/** The card is for the first weeks; after that the gaps live in "Who is best at what". */
export const FIRST_WEEKS = 42;
export const inFirstWeeks = (s: GameState) => s.clock.t < FIRST_WEEKS && s.people.some(p => here(s, p.id));

// ─────────────────────────────────────────────────────────────────────────
// A newcomer on trial: what you can see
// ─────────────────────────────────────────────────────────────────────────

export interface TrialRead { days: number; hours: number; perAdult: number; fedKcal: number; ateDays: number; verdict: string | null }
/** Hours worked per adult a day and what they ate, with a plain word once a week has passed. */
export function trialRead(s: GameState, c: Pick<TrialCamp, 'from' | 'worked' | 'fed' | 'people' | 'hungry'>): TrialRead {
  const days = Math.max(0, dayIndex(s.clock.t) - c.from);
  const adults = c.people.filter(p => !p.kid).length;
  const perAdult = days > 0 && adults > 0 ? c.worked / (adults * days) : 0;
  const verdict = days < 7 || adults === 0 ? null
    : perAdult >= 7 ? 'First out and last in; they put in more than they eat.'
    : perAdult >= 4.5 ? 'A fair day\'s work, every day.'
    : perAdult >= 3 ? 'Half a day\'s work and a long lunch.'
    : 'They eat the ration and do very little for it.';
  return { days, hours: c.worked, perAdult, fedKcal: c.fed, ateDays: Math.max(0, days - c.hungry), verdict };
}
/** The camp's ration an adult eats a day, for the "eaten" line. */
export const RATION_PER_ADULT = NEED_ADULT;

// ─────────────────────────────────────────────────────────────────────────
// Courtship and family planning
// ─────────────────────────────────────────────────────────────────────────

export const PARTNER_AGE = { min: 18, max: 45 } as const;
/** Chance in a year that an unpartnered adult of the household starts courting (peacetime with the law about is easier). */
export const partnerOdds = (lawful: boolean, someoneHere: boolean) => Math.min(0.4, (lawful ? 0.18 : 0.1) * (someoneHere ? 1.5 : 1));
/** Days a courtship runs before it is a partnership. */
export const COURT_DAYS: readonly [number, number] = [30, 90];
export const BIRTH_AGE = { min: 18, max: 43 } as const;
/** Days between one child and the next for a couple. */
export const BIRTH_GAP = 548;
/** Chance in a year that a couple who can have a child starts a pregnancy (a fourth child is less likely). */
export const birthOdds = (town: boolean, kidsNow: number) => (town ? 0.13 : 0.1) * (kidsNow >= 4 ? 0.3 : 1);

export interface PlanRow { who: string; kind: 'single' | 'courting' | 'couple' | 'expecting'; line: string }
/** The family-planning card: who is single, courting, a couple (and the year's odds), who is expecting. */
export function planRows(s: GameState): PlanRow[] {
  const L = s.lineage, d = s.disaster;
  const lawful = d.tracks.law >= 0.5, town = d.tracks.stores >= 0.5 && d.tracks.banks >= 0.5;
  const day = dayIndex(s.clock.t);
  const alive = (p: Person) => here(s, p.id);
  const rows: PlanRow[] = [];
  const seen = new Set<string>();
  const exp = new Set(Object.keys(s.medical?.pregnancies ?? {}));
  const wait = L.planning === 'wait';
  for (const p of s.people.filter(x => alive(x) && !x.kid)) {
    if (seen.has(p.id)) continue;
    const mate = s.people.find(x => x.id === p.partner && alive(x));
    if (mate) {
      seen.add(p.id); seen.add(mate.id);
      const mother = p.body === 'f' && mate.body !== 'f' ? p : mate.body === 'f' && p.body !== 'f' ? mate : null;
      if (mother && exp.has(mother.id)) { rows.push({ who: `${p.first} and ${mate.first}`, kind: 'expecting', line: `${mother.first} is expecting.` }); continue; }
      const kidsNow = s.people.filter(k => k.kid && alive(k) && k.parents?.includes(p.id)).length;
      const last = Math.max(L.lastBirth[p.id] ?? -1e9, L.lastBirth[mate.id] ?? -1e9);
      const wake = last + BIRTH_GAP - day;
      const ok = mother && mother.age >= BIRTH_AGE.min && mother.age <= BIRTH_AGE.max;
      rows.push({ who: `${p.first} and ${mate.first}`, kind: 'couple', line: wait ? 'Not trying for now.' : !ok ? (mother ? `${mother.first} is past the age for it.` : 'No child of their own; may take one in.') : wake > 0 ? `Settled with ${kidsNow} ${kidsNow === 1 ? 'child' : 'children'}; another may come in ${Math.ceil(wake / 30)} months.` : `About ${Math.round(birthOdds(town, kidsNow) * 100)}% a year, ${kidsNow} ${kidsNow === 1 ? 'child' : 'children'} now.` });
      continue;
    }
    const c = (L.courting ?? []).find(x => x.a === p.id || x.b === p.id);
    if (c) { rows.push({ who: p.first, kind: 'courting', line: `Courting${c.b ? ` ${s.people.find(x => x.id === (c.a === p.id ? c.b : c.a))?.first ?? 'someone here'}` : ' someone from town'}: about ${Math.max(1, Math.ceil((c.until - day) / 7))} weeks.` }); continue; }
    if (!p.elder && p.age >= PARTNER_AGE.min && p.age <= PARTNER_AGE.max && p.kin) {
      const near = s.people.some(x => x !== p && alive(x) && !x.kid && !x.elder && !x.partner && Math.abs(x.age - p.age) <= 10 && !x.parents?.some(q => p.parents?.includes(q)));
      rows.push({ who: p.first, kind: 'single', line: wait ? 'Not looking for now.' : `Single, ${p.age}. About ${Math.round(partnerOdds(lawful, near) * 100)}% a year to meet someone${lawful ? ' from town' : ''}.` });
    }
  }
  return rows;
}

// ─────────────────────────────────────────────────────────────────────────
// A middling mood
// ─────────────────────────────────────────────────────────────────────────

export const MOOD_LOW = 35, MOOD_MID = 55;
/** Watch alertness multiplier from morale: 1 at 55 and above, 0.9 at 35 (below that the work-rate penalty takes over). */
export const moodAlert = (morale: number): number => morale >= MOOD_MID ? 1 : 0.9 + 0.1 * Math.max(0, morale - MOOD_LOW) / (MOOD_MID - MOOD_LOW);
/** One line for the Family drawer: how the house feels in a phrase. */
export function moodLine(s: GameState): { text: string; tone: 'good' | 'warn' | 'bad' | undefined } {
  const ms: number[] = [];
  s.people.forEach((p, i) => { const n = s.personState[i]?.needs; if (n && n.died == null && !n.taken && !n.left) ms.push(n.morale); });
  if (!ms.length) return { text: '', tone: undefined };
  const avg = ms.reduce((a, b) => a + b, 0) / ms.length;
  const midCount = ms.filter(m => m < MOOD_MID && m >= MOOD_LOW).length, lowCount = ms.filter(m => m < MOOD_LOW).length;
  if (lowCount > 0 && avg < MOOD_LOW) return { text: 'The house is low; work is slowing and people are close to snapping.', tone: 'bad' };
  if (avg < MOOD_MID || midCount + lowCount >= Math.ceil(ms.length / 2)) return { text: 'The house is flat: the watch is a little less sharp and nobody is keen.', tone: 'warn' };
  if (avg >= 75) return { text: 'The house is in good spirits.', tone: 'good' };
  return { text: 'The house is steady.', tone: undefined };
}
