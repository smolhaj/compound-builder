/**
 * Generations (depth: children, elders and the old dog; docs/depth/generations.md). Once a day, Standard only, after the
 * lineage pass. Pure; optional state `GameState.generations` (made lazily, save v139). Four small things that spend an
 * adult's evening or a few points of rest and never take a life:
 *
 *  Little hands   kids 5 to 15 have a chore fitted to their age and a game that echoes what they saw (a fight, a death,
 *                 a storm, or just the season). The chore gives husbandry or gardening practice from age 8.
 *  Night fears    a child under 13 who was shaken gets a named fear. Someone spends the evening with them (a grandparent
 *                 is best); alone the fear lasts about two months and weighs a little, comforted about two weeks.
 *  Elders         from 68 the eyes start to go (seeded), and falls become possible. One person near them (a partner, a
 *                 child, a grandchild of 14 or more) cuts the risk to a quarter and costs about an hour; a grandchild
 *                 is taught what the elder knows best. A fall is a small hurt through the usual medical path.
 *  Endings        when an elder dies the log says whether anyone was near and what went with them (the only hand at a
 *                 trade); the children who were close take it hard. An old dog's death is a small story as well.
 */
import { calendarOf, dayIndex, type GameState } from './state';
import { chronicle } from './lineage';
import type { Person } from './family';
import { closeness, mindOf, psyOf } from './mind';
import { levelFor, practice, SKILL_NAME, type Practiced } from './skills';
import { mulberry32, pick } from './rng';
import { ageYears, allDogs, canLetGo, stageOf, type Dog } from './pets';
import { catAge, CAT } from './barnCat';

export const GEN = {
  ON: true,
  chorePractice: 0.25, choreFrom: 8, choreSay: 40,
  fearBelow: 13, fearLeft: 40, fearCalm: 2.5, fearElder: 3.2, fearAlone: 0.7, fearAloneStress: 1, fearFatigue: 1.5, fearStrainMax: 60, fearTiredMax: 65, fearCooldown: 60,
  eyesFrom: 68, eyesSpan: 10, frailFrom: 66, frailPerYear: 5, frailSick: 15, fallPerDay: 0.004, carerCut: 0.25, carerFatigue: 1.5, carerAge: 14, carerStressMax: 60, carerTiredMax: 65, aloneSay: 30,
  caneAt: 40, caneCut: 0.6, sayAids: 3650,
  catSay: 70, catOldDie: 0.15, dogLetGoSay: 60,
  teachHours: 0.4, teachSay: 90, teachLevel: 5,
  elderGrief: 8, unattended: 3, dogGrief: 6, dogBond: 40,
  chronicleYear: 3,
} as const;

export interface Fear { what: string; since: number; left: number; last?: number }
export interface Generations {
  day: number;
  /** Per child: the fear they carry now, and the day the last one ended. */
  fears: Record<string, Fear>;
  ended: Record<string, number>;
  /** Per elder: the last day someone was near them, and who. */
  cared: Record<string, { day: number; by: string }>;
  /** Per person: the last day a line was written about them, by kind. */
  said: Record<string, number>;
  /** Ids of elders and dogs whose ending has been told. */
  told: string[];
  lines: { year: number; n: number };
}
export const newGenerations = (): Generations => ({ day: -1, fears: {}, ended: {}, cared: {}, said: {}, told: [], lines: { year: 0, n: 0 } });
export const generationsOf = (s: GameState): Generations => (s.generations ??= newGenerations());

const here = (s: GameState, id: string): boolean => { const n = s.personState.find(x => x.id === id)?.needs; return !!n && n.died == null && !n.taken && !n.left; };
const stateOf = (s: GameState, id: string) => s.personState.find(x => x.id === id);
const standard = (s: GameState): boolean => (s.disaster.difficulty ?? 'standard') === 'standard';
const hash = (t: string) => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
const clamp = (v: number) => Math.max(0, Math.min(100, v));

