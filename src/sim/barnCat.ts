/**
 * Barn cats (children, pets and elders, part 2; Standard rules). A cat is a small, opt-in good: it needs no care of its own
 * (it eats the mice and the scraps), keeps the sacks safer, and is a small comfort to the children. Pure; no runtime imports from
 * state (the pantry reads `miceFactor`, so this must not import back into it). State is the optional `GameState.cats`.
 */
import type { GameState } from './state';

export interface Cat { id: string; name: string; /** Day index of birth (can be before the game). */ born: number; died?: number }
export const CAT = { adultAt: 0.5, oldAt: 12, oneCat: 0.4, twoCats: 0.25, max: 3 } as const;
const NAMES = ['Biscuit', 'Pepper', 'Marigold', 'Tuck', 'Smoke', 'Juniper', 'Clementine', 'Mabel', 'Rye', 'Dumpling', 'Ash', 'Nutmeg'];

const dayOf = (s: Pick<GameState, 'clock'>) => Math.floor(s.clock.t);
export const livingCats = (s: Pick<GameState, 'cats'>): Cat[] => (s.cats ?? []).filter(c => c.died == null);
export const catAge = (s: Pick<GameState, 'clock'>, c: Cat): number => (dayOf(s) - c.born) / 365;

/** Bring a barn cat home (the shop delivers it). Returns the cat, or null when the place already has the most it will keep. */
export function adoptCat(s: GameState): Cat | null {
  const all = (s.cats ??= []);
  if (livingCats(s).length >= CAT.max) return null;
  const used = new Set(all.map(c => c.name));
  const free = NAMES.filter(n => !used.has(n));
  const name = (free.length ? free : NAMES)[(s.seed + all.length * 7) % (free.length ? free.length : NAMES.length)];
  const cat = { id: `cat${all.length + 1}`, name, born: dayOf(s) - Math.round(365 * (1 + (all.length % 3))) };
  all.push(cat);
  return cat;
}

/** What share of the usual mice loss still happens: no cat in the house is 1. Only Standard reads it. */
export function miceFactor(s: Pick<GameState, 'cats' | 'clock' | 'disaster'>): number {
  if ((s.disaster.difficulty ?? 'standard') !== 'standard') return 1;
  const n = livingCats(s).filter(c => catAge(s, c) >= CAT.adultAt).length;
  return n >= 2 ? CAT.twoCats : n === 1 ? CAT.oneCat : 1;
}
