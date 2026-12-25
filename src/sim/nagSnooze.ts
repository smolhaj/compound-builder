/**
 * Nag snooze (docs/review/PLAY_FINDINGS.md, "Persistent nags"): the calm, persistent lines on the What-to-do card and the Build tab
 * ("N people outside" with a motel button, "Only 1 day of food put by", a stuck order, the permit runner) can be put off for
 * seven days, and they hide by themselves while an order, a crew or a permit the player already set going deals with them.
 * Real emergencies (hunger already hurting, a raid) are never snoozable. Pure; the only saved state is `GameState.nagSnooze`
 * (nag id -> the game day it wakes again; optional, save v129).
 */
import { pluralize } from './words';
import { isHome } from './blueprints';
import { isFinished } from './construction';
import { onOrder } from './economy';
import { foodDaysAhead } from './foodAhead';
import { FOOD_NUDGE_DAYS } from './spendGuard';
import { FOOD_FOLD_DAYS, FOOD_NAG_KEY } from './foodNagKey';
import { log } from './economy';
import { dailyNeed } from './shopQuickBuy';
import { homeEta } from './homeEta';
import { rentalQuote } from './shelterBridge';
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

/** Days the thin shelf has been showing (0 until it is noticed). */
export const foodNagDays = (s: GameState): number => { const m = s.stalls?.[FOOD_NAG_KEY]; return m ? Math.max(0, Math.floor(s.clock.t - m.since)) : 0; };
/** The calm pantry line has run its course and folds away: after FOOD_FOLD_DAYS, and only while no warning is up (a red food card is never folded). */
/** (UX 120: not while the shelf is under 3 days, counting what is on order: the line stays until that is fixed, then folds.) */
export const foodNagFolded = (s: GameState): boolean => foodNagDays(s) >= FOOD_FOLD_DAYS && s.disaster.phase === 'peace' && foodDaysAhead(s) >= 3;

/**
 * Once a day (engine): remember when the thin shelf was first noticed, drop the memory when it is full again, and say once in the Log when the
 * line folds. Kept in the existing `stalls` table under `nag:food` (`noteStalls` carries it), so no new saved field.
 */
export function foodNagDay(s: GameState): void {
  const now = s.clock.t, thin = s.people.length > 0 && dailyNeed(s) > 0 && foodDaysAhead(s) < FOOD_NUDGE_DAYS;
  if (!thin) { if (s.stalls?.[FOOD_NAG_KEY]) delete s.stalls[FOOD_NAG_KEY]; return; }
  const was = s.stalls?.[FOOD_NAG_KEY];
  const m: NonNullable<GameState['stalls']>[string] = { since: was?.since ?? now, seen: now, ...(was?.folded ? { folded: true as const } : {}) };
  (s.stalls ??= {})[FOOD_NAG_KEY] = m;   // (not `said`: the store toasts a disaster line whenever a `said` flag appears)
  // (said on the day the line really folds: with under 3 days on the shelf the card keeps asking, and the Log must not say it stopped)
  if (!m.folded && foodNagFolded(s)) {
    m.folded = true;
    log(s, `The shelf is still thin (${pluralize(Math.max(0, Math.floor(foodDaysAhead(s))), 'day')} of food put by). The card stops asking; the Board and Supplies keep the count, and the shop has a month of staples whenever you want it.`);
  }
}

/** Days of waiting for the house after which sleeping outside is worth a motel, with the cash to pay for it twice over. */
export const MOTEL_WAIT_DAYS = 10;
/**
 * People sleep outside while the house is under way, it is a long wait, and the cash covers the motel for the whole wait with room to spare:
 * the rent card comes back even though a house is in flight (mood slides for a month outside). Pressing its button is the consent. Pure.
 */
export function motelWorthOffering(s: GameState): boolean {
  if (s.rental) return false;
  const eta = homeEta(s);
  if (!eta || eta.days < MOTEL_WAIT_DAYS) return false;
  const q = rentalQuote(s, 'motel');
  return s.money >= q.upfront + q.nightly * Math.min(eta.days, 90) * 2;
}

/** Something already in flight deals with this nag, so it is not shown (not a snooze: it comes back if the thing falls through). */
export function resolvedInFlight(s: GameState, nag: NagId): boolean {
  switch (nag) {
    case 'outside': return !!s.rental || (homeInFlight(s) && !motelWorthOffering(s));
    case 'food': return foodDaysAhead(s) >= FOOD_NUDGE_DAYS || foodNagFolded(s);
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