/** Year in the chronicle, at most a few lines a year from this module. */
function say(s: GameState, G: Generations, out: string[], text: string, kind: 'home' | 'death' | 'bond' | null): void {
  out.push(text);
  if (!kind) return;
  const year = calendarOf(s.clock).year;
  if (G.lines.year !== year) G.lines = { year, n: 0 };
  if (G.lines.n >= GEN.chronicleYear) return;
  G.lines.n++; chronicle(s, kind, text);
}
/** Once per `every` days per key. */
function quiet(G: Generations, key: string, day: number, every: number): boolean {
  if (day - (G.said[key] ?? -9999) < every) return false;
  G.said[key] = day; return true;
}

// ---------------------------------------------------------------- elders

/** How frail an elder is, 0 to 100 (their years, and a little more for a wound or a daily medicine). */
export function frailty(s: GameState, p: Person): number {
  const n = stateOf(s, p.id)?.needs;
  const sick = (n?.hurt.length ?? 0) > 0 || (p.conditions?.length ?? 0) > 0 ? GEN.frailSick : 0;
  return clamp((p.age - GEN.frailFrom) * GEN.frailPerYear + sick);
}
/** The age the eyes begin to go: 68 to 77, fixed by the person. */
export const eyesAge = (p: Pick<Person, 'id' | 'first'>): number => GEN.eyesFrom + (hash(`${p.id}${p.first}eyes`) % GEN.eyesSpan);
export const eyesFailing = (p: Person): boolean => !!p.elder && p.age >= eyesAge(p);
const isElder = (p: Person) => !!p.elder && p.age >= 68;

/** Who has glasses and a cane: the shop's pairs go to the elders who need them most (stock counts, never used up). */
export function aidsOf(s: GameState): Record<string, { glasses: boolean; cane: boolean }> {
  const els = s.people.filter(p => isElder(p) && here(s, p.id));
  const out: Record<string, { glasses: boolean; cane: boolean }> = {};
  const byNeed = [...els].sort((a, b) => frailty(s, b) - frailty(s, a) || (a.id < b.id ? -1 : 1));
  let gl = Math.floor(s.stock.reading_glasses ?? 0), ca = Math.floor(s.stock.cane ?? 0);
  for (const e of byNeed) {
    const a = { glasses: false, cane: false };
    if (eyesFailing(e) && gl > 0) { a.glasses = true; gl--; }
    if (frailty(s, e) >= GEN.caneAt && ca > 0) { a.cane = true; ca--; }
    out[e.id] = a;
  }
  return out;
}

/** Someone near an elder today: a partner, a child or grandchild of 14 or more, rested and steady; the closest first. */
function carerFor(s: GameState, elder: Person, taken: Set<string>): Person | null {
  const cand = s.people.filter(q => q.id !== elder.id && !q.elder && (!q.kid || q.age >= GEN.carerAge) && here(s, q.id) && !taken.has(q.id)
    && (stateOf(s, q.id)?.task ?? 'idle') !== 'gone' && (stateOf(s, q.id)?.fatigue ?? 0) < GEN.carerTiredMax && psyOf(s, q.id).stress < GEN.carerStressMax && closeness(q, elder) >= 0.7);
  cand.sort((a, b) => closeness(b, elder) - closeness(a, elder) || (a.id < b.id ? -1 : 1));
  return cand[0] ?? null;
}

const GRAND_SKILLS: Practiced[] = ['gardener', 'cooking', 'mechanic', 'husbandry', 'hunter', 'builder', 'medic'];
/** The elder's best skill that a young hand could take up, with its level (null when nothing is at the bar). */
function bestKnown(s: GameState, e: Person): { skill: Practiced; level: number } | null {
  let best: { skill: Practiced; level: number } | null = null;
  for (const k of GRAND_SKILLS) { const v = levelFor(s, e, k); if (v >= GEN.teachLevel && (!best || v > best.level)) best = { skill: k, level: v }; }
  return best;
}
const soleHand = (s: GameState, e: Person, k: Practiced): boolean => !s.people.some(q => q.id !== e.id && here(s, q.id) && levelFor(s, q, k) >= 3);

