/**
 * Breeding lines (content depth, 2026-12-01). A herd that has been kept and bred on the same ground for years is not the same animal the
 * family bought: the does that kid easily, the cow that stays sound, the ewes that drop twins are the ones kept back. This module counts
 * the kept births of each kind (goat does, heifers) and turns them into a **line grade** 0 to 3:
 *
 *   births kept   0     6      16     30
 *   grade         0     1      2      3       (the names: a bought herd, a settled line, a good line, a named line)
 *
 *   Grade g gives         milk x (1 + 0.05 g)      (up to 15 percent more from does and cows)
 *                         sickness x (1 - 0.08 g)  (up to 24 percent fewer new cases)
 *
 * A line lives with its animals: when the last head of a kind is gone the line goes with them (a gentle rule: nothing is lost by a
 * healthy herd, nothing is kept by an empty barn). Outside blood (a bought head) does not raise a grade and does not lower one.
 * Pure; no random draws. The words are for the Farm tab and the Field Guide.
 */
import type { GameState } from './state';
import { herdOf } from './herd';
import type { Animal } from './livestock';

export interface Line { births: number }
export const LINE_AT: readonly number[] = [0, 6, 16, 30];
export const LINE_NAME: readonly string[] = ['a bought herd', 'a settled line', 'a good line', 'a named line'];
export const MILK_PER_GRADE = 0.05, SICK_PER_GRADE = 0.08;
/** Kinds that keep a line: the ones that are bred on the place. */
export const BRED: readonly Animal[] = ['goat', 'cow'];

export const linesOf = (s: GameState): Partial<Record<Animal, Line>> => (herdOf(s).lines ??= {});

export function gradeOf(births: number): number {
  let g = 0;
  for (let i = 1; i < LINE_AT.length; i++) if (births >= LINE_AT[i]) g = i;
  return g;
}
export const lineGrade = (s: GameState, a: Animal): number => gradeOf(s.farm?.herd?.lines?.[a]?.births ?? 0);
export const lineName = (s: GameState, a: Animal): string => LINE_NAME[lineGrade(s, a)];
export const milkFactor = (s: GameState, a: Animal): number => 1 + MILK_PER_GRADE * lineGrade(s, a);
export const sickFactor = (s: GameState, a: Animal): number => 1 - SICK_PER_GRADE * lineGrade(s, a);

/** A birth was kept (a doe, a heifer). Returns a log line when the grade rose. */
export function keepBirths(s: GameState, a: Animal, kept: number): string | null {
  if (kept <= 0 || !BRED.includes(a)) return null;
  const lines = linesOf(s), L = (lines[a] ??= { births: 0 }), before = gradeOf(L.births);
  L.births += kept;
  const after = gradeOf(L.births);
  if (after > before) return `The ${a === 'goat' ? 'goats' : 'cows'} are ${LINE_NAME[after]} now: easier birthing, better milk, fewer sick days.`;
  return null;
}
/** The empty barn forgets. */
export function forgetEmpty(s: GameState, a: Animal, n: number): void {
  if (n > 0) return;
  const lines = s.farm?.herd?.lines;
  if (lines && lines[a]) delete lines[a];
}
