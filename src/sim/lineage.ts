/**
 * The long game, part 1: the family over the years (task #34: endless play;
 * aging, heirs and births; a chronicle; a dynasty score; milestones). Pure.
 *
 *  Aging       everyone ages on their birthday. At 18 a kid is an adult (a
 *              day job if there is still a town to work in); at 67 an adult
 *              retires into an elder. Kids pick up the household's skills a
 *              little each year, faster with a teacher in the house.
 *  Old age     a yearly risk that doubles about every seven years (≈ 1 % at
 *              60, 6 % at 80, 16 % at 90; US life tables), twice that with
 *              no doctor to see.
 *  Partners    an unpartnered adult (20–45) meets someone: from town in
 *              peacetime, a neighbor or a survivor after. They marry in, or
 *              pair with someone already living here who isn't kin.
 *  Births      a partnered pair who can have a child: about one in ten a year
 *              (fewer once the world is down), not within two years of the
 *              last. With no hospital and no medic, childbirth is a risk.
 *              Couples who can't: now and then they adopt, or (after) take
 *              in a child with no one left.
 *  Chronicle   eras, births, deaths, partnerships, coming of age, milestones.
 *  Dynasty     points: a person-year lived on the place, each era's grade,
 *              each birth, each milestone.
 */
import { calendarOf, dayIndex, type GameState } from './state';
import { freshNeeds } from './needs';
import { dayJob, fullName, SKILL_IDS, type Person, type SkillId } from './family';
import { isFinished } from './construction';
import { isHome } from './blueprints';
import { mulberry32 } from './rng';
import { log } from './economy';
import { PRACTICED, isExtra, learningOf, levelFor } from './skills';
import { afterBirth, birthRisk, duePregnancies, startPregnancy } from './medical';
import { fosterOut, wardsDay, type Ward } from './orphans';
import { threatsDay } from './threats';
import type { Threat } from './threatState';
import { BIRTH_AGE, BIRTH_GAP, birthOdds, COURT_DAYS, PARTNER_AGE, partnerOdds } from './peopleDepth';
import { DIGEST_DOY, birthdayDigest } from './birthdays';
import { sentenceName } from './kindName';
import type { Outcome } from './encounters';
import { courtHeld, courtshipEnd, partedAfter, weddingAfter, type Courting, type Suitor } from './courtship';
import { callingSkill } from './calling';
import { leaveForTown } from './familyChoices';

export type ChronicleKind = 'era' | 'birth' | 'death' | 'partner' | 'coming' | 'milestone' | 'retire' | 'home' | 'threat' | 'bond' | 'photo';
export interface ChronicleEntry { t: number; year: number; kind: ChronicleKind; text: string; /** A photo kept with this line (sim/photos.ts). */ photo?: string }

/** One era: a disaster lived through (eras.ts fills these in). */
export interface EraRecord { n: number; kind: string; name: string; fate: string; hitDay: number; endDay: number; ending: string; grade: string; score: number; /** The report card's front-page line (older saves have none). */ headline?: string }

