/**
 * Nag snooze (docs/review/PLAY_FINDINGS.md, "Persistent nags"): the calm, persistent lines on the What-to-do card and the Build tab
 * ("N people outside" with a motel button, "Only 1 day of food put by", a stuck order, the permit runner) can be put off for
 * seven days, and they hide by themselves while an order, a crew or a permit the player already set going deals with them.
 * Real emergencies (hunger already hurting, a raid) are never snoozable. Pure; the only saved state is `GameState.nagSnooze`
 * (nag id -> the game day it wakes again; optional, save v129).
 */
import { isHome } from './blueprints';
import { isFinished } from './construction';
import { onOrder } from './economy';
import { foodDaysCovered } from './shopQuickBuy';
import { FOOD_NUDGE_DAYS } from './spendGuard';
import type { GameState } from './state';

export type NagId = 'outside' | 'food' | 'stuck' | 'permit';
export const NAG_IDS: readonly NagId[] = ['outside', 'food', 'stuck', 'permit'];
/** Days a snooze lasts. */
export const SNOOZE_DAYS = 7;

/** The nag a row or suggestion id belongs to (`next:` / `alarm:` prefixes ignored), or null. */
export function nagOf(id: string): NagId | null {
  const k = id.replace(/^(next|alarm):/, '');
  switch (k) {
    case 'rent_shelter': return 'outside';
    case 'food': case 'pantry': case 'stock_food': return 'food';
    case 'stalled': return 'stuck';
    case 'rush_permit': return 'permit';
    default: return null;
  }
}

/** Is this nag put off right now? */
export const isSnoozed = (s: GameState, nag: NagId): boolean => (s.nagSnooze?.[nag] ?? -Infinity) > s.clock.t;

/** Put a nag off for SNOOZE_DAYS. Always succeeds (returns null, like the other draft operations). */
export function snoozeNag(s: GameState, nag: NagId): string | null {
  (s.nagSnooze ??= {})[nag] = s.clock.t + SNOOZE_DAYS;
  return null;
}

/** Drop snoozes that have run out, so the saved table never grows. */
export function pruneSnoozes(s: GameState): void {
  if (!s.nagSnooze) return;
  for (const k of Object.keys(s.nagSnooze)) if (!(s.nagSnooze[k] > s.clock.t)) delete s.nagSnooze[k];
  if (!Object.keys(s.nagSnooze).length) delete s.nagSnooze;
}

/** A home the player has set going: placed, not finished, and under review at the county, supplied, ordered for, started, or crewed. */
export function homeInFlight(s: GameState): boolean {
  const ordering = Object.values(onOrder(s)).some(n => (n ?? 0) > 0);
  return s.structures.some(st => isHome(st.kind) && !st.unplaced && !st.pre && !isFinished(st)
    && (st.permit === 'review' || st.supplied || st.stage > 0 || st.done > 0 || ordering || (s.crews ?? []).some(c => c.target === st.id)));
}

/** Something already in flight deals with this nag, so it is not shown (not a snooze: it comes back if the thing falls through). */
export function resolvedInFlight(s: GameState, nag: NagId): boolean {
  switch (nag) {
    case 'outside': return !!s.rental || homeInFlight(s);
    case 'food': return foodDaysCovered(s, {}) >= FOOD_NUDGE_DAYS;
    default: return false;
  }
}

/** The nag is hidden: snoozed, or something in flight covers it. */
export const nagHidden = (s: GameState, nag: NagId): boolean => isSnoozed(s, nag) || resolvedInFlight(s, nag);

/** The nag a row can be snoozed as. Hunger that is already hurting (an alarm-tone food card) never can. */
export const snoozable = (id: string, tone?: string): NagId | null => {
  const n = nagOf(id);
  return n && !(n === 'food' && tone === 'alarm') ? n : null;
};
