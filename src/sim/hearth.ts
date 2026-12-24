/**
 * The hearth: household stories (people depth). Once a day, after the mind and bonds passes, four small human moments
 * that spend hours and rest rather than punish, each readable in the log and learnable by the player. Pure; optional
 * state `GameState.hearth` (made lazily; save v138). It reads events through the ledgers that already exist (the loss
 * ledger, the psyche, rifts, bonds, the roster's skills) and writes through their own helpers.
 *
 *  Who knows what    A skill with exactly one hand at level 3+ is a single point of failure (`knowledgeRows`). While
 *                    that one hand is laid up or past sixty the log says so (once every 90 days), and the Mentor duty
 *                    leans toward passing exactly that skill on (`soleHandSkills`, read by daily.ts). No effect on
 *                    outcomes of its own: it is the reason to cross-train before the one hand is hurt.
 *  Sitting up        After a fight or a shock, someone sits up with the shaken (trauma 35+; a child's 25+): a partner or
 *                    parent first, then a friend, then whoever is close and steady. The patient's trauma and strain ease
 *                    faster; the sitter loses about two hours of sleep (fatigue +5), at most three nights running and
 *                    never while strained (stress 60+), tired (fatigue 65+) or breaking. The pair grows warmer.
 *  Anniversaries     A year after a death the people who were close have a quiet day: strain +4 (+1 if the family held
 *                    a funeral) and a line in the log. An unmourned death says so and points at the gathering.
 *  Table talk        A quarrel (a rift, or rivals with strife 55+) is not left to fester if someone at home is good at
 *                    the hard talks (leadership + bargaining 4+): they sit the pair down. Strife eases 30, warmth +4,
 *                    the rift ends tomorrow; it costs the three about three hours of rest each and gives the talker
 *                    practice. If nobody can, the log says so once a month (so the player learns to train it).
 */
import { calendarOf, dayIndex, type GameState } from './state';
import { chronicle } from './lineage';
import type { Person } from './family';
import { lossesOf } from './grief';
import { closeness, mindOf, psyOf } from './mind';
import { bondTag, bondsMend, pairKey } from './bonds';
import { levelFor, practice, SKILL_NAME, type Practiced } from './skills';
import { depthOn, habitFor } from './habits';

export const HEARTH = {
  /** Skill level that counts as a hand. */
  hand: 3,
  /** Skills worth a second pair of hands. */
  key: ['medic', 'mechanic', 'gardener', 'hunter', 'cooking', 'electrical', 'husbandry', 'builder'] as readonly Practiced[],
  warnEvery: 90, oldAge: 60, layedUp: 20,
  sitTrauma: 35, sitKidTrauma: 25, sitMaxNights: 3, sitStressMax: 60, sitFatigueMax: 65, sitFatigue: 5, sitTraumaOff: 1.2, sitStressOff: 3, sitWarm: 1.5, sitSayEvery: 30,
  annivStress: 4, annivStressMourned: 1,
  talkRift: 1, talkStrife: 55, talkSkill: 4, talkEase: 30, talkWarm: 4, talkFatigue: 3, talkEvery: 14, talkWarnEvery: 30,
  chronicleYear: 3,
} as const;

export interface Hearth {
  day: number;
  /** Per skill: the last day the "only one hand" warning was written. */
  warned: Record<string, number>;
  /** Per sitter: last night sat up and the run of nights. */
  sat: Record<string, { last: number; n: number }>;
  /** Per patient: last day a sitting-up line was written. */
  said: Record<string, number>;
  /** Per loss id: the last anniversary year marked. */
  marked: Record<string, number>;
  /** Per pair: last day a talk was held (or the "nobody can" warning written, as a negative). */
  talked: Record<string, number>;
  /** Chronicle lines this year. */
  lines: { year: number; n: number };
}
export const newHearth = (): Hearth => ({ day: -1, warned: {}, sat: {}, said: {}, marked: {}, talked: {}, lines: { year: 0, n: 0 } });
export const hearthOf = (s: GameState): Hearth => (s.hearth ??= newHearth());