function eldersDay(s: GameState, G: Generations, day: number, r: () => number, out: string[]): void {
  const taken = new Set<string>();
  const aids = aidsOf(s);
  for (const e of s.people) {
    if (!isElder(e) || !here(s, e.id)) continue;
    const name = e.first;
    const aid = aids[e.id] ?? { glasses: false, cane: false };
    if (eyesFailing(e) && quiet(G, `eyes:${e.id}`, day, GEN.sayAids)) {
      say(s, G, out, aid.glasses ? `${name} has started holding things at arm's length. The reading glasses help.` : `${name} has started holding things at arm's length and missing the bottom step. A pair of drugstore reading glasses would help, and someone should be near on the stairs.`, 'home');
    }
    if (frailty(s, e) >= GEN.caneAt && !aid.cane && quiet(G, `cane:${e.id}`, day, GEN.sayAids)) say(s, G, out, `${name} walks slowly now and puts a hand on every doorframe. A cane would steady that.`, null);
    const carer = carerFor(s, e, taken);
    if (carer) {
      taken.add(carer.id);
      const st = stateOf(s, carer.id)!; st.fatigue = Math.min(100, (st.fatigue ?? 0) + GEN.carerFatigue);
      practice(s, carer.id, 'medic', 0.15);
      G.cared[e.id] = { day, by: carer.id };
    } else if (quiet(G, `alone:${e.id}`, day, GEN.aloneSay)) {
      say(s, G, out, `Nobody has had an hour for ${name} this month, and the steps are steep. A fall now would be a long one.`, null);
    }
    // a fall
    const near = (G.cared[e.id]?.day ?? -9) === day;
    const odds = GEN.fallPerDay * (frailty(s, e) / 100) * (eyesFailing(e) && !aid.glasses ? 1.5 : 1) * (aid.cane ? GEN.caneCut : 1) * (near ? GEN.carerCut : 1);
    if (r() < odds) {
      const hard = frailty(s, e) >= 60 && r() < 0.3;
      stateOf(s, e.id)!.needs.hurt.push({ what: hard ? 'a fall (hip)' : 'a fall', sev: hard ? 45 : 18 });
      say(s, G, out, near ? `${name} went down on the porch step, and ${s.people.find(q => q.id === G.cared[e.id].by)?.first ?? 'someone'} was there to catch most of it.` : `${name} fell in the yard and lay there a while before anyone came.`, 'home');
    }
    // what they know goes down a generation
    const known = bestKnown(s, e);
    if (known && (stateOf(s, e.id)?.fatigue ?? 0) < 80) {
      const kids = s.people.filter(q => q.kid && q.age >= 8 && here(s, q.id) && closeness(q, e) >= 0.7 && levelFor(s, q, known.skill) < known.level - 1);
      kids.sort((a, b) => levelFor(s, b, known.skill) - levelFor(s, a, known.skill) || (a.id < b.id ? -1 : 1));
      const kid = kids[0];
      if (kid) {
        practice(s, kid.id, known.skill, GEN.teachHours);
        if (quiet(G, `teach:${kid.id}`, day, GEN.teachSay)) say(s, G, out, `${kid.first} follows ${name} around for ${SKILL_NAME[known.skill].toLowerCase()}: ${name} does it slowly now, and explains it as they go.`, 'bond');
      }
    }
  }
}

// ---------------------------------------------------------------- children

const FEARS: Record<string, { what: string; line: (n: string) => string }> = {
  raid: { what: 'the dark outside the window', line: n => `Since the raid ${n} won't sleep with the curtain open, and gets up twice a night to check the latch.` },
  witness: { what: 'being left alone in a room', line: n => `${n} follows a grown-up from room to room now and goes quiet when the door closes.` },
  disaster: { what: 'loud weather', line: n => `Wind on the roof makes ${n} sit up with both hands on the blanket.` },
  killed: { what: 'the lamp going out', line: n => `${n} asks for the lamp to be left burning and then watches it.` },
  wounded: { what: 'the smell of the medicine box', line: n => `${n} won't go near the medicine shelf since that night, and holds their breath passing it.` },
  captivity: { what: 'strangers at the gate', line: n => `${n} hides behind the water barrel when anyone comes up the drive.` },
  execution: { what: 'the lamp going out', line: n => `${n} asks for the lamp to be left burning and then watches it.` },
};

