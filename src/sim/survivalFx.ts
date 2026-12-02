/** The survival cards' saved state and the two levers the daily food and hunting steps read (a leaf module: needs.ts and wildfood.ts import it). */
import type { GameState } from './state';

export type SurvivalKind = 'small' | 'famine';
export type FamineLever = 'stretch' | 'quota' | 'buy' | 'help';

export interface SurvivalFx {
  /** The year (days since the hit / 365) the small-family card last came up, and the famine card. */
  smallYear?: number;
  famineYear?: number;
  /** Clock day the last famine card was raised (a shelf running out within a month raises a second one in the same year after FAMINE_AGAIN_DAYS). */
  famineAt?: number;
  /** The card on screen (the clock holds while it is up). */
  card?: { kind: SurvivalKind; since: number; year: number; taken: FamineLever[] };
  /** Rations stretched: share of the daily need eaten (0.85), until a day. */
  ration?: { k: number; until: number };
  /** A hunt / fish / forage quota until a day. */
  quota?: { until: number };
}

export const RATION_K = 0.85, RATION_DAYS = 300, QUOTA_DAYS = 150, QUOTA_BOOST = 1.5;

export const survivalOf = (s: Pick<GameState, 'disaster'>): SurvivalFx | undefined => s.disaster?.fx?.survival as SurvivalFx | undefined;
export function ensureSurvival(s: Pick<GameState, 'disaster'>): SurvivalFx {
  const d = s.disaster;
  d.fx ??= {};
  return (d.fx.survival ??= {}) as SurvivalFx;
}
export const survivalCardPending = (s: Pick<GameState, 'disaster'>): boolean => !!survivalOf(s)?.card;

/** The share of the daily need the household eats now (1 unless rations are stretched). Read by needs.ts. */
export function rationK(s: Pick<GameState, 'disaster' | 'clock'>): number {
  const r = survivalOf(s)?.ration;
  return r && s.clock.t < r.until ? r.k : 1;
}
/** The hunting / fishing multiplier while a quota is on. Read by wildfood.ts. */
export function quotaBoost(s: Pick<GameState, 'disaster' | 'clock'>): number {
  const q = survivalOf(s)?.quota;
  return q && s.clock.t < q.until ? QUOTA_BOOST : 1;
}