const here = (s: GameState, id: string): boolean => { const n = s.personState.find(x => x.id === id)?.needs; return !!n && n.died == null && !n.taken && !n.left; };
const person = (s: GameState, id: string) => s.people.find(p => p.id === id);
const stateOf = (s: GameState, id: string) => s.personState.find(x => x.id === id);
const adult = (p: Person) => !p.kid || p.age >= 16;
const breaking = (s: GameState, id: string): boolean => { const b = s.mind?.psyche[id]?.broke; return !!b && b.until > dayIndex(s.clock.t); };
const NOUN: Partial<Record<Practiced, string>> = { medic: 'doctoring', mechanic: 'mechanics', gardener: 'the garden', hunter: 'hunting', cooking: 'the kitchen', electrical: 'wiring and solar', husbandry: 'the animals', builder: 'building' };

// ── who knows what ──

export interface KnowRow { skill: Practiced; name: string; hands: Array<{ p: Person; level: number }>; /** Exactly one hand, and that hand is laid up or getting on. */ fragile: boolean }
/** One row per key skill: who holds it at level 3+. Rows with no hand are the gaps card's business (peopleDepth.ts); this reports one or two. */
export function knowledgeRows(s: GameState): KnowRow[] {
  const out: KnowRow[] = [];
  for (const k of HEARTH.key) {
    const hands = s.people.filter(p => adult(p) && here(s, p.id)).map(p => ({ p, level: levelFor(s, p, k) })).filter(x => x.level >= HEARTH.hand).sort((a, b) => b.level - a.level);
    if (!hands.length) continue;
    const sole = hands.length === 1 ? hands[0].p : null;
    const n = sole ? s.personState.find(x => x.id === sole.id)?.needs : undefined;
    const down = !!n && (n.health < 50 || n.hurt.some(h => h.sev >= HEARTH.layedUp));
    out.push({ skill: k, name: SKILL_NAME[k], hands, fragile: !!sole && (sole.age >= HEARTH.oldAge || down) });
  }
  return out;
}
/** Skills this person is the household's only hand at (the Mentor duty leans toward passing these on). */
export function soleHandSkills(s: GameState, pid: string): Practiced[] {
  if (!depthOn(s)) return [];
  // one pass per day (the Mentor duty asks every hour): who is the only hand at what
  const day = dayIndex(s.clock.t);
  let c = soleCache.get(s);
  if (!c || c.day !== day || c.n !== s.people.length) {
    const map: Record<string, Practiced[]> = {};
    const alive = new Set(s.personState.filter(x => x.needs.died == null && !x.needs.taken && !x.needs.left).map(x => x.id));
    for (const k of HEARTH.key) {
      const hands = s.people.filter(p => adult(p) && alive.has(p.id) && levelFor(s, p, k) >= HEARTH.hand);
      if (hands.length === 1) (map[hands[0].id] ??= []).push(k);
    }
    c = { day, n: s.people.length, map };
    soleCache.set(s, c);
  }
  return c.map[pid] ?? [];
}
const soleCache = new WeakMap<GameState, { day: number; n: number; map: Record<string, Practiced[]> }>();

function say(s: GameState, kind: Parameters<typeof chronicle>[1], text: string): void {
  const H = hearthOf(s), year = calendarOf(s.clock).year;
  if (H.lines.year !== year) H.lines = { year, n: 0 };
  if (H.lines.n >= HEARTH.chronicleYear) return;
  H.lines.n++;
  chronicle(s, kind, text);
}

function warnKnowledge(s: GameState, day: number, out: string[]): void {
  const H = hearthOf(s);
  for (const r of knowledgeRows(s)) {
    if (!r.fragile) continue;
    if (day - (H.warned[r.skill] ?? -999) < HEARTH.warnEvery) continue;
    H.warned[r.skill] = day;
    const who = r.hands[0].p;
    out.push(`Only ${who.first} here really knows ${NOUN[r.skill]}, and ${who.first} is ${who.age >= HEARTH.oldAge ? 'getting on' : 'laid up'}. Put someone beside ${who.first} on the Mentor duty before it matters.`);
  }
}