export interface Lineage {
  /** The family name (the founders'). */
  family: string;
  /** Era number (1 = the first disaster). */
  era: number;
  eras: EraRecord[];
  /** The era's card was closed and played on; waiting for the world to settle before the next one is rolled. */
  settling: boolean;
  chronicle: ChronicleEntry[];
  milestones: string[];
  points: number;
  /** Last day of a birth, by parent id. */
  lastBirth: Record<string, number>;
  /** Deaths already written up. */
  mourned: string[];
  /** Last day aging ran. */
  day: number;
  /** The era whose hit is already in the chronicle. */
  hitEra: number;
  /** A rich start: nothing here scores and no milestone is awarded (save v105, optional). */
  unscored?: boolean;
  /** Where the dynasty score came from (sums to `points`; save v73). */
  parts: Record<string, number>;
  /** Kinds of building already written up as "finished" in the chronicle. */
  built: string[];
  /** Days in a row the place has grown what it eats (across eras, quiet years included). */
  selfFedDays: number;
  /** Courtships under way (save v123): someone here and someone from town (no `b`) or here; they become a couple at `until`. */
  courting?: Courting[];
  /** No new courtship before this day, by person: a match the family warned off (sim/courtship.ts; save v164, optional). */
  courtRest?: Record<string, number>;
  /** Family planning (save v123): 'wait' holds off new courtships and pregnancies; absent means open. */
  planning?: 'open' | 'wait';
  /** A year-long decaying sum of the kcal grown and of the kcal the table needed; the streak above counts a day when the first covers the second (save v118, optional; `feedsItself`). */
  fedGrown?: number;
  fedNeed?: number;
  /** Children away with a neighbor household after the last adult died; the place is held for them (save v75; sim/orphans.ts). */
  wards: Ward[];
  /** The yearly threat in force, and the year it was last rolled (save v75; sim/threats.ts). */
  threat: Threat | null;
  threatYear: number;
  /** The chain a threat has grown into: the asks, the answers and the return (sim/threatChains.ts; save v113). Absent or null: none. */
  chain?: import('./threatChains').Chain | null;
  /** The place started on the county grid, and the day the family pulled the meter (null: still on it, or never was; save v75). */
  startedOnGrid: boolean;
  gridLeft: number | null;
  /** Upgrade / rebuild lines written this year, to keep the chronicle from filling with them. */
  noteYear: number;
  noteCount: number;
  /** Set once the place is founded (save v113, optional; sim/founded.ts). */
  /** Set once the Established tier paid out (save v124, optional; sim/founded.ts). */
  established?: { day: number; year: number };
  /** Heirlooms the family keeps and the generations whose epilogue is written (save v125, optional; sim/legacyDepth.ts). */
  heirlooms?: import('./legacyDepth').Heirloom[];
  epilogues?: number[];
  founded?: { day: number; year: number; grade: string; score: number; headline: string; retired: boolean };
  /** Peace-year projects finished and dynasty tiers reached (save v111, optional; sim/peaceProjects.ts). */
  projects?: string[];
  tiers?: string[];
}

export const PART_LABEL: Record<string, string> = { years: 'People kept on the place', eras: 'Eras weathered', births: 'Children', milestones: 'Milestones', takenIn: 'People taken in', projects: 'Peace-year projects', place: 'Size of the place', selfFed: 'Years feeding itself', established: 'An established place', founded: 'A place founded', honors: 'Eras closed with honors', legacy: 'Heirlooms kept', works: 'Legacy works' };
/** Add to the dynasty score, filed under where it came from. */
export function award(L: Lineage, part: string, n: number): void {
  if (L.unscored) return;   // a rich start (sim/richStart.ts) is outside the dynasty score
  L.points += n;
  L.parts[part] = (L.parts[part] ?? 0) + n;
}

/** A day feeds itself at this share of the table's need (the Founded streak and the yearly score part). */
export const SELF_FED_RATIO = 0.9;
/** The year-long average passes at this share (a good farm's year hovers just under the day line: the bot's 12-field farm sat at 0.89 and the streak reset every winter). */
export const SELF_FED_YEAR_RATIO = 0.85;
/** A streak already running is held (neither counted nor reset) while the year-long average stays at or above this share: a short dip does not undo years. */
export const SELF_FED_HOLD_RATIO = 0.8;
/** Days of history (as a multiple of today's need) the year-long average needs before it is trusted over the day's own harvest. */
export const SELF_FED_WARMUP = 60;
/**
 * Does the place feed itself today? The day's own harvest is lumpy (grain comes in on a few days, nothing in winter), so a bare
 * day-by-day test reset the streak every winter and "feeds itself for a year" was never reached (long playtest 2026-12-01: 95 fed
 * days in 40 years for a bot with three generations on the place). Each day the lineage folds the harvest and the table's need into
 * a year-long decaying average (`fedGrown`, `fedNeed`, kept across eras and quiet years); a day passes when its own harvest covers
 * the table or that average does. The streak still breaks when a short year drops the average under the line. Updates the average.
 */
export function feedsItself(s: GameState): boolean {
  const f = s.food, L = s.lineage;
  L.fedGrown = (L.fedGrown ?? 0) * (1 - 1 / 365) + f.producedKcal;
  L.fedNeed = (L.fedNeed ?? 0) * (1 - 1 / 365) + f.needKcal;
  if (f.needKcal <= 0) return false;
  if (f.producedKcal >= f.needKcal * SELF_FED_RATIO) return true;
  return L.fedNeed >= f.needKcal * SELF_FED_WARMUP && L.fedGrown >= L.fedNeed * SELF_FED_YEAR_RATIO;
}

/** After `feedsItself` said no: a running streak survives a year-long average still above the hold line. */
export const holdsStreak = (s: GameState): boolean => s.lineage.selfFedDays > 0 && s.food.needKcal > 0 && (s.lineage.fedNeed ?? 0) >= s.food.needKcal * SELF_FED_WARMUP && (s.lineage.fedGrown ?? 0) >= (s.lineage.fedNeed ?? 0) * SELF_FED_HOLD_RATIO;

