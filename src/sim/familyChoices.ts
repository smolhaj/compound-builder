/**
 * Two choices for the quiet years (owner-approved 2026-12-29; docs/depth/family_choices.md). They build on what the family already
 * does by itself: courting (sim/lineage.ts), traits and bonds, apprenticeships (sim/schooling.ts), the favor ledger with the neighbors.
 *
 *  A say in courtship   when a grown son or daughter of the house has begun to see someone, the family is asked once: have them to
 *                       supper, give it time, warn them off, or leave it to them (which is how it goes without the card). The numbers
 *                       are in sim/courtship.ts.
 *  An apprentice year   a child of 14 asks what to learn and from whom: a grown hand of the place (up to two offers), a neighbor (a
 *                       favor), a season away (board money), or let it come as it comes. A season away is in peace only, and the day
 *                       peace ends (or nobody grown is left at home) they are brought home; lessons at a neighbor's stop then too.
 *
 * The cards are gate cards of the seasonal kind; `quietCardDue` (sim/quietCards.ts) decides the day. `familyDay` runs the lessons.
 * Seeded and deterministic, on dice of its own: a game in which no card is answered rolls exactly as before.
 */
import { CALLING, callingOn, type Calling, type CallingHow } from './calling';
import { COURT, leaveOdds, matchOf, matchWords, mayLeave, mood, parentsHome, partOdds, supperOdds, tenths, warnOdds, type Courting, type Suitor } from './courtship';
import { bondsMend } from './bonds';
import type { Encounter, Outcome, Stance } from './encounters';
import type { Person } from './family';
import { kinOf } from './kin';
import { chronicle, makeSuitor } from './lineage';
import { recordFavor } from './neighborLedger';
import { moveOut } from './newcomers';
import { canFoster } from './orphans';
import { noteQuietCard, quietCardDue } from './quietCards';
import { hoursFor, learnRate, learningOf, levelFor, practice, PRACTICED, progressOf, schoolingRate, SKILL_NAME, teach, topSkills, type Practiced } from './skills';
import { takeApprentice, tradeOf } from './schooling';
import { calendarOf, dayIndex, type GameState } from './state';
import { traitsFor, type TraitId } from './temperament';
import { isAbsent } from './weekender';
import { familyLabel, pluralize, materialCount } from './words';
import { coverOf } from './autopilot';
import { MATERIALS } from './materials';