/** A child's chore for their age, and the skill it practices (null for the very young). */
export function choreFor(p: Pick<Person, 'age'>): { text: string; skill: Practiced | null } {
  if (p.age < 8) return { text: 'carries kindling and scatters feed for the hens', skill: null };
  if (p.age < 12) return { text: 'waters the beds and checks the animals\' water', skill: p.age % 2 ? 'gardener' : 'husbandry' };
  return { text: 'splits kindling, walks the dogs and helps at the pens', skill: p.age % 2 ? 'husbandry' : 'gardener' };
}

/** What a child plays back from the last month, or a season's game. */
function gameFor(s: GameState, kid: Person, day: number, r: () => number): string {
  const M = mindOf(s);
  if (day - M.lastFight <= 30) return pick(r, [`${kid.first} lines up sticks at the fence and is "the watch". The dog is made to be the enemy and refuses.`, `${kid.first} and a cousin play "the gate": one knocks, one decides whether to open.`]);
  const lost = s.personState.find(x => x.needs.died != null && !x.needs.taken && day - x.needs.died <= 30);
  if (lost) { const who = s.people.find(q => q.id === lost.id); return `${kid.first} buried a dead sparrow by the fence with a short speech${who ? ` that sounded a lot like the one for ${who.first}` : ''}.`; }
  const doy = calendarOf(s.clock).doy;
  if (doy < 80 || doy > 340) return pick(r, [`${kid.first} builds a fort of chairs and blankets and holds it against all comers.`, `${kid.first} is deep in a story about the woodpile with the whole family cast in it.`]);
  if (doy < 170) return pick(r, [`${kid.first} runs a "farm" in the dirt with bottle-cap tractors and bosses everyone about the rows.`, `${kid.first} races sticks down the ditch after the rain and keeps a scoreboard.`]);
  return pick(r, [`${kid.first} counts every egg, twice, out loud.`, `${kid.first} sets up a shop on an upturned crate and prices the neighbors' junk.`]);
}

function kidsDay(s: GameState, G: Generations, day: number, r: () => number, out: string[]): void {
  for (const kid of s.people) {
    if (!kid.kid || kid.age < 5 || kid.age > 15 || !here(s, kid.id)) continue;
    const st = stateOf(s, kid.id)!;
    const shaken = psyOf(s, kid.id).trauma >= 35 || st.needs.hurt.length > 0;
    // a new fear
    const ps = psyOf(s, kid.id);
    if (kid.age < GEN.fearBelow && !G.fears[kid.id] && ps.what && ps.since != null && day - ps.since <= 2 && ps.trauma >= 20 && day - (G.ended[kid.id] ?? -9999) > GEN.fearCooldown) {
      const f = FEARS[ps.what];
      if (f) { G.fears[kid.id] = { what: f.what, since: day, left: GEN.fearLeft };
        say(s, G, out, `${f.line(kid.first)} A grown-up sitting with them a while will help; a grandparent is best.`, 'home'); }
    }
    const fear = G.fears[kid.id];
    if (fear) {
      let helper: Person | undefined; let best = 0;
      for (const q of s.people) {
        if (q.id === kid.id || (q.kid && q.age < 16) || !here(s, q.id)) continue;
        const qs = stateOf(s, q.id)!;
        if ((qs.fatigue ?? 0) >= GEN.fearTiredMax || psyOf(s, q.id).stress >= GEN.fearStrainMax || (qs.task ?? 'idle') === 'gone') continue;
        const c = closeness(q, kid) + (q.elder ? 0.2 : 0) + (kid.parents?.includes(q.id) ? 0.2 : 0);
        if (c > best) { best = c; helper = q; }
      }
      if (helper && best >= 0.7) {
        const hs = stateOf(s, helper.id)!; hs.fatigue = Math.min(100, (hs.fatigue ?? 0) + GEN.fearFatigue);
        fear.left -= helper.elder ? GEN.fearElder : GEN.fearCalm; fear.last = day;
        ps.trauma = clamp(ps.trauma - 0.5); ps.stress = clamp(ps.stress - 1);
        if (quiet(G, `sat:${kid.id}`, day, 12)) say(s, G, out, `${helper.first} sat on the end of ${kid.first}'s bed until the breathing slowed. ${helper.elder ? 'The old stories work better than anything.' : ''}`.trim(), null);
      } else {
        fear.left -= GEN.fearAlone;
        if (ps.stress < GEN.fearStrainMax) ps.stress = clamp(ps.stress + GEN.fearAloneStress);
        if (quiet(G, `nobody:${kid.id}`, day, 20)) say(s, G, out, `${kid.first} is afraid of ${fear.what} and there was nobody free to sit up. It drags on that way.`, null);
      }
      if (fear.left <= 0) {
        delete G.fears[kid.id]; G.ended[kid.id] = day;
        say(s, G, out, `${kid.first} slept through the night with the door shut, first time in weeks.`, 'home');
      }
      continue;
    }
    // a chore and a game
    if (shaken) continue;
    const c = choreFor(kid);
    if (c.skill && kid.age >= GEN.choreFrom) practice(s, kid.id, c.skill, GEN.chorePractice);
    if (quiet(G, `chore:${kid.id}`, day, GEN.choreSay)) {
      say(s, G, out, r() < 0.5 ? `${kid.first} ${c.text}, mostly without being asked.` : gameFor(s, kid, day, r), null);
    }
  }
}