export const newLineage = (family: string): Lineage => ({ family, era: 1, eras: [], settling: false, chronicle: [], milestones: [], points: 0, lastBirth: {}, mourned: [], day: -1, hitEra: 0, parts: {}, built: [], selfFedDays: 0, wards: [], threat: null, threatYear: -1, startedOnGrid: false, gridLeft: null, noteYear: -1, noteCount: 0 });

const NOTABLE = /tower|bunker|wall|gate|greenhouse|barn|orchard|well|cistern|solar|workshop|forge|clinic|cellar/;
const cap = (x: string) => x[0].toUpperCase() + x.slice(1);

const hash = (s: string, seed: number) => { let h = seed * 2654435761 >>> 0; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 2246822519) >>> 0; return h; };

/** Fill in the founding family's kinship: birthdays, generations, the couple(s), whose kids are whose. */
export function foundLineage(people: Person[], seed: number): void {
  const adults = people.filter(p => !p.kid && !p.elder), elders = people.filter(p => p.elder);
  for (const p of people) {
    p.kin ??= true;
    p.bday ??= 1 + hash(p.id, seed) % 365;
    p.gen ??= p.elder ? 0 : p.kid ? 2 : 1;
  }
  if (adults.length === 2 && !adults[0].partner) { adults[0].partner = adults[1].id; adults[1].partner = adults[0].id; }
  if (elders.length === 2 && !elders[0].partner) { elders[0].partner = elders[1].id; elders[1].partner = elders[0].id; }
  for (const k of people.filter(p => p.kid)) k.parents ??= adults.map(a => a.id);
  for (const a of adults) if (elders.length) a.parents ??= [elders[0].id];
}

const alive = (s: GameState, p: Person) => s.personState.find(x => x.id === p.id)?.needs.died == null;
const kinOf = (a: Person, b: Person) => a.parents?.includes(b.id) || b.parents?.includes(a.id) || !!a.parents?.some(x => b.parents?.includes(x));

export function chronicle(s: GameState, kind: ChronicleKind, text: string, photo?: string): void {
  const L = s.lineage;
  L.chronicle.push({ t: s.clock.t, year: calendarOf(s.clock).year, kind, text, ...(photo ? { photo } : {}) });
  if (L.chronicle.length > 400) L.chronicle.splice(0, L.chronicle.length - 400);
}

/** Upgrades and rebuilds the chronicle will write up in a year; the rest still happen, they just are not recorded. */
export const UPKEEP_NOTES_PER_YEAR = 3;
/** One line for an upgrade or a rebuild, capped per year so a busy builder does not fill the chronicle. */
export function chronicleUpkeep(s: GameState, text: string): boolean {
  const L = s.lineage, year = calendarOf(s.clock).year;
  if (L.noteYear !== year) { L.noteYear = year; L.noteCount = 0; }
  if (L.noteCount >= UPKEEP_NOTES_PER_YEAR) return false;
  L.noteCount++;
  chronicle(s, 'home', text);
  return true;
}

/** The family pulled the meter (or took the line again). Only a grid the place started on counts toward "first winter off-grid". */
export function gridChanged(s: GameState, on: boolean): void {
  const L = s.lineage;
  L.gridLeft = on || !L.startedOnGrid ? null : dayIndex(s.clock.t);
}
/** Whole deep winters (the turn of the year) lived through since leaving the grid: the first one counts. */
export function winterOffGrid(s: GameState): boolean {
  const L = s.lineage;
  if (!L.startedOnGrid || L.gridLeft == null || s.utilities.grid) return false;
  const day = dayIndex(s.clock.t), doy = calendarOf(s.clock).doy;
  const sinceThaw = (doy - 21 + 365) % 365;       // days since the 21st of January
  const thawDay = day - sinceThaw;                // the end of the latest deep winter
  return L.gridLeft <= thawDay - 36;              // ...and the family was off the grid when it began (day 350)
}
/** Yearly risk of dying of old age. */
export function oldAgeRisk(age: number, doctor: boolean): number {
  return Math.min(0.6, 0.00003 * Math.exp(0.095 * age)) * (doctor ? 1 : 2);
}

