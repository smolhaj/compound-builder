/**
 * How the family treats its drinking water (the leaf of sim/purify.ts: types and the reads other modules need,
 * so sanitation, medical and water do not import the daily step). Pure.
 *
 * `auto` is the old rule (any filter, a filtration shed or a stick of firewood in stock counts as treated, for
 * free); Cozy and Hardcore start there. Standard starts on `boil`: water that might be fouled is boiled when
 * there is fuel, at a firewood cost, and the family falls back to a filter, bleach or the sun when there is
 * not. The player can pick any method, or none, on the Water page.
 */
import { dayIndex, type GameState } from './state';

export type WaterMethod = 'auto' | 'boil' | 'filter' | 'bleach' | 'sun' | 'none';
export const WATER_METHODS: readonly WaterMethod[] = ['boil', 'filter', 'bleach', 'sun', 'none'];
export const METHOD_LABEL: Record<WaterMethod, string> = { auto: 'Automatic', boil: 'Boil it', filter: 'Filter it', bleach: 'Bleach it', sun: 'Sun it', none: 'Do not treat' };

export interface WaterCare {
  /** The method the family prefers (absent: Standard boils, Cozy and Hardcore keep the old rule). */
  method?: WaterMethod;
  /** Day index of the last treatment. */
  day: number;
  /** What was done today: a method, `shed`, `clean` (nothing needed treating) or `none` (nothing could be done). */
  used: WaterMethod | 'shed' | 'clean';
  /** Share of today's water risk the treatment took out (0–1). */
  cut: number;
  /** Today's source risk (0–1), for the readout. */
  risk: number;
  /** Face cords of firewood boiled away this year, and the year. */
  wood?: number;
  year?: number;
}
export const newWaterCare = (): WaterCare => ({ day: -1, used: 'clean', cut: 0, risk: 0 });
export const waterCareOf = (s: GameState): WaterCare => (s.waterCare ??= newWaterCare());

/** The method in force: the player's pick, else boiling on Standard and the old rule elsewhere. */
export const waterMethod = (s: GameState): WaterMethod => s.waterCare?.method ?? (s.disaster.difficulty === 'standard' ? 'boil' : 'auto');
export const isAuto = (s: GameState): boolean => waterMethod(s) === 'auto';
/** Share of today's water risk still there after treatment (1: untreated). Only for the new rule. */
export function riskLeft(s: GameState): number {
  const c = s.waterCare;
  if (c && c.day === dayIndex(s.clock.t)) return 1 - c.cut;
  // today's treatment has not run yet (the daily step runs first in the engine): what the stock would do
  if (s.structures.some(x => x.kind === 'filtration_shed' && x.stage >= 5)) return 0.01;
  const m = waterMethod(s);
  if (m === 'none' || m === 'sun' || m === 'auto') return 1;
  const ok = (m === 'boil' && s.stock.firewood >= 0.05) || (m === 'filter' && s.stock.water_filter >= 0.01) || (m === 'bleach' && (s.stock.water_bleach ?? 0) >= 0.01)
    || s.stock.water_filter >= 0.01 || s.stock.firewood >= 0.05;
  return ok ? 0.1 : 1;
}

/** The creek water the family hauls, daily chance of dysentery with no treatment (before the difficulty scaling in medical.ts). */
export const CREEK_DAILY = 0.006;
/** The old rule's idea of treated: a filter, a filtration shed or fuel on hand. */
export const legacyTreated = (s: GameState): boolean => s.stock.water_filter >= 0.01 || s.structures.some(x => x.kind === 'filtration_shed' && x.stage >= 5) || s.stock.firewood >= 0.05;
/** Today's chance of dysentery from hauled creek water (0 when it is not hauled or is treated). */
export function creekDaily(s: GameState): number {
  if (!s.utilities.hauling) return 0;
  if (isAuto(s)) return !s.structures.some(x => x.kind === 'filtration_shed' && x.stage >= 5) && s.stock.water_filter < 0.01 && s.stock.firewood < 0.05 ? CREEK_DAILY : 0;
  return CREEK_DAILY * riskLeft(s);
}