// ---------------------------------------------------------------- endings

function endingsDay(s: GameState, G: Generations, day: number, out: string[]): void {
  for (const e of s.people) {
    const n = stateOf(s, e.id)?.needs;
    if (!n || n.died == null || n.taken || G.told.includes(e.id) || !(e.elder || e.age >= 68) || day - n.died > 3) continue;
    G.told.push(e.id);
    const cared = G.cared[e.id] && day - G.cared[e.id].day <= 2;
    const by = cared ? s.people.find(q => q.id === G.cared[e.id].by)?.first : null;
    const best = [...GRAND_SKILLS].map(k => ({ k, v: levelFor(s, e, k) })).sort((a, b) => b.v - a.v)[0];
    const lost = best && best.v >= 4 && soleHand(s, e, best.k) ? ` Nobody else here knows ${SKILL_NAME[best.k].toLowerCase()} the way ${e.first} did, and that went with them.` : '';
    if (n.cause === 'old age') {
      say(s, G, out, cared ? `${e.first} died in the night, with ${by} in the next chair. It was quiet.${lost}` : `${e.first} was found in the morning. Nobody was near, and the household can't stop thinking about it.${lost}`, 'death');
      if (!cared) for (const q of s.people) if (here(s, q.id) && !q.kid) { const ps = psyOf(s, q.id); ps.stress = clamp(ps.stress + GEN.unattended); }
    } else if (lost) say(s, G, out, lost.trim(), null);
    for (const k of s.people) if (k.kid && here(s, k.id) && closeness(k, e) >= 0.7) { const ps = psyOf(s, k.id); ps.stress = clamp(ps.stress + GEN.elderGrief); }
  }
  for (const d of allDogs(s)) {
    if (d.died == null || G.told.includes(d.id) || day - d.died > 3) continue;
    G.told.push(d.id);
    if (!/old age|died|froze|starved|put to sleep/.test(d.cause ?? '')) continue;
    const kid = s.people.filter(q => q.kid && here(s, q.id) && (d.bonds[q.id] ?? 0) >= GEN.dogBond).sort((a, b) => (d.bonds[b.id] ?? 0) - (d.bonds[a.id] ?? 0))[0];
    if (!kid) continue;
    for (const q of s.people) if (q.kid && here(s, q.id) && (d.bonds[q.id] ?? 0) >= GEN.dogBond) { const ps = psyOf(s, q.id); ps.stress = clamp(ps.stress + GEN.dogGrief); }
    say(s, G, out, `${kid.first} dug the hole for ${d.name} behind the barn and wouldn't let anyone else finish it. Later: "Do dogs go anywhere?"`, 'bond');
  }
}