const FIRST: Record<'f' | 'm', string[]> = {
  f: ['Ada', 'Clara', 'Edie', 'Faye', 'Hazel', 'Iris', 'Josie', 'Lena', 'Mae', 'Opal', 'Pearl', 'Rose', 'Sadie', 'Vera', 'Willa', 'Zoe'],
  m: ['Abe', 'Cal', 'Dean', 'Emmett', 'Gus', 'Hollis', 'Jesse', 'Levi', 'Milo', 'Ned', 'Otis', 'Rhett', 'Silas', 'Theo', 'Virgil', 'Will'],
};
const LAST = ['Abbott', 'Boone', 'Crane', 'Doyle', 'Everett', 'Foley', 'Grant', 'Holt', 'Ives', 'Kemp', 'Lowry', 'Marsh', 'Pruitt', 'Rowe', 'Shaw', 'Vance'];

function newPerson(s: GameState, p: Omit<Person, 'id' | 'shirt' | 'skills'> & { id?: string; skills?: Person['skills'] }, r: () => number): Person {
  const skills = p.skills ?? Object.fromEntries(SKILL_IDS.map(k => [k, 0])) as Record<SkillId, number>;
  const out: Person = { id: `b${s.nextId++}`, shirt: [0x8a3b2e, 0x3b5b8c, 0x5a6e3a, 0x7a5a2a, 0x6a3a6a, 0x2f6f6f, 0xa86a2a, 0x4a4a52][Math.floor(r() * 8)], ...p, skills };
  s.people.push(out);
  s.personState.push({ id: out.id, task: 'idle', target: null, needs: freshNeeds() });
  // a weekender's baby goes back and forth with its parents (sim/weekender.ts)
  if (s.weekend?.mode === 'split' && out.parents?.some(id => s.weekend!.travelers.includes(id))) s.weekend.travelers.push(out.id);
  return out;
}
const pickName = (s: GameState, body: 'f' | 'm', r: () => number) => {
  const used = new Set(s.people.map(p => p.first));
  const free = FIRST[body].filter(n => !used.has(n));
  const list = free.length ? free : FIRST[body];
  return list[Math.floor(r() * list.length)];
};

/** What came of a choice, on a card of its own when nothing else is at the gate (the chronicle has it either way). */
function tell(s: GameState, o: Outcome): void { const g = s.gate; if (!g.pending && !g.incoming && !g.card && !g.aftermath) g.card = o; }
/** Who it is, from town: made when the family is asked about a courtship, on its own dice (the same spread as the wedding's own). */
export function makeSuitor(s: GameState, p: Person, since: number): Suitor {
  const r = mulberry32(s.seed * 6007 + since * 41 + (Number(p.id.replace(/\D/g, '')) || 0) * 13 + 1);
  const body: 'f' | 'm' = r() < 0.88 ? (p.body === 'f' ? 'm' : 'f') : p.body, lead = Math.floor(r() * SKILL_IDS.length);
  return {
    id: `c${since}n${p.id.replace(/\D/g, '') || '0'}`, first: pickName(s, body, r), last: LAST[Math.floor(r() * LAST.length)], body, age: Math.max(20, p.age + Math.floor(r() * 7) - 3),
    skills: Object.fromEntries(SKILL_IDS.map((k, i) => [k, i === lead ? 4 + Math.floor(r() * 4) : Math.floor(r() * 3)])) as Record<SkillId, number>,
  };
}

