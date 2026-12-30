/**
 * A say in courtship (owner-approved 2026-12-29): the numbers behind the family's answer and what comes of it. Two grown people (18 or
 * older, both, always) are seeing each other; the family may be asked once. How the two suit is the same seeded match that friendships
 * use (`compat`, sim/bonds.ts) and their traits (sim/temperament.ts); together they make the couple's own wish, which a family can cross
 * but not command. The card is sim/familyChoices.ts; sim/lineage.ts runs the weeks and the wedding and asks `courtshipEnd` what happened.
 * With no answer, or "leave it to them", nothing here does anything and a courtship runs as it always did. Seeded, apart from the sim's stream.
 */
import { bondsMend, bondsStrife, compat } from './bonds';
import type { Outcome } from './encounters';
import type { Person } from './family';
import { kinOf } from './kin';
import { mulberry32 } from './rng';
import { hasTrait, type TraitId } from './temperament';
import { dayIndex, type GameState } from './state';
import { materialCount } from './words';
import { MATERIALS } from './materials';

export type CourtSay = 'supper' | 'time' | 'warn' | 'let';
/** Someone from town, made when the family is asked so that the card and the wedding are about the same person. */
export type Suitor = Pick<Person, 'id' | 'first' | 'last' | 'age' | 'body' | 'skills'>;
export interface Courting { a: string; b?: string; since: number; until: number; with?: Suitor; said?: CourtSay; /** How the supper went, or whether the warning was taken. */ well?: boolean }

export const COURT = {
  /** Supper: groceries; a good evening halves the weeks left. */
  SUPPER_USD: 40, SUPPER_CANNED: 3, SOONER: 0.5,
  /** Give it time: the weeks left run this much longer, and at least this many days. */
  LONGER: 1.75, LONGER_MIN: 30,
  /** Warned off for good: nobody new for a year. */
  AFTER: 365,
  /** What the pair bring: after a good supper, and after a year of saving. */
  CHEST: { hardware: 2, canned: 6 }, SAVED_USD: 500, SAVED_CANNED: 8,
} as const;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
type Who = Pick<Person, 'id' | 'first'>;
const both = (a: Who, b: Who, t: TraitId): number => (hasTrait(a, t) ? 1 : 0) + (hasTrait(b, t) ? 1 : 0);

/** How the two suit, -1 to 1 (fixed by the game's seed and who they are). */
export const matchOf = (s: Pick<GameState, 'seed'>, a: Who, b: Who): number => compat(s.seed, a.id, b.id);
export const matchWords = (m: number): string => (m > 0.4 ? 'They finish each other\'s sentences.' : m > -0.1 ? 'They get along, and they know how to laugh.' : m > -0.5 ? 'They argue about as much as they laugh.' : 'They quarrel over small things, and make up by supper.');
/** How much they want each other, 0.15 to 0.9: the match, then tender hearts and steady hands (more), worriers (less). */
export const devotion = (s: Pick<GameState, 'seed'>, a: Who, b: Who): number => clamp(0.5 + 0.3 * matchOf(s, a, b) + 0.1 * both(a, b, 'tender') + 0.05 * both(a, b, 'steady_hands') - 0.05 * both(a, b, 'worrier'), 0.15, 0.9);
/** Chance the supper goes well: the match and cheerful company. */
export const supperOdds = (s: Pick<GameState, 'seed'>, a: Who, b: Who): number => clamp(0.62 + 0.25 * matchOf(s, a, b) + 0.08 * both(a, b, 'cheerful') - 0.06 * both(a, b, 'worrier'), 0.25, 0.95);
/** Chance they part when they are given time. */
export const partOdds = (s: Pick<GameState, 'seed'>, a: Who, b: Who): number => clamp(0.45 * (1 - devotion(s, a, b)), 0.04, 0.4);
/** Chance a warning is taken. */
export const warnOdds = (s: Pick<GameState, 'seed'>, a: Who, b: Who): number => clamp(1 - devotion(s, a, b), 0.1, 0.85);
/** Chance they move to town when the family stood against them and they marry anyway. */
export const leaveOdds = (s: Pick<GameState, 'seed'>, a: Who, b: Who): number => clamp(0.1 + 0.4 * (devotion(s, a, b) - 0.15), 0.1, 0.4);

/** "about 7 in 10" */
export const tenths = (p: number): string => { const n = Math.round(p * 10); return n <= 0 ? 'less than 1 in 10' : n >= 10 ? 'more than 9 in 10' : `about ${n} in 10`; };

const alive = (s: GameState, id: string) => { const n = s.personState.find(x => x.id === id)?.needs; return !!n && n.died == null && !n.taken && !n.left; };
export const parentsHome = (s: GameState, p: Person): Person[] => s.people.filter(x => p.parents?.includes(x.id) && alive(s, x.id));
/** Whether these two could make a home in town: a town that works, no child of theirs here, and the place would not be left short-handed. */
export function mayLeave(s: GameState, p: Person, c: Pick<Courting, 'b'>): boolean {
  const t = s.disaster.tracks;
  return !c.b && s.disaster.phase === 'peace' && t.law >= 0.5 && t.stores >= 0.5 && !s.people.some(k => k.parents?.includes(p.id) && alive(s, k.id)) && s.people.filter(x => !x.kid && !x.elder && alive(s, x.id)).length >= 3;
}