/** An old dog's last year: kept in the warm, a child beside it (a small mood line, no new chore). */
function oldDogsDay(s: GameState, G: Generations, day: number, out: string[]): void {
  for (const d of allDogs(s)) {
    if (d.died != null || stageOf(d, day) !== 'old') continue;
    const kid = s.people.find(q => q.kid && here(s, q.id) && (d.bonds[q.id] ?? 0) >= GEN.dogBond);
    if (canLetGo(s, d) && d.health < 35 && quiet(G, `letgo:${d.id}`, day, GEN.dogLetGoSay)) { say(s, G, out, `${d.name} is hurting more days than not. When the family is ready, the vet can make the end easy (Dogs tab). There is no hurry and no wrong answer.`, null); continue; }
    if (!quiet(G, `dog:${d.id}`, day, 120)) continue;
    say(s, G, out, kid ? `${d.name} is slow on the stairs now, and ${kid.first} has taken to sleeping on the floor beside the old dog.` : `${d.name}, ${ageYears(d, day).toFixed(0)} and stiff, would rather be by the stove than on the post.`, null);
  }
}

/** Barn cats: a long life, a quiet end, a few small stories. */
function catsDay(s: GameState, G: Generations, day: number, r: () => number, out: string[]): void {
  for (const c of s.cats ?? []) {
    if (c.died != null) continue;
    const age = catAge(s, c);
    if (age >= CAT.oldAt && r() < GEN.catOldDie * ((age - CAT.oldAt + 1) / 365)) {
      c.died = day;
      const kid = s.people.find(q => q.kid && here(s, q.id) && q.age < 13);
      say(s, G, out, `${c.name} didn't come in off the porch rail this morning. ${kid ? `${kid.first} made a bed of feed sacks and left it by the barn door anyway.` : 'The mice will be bolder now.'}`, 'bond');
      for (const q of s.people) if (q.kid && q.age < 13 && here(s, q.id)) { const ps = psyOf(s, q.id); ps.stress = clamp(ps.stress + 2); }
      continue;
    }
    if (quiet(G, `cat:${c.id}`, day, GEN.catSay)) {
      const kids = s.people.filter(q => q.kid && q.age >= 4 && here(s, q.id)); const kid = kids[Math.floor(r() * kids.length)];
      const lines = [`${c.name} left a mouse on the back step, lined up square with the others.`, `${c.name} has claimed the warm spot on the feed bins and won't be moved.`];
      if (kid) lines.push(`${kid.first} came in with ${c.name} asleep inside their jacket and said nothing about it.`);
      out.push(lines[Math.floor(r() * lines.length)]);
    }
  }
}

/** Once a day (Standard only). Returns lines for the log. */
export function generationsDay(s: GameState): string[] {
  if (!GEN.ON || !standard(s)) return [];
  const day = dayIndex(s.clock.t);
  const G = generationsOf(s);
  if (G.day === day) return [];
  G.day = day;
  const out: string[] = [];
  const r = mulberry32((s.seed * 6151 + day * 3571) >>> 0);
  eldersDay(s, G, day, r, out);
  kidsDay(s, G, day, r, out);
  endingsDay(s, G, day, out);
  oldDogsDay(s, G, day, out);
  catsDay(s, G, day, r, out);
  return out;
}

/** One italic line for the Family drawer, or null. */
export function generationNote(s: GameState, p: Person): string | null {
  const G = s.generations;
  if (!standard(s)) return null;
  const f = G?.fears[p.id];
  if (f) return `afraid of ${f.what}`;
  if (isElder(p) && here(s, p.id)) {
    const near = (G?.cared[p.id]?.day ?? -9) >= dayIndex(s.clock.t) - 1;
    const a = aidsOf(s)[p.id];
    const needs = [eyesFailing(p) ? (a?.glasses ? 'reads with glasses' : 'eyes failing, no glasses') : '', frailty(s, p) >= GEN.caneAt ? (a?.cane ? 'uses a cane' : 'no cane') : ''].filter(Boolean);
    return `${needs.length ? needs.join(', ') + ' · ' : ''}${near ? 'someone is near' : 'nobody near'}`;
  }
  return null;
}
export type { Dog };
