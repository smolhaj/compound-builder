/**
 * A neighbor household is a stable set of people (docs/DECISIONS.md, neighbor roster).
 *
 * Every card that features a neighbor (shelter, ask to stay, joiner from a sold place, the
 * medicine dilemma) reads the same roster: first names, body and pick order come from the
 * world seed and the neighbor id only; ages are the head's stored age (which the life system
 * ticks once a year) minus a fixed offset, and a child's age is a fixed base plus the years
 * played. Nothing is stored and nothing here rolls the sim's dice, so the same household has
 * the same names in every card, in every year, before and after a save and load. Births and
 * deaths stay with the existing systems (`neighborLife.ts`, `members`).
 */
import { mulberry32 } from './rng';
import { dayIndex, type GameState } from './state';
import { dayJob, SKILL_IDS, type Person, type SkillId } from './family';
import { lifeOf, surname } from './neighborLife';
import type { Neighbor } from './encounters';

const FIRST_F = ['Ruth', 'Marlene', 'Jo', 'Kate', 'Ada', 'Lorna', 'Bea', 'Edna', 'Hazel', 'Opal', 'Viola', 'Nell'];
const FIRST_M = ['Walt', 'Gene', 'Earl', 'Dale', 'Luis', 'Tom', 'Marty', 'Hank', 'Lyle', 'Abe', 'Cal', 'Ned'];
const KID_NAMES = ['Maddie', 'Josie', 'Lucy', 'Theo', 'Danny', 'Rosa', 'Eli', 'June'];
const TRAITS = ['quiet', 'a talker', 'handy with tools', 'keeps the books', 'early to rise', 'dry humor', 'stubborn', 'generous', 'careful with money', 'good with animals', 'a worrier', 'never idle'];
/** Most people a card shows from one household. */
export const ROSTER_MAX = 5;

const hashId = (id: string): number => { let h = 2166136261; for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
const seedOf = (s: GameState, n: Neighbor, salt: number): number => (Math.imul(s.seed | 0, 2654435761) ^ hashId(n.id) ^ Math.imul(salt, 40503)) >>> 0;
const shuffled = <T,>(r: () => number, a: readonly T[]): T[] => { const o = [...a]; for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; };
const yearsPlayed = (s: GameState): number => Math.max(0, Math.floor(dayIndex(s.clock.t) / 365));

export interface RosterMember { slot: number; first: string; body: 'f' | 'm'; age: number; kid: boolean; traits: string[]; }
export interface NeighborRoster { last: string; farm: string; members: RosterMember[]; }

/** The household's people, in the order cards show them (head first). Pure; `count` caps how many. */
export function neighborRoster(s: GameState, n: Neighbor, count: number = ROSTER_MAX): NeighborRoster {
  const l = lifeOf(s, n), yrs = yearsPlayed(s), r = mulberry32(seedOf(s, n, 1));
  const men = shuffled(r, FIRST_M), women = shuffled(r, FIRST_F), traits = shuffled(r, TRAITS);
  const offs = Array.from({ length: ROSTER_MAX }, () => Math.floor(r() * 6));
  const kidBase = Array.from({ length: ROSTER_MAX }, () => 6 + Math.floor(r() * 9));
  let m = 0, f = 0;
  const members: RosterMember[] = [];
  for (let i = 0; i < Math.min(count, ROSTER_MAX); i++) {
    const body: 'f' | 'm' = n.kind === 'widow' ? 'f' : i === 0 ? 'm' : 'f';
    const first = body === 'm' ? men[m++] : women[f++];
    const kidSlot = n.kind === 'young_family' && i >= 2;
    const age = i === 0 ? l.head : kidSlot ? Math.min(17, kidBase[i] + yrs) : Math.max(18, l.head - offs[i]);
    members.push({ slot: i, first, body, age, kid: kidSlot, traits: [traits[(i * 2) % traits.length], traits[(i * 2 + 1) % traits.length]] });
  }
  return { last: surname(n), farm: `the ${surname(n)} place, out to the ${n.dir}`, members };
}

/** The roster as `Person`s for a gate card. Names, ages and look are stable; `r` only supplies the skill rolls (and burns the draws the old name, age and shirt rolls took, so every later roll in a scene is unchanged). */
export function rosterPeople(s: GameState, n: Neighbor, count: number, r: () => number, idFor: (i: number) => string): Person[] {
  const ros = neighborRoster(s, n, count), look = mulberry32(seedOf(s, n, 2));
  return ros.members.map(mem => {
    const i = mem.slot, kid = mem.kid;
    const skills = Object.fromEntries(SKILL_IDS.map(k => [k, Math.floor(r() * (kid ? 2 : 3))])) as Record<SkillId, number>;
    if (!kid) skills[n.skill] = 5 + Math.floor(r() * 3);
    for (let k = 0; k < 2 + (i === 0 ? 0 : 1); k++) r();
    const shirt = Math.floor(look() * 0xffffff) & 0x7f7f7f;
    const p: Person = { id: idFor(i), first: mem.first, last: ros.last, age: mem.age, kid: kid && mem.age < 18, body: mem.body, skills, shirt };
    if (!p.kid && p.age < 66) p.job = dayJob(p, s.seed);
    if (p.age >= 66) p.elder = true;
    return p;
  });
}

/** A neighbor's child for the medicine card: the household's own, same name each time, a year older each year. */
export function rosterChild(s: GameState, n: Neighbor): { first: string; age: number } {
  const r = mulberry32(seedOf(s, n, 3));
  return { first: KID_NAMES[Math.floor(r() * KID_NAMES.length)], age: Math.min(17, 3 + Math.floor(r() * 8) + yearsPlayed(s)) };
}

/** "Walt is stubborn; Ada keeps the books." The first two adults, one trait each, the same every visit. */
export function traitLine(s: GameState, n: Neighbor): string {
  const m = neighborRoster(s, n, 2).members;
  return m.map(x => `${x.first} is ${x.traits[0]}`).join('; ') + '.';
}