// ── sitting up ──

function sitUp(s: GameState, day: number, out: string[]): void {
  const H = hearthOf(s);
  const living = s.people.filter(p => here(s, p.id));
  const patients = living.filter(p => { const ps = s.mind?.psyche[p.id]; return !!ps && ps.trauma >= (p.kid ? HEARTH.sitKidTrauma : HEARTH.sitTrauma); })
    .sort((a, b) => psyOf(s, b.id).trauma - psyOf(s, a.id).trauma || (a.id < b.id ? -1 : 1));
  const used = new Set<string>();
  for (const pt of patients) {
    let best: Person | null = null, bestScore = 0;
    for (const q of living) {
      if (q === pt || used.has(q.id) || !adult(q) || breaking(s, q.id)) continue;
      const qs = psyOf(s, q.id), run = H.sat[q.id];
      if (qs.stress >= HEARTH.sitStressMax || (stateOf(s, q.id)?.fatigue ?? 0) >= HEARTH.sitFatigueMax) continue;
      if (run && run.last === day - 1 && run.n >= HEARTH.sitMaxNights) continue;
      const tag = bondTag(s, q.id, pt.id);
      const score = closeness(q, pt) + (tag === 'friend' || tag === 'mentor' || tag === 'couple' ? 0.5 : 0) + (tag === 'rival' ? -1 : 0);
      if (score > bestScore + 1e-9 || (Math.abs(score - bestScore) < 1e-9 && best && q.id < best.id)) { best = q; bestScore = score; }
    }
    if (!best || bestScore < 0.6) continue;
    used.add(best.id);
    const run = H.sat[best.id];
    H.sat[best.id] = { last: day, n: run && run.last === day - 1 ? run.n + 1 : 1 };
    const ps = psyOf(s, pt.id);
    ps.trauma = Math.max(0, ps.trauma - HEARTH.sitTraumaOff);
    ps.stress = Math.max(0, ps.stress - HEARTH.sitStressOff);
    const st = stateOf(s, best.id);
    if (st) st.fatigue = Math.min(100, (st.fatigue ?? 0) + HEARTH.sitFatigue);
    bondsMend(s, best.id, pt.id, 0, HEARTH.sitWarm);
    if (day - (H.said[pt.id] ?? -999) >= HEARTH.sitSayEvery) {
      H.said[pt.id] = day;
      out.push(pt.kid
        ? `${best.first} sat up with ${pt.first} until the lamp burned low. ${pt.first} slept at last.`
        : `${best.first} sat up with ${pt.first} half the night and did not say much. It helped. ${best.first} will be tired tomorrow.`);
      if (day - (s.mind?.lastFight ?? -999) <= 3) say(s, 'bond', `The night after the fight, ${best.first} sat up with ${pt.first}.`);
    }
  }
}

// ── anniversaries ──

function anniversaries(s: GameState, day: number, out: string[]): void {
  const H = hearthOf(s);
  for (const l of lossesOf(s)) {
    const years = Math.floor((day - dayIndex(l.at)) / 365);
    // first sight of a loss (an old save, or a death today) starts the count here, so nothing fires retroactively
    if (!(l.id in H.marked)) { H.marked[l.id] = years; continue; }
    if (years < 1 || H.marked[l.id] >= years) continue;
    H.marked[l.id] = years;
    const lost = person(s, l.id);
    if (!lost) continue;
    const close = s.people.filter(p => p.id !== l.id && here(s, p.id) && (closeness(p, lost) >= 0.8 || l.close?.includes(p.id)));
    if (!close.length) continue;
    for (const p of close) { const ps = psyOf(s, p.id); ps.stress = Math.min(100, ps.stress + (l.mourned ? HEARTH.annivStressMourned : HEARTH.annivStress)); }
    const who = close.sort((a, b) => closeness(b, lost) - closeness(a, lost) || (a.id < b.id ? -1 : 1))[0];
    out.push(`${years === 1 ? 'A year' : `${years} years`} since ${lost.first} died. ${who.first} walked up the hill at dusk and the house was quiet at supper.${l.mourned ? '' : ' Nobody ever held a gathering for them; it still weighs.'}`);
    if (years === 1) say(s, 'death', `A year without ${lost.first}. The family kept the day quietly.`);
  }
}