const MILESTONES: Array<{ id: string; name: string; points: number; test: (s: GameState, years: number) => boolean }> = [
  { id: 'first_winter', name: 'First winter on the place', points: 10, test: (_, y) => y >= 1 },
  { id: 'off_grid_winter', name: 'First winter off-grid', points: 25, test: s => winterOffGrid(s) },
  { id: 'a_home', name: 'A home of your own making', points: 10, test: s => s.structures.some(x => isFinished(x) && isHome(x.kind) && !x.pre) },
  { id: 'first_era', name: 'Came through the first era', points: 25, test: s => s.lineage.eras.length >= 1 },
  { id: 'three_eras', name: 'Three eras weathered', points: 75, test: s => s.lineage.eras.length >= 3 },
  { id: 'born_here', name: 'The first child born on the place', points: 20, test: s => s.people.some(p => p.bornHere) },
  { id: 'heir', name: 'A child of the place comes of age', points: 40, test: s => s.people.some(p => p.bornHere && !p.kid) },
  { id: 'three_gen', name: 'Three generations under one roof', points: 40, test: s => new Set(s.people.filter(p => p.kin && alive(s, p)).map(p => p.gen ?? 1)).size >= 3 },
  { id: 'dozen', name: 'A dozen at the table', points: 30, test: s => s.people.filter(p => alive(s, p)).length >= 12 },
  { id: 'decade', name: 'Ten years on the place', points: 30, test: (_, y) => y >= 10 },
  { id: 'quarter', name: 'Twenty-five years on the place', points: 60, test: (_, y) => y >= 25 },
  { id: 'half', name: 'Fifty years on the place', points: 120, test: (_, y) => y >= 50 },
  { id: 'century', name: 'A hundred years on the place', points: 250, test: (_, y) => y >= 100 },
  { id: 'self_fed_year', name: 'A full year feeding yourselves', points: 30, test: s => s.lineage.selfFedDays >= 365 },
  { id: 'self_fed_decade', name: 'Ten years self-fed', points: 100, test: s => s.lineage.selfFedDays >= 3650 },
  { id: 'long_dark', name: 'Five years in a world that never came back', points: 60, test: s => s.lineage.eras.some(e => e.fate === 'never') && s.disaster.tracks.stores < 0.3 && s.disaster.tracks.grid < 0.3 && s.lineage.eras.filter(e => e.fate === 'never').some(e => dayIndex(s.clock.t) - e.hitDay >= 5 * 365) },
];
export const MILESTONE_NAME: Record<string, string> = Object.fromEntries(MILESTONES.map(m => [m.id, m.name]));
export const MILESTONE_COUNT = MILESTONES.length;
/** Points each milestone is worth (the celebration card reads these). */
export const MILESTONE_POINTS: Record<string, number> = Object.fromEntries(MILESTONES.map(m => [m.id, m.points]));

