/**
 * The county fair's record (save v165, `GameState.fair`; absent: no fair yet). Types and the few reads other modules need, with no imports
 * from the rules, so anything may ask `atFair` or `metAtFair` without a cycle. The rules are in sim/countyFair.ts, the entries in
 * sim/fairEntries.ts.
 */
import type { GameState } from './state';

/** What can be entered: something the place really has or makes. */
export type EntryId = 'jar' | 'honey' | 'syrup' | 'cheese' | 'loaf' | 'blanket' | 'mittens' | 'candles' | 'knife' | 'pumpkin' | 'apples' | 'goat' | 'cow' | 'sheep' | 'pig' | 'rabbit' | 'hen';
/** 1 blue, 2 red, 3 white, 0 no ribbon. */
export type Place = 0 | 1 | 2 | 3;
/** What the family does with the afternoon. */
export type Stop = 'stalls' | 'news' | 'young' | 'look';

export interface Ribbon { year: number; entry: EntryId; place: 1 | 2 | 3; /** The maker, and the name as it was that day (it outlives them). */ pid: string; name: string; best?: boolean }
export interface FairPlan { go: boolean; entries: EntryId[]; /** Grown people left at home. */ stay: number }
export interface Judged { id: EntryId; pid: string; name: string; score: number; place: Place; /** The other entries on the table, best first. */ field: Array<{ name: string; score: number }>; best?: boolean }
export interface FairResult {
  year: number; day: number;
  entries: Judged[];
  /** Dollars: premiums won, the table sold, the gate and entry fees paid. */
  won: number; sold: number; paid: number;
  went: string[]; home: string[];
  stop: Stop;
  lines: string[];
  /** Years since the last fair, when this was the first after a collapse. */
  back?: number;
}
export interface FairState {
  /** The calendar year whose notice has been dealt with. */
  year: number;
  /** The day (index) of the coming fair; absent: none ahead. */
  at?: number;
  plan?: FairPlan;
  card?: { stage: 'notice' | 'stop' | 'result'; since: number };
  /** The family is at the fair today: who, which trucks, the afternoon they chose. */
  out?: { day: number; ids: string[]; cars: string[]; stop?: Stop; /** The entries as the judge saw them that morning, and what the gate and the fees took. */ judged: Judged[]; paid: number };
  last?: FairResult;
  ribbons: Ribbon[];
  /** Fairs the family went to; the last year the county held one; years in a row it did not. */
  went: number; held?: number; off: number;
  /** A collapse is why it was not held (the next one is told as the first after it). */
  fell?: boolean;
  /** Set while the coming fair is the first after a collapse: years since the last one. */
  back?: number;
  /** Things made up to the last time one was shown (a blanket is shown once). */
  shown: Partial<Record<EntryId, number>>;
  /** Champion services won: they count as breeding for kinds with no line of their own. */
  blood: Partial<Record<EntryId, number>>;
  /** Young people who met others at the fair: person -> the day. */
  met: Record<string, number>;
}
export const newFair = (): FairState => ({ year: 0, ribbons: [], went: 0, off: 0, shown: {}, blood: {}, met: {} });
export const fairOf = (s: GameState): FairState => (s.fair ??= newFair());

/** The party leaves at the start of the day (6 a.m.) and is back by evening. */
export const HOME_BY = 0.5;
/** At the fair right now: off the watch, off the work. */
export const atFair = (s: Pick<GameState, 'fair' | 'clock'>, pid: string): boolean => !!s.fair?.out && s.fair.out.ids.includes(pid);
/** A card of the fair is up: the clock holds. */
export const fairCard = (s: { fair?: FairState }): boolean => !!s.fair?.card;
/** Hook for courtship and apprentice cards: this person met other young people at a fair in the last `days` days. */
export const metAtFair = (s: Pick<GameState, 'fair' | 'clock'>, pid: string, days = 400): boolean => { const d = s.fair?.met[pid]; return d !== undefined && Math.floor(s.clock.t) - d <= days; };

/** The ribbons to hang at home, best first (the newest of a kind first), up to `n`. */
export function ribbonWall(s: { fair?: FairState }, n = 8): Array<'best' | 'blue' | 'red' | 'white'> {
  const r = [...(s.fair?.ribbons ?? [])].sort((a, b) => (b.best ? 1 : 0) - (a.best ? 1 : 0) || a.place - b.place || b.year - a.year).slice(0, n);
  return r.map(x => (x.best ? 'best' : x.place === 1 ? 'blue' : x.place === 2 ? 'red' : 'white'));
}