/** The switch the before/after harness flips (FAMILY_OFF=1 in a Node run: no family card is ever made). */
export const FAMILY_SWITCH = { on: !((globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.FAMILY_OFF === '1') };

const alive = (s: GameState, id: string) => { const n = s.personState.find(x => x.id === id)?.needs; return !!n && n.died == null && !n.taken && !n.left; };
const person = (s: GameState, id: string) => s.people.find(p => p.id === id);
const hash = (t: string) => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
const out = (title: string, text: string, tone: Outcome['tone'], lines: string[] = []): Outcome => ({ title, text, tone, lines });
const names = (ps: ReadonlyArray<{ first: string }>) => (ps.length <= 1 ? ps[0]?.first ?? '' : `${ps.slice(0, -1).map(p => p.first).join(', ')} and ${ps[ps.length - 1].first}`);
/** The two traits as a sentence takes them: "cheerful and a night owl". */
const TRAIT_WORD: Record<TraitId, string> = { cheerful: 'cheerful', worrier: 'a worrier', night_owl: 'a night owl', early_bird: 'an early bird', steady_hands: 'steady under pressure', tender: 'tender-hearted' };
const traitWords = (p: Pick<Person, 'id' | 'first'>) => traitsFor(p).map(t => TRAIT_WORD[t.id]).join(' and ');
const card = (day: number, id: 'courtship' | 'apprentice', title: string, dossier: string[], kicker: string, who: string, opts: Array<[string, string]>, picks?: CallingPick[]): Encounter => ({
  id: `fc${id[0]}${who}d${day}`, kind: 'seasonal', day, title, dossier, size: 1, armed: false, strength: 0,
  stances: [...(['opt_a', 'opt_b', 'opt_c', 'opt_d'] as const).slice(0, opts.length - 1), 'turn_away'],
  seasonal: { id, kicker, who, opts, ...(picks ? { picks } : {}) },
} as Encounter);

// ── a say in courtship ──────────────────────────────────────────────────

/** Days a courtship must have run before the family is asked, and the least it must still have to run. */
export const ASK = { AFTER: 3, LEFT: 8 } as const;
/** The grown child of the house in a courtship: 18 or older like the one they are seeing, with a parent at home. */
function childIn(s: GameState, c: Courting): { p: Person; other?: Person } | null {
  const a = person(s, c.a), b = c.b ? person(s, c.b) : undefined;
  if (!a || !alive(s, a.id) || a.age < 18 || a.kid || (c.b && (!b || !alive(s, b.id) || b.age < 18 || b.kid))) return null;
  if (parentsHome(s, a).length) return { p: a, other: b };
  return b && parentsHome(s, b).length ? { p: b, other: a } : null;
}
export function courtshipToAsk(s: GameState, day: number): Courting | null {
  return (s.lineage.courting ?? []).find(c => !c.said && day - c.since >= ASK.AFTER && c.until - day >= ASK.LEFT && !!childIn(s, c)) ?? null;
}
const bestOf = (p: Pick<Person, 'skills'>): [Practiced, number] => { const k = (Object.keys(p.skills) as Array<keyof Person['skills']>).reduce((a, b) => (p.skills[b] > p.skills[a] ? b : a)); return [k, Math.floor(p.skills[k])]; };
const barterNow = (s: GameState) => s.disaster.tracks.stores < 0.5 || s.disaster.tracks.banks < 0.5;
const weeks = (d: number) => `about ${pluralize(Math.max(1, Math.round(d / 7)), 'week')}`;
const longer = (c: Courting, day: number) => Math.max(COURT.LONGER_MIN, Math.round((c.until - day) * COURT.LONGER));

export function courtshipCard(s: GameState, c: Courting, day: number): Encounter {
  const { p, other } = childIn(s, c)!;
  if (!c.b) c.with ??= makeSuitor(s, p, c.since);
  const m: Suitor | Person = other ?? c.with!, [k, lv] = bestOf(m), left = c.until - day, folks = parentsHome(s, p);
  const cost = barterNow(s) ? `${COURT.SUPPER_CANNED} canned` : `$${COURT.SUPPER_USD} in groceries`;
  const go = mayLeave(s, p, c);
  return card(day, 'courtship', `${p.first} is seeing someone`, [
    `${p.first}, ${p.age}, has been walking out with ${other ? `${m.first}, ${m.age}, of this household` : `${m.first} ${m.last}, ${m.age}, from town`} for ${weeks(day - c.since)}. ${p.first} would like to know what ${names(folks)} ${folks.length > 1 ? 'think' : 'thinks'}.`,
    `${m.first} is ${traitWords(m)}, and best at ${tradeWord(k)} (level ${lv}). ${p.first} is ${traitWords(p)}.`,
    `${matchWords(matchOf(s, p, m))} Left alone they would marry in ${weeks(left)}${other ? '' : ', with one more at the table'}.`,
  ], 'A family matter', p.id, [
    ['Have them to supper', `Costs ${cost}. ${cap(tenths(supperOdds(s, p, m)))} that it goes well: they marry in ${weeks(left * COURT.SOONER)}, bring ${materialCount('hardware', COURT.CHEST.hardware, MATERIALS.hardware.name)} and ${materialCount('canned', COURT.CHEST.canned, MATERIALS.canned.name)}, and start out on good terms with the family. If not, nothing is lost but the evening.`],
    ['Give it time', `Costs nothing but the wait: ${weeks(longer(c, day))} instead of ${weeks(left)}. ${cap(tenths(partOdds(s, p, m)))} that they part. If they last, they are sure of each other (spirits up) and bring ${barterNow(s) ? `${materialCount('canned', COURT.SAVED_CANNED, MATERIALS.canned.name)}` : `$${COURT.SAVED_USD}`} put by.`],
    ['Warn them off', `Costs ${p.first}'s good opinion of you. ${cap(tenths(warnOdds(s, p, m)))} that it ends there, and ${p.first} is low for weeks and sees nobody for a year. If not, they marry on the same day at odds with the family${go ? `, and may move to town instead (${tenths(leaveOdds(s, p, m))})` : ''}.`],
    ['Leave it to them', 'Costs nothing. They go on as they are, and marry when they are ready.'],
  ]);
}
const cap = (t: string) => t[0].toUpperCase() + t.slice(1);

/** One line for the person's page while a courtship runs (null: none). */
export function courtLine(s: GameState, p: Person): string | null {
  const c = (s.lineage.courting ?? []).find(x => x.a === p.id || x.b === p.id);
  if (!c) return null;
  const m = c.b ? person(s, c.b === p.id ? c.a : c.b) : c.with, left = weeks(Math.max(1, c.until - dayIndex(s.clock.t)));
  const how = c.said === 'supper' ? (c.well ? 'The family had them to supper, and it went well.' : 'The supper was awkward.') : c.said === 'time' ? 'The family asked them to give it time.' : c.said === 'warn' ? 'The family is against it.' : '';
  return `Seeing ${m ? (c.b ? m.first : `${m.first} ${m.last}`) : 'someone from town'}: ${left} more.${how ? ` ${how}` : ''}`;
}

/** The family's answer (0 supper, 1 time, 2 warn, 3 leave it). */
export function answerCourtship(s: GameState, pid: string, i: number): Outcome {
  const L = s.lineage, day = dayIndex(s.clock.t), c = (L.courting ?? []).find(x => (x.a === pid || x.b === pid) && !x.said), p = person(s, pid);
  const m = c && (c.b ? person(s, c.b === pid ? c.a : c.b) : c.with);
  if (!c || !p || !m) return out('Nothing to decide', 'It has settled itself.', 'mixed');
  const folks = parentsHome(s, p), u = ((hash(`${s.seed}:${pid}:${c.since}:say`) % 1000) + 0.5) / 1000;
  if (i === 0) {
    const barter = barterNow(s);
    if (barter ? s.stock.canned < COURT.SUPPER_CANNED : s.money < COURT.SUPPER_USD) { c.said = 'let'; return out('Nothing to set on the table', 'There is not enough for a guest. They understand, and go on as they were.', 'mixed'); }
    if (barter) s.stock.canned -= COURT.SUPPER_CANNED; else s.money -= COURT.SUPPER_USD;
    c.said = 'supper'; c.well = u < supperOdds(s, p, m);
    const gave = `Gave: ${barter ? `${COURT.SUPPER_CANNED} canned` : `$${COURT.SUPPER_USD} in groceries`}.`;
    if (!c.well) { mood(s, -1, 'an awkward supper', [pid]); return out('An awkward supper', `${m.first} said the wrong thing about the garden and it never quite recovered. The dishes were done in silence. Nothing has changed: they go on as they were.`, 'mixed', [gave, `They would still marry in ${weeks(c.until - day)}.`]); }
    c.until = day + Math.max(ASK.LEFT, Math.round((c.until - day) * COURT.SOONER));
    for (const f of folks) if (c.b) bondsMend(s, f.id, m.id, 5, 10);
    return out('A good evening', `${m.first} brought a pie, asked good questions and stayed to dry the dishes. ${folks[0]?.first ?? 'Nobody'} walked them both to the gate.`, 'good', [gave, `They mean to marry in ${weeks(c.until - day)}.`]);
  }
  if (i === 1) {
    c.until = day + longer(c, day); c.said = 'time';
    return out('No hurry', `"If it is right it will keep," ${folks[0]?.first ?? 'someone'} says, and ${p.first} takes it better than expected.`, 'good', [`They will know their own minds in ${weeks(c.until - day)}.`]);
  }
  if (i === 2) {
    if (u < warnOdds(s, p, m)) {
      L.courting = L.courting!.filter(x => x !== c);
      (L.courtRest ??= {})[pid] = day + COURT.AFTER;
      mood(s, -7, `${p.first} was talked out of a match`, [pid]);
      return out('It ends there', `${p.first} listened to all of it, went out to the barn and came in after dark. ${m.first} has not been by since.`, 'bad', [`${p.first} will be low for some weeks and see nobody for a year.`]);
    }
    c.said = 'warn';
    mood(s, -4, `words over ${m.first}`, [pid, ...folks.map(f => f.id)]);
    return out('They will not be told', `${p.first} heard you out and said, quite calmly, that it was decided. The two of them went for a walk and were gone until supper.`, 'bad', [`They mean to marry in ${weeks(c.until - day)}, with or without a blessing.`]);
  }
  c.said = 'let';
  return out('Their own business', `${p.first} looks relieved, and goes to find a clean shirt.`, 'good', ['They go on as they are.']);
}

/** Married against the family's word and gone to town together: off the roll, alive, and with the relatives who may ask to come home (sim/kin.ts). */
export function leaveForTown(s: GameState, p: Person, m: Suitor): Outcome {
  const folks = parentsHome(s, p), of = folks[0]?.id ?? p.parents?.[0] ?? '';
  const k = kinOf(s), a = `${p.id}t`, b = `${m.id}t`;
  const { home: _h, parents, ...rest } = p;
  k.away.push(
    { ...rest, ...(parents ? { parents } : {}), id: a, partner: b, skills: { ...p.skills }, rel: { role: p.body === 'f' ? 'daughter' : 'son', of } },
    { ...m, id: b, kid: false, kin: true, gen: p.gen ?? 1, shirt: 0x5a6e3a, bday: 1 + hash(b) % 365, skills: { ...m.skills }, partner: a, rel: { role: m.body === 'f' ? 'daughter_in_law' : 'son_in_law', of } },
  );
  s.lineage.mourned.push(p.id);   // (not a death: the chronicle has its own line)
  moveOut(s, p.id, `married ${m.first} and moved to town`);
  mood(s, -6, `${p.first} moved to town`, folks.map(f => f.id));
  return out(`${p.first} has moved to town`, `${p.first} married ${m.first} ${m.last} at the courthouse and they have taken two rooms in town.`, 'bad', [`${p.first} is off the place, and well.`, 'They are listed with the relatives in town, and may ask to come home one day.']);
}

// ── an apprentice year ──────────────────────────────────────────────────

export interface CallingPick { how: Exclude<CallingHow, 'none'>; skill: Practiced; who: string }
/** Trades a child may set their heart on, and where a season away would teach each. */
export const AWAY_PLACE: Partial<Record<Practiced, string>> = {
  builder: 'a timber framer\'s crew', gardener: 'a market farm', medic: 'a county clinic', mechanic: 'a machine shop', hunter: 'a game warden\'s station', radio: 'the county dispatch office', husbandry: 'a dairy', electrical: 'a lineman\'s shop',
};
const WISHES = Object.keys(AWAY_PLACE) as Practiced[];
const NOT_TAUGHT: ReadonlySet<Practiced> = new Set<Practiced>(['shooting', 'teacher', 'leadership', 'negotiator']);
/** "carpentry", "medicine": the trade in a sentence. */
export const tradeWord = (k: Practiced): string => (k === 'electrical' ? 'electrical work' : k === 'hunter' ? 'hunting' : k === 'radio' ? 'radio work' : SKILL_NAME[k].toLowerCase());
/** What this child hopes to learn: fixed by the game's seed and who they are. */
export const wishOf = (s: Pick<GameState, 'seed'>, p: Pick<Person, 'id' | 'first'>): Practiced => WISHES[hash(`${s.seed}:${p.id}${p.first}:wish`) % WISHES.length];

const peaceful = (s: GameState): boolean => s.disaster.phase === 'peace' && !(s.disaster.kind && s.clock.t >= s.disaster.hitAt);
/** Safe roads and working towns: the only time a child is sent off for a season. */
export const seasonOpen = (s: GameState): boolean => { const t = s.disaster.tracks; return peaceful(s) && t.law >= 0.5 && t.stores >= 0.5 && t.banks >= 0.5; };
const house = (s: GameState, id: string) => { const n = s.neighbors.find(x => x.id === id); return n ? familyLabel(n.name) : 'the neighbors'; };

/** The level `hours` of lessons would bring them to from here, at today's pace (the same arithmetic as `practice`). */
export function levelAfter(s: GameState, p: Person, k: Practiced, hours: number, quality: number, top = 10): number {
  let lv = Math.floor(levelFor(s, p, k)), x = (learningOf(s).xp[p.id]?.[k] ?? 0) + hours * quality * learnRate(s, p, k) * schoolingRate(s, p, k);
  while (lv < top && x >= hoursFor(lv)) { x -= hoursFor(lv); lv++; }
  return lv;
}
const wishK = (s: GameState, p: Person, k: Practiced) => (wishOf(s, p) === k ? CALLING.WISH : 1);
/** The year ahead of a pick: lesson hours, what an hour is worth, and the level past which it teaches nothing. */
function lessons(s: GameState, p: Person, x: CallingPick): { hours: number; q: number; cap: number } {
  const w = wishK(s, p, x.skill);
  if (x.how === 'away') return { hours: CALLING.HOURS.away * CALLING.SEASON, q: CALLING.QUALITY.away * w, cap: CALLING.CAP.away };
  if (x.how === 'neighbor') return { hours: CALLING.HOURS.neighbor * CALLING.YEAR, q: CALLING.QUALITY.neighbor * w, cap: CALLING.CAP.neighbor };
  const m = person(s, x.who)!, tl = levelFor(s, m, x.skill);
  return { hours: CALLING.HOURS.home * CALLING.YEAR, q: (0.7 + 0.07 * tl + 0.04 * m.skills.teacher) * w, cap: Math.ceil(tl) };
}
export const expectedLevel = (s: GameState, p: Person, x: CallingPick): number => { const l = lessons(s, p, x); return levelAfter(s, p, x.skill, l.hours, l.q, Math.max(l.cap, Math.floor(levelFor(s, p, x.skill)))); };

/** Who could teach this child what: up to two offers from grown hands of the place, a neighbor on good terms, a season away. The hoped-for trade comes first wherever it can be had. */
export function picksFor(s: GameState, p: Person): CallingPick[] {
  const wish = wishOf(s, p), picks: CallingPick[] = [];
  const score = (k: Practiced, lv: number) => lv + (k === wish ? 20 : 0) - (picks.some(x => x.skill === k) ? 15 : 0);   // (a second offer of the same trade only when there is no other)
  const home: Array<{ who: string; skill: Practiced; lv: number }> = [];
  for (const m of s.people) if (!m.kid && m.id !== p.id && alive(s, m.id) && !isAbsent(s, m.id)) for (const k of PRACTICED) {
    if (NOT_TAUGHT.has(k)) continue;
    const lv = levelFor(s, m, k);
    if (lv >= CALLING.MASTER && lv - levelFor(s, p, k) >= CALLING.LEAD) home.push({ who: m.id, skill: k, lv });
  }
  home.sort((a, b) => score(b.skill, b.lv) - score(a.skill, a.lv) || (a.who < b.who ? -1 : 1));
  if (home[0]) picks.push({ how: 'home', skill: home[0].skill, who: home[0].who });
  const second = home.find(h => h.skill !== home[0].skill && h.who !== home[0].who) ?? home.find(h => h.skill !== home[0].skill);
  if (second) picks.push({ how: 'home', skill: second.skill, who: second.who });
  const n = s.neighbors.filter(x => canFoster(x) && x.disposition >= 0 && !!SKILL_NAME[x.skill] && !NOT_TAUGHT.has(x.skill) && levelFor(s, p, x.skill) < CALLING.CAP.neighbor)
    .sort((a, b) => score(b.skill, b.disposition / 10) - score(a.skill, a.disposition / 10) || (a.id < b.id ? -1 : 1))[0];
  if (n) picks.push({ how: 'neighbor', skill: n.skill, who: n.id });
  if (seasonOpen(s) && s.money >= CALLING.BOARD_USD && levelFor(s, p, wish) < CALLING.CAP.away) picks.push({ how: 'away', skill: wish, who: AWAY_PLACE[wish]! });
  return picks;
}

export function childToAsk(s: GameState): Person | null {
  return s.people.find(p => p.kid && p.age >= CALLING.AGE && p.age <= CALLING.LATEST && !p.calling && alive(s, p.id) && !isAbsent(s, p.id) && !tradeOf(s, p.id) && s.personState.find(x => x.id === p.id)!.needs.hurt.every(h => h.sev < 30) && s.people.some(a => !a.kid && alive(s, a.id))) ?? null;
}

const gain = (from: number, to: number) => (to > from ? `level ${from} to ${to}` : `no new level past ${from}, but most of the way`);
export function apprenticeCard(s: GameState, p: Person, day: number): Encounter | null {
  const picks = picksFor(s, p), wish = wishOf(s, p);
  if (!picks.length) return null;
  const opts = picks.map((x): [string, string] => {
    const from = Math.floor(levelFor(s, p, x.skill)), to = expectedLevel(s, p, x), hope = x.skill === wish ? `, the one ${p.first} hoped for` : '';
    if (x.how === 'home') { const m = person(s, x.who)!; return [`${cap(tradeWord(x.skill))}, from ${m.first}`, `Costs ${m.first} about ${Math.round(CALLING.HOURS.home * 7)} hours a week for a year (5% slower at other work). ${cap(tradeWord(x.skill))} ${gain(from, to)}${hope}.`]; }
    if (x.how === 'neighbor') return [`${cap(tradeWord(x.skill))}, at ${house(s, x.who)}`, `Two afternoons a week for a year. Costs $${CALLING.FAVOR} of favors with them. ${cap(tradeWord(x.skill))} ${gain(from, to)}${hope}. Lessons stop if trouble comes.`];
    return [`A season away: ${tradeWord(x.skill)}`, `Costs $${CALLING.BOARD_USD} for board at ${x.who}, and ${p.first} is gone ${CALLING.SEASON} days. ${cap(tradeWord(x.skill))} ${gain(from, to)}${hope}. If trouble comes, ${p.first} is driven home that day.`];
  });
  const best = topSkills(s, p, 3).find(x => x.skill !== 'shooting');
  return card(day, 'apprentice', `${p.first} wants to learn a trade`, [
    `${p.first} is ${p.age} and asked at supper what comes next, and who would teach it.`,
    `${p.first} hopes to learn ${tradeWord(wish)}, and what a person hopes for comes about a quarter faster.${best ? ` Best so far: ${tradeWord(best.skill)}, level ${Math.floor(best.level)}.` : ''}`,
    `The trade you pick is also the one ${p.first} keeps growing in until 18.`,
  ], 'A family matter', p.id, [...opts, ['Let it come as it comes', `Costs nothing. ${p.first} picks up a little of whatever the house does best, as before.`]], picks);
}

export function answerApprentice(s: GameState, pid: string, x: CallingPick | null): Outcome {
  const p = person(s, pid), day = dayIndex(s.clock.t);
  if (!p || !alive(s, pid)) return out('Nothing to decide', 'It has settled itself.', 'mixed');
  if (!x) { p.calling = { how: 'none', day }; return out('In good time', `${p.first} shrugs and goes out to see what needs doing.`, 'mixed', [`${p.first} learns what the house does best, as before.`]); }
  const from = Math.floor(levelFor(s, p, x.skill)), wish = wishOf(s, p) === x.skill, t = tradeWord(x.skill), to = expectedLevel(s, p, x);
  const set = (until: number) => { p.calling = { how: x.how, skill: x.skill, who: x.who, day, until, from, days: 0, ...(wish ? { wish: true } : {}) }; };
  if (wish) mood(s, 4, `${p.first} is learning ${t}`, [pid]);
  if (x.how === 'home') {
    const m = person(s, x.who);
    if (!m || !alive(s, m.id)) return out('Nobody to teach it', 'It will have to wait.', 'mixed');
    set(day + CALLING.YEAR);
    takeApprentice(s, pid, m.id, x.skill);   // (on Standard this is the household's own apprenticeship too: the Mentor duty teaches it, and it can go on to journeyman)
    chronicle(s, 'coming', `${p.first} began learning ${t} from ${m.first}.`);
    return out(`${m.first}'s apprentice`, `${m.first} hands ${p.first} the second-best tools and says to watch first.`, 'good', [`A year of ${t}: ${gain(from, to)}.`, `${m.first} works about 5% slower for the year.`]);
  }
  if (x.how === 'neighbor') {
    const n = s.neighbors.find(q => q.id === x.who);
    if (!n || n.status !== 'home') return out('They have gone', 'There is nobody there to teach it now.', 'mixed');
    set(day + CALLING.YEAR);
    recordFavor(s, n.id, -CALLING.FAVOR); n.disposition = Math.min(100, n.disposition + 3);
    chronicle(s, 'coming', `${p.first} began learning ${t} at ${house(s, n.id)}.`);
    return out('Two afternoons a week', `${cap(house(s, n.id))} say they would be glad of the company.`, 'good', [`Gave: $${CALLING.FAVOR} of favors.`, `A year of ${t}: ${gain(from, to)}.`]);
  }
  if (!seasonOpen(s) || s.money < CALLING.BOARD_USD) return out('Not this season', 'It cannot be paid for, or the roads are not what they were.', 'mixed');
  s.money -= CALLING.BOARD_USD;
  set(day + CALLING.SEASON);
  const n = s.personState.find(q => q.id === pid)!.needs;
  n.died = day; n.left = true; n.awayUntil = day + CALLING.SEASON;   // (off the roll the way a drafted man is, sim/orderEncounters.ts; nothing outside or at home can touch them)
  s.lineage.mourned.push(pid);
  for (const g of s.armory.guns) if (g.carrier === pid) g.carrier = null;
  mood(s, -2, `${p.first} is away`, p.parents ?? []);
  chronicle(s, 'coming', `${p.first} left for a season at ${x.who}, to learn ${t}.`);
  return out('A season away', `One bag, a packed lunch and a long wave from the gate. ${p.first} will be at ${x.who} for ${CALLING.SEASON} days.`, 'good', [`Gave: $${CALLING.BOARD_USD}.`, `${cap(t)}: ${gain(from, to)}.`, `If trouble comes, ${p.first} is driven home the same day.`]);
}

/** Home from a season away: on the day it ends, or the day peace does. */
function comeHome(s: GameState, p: Person, c: Calling & { skill: Practiced }, day: number, why: 'done' | 'trouble'): string {
  const n = s.personState.find(q => q.id === p.id)!.needs;
  n.died = null; delete n.left; delete n.awayUntil; delete n.cause;
  n.health = Math.max(n.health, 90); n.morale = Math.max(n.morale, 65); n.hunger = 0; if (n.dry) n.dry = 0;
  s.lineage.mourned = s.lineage.mourned.filter(id => id !== p.id);
  const days = Math.min(CALLING.SEASON, Math.max(0, day - c.day));
  teachUp(s, p, c, days * CALLING.HOURS.away, CALLING.QUALITY.away, CALLING.CAP.away);
  c.days = days;
  mood(s, 4, `${p.first} is home`, [p.id, ...(p.parents ?? [])]);
  return close(s, p, c, why === 'done' ? 'full' : 'short', why === 'done' ? `${p.first} is home from ${c.who}` : `${p.first} was driven home from ${c.who} the day the news turned`);
}
/** Hours of lessons that stop at the teacher's own level. */
function teachUp(s: GameState, p: Person, c: Calling & { skill: Practiced }, hours: number, q: number, top: number): void {
  for (let h = hours; h > 1e-9 && levelFor(s, p, c.skill) < top; h -= 5) practice(s, p.id, c.skill, Math.min(5, h), q * (c.wish ? CALLING.WISH : 1));
}
/** The end of it, in the chronicle and on a card when the desk is free. Returns the log line. */
function close(s: GameState, p: Person, c: Calling & { skill: Practiced }, done: 'full' | 'short', how: string): string {
  c.done = done; c.to = Math.floor(levelFor(s, p, c.skill));
  const line = `${how}: ${tradeWord(c.skill)}, level ${c.from ?? 0} to ${c.to}.`;
  chronicle(s, 'coming', line);
  if (peaceful(s) && !s.gate.pending && !s.gate.incoming && !s.gate.card && !s.gate.aftermath)
    s.gate.card = out(done === 'full' ? `${p.first} has learned a trade` : `${p.first}'s year is over early`, done === 'full' ? `${how}, ${c.how === 'away' ? 'brown from the sun' : 'a head taller'} and full of opinions about how it ought to be done.` : `${how}.`, done === 'full' ? 'good' : 'mixed', [`${SKILL_NAME[c.skill]}: level ${c.from ?? 0} to ${c.to}.`, `${p.first} goes on growing in it until 18.`]);
  return line;
}

/** Once a day: the lessons of every running year, birthdays away, and coming home. Returns log lines. */
export function familyDay(s: GameState): string[] {
  const day = dayIndex(s.clock.t), lines: string[] = [], calm = peaceful(s);
  for (const p of s.people) {
    const c = p.calling;
    if (!c?.skill || c.done || !c.who) continue;
    const run = c as Calling & { skill: Practiced; who: string; until: number };
    const n = s.personState.find(q => q.id === p.id)?.needs;
    if (!n) continue;
    if (c.how === 'away') {
      if (n.awayUntil === undefined) { c.done = 'short'; continue; }
      if (!seasonOpen(s) || !s.people.some(a => !a.kid && alive(s, a.id))) lines.push(`${comeHome(s, p, run, day, 'trouble')}`);
      else if (day >= run.until) lines.push(comeHome(s, p, run, day, 'done'));
      else if ((p.bday ?? 1) === calendarOf(s.clock).doy) p.age++;   // (on the day they come home the household's own birthday round has them, sim/lineage.ts)
      continue;
    }
    if (n.died != null) { c.done = 'short'; continue; }
    if (c.how === 'home') {
      if (!alive(s, run.who)) { lines.push(close(s, p, run, 'short', `${p.first} has nobody to learn it from now`)); continue; }
      const m = person(s, run.who)!;
      if (!s.gate.incoming && !isAbsent(s, p.id) && !isAbsent(s, m.id)) { teach(s, m.id, p.id, run.skill, CALLING.HOURS.home, run.wish ? CALLING.WISH : 1); c.days = (c.days ?? 0) + 1; }
      if (day >= run.until) lines.push(close(s, p, run, 'full', `${p.first} finished the year with ${m.first}`));
      continue;
    }
    const at = s.neighbors.find(q => q.id === run.who);
    if (!at || at.status !== 'home' || at.members <= 0) { lines.push(close(s, p, run, 'short', `${cap(house(s, run.who))} are gone, and ${p.first}'s lessons with them`)); continue; }
    // trouble keeps them home: no lessons down the road until it is peace again
    if (calm && !s.gate.incoming && !isAbsent(s, p.id)) { teachUp(s, p, run, CALLING.HOURS.neighbor, CALLING.QUALITY.neighbor, CALLING.CAP.neighbor); c.days = (c.days ?? 0) + 1; }
    if (day >= run.until) lines.push(close(s, p, run, (c.days ?? 0) >= CALLING.YEAR * 0.8 ? 'full' : 'short', `${p.first} finished the year at ${house(s, run.who)}`));
  }
  return lines;
}

/** One line for the person's page (null: nothing to say). */
export function callingLine(s: GameState, p: Person): string | null {
  const c = p.calling;
  if (!c?.skill) return null;
  const t = tradeWord(c.skill), from = c.how === 'home' ? person(s, c.who ?? '')?.first ?? 'a grown hand' : c.how === 'neighbor' ? house(s, c.who ?? '') : c.who;
  if (callingOn(c, dayIndex(s.clock.t))) {
    const left = pluralize(Math.max(1, c.until - dayIndex(s.clock.t)), 'day');
    if (c.how === 'away') return `Away at ${from}, learning ${t}. Home in ${left}.`;
    if (c.how === 'neighbor' && !peaceful(s)) return `Learning ${t} at ${from}: no lessons while there is trouble. ${cap(left)} of the year left.`;
    const lv = Math.floor(levelFor(s, p, c.skill));
    return `Learning ${t} from ${from}: level ${lv}, ${Math.round(progressOf(s, p.id, c.skill) * 100)}% of the way to ${lv + 1}. ${cap(left)} to go${lv > (c.from ?? 0) ? ` (began at ${c.from ?? 0})` : ''}.`;
  }
  return c.done ? `Learned ${t} ${c.how === 'away' ? 'at' : 'from'} ${from}${c.done === 'short' ? ' (cut short)' : ''}: level ${c.from ?? 0} to ${c.to ?? c.from ?? 0}.` : null;
}
/** A few words for the folded row: who they are seeing, or what they are learning now ('' for neither). */
export function familyNote(s: GameState, p: Person): string {
  const c = (s.lineage.courting ?? []).find(x => x.a === p.id || x.b === p.id), m = c && (c.b ? person(s, c.b === p.id ? c.a : c.b) : c.with);
  if (c) return `seeing ${m?.first ?? 'someone from town'}`;
  return callingOn(p.calling, dayIndex(s.clock.t)) ? `learning ${tradeWord(p.calling.skill)} from ${p.calling.how === 'home' ? person(s, p.calling.who)?.first ?? 'a grown hand' : house(s, p.calling.who)}` : '';
}
/** Progress through the level being learned this year, 0 to 1, for the bar under the line (null: no lessons to show, or away). */
export const callingProgress = (s: GameState, p: Person): number | null => (callingOn(p.calling, dayIndex(s.clock.t)) && p.calling.how !== 'away' ? progressOf(s, p.id, p.calling.skill) : null);
/** The children away for a season, for the page that lists the household. */
export const awayForSeason = (s: GameState): Person[] => s.people.filter((_, i) => s.personState[i]?.needs.awayUntil !== undefined);

// ── the day's card ──────────────────────────────────────────────────────

/** A family card for today, or null. Called by `gateDay` with the gate free. A courtship goes first: it will not wait. */
export function familyCard(s: GameState, day: number): Encounter | null {
  if (!FAMILY_SWITCH.on) return null;
  const c = courtshipToAsk(s, day), p = c ? null : childToAsk(s);
  if ((!c && !p) || !quietCardDue(s, day)) return null;
  const e = c ? courtshipCard(s, c, day) : apprenticeCard(s, p!, day);
  if (e) noteQuietCard(s, day, e.seasonal!.id);
  return e;
}
export const isFamilyCard = (e: Pick<Encounter, 'seasonal'> | null | undefined): boolean => e?.seasonal?.id === 'courtship' || e?.seasonal?.id === 'apprentice';

/** Days a family card waits with nobody at the desk before the steward answers, and before it is left alone (a player's clock stands still while it is up). */
export const STEWARD_AFTER = 3, LAPSE_AFTER = 7;
/** The sensible answer: supper for a couple when there is food to share, a teacher at home for a child, else leave it alone. */
export function stewardAnswer(e: Encounter): Stance {
  return e.seasonal?.id === 'courtship' ? 'opt_a' : e.seasonal?.picks?.[0]?.how === 'home' ? 'opt_a' : 'turn_away';
}
export function familyCardStale(s: GameState, e: Encounter | null, day: number): Stance | null {
  if (!e || !isFamilyCard(e)) return null;
  if (day - e.day >= LAPSE_AFTER) return 'turn_away';
  return day - e.day >= STEWARD_AFTER && coverOf(s).steward > 0 ? stewardAnswer(e) : null;
}