/** Word that sits with some of the household for a couple of months (the same fading note relatives leave, sim/kin.ts). */
export function mood(s: GameState, points: number, why: string, of: string[]): void { kinOf(s).strain.push({ at: s.clock.t, points, why, of }); }

/** The day the courtship has run its weeks: together, apart, or gone to town together. Only an answered one can end otherwise than in a wedding. */
export function courtshipEnd(s: GameState, p: Person, c: Courting): 'wed' | 'part' | 'leave' {
  const mate = c.b ? s.people.find(x => x.id === c.b) : c.with;
  if (!c.said || !mate) return 'wed';
  const u = mulberry32(s.seed * 5557 + c.since * 37 + Number(p.id.replace(/\D/g, '') || 0) * 11 + 5)();
  if (c.said === 'time') return u < partOdds(s, p, mate) ? 'part' : 'wed';
  if (c.said === 'warn') return mayLeave(s, p, c) && u < leaveOdds(s, p, mate) ? 'leave' : 'wed';
  return 'wed';
}

/** What an answered courtship leaves behind at the wedding: what they bring, how the house feels, how the parents and the newcomer stand. Returns the card, or null when the family had no say. */
export function weddingAfter(s: GameState, p: Person, mate: Person, c: Courting): Outcome | null {
  if (!c.said || c.said === 'let') return null;
  const folks = parentsHome(s, p).filter(x => x.id !== mate.id), lines: string[] = [];
  const cash = s.disaster.tracks.banks >= 0.5;
  if (c.said === 'warn') {
    mood(s, -5, `${p.first} married without a blessing`, [p.id, ...folks.map(x => x.id)]);
    for (const f of folks) bondsStrife(s, f.id, mate.id, 42);
    return { title: `${p.first} and ${mate.first} married anyway`, text: 'It was a short day with few people. They took the far end of the table that night, and nobody has found the right words yet.', tone: 'mixed', lines: ['They stay on the place.', folks.length ? `${mate.first} is at odds with ${folks.map(x => x.first).join(' and ')}. Time can mend it.` : 'The house is quiet about it.'] };
  }
  for (const f of folks) bondsMend(s, f.id, mate.id, 0, c.said === 'supper' && c.well ? 25 : c.said === 'time' ? 15 : 5);
  if (c.said === 'supper') {
    if (c.well) {
      s.stock.hardware += COURT.CHEST.hardware; s.stock.canned += COURT.CHEST.canned;
      mood(s, 4, `${p.first} and ${mate.first}'s wedding`, [p.id, mate.id]);
      lines.push(`${mate.first} brings a tool chest and a shelf of jars: ${materialCount('hardware', COURT.CHEST.hardware, MATERIALS.hardware.name)}, ${materialCount('canned', COURT.CHEST.canned, MATERIALS.canned.name)}.`);
      if (folks.length) lines.push(`${mate.first} is no stranger to ${folks.map(x => x.first).join(' and ')}.`);
    }
  } else {
    if (cash) { s.money += COURT.SAVED_USD; lines.push(`They put by $${COURT.SAVED_USD} while they waited, and it goes in the house account.`); }
    else { s.stock.canned += COURT.SAVED_CANNED; lines.push(`They put by ${materialCount('canned', COURT.SAVED_CANNED, MATERIALS.canned.name)} while they waited.`); }
    mood(s, 6, `${p.first} and ${mate.first} are sure of each other`, [p.id, mate.id]);
    lines.push('They took their time and they are sure. The house is easier for it.');
  }
  return { title: `${p.first} and ${mate.first} are married`, text: c.said === 'supper' && !c.well ? 'The supper was forgotten by the wedding. A long table in the yard, and everybody stayed until dark.' : 'A long table in the yard, clean shirts, and everybody stayed until dark.', tone: 'good', lines };
}

/** They parted. Returns the card. */
export function partedAfter(s: GameState, p: Person, mate: Pick<Person, 'first'> & { id?: string }): Outcome {
  mood(s, -4, `${p.first} and ${mate.first} parted`, [p.id]);
  return { title: `${p.first} and ${mate.first} have parted`, text: 'The weeks went by and so did the feeling. Nobody is to blame, and it is better known now than in a year.', tone: 'mixed', lines: [`${p.first} will be low for some weeks, and may meet someone else in time.`] };
}

/** A courtship the family ended: how long before the next (sim/lineage.ts asks). */
export const courtHeld = (s: GameState, pid: string): boolean => (s.lineage.courtRest?.[pid] ?? -1) > dayIndex(s.clock.t);