// ── table talk ──

function tableTalk(s: GameState, day: number, out: string[]): void {
  const H = hearthOf(s), M = mindOf(s);
  const pairs: Array<[string, string, string]> = [];
  if (M.rift && day - M.rift.day >= HEARTH.talkRift && M.rift.until > day) pairs.push([M.rift.a, M.rift.b, M.rift.over]);
  const B = s.bonds;
  if (B) for (const k of Object.keys(B.pairs).sort()) { const bd = B.pairs[k]; if (bd.tag === 'rival' && bd.strife >= HEARTH.talkStrife) { const [a, b] = k.split('|'); if (!pairs.some(x => pairKey(x[0], x[1]) === k)) pairs.push([a, b, '']); } }
  for (const [aId, bId] of pairs.slice(0, 2)) {
    const a = person(s, aId), b = person(s, bId);
    if (!a || !b || !here(s, aId) || !here(s, bId) || breaking(s, aId) || breaking(s, bId)) continue;
    const key = pairKey(aId, bId), last = H.talked[key];
    if (last != null && Math.abs(last) !== 0 && day - Math.abs(last) < (last > 0 ? HEARTH.talkEvery : HEARTH.talkWarnEvery)) continue;
    let talker: Person | null = null, ts = HEARTH.talkSkill - 1;
    for (const q of s.people) {
      if (q.id === aId || q.id === bId || !adult(q) || !here(s, q.id) || breaking(s, q.id)) continue;
      const v = levelFor(s, q, 'leadership') + levelFor(s, q, 'negotiator');
      if (v > ts || (v === ts && talker && q.id < talker.id)) { ts = v; talker = q; }
    }
    if (!talker) {
      H.talked[key] = -day;
      out.push(`${a.first} and ${b.first} are not speaking, and nobody at the table is good at the hard talks. Leadership or bargaining (4 between them) would change that.`);
      continue;
    }
    H.talked[key] = day;
    bondsMend(s, aId, bId, HEARTH.talkEase, HEARTH.talkWarm);
    if (M.rift && pairKey(M.rift.a, M.rift.b) === key) M.rift.until = day;
    for (const id of [aId, bId, talker.id]) { const st = stateOf(s, id); if (st) st.fatigue = Math.min(100, (st.fatigue ?? 0) + HEARTH.talkFatigue); }
    practice(s, talker.id, 'negotiator', 1.5);
    practice(s, talker.id, 'leadership', 0.5);
    out.push(`${talker.first} sat ${a.first} and ${b.first} down after supper and let each say it. It ran late, but the air is clearer.`);
    say(s, 'bond', `${talker.first} talked ${a.first} and ${b.first} through a bad stretch.`);
  }
}

/** Once a day (people.ts, after the mind and bonds passes). Returns log lines. */
export function hearthDay(s: GameState): string[] {
  if (!depthOn(s) || !s.mind) return [];
  const H = hearthOf(s), day = dayIndex(s.clock.t);
  if (H.day === day) return [];
  H.day = day;
  const out: string[] = [];
  warnKnowledge(s, day, out);
  sitUp(s, day, out);
  anniversaries(s, day, out);
  tableTalk(s, day, out);
  return out;
}

/** The habit and what they do, for the Family drawer's one-line read. */
export const habitLine = (p: Person) => habitFor(p);