/** Once a day: birthdays, old age, partners, births, the chronicle and the score. Returns lines for the log. */
export function lineageDay(s: GameState): string[] {
  const L = s.lineage, day = dayIndex(s.clock.t);
  if (day === L.day) return [];
  L.day = day;
  const out: string[] = [];
  const say = (kind: ChronicleKind, text: string) => { chronicle(s, kind, text); out.push(text); };
  const r = mulberry32(s.seed * 4253 + day * 29 + 3);
  const d = s.disaster, { doy, year } = calendarOf(s.clock);
  const town = d.tracks.stores >= 0.5 && d.tracks.banks >= 0.5;
  const doctor = d.tracks.medical >= 0.5;
  const living = s.people.filter(p => alive(s, p));
  // deaths (any cause) go in the chronicle
  for (const p of s.people) if (!alive(s, p) && !L.mourned.includes(p.id)) {
    L.mourned.push(p.id);
    passOn(s, p);
    const taken = s.personState.find(ps => ps.id === p.id)?.needs.taken;
    if (p.kin) chronicle(s, 'death', taken ? `${fullName(p)} was taken by raiders, aged ${p.age}.` : `${fullName(p)} died, aged ${p.age}.`);
  }
  // birthdays
  for (const p of living) {
    if ((p.bday ?? 1) !== doy) continue;
    p.age++;
    if (p.kid) {
      // learning from the household: its best skill, and a bit of everything with a teacher about
      const adults = living.filter(a => !a.kid);
      const teacher = Math.max(0, ...adults.map(a => a.skills.teacher));
      if (p.age >= 6 && adults.length) {
        const best = SKILL_IDS.reduce((a, b) => (Math.max(...adults.map(x => x.skills[b])) > Math.max(...adults.map(x => x.skills[a])) ? b : a));
        // (a child set on a trade at 14 takes the year's step in it, sim/calling.ts; the rest in the household's best)
        const set = callingSkill(p);
        if (r() < 0.6) { if (set && set !== 'shooting' && isExtra(set)) (learningOf(s).extra[p.id] ??= {})[set] = Math.min(10, levelFor(s, p, set) + 1); else { const k = set && set !== 'shooting' && !isExtra(set) ? set : best; p.skills[k] = Math.min(10, p.skills[k] + 1); } }
        for (const k of SKILL_IDS) if (r() < 0.05 + teacher * 0.02) p.skills[k] = Math.min(10, p.skills[k] + 1);
      }
      if (p.age >= 18) {
        p.kid = false;
        if (town) { p.job = dayJob(p, s.seed + year); const ps = s.personState.find(x => x.id === p.id); if (ps) ps.employed = true; }
        if (p.kin) say('coming', `${p.first} turned 18${p.bornHere ? ', the first of the place\'s own children to come of age' : ''}${p.job ? ` and found work as ${/^[aeiou]/i.test(p.job.title) ? 'an' : 'a'} ${p.job.title.toLowerCase()}` : ''}.`);
      }
    } else if (!p.elder && p.age >= 67) {
      p.elder = true;
      const ps = s.personState.find(x => x.id === p.id)!;
      ps.employed = false;
      if (p.job && p.kin) say('retire', `${p.first} retired from ${p.job.title.toLowerCase()}.`);
      delete p.job;
    }
  }
  // everyone else's birthdays: one line a year (birthdays.ts)
  if (doy === DIGEST_DOY) { const line = birthdayDigest(living); if (line) say('home', line); }
  // old age
  for (const p of living) {
    if (p.age < 45 || r() >= oldAgeRisk(p.age, doctor) / 365) continue;
    const ps = s.personState.find(x => x.id === p.id)!;
    ps.needs.died = Math.floor(s.clock.t);
    ps.needs.cause = 'old age';
    L.mourned.push(p.id);
    passOn(s, p);
    const line = `${fullName(p)} died ${p.age >= 75 ? 'in their sleep' : 'suddenly'}, aged ${p.age}.`;
    log(s, line);
    if (p.kin) chronicle(s, 'death', line);
    const mate = s.people.find(x => x.id === p.partner);
    if (mate) delete mate.partner;
  }
  // the last adult gone and only children left: a neighbor household takes them in; the place is held for them until the eldest is 18
  fosterOut(s, say, day);
  if (wardsDay(s, doy, day, town, r, say)) for (const p of s.people) if (p.job) { const ps = s.personState.find(x => x.id === p.id); if (ps) ps.employed = true; }
  // partners: meet someone (from town, or a neighbor; after, a survivor), or pair with someone here who isn't kin
  const lawful = d.tracks.law >= 0.5;
  const wait = L.planning === 'wait';
  const eligible = (x: Person) => alive(s, x) && !x.kid && !x.elder && !x.partner;
  // courtships run their weeks; then the pair is a couple (someone from town arrives and stays)
  L.courting ??= [];
  for (const c of [...L.courting]) {
    const p = s.people.find(x => x.id === c.a), here = c.b ? s.people.find(x => x.id === c.b) : undefined;
    if (!p || !eligible(p) || (c.b && (!here || !eligible(here)))) { L.courting.splice(L.courting.indexOf(c), 1); continue; }
    if (day < c.until) continue;
    L.courting.splice(L.courting.indexOf(c), 1);
    // a courtship the family had a say in can end another way (sim/courtship.ts); one left alone is a wedding, as ever
    const end = courtshipEnd(s, p, c);
    if (end === 'part') { const o = partedAfter(s, p, here ?? c.with!); say('partner', `${o.title}.`); tell(s, o); continue; }
    if (end === 'leave') { const o = leaveForTown(s, p, c.with!); say('partner', o.text); tell(s, o); continue; }
    const body: 'f' | 'm' = r() < 0.88 ? (p.body === 'f' ? 'm' : 'f') : p.body;
    const mate = here ?? newPerson(s, {
      first: pickName(s, body, r), last: LAST[Math.floor(r() * LAST.length)], age: Math.max(20, p.age + Math.floor(r() * 7) - 3), kid: false, body, kin: true,
      bday: 1 + Math.floor(r() * 365), gen: p.gen ?? 1,
      skills: Object.fromEntries(SKILL_IDS.map((k, i) => [k, i === Math.floor(r() * SKILL_IDS.length) ? 4 + Math.floor(r() * 4) : Math.floor(r() * 3)])) as Record<SkillId, number>,
      ...(c.with ? { ...c.with, skills: { ...c.with.skills } } : {}),
    }, r);
    mate.kin = true; mate.gen ??= p.gen;
    p.partner = mate.id; mate.partner = p.id;
    if (s.weekend?.mode === 'split' && s.weekend.travelers.includes(p.id)) s.weekend.travelers.push(mate.id);
    if (!here && town) { mate.job = dayJob(mate, s.seed + day); const ms = s.personState.find(x => x.id === mate.id); if (ms) ms.employed = true; }
    say('partner', here ? `${p.first} and ${mate.first} are together now.` : `${p.first} married ${fullName(mate)}, ${lawful ? 'from town' : 'who came up the road one spring and stayed'}.`);
    { const o = weddingAfter(s, p, mate, c); if (o) tell(s, o); }
  }
  // a start: an unpartnered adult of the household (18-45) begins seeing someone, with a line, never forced (planning 'wait' holds it)
  if (!wait) for (const p of s.people.filter(x => eligible(x) && x.kin && x.age >= PARTNER_AGE.min && x.age <= PARTNER_AGE.max)) {
    if (L.courting.some(c => c.a === p.id || c.b === p.id) || courtHeld(s, p.id)) continue;
    const here = s.people.find(x => x !== p && eligible(x) && !L.courting!.some(c => c.a === x.id || c.b === x.id) && !courtHeld(s, x.id) && Math.abs(x.age - p.age) <= 10 && x.age >= 18 && !kinOf(p, x) && x.kin);
    if (r() >= partnerOdds(lawful, !!here) / 365) continue;
    const weeks = COURT_DAYS[0] + Math.floor(r() * (COURT_DAYS[1] - COURT_DAYS[0]));
    L.courting.push({ a: p.id, ...(here ? { b: here.id } : {}), since: day, until: day + weeks });
    say('partner', here ? `${p.first} and ${here.first} have been spending their evenings together.` : `${p.first} has been walking out with someone ${lawful ? 'from town' : 'who keeps coming up the road'}.`);
  }
  // deliveries: a pregnancy comes due (sim/medical.ts: who is there and what they have decides the risk)
  for (const { mother, father } of duePregnancies(s)) {
    const risk = birthRisk(s, mother), mate = father ?? s.people.find(x => x.id === mother.partner) ?? mother;
    const body: 'f' | 'm' = r() < 0.5 ? 'f' : 'm';
    if (r() < risk.baby) { say('birth', `${mother.first}'s baby didn't live (${risk.how}).`); afterBirth(s, mother, r); continue; }
    const kid = newPerson(s, { first: pickName(s, body, r), last: L.family, age: 0, kid: true, body, kin: true, bornHere: true, bday: doy, gen: Math.max(mother.gen ?? 1, mate.gen ?? 1) + 1, parents: [mother.id, mate.id] }, r);
    award(L, 'births', 25);
    say('birth', `${kid.first} ${kid.last} was born to ${mother.first} and ${mate.first}, ${risk.how}.`);
    if (r() < risk.mother) { const ps = s.personState.find(x => x.id === mother.id)!; ps.needs.died = Math.floor(s.clock.t); ps.needs.cause = 'childbirth'; L.mourned.push(mother.id); passOn(s, mother); say('death', `${fullName(mother)} died in childbirth, aged ${mother.age}.`); }
    else afterBirth(s, mother, r);
  }
  // births (and, for couples who can't, adoption or a child with no one left)
  const doneP = new Set<string>();
  for (const p of s.people.filter(x => alive(s, x) && x.partner && !x.kid)) {
    const mate = s.people.find(x => x.id === p.partner);
    if (!mate || !alive(s, mate) || doneP.has(p.id)) continue;
    doneP.add(p.id); doneP.add(mate.id);
    const last = Math.max(L.lastBirth[p.id] ?? -1e9, L.lastBirth[mate.id] ?? -1e9);
    if (day - last < BIRTH_GAP) continue;
    const mother = p.body === 'f' && p.body !== mate.body ? p : mate.body === 'f' && mate.body !== p.body ? mate : null;
    const kidsNow = s.people.filter(k => k.kid && alive(s, k) && k.parents?.includes(p.id)).length;
    if (mother) {
      if (wait || mother.age < BIRTH_AGE.min || mother.age > BIRTH_AGE.max || r() >= birthOdds(town, kidsNow) / 365) continue;
      L.lastBirth[p.id] = L.lastBirth[mate.id] = day;
      r();   // (the draw the sex of the baby used to take, kept so a seeded game's other rolls do not move)
      startPregnancy(s, mother, mother === p ? mate : p);
      say('birth', `${mother.first} is expecting. The baby is due in about nine months.`);
    } else if (!wait && p.age <= 50 && kidsNow < 3 && r() < 0.04 / 365) {
      L.lastBirth[p.id] = L.lastBirth[mate.id] = day;
      const body: 'f' | 'm' = r() < 0.5 ? 'f' : 'm';
      const kid = newPerson(s, { first: pickName(s, body, r), last: L.family, age: town ? Math.floor(r() * 4) : 3 + Math.floor(r() * 9), kid: true, body, kin: true, bday: 1 + Math.floor(r() * 365), gen: Math.max(p.gen ?? 1, mate.gen ?? 1) + 1, parents: [p.id, mate.id] }, r);
      award(L, 'births', 25);
      say('birth', town ? `${p.first} and ${mate.first} adopted ${kid.first}.` : `${p.first} and ${mate.first} took in ${kid.first}, ${kid.age}, who had no one left.`);
    }
  }
  // the yearly small threats of a world that has not come back (sim/threats.ts)
  out.push(...threatsDay(s, say));
  // feeding yourselves (a streak, kept across eras)
  L.selfFedDays = feedsItself(s) ? L.selfFedDays + 1 : holdsStreak(s) ? L.selfFedDays : 0;
  // what was built goes in the chronicle: the first of each notable kind
  for (const x of s.structures) if (!x.pre && isFinished(x) && !L.built.includes(x.kind) && (isHome(x.kind) || NOTABLE.test(x.kind))) {
    L.built.push(x.kind);
    chronicle(s, 'home', `${cap(sentenceName(x.kind))} finished.`);
  }
  // each year on the place, the dynasty is also scored on what it has become: strangers taken in, the size of the place, a place that feeds itself
  if (day > 0 && day % 365 === 0) {
    const takenIn = living.filter(p => !p.kin).length, place = s.structures.filter(x => !x.pre && isFinished(x)).length;
    award(L, 'takenIn', 2 * takenIn);
    award(L, 'place', Math.floor(place / 5));
    if (L.selfFedDays >= 365) award(L, 'selfFed', 10);
  }
  // the score: a person-year a year for everyone here
  award(L, 'years', (s.people.filter(p => alive(s, p)).length + L.wards.length) / 365);
  // milestones
  const years = Math.floor(day / 365);
  for (const m of MILESTONES) if (!L.unscored && !L.milestones.includes(m.id) && m.test(s, years)) {
    L.milestones.push(m.id);
    award(L, 'milestones', m.points);
    say('milestone', `${m.name}.`);
  }
  return out;
}

/**
 * Heirs inherit everything (user, task #34): the compound, stores, tools and animals simply stay (the household is one
 * stockpile), and a person's skills pass whole to their children: each living child's level in every skill rises to at
 * least the parent's. With two parents gone a child holds the better of the two, so a trade is never lost between
 * generations while a child is alive to carry it. Returns the names of the heirs who gained.
 */
export function inheritSkills(s: GameState, dead: Person): string[] {
  const heirs = s.people.filter(k => k.id !== dead.id && alive(s, k) && k.parents?.includes(dead.id));
  if (!heirs.length) return [];
  const L = learningOf(s), gained: string[] = [];
  for (const h of heirs) {
    let up = false;
    for (const k of PRACTICED) {
      if (k === 'shooting') continue;
      const from = levelFor(s, dead, k), now = levelFor(s, h, k);
      if (from <= now) continue;
      if (isExtra(k)) (L.extra[h.id] ??= {})[k] = from; else h.skills[k] = from;
      ((L.peak[h.id] ??= {})[k]) = Math.max(L.peak[h.id]?.[k] ?? 0, Math.floor(from));
      up = true;
    }
    if (up) gained.push(h.first);
  }
  return gained;
}

/** Death: the heirs take up the trade (and say so in the chronicle for the family's own). */
function passOn(s: GameState, dead: Person): void {
  const heirs = inheritSkills(s, dead);
  if (heirs.length && dead.kin) chronicle(s, 'death', `${dead.first}'s trades pass to ${heirs.join(' and ')}.`);
}


export interface GenRow { gen: number; people: Array<{ id: string; name: string; age: number; alive: boolean; role: string; parents: string[] }> }
/** The family by generation, eldest first: who is here, who has gone, whose child they are. The heirs are the grown, living children of the place. */
export function generations(s: GameState): GenRow[] {
  const byId = new Map(s.people.map(p => [p.id, p]));
  const rows = new Map<number, GenRow>();
  for (const p of s.people) {
    if (!p.kin) continue;
    const g = p.gen ?? 1, row = rows.get(g) ?? { gen: g, people: [] };
    rows.set(g, row);
    const n = s.personState.find(x => x.id === p.id)?.needs, off = !!n?.left, a = alive(s, p) || off;   // (moved to town, or away for a season: living, and not here)
    row.people.push({ id: p.id, name: p.first, age: p.age, alive: a, parents: (p.parents ?? []).map(id => byId.get(id)?.first).filter((x): x is string => !!x), role: !a ? 'gone' : off ? 'away' : p.kid ? 'child' : p.elder ? 'elder' : p.bornHere ? 'heir' : 'adult' });
  }
  return [...rows.values()].sort((a, b) => a.gen - b.gen);
}
