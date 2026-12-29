/**
 * "Spend it now" and the pantry early warning (docs/DECISIONS.md 2026-12-01). Audit round 3: runs ended with $75k to $615k idle
 * and an empty shelf. Two pure, deterministic helpers for the What-to-do card:
 *
 *  1. `spendItPlan`: while the warning signs are up (the news has turned, the hit has not come) and the cash is large, one click buys a
 *     bundle priced to the cash: food to a target of days, water, a first-aid and plate kit, a first shotgun with a few boxes, and a hired
 *     guard. Food, water and kit come from the shop quick-buy planner (sim/shopQuickBuy.ts), which counts the stock, what is on order and
 *     what is installed, so pressing again buys no single twice. The gun and the guard go through the existing buy paths.
 *  2. `pantryOutlook`: about 90 days out, in any season, when the food on the shelf plus a cautious share of what the place will grow
 *     runs out before then.
 *
 * Nothing here changes a price, a delivery time or a gate; it only chooses what to ask the existing buy paths for. Capped by a share of
 * the spare cash (the living reserve is never touched).
 */
import { MATERIALS } from './materials';
import { foodLine, orderCost, payWith, placeOrder, prices } from './economy';
import { daysOfFood } from './needs';
import { produce } from './needs';
import { committedCrewWages, livingReserve, usdShort } from './spendGuard';
import { FOOD, type FoodItemId } from './pantry';
import { dailyNeed, fundsOf, pantryTopUp, planQuickBuy, foodDaysCovered } from './shopQuickBuy';
import { ammoLimit, ammoPrices, buyAmmo, buyGun, gunPrices, GUN, CALIBER, shopOpen, stateBan } from './armory';
import { GUARD_MONTH, guardCount, guardProblem, hireGuard } from './guards';
import { dayIndex, type GameState, type OrderLine } from './state';
import type { MaterialId } from './materials';
import { materialCount, pluralize } from './words';

/** The card shows only above this much in the account. */
export const SPEND_MIN_FUNDS = 15000;
/** Share of the spare cash (over the living reserve) the whole bundle may take. */
export const SPEND_SHARE = 0.5;
/** Of that, the share the shop goods (food, water, kit) may take; the rest is for the gun and the guard. */
export const SHOP_SHARE = 0.7;
/** The goods the bundle considers (all handled by the quick-buy rules: each single is bought once). */
export const BUNDLE_IDS: readonly MaterialId[] = ['water_jugs', 'water_filter', 'meds', 'hygiene', 'ifak', 'plate_carrier'];
export const GUN_MODEL = 'mossberg_500', GUN_BOXES = 4;

/** Days of food the bundle aims at, by cash. */
export const foodTargetDays = (funds: number): number => (funds >= 150_000 ? 270 : funds >= 50_000 ? 180 : funds >= 20_000 ? 120 : 90);

export interface SpendItPlan {
  /** Shop lines (goods and named foods) for one order. */
  lines: OrderLine[];
  foodDays: number;
  gun: boolean;
  guard: boolean;
  orderUsd: number;
  gunUsd: number;
  guardUsd: number;
  total: number;
  /** What it will buy, one phrase each, in order. */
  items: string[];
}

/** Is the card on offer now: the warning phase, cash large, someone delivering. */
export function spendItOpen(s: GameState): boolean {
  const d = s.disaster;
  if (!d.kind || d.phase !== 'warning' || s.clock.t >= d.hitAt) return false;
  if (s.ending && !s.ending.continued) return false;
  return !!payWith(s) && fundsOf(s) >= SPEND_MIN_FUNDS;
}

const spareOf = (s: GameState): number => {
  const funds = fundsOf(s), how = payWith(s);
  return Math.max(0, funds - livingReserve(funds) - (how === 'bank' ? committedCrewWages(s) : 0));
};

const gunCost = (s: GameState): number => Math.round(GUN[GUN_MODEL].price * gunPrices(s) * 1.08);
const ammoCost = (s: GameState): number => Math.round(CALIBER[GUN[GUN_MODEL].cal].price * GUN_BOXES * ammoPrices(s) * 1.08);

/** What one click would buy now, or null when there is nothing to buy (or the card is not open). Pure. */
export function spendItPlan(s: GameState): SpendItPlan | null {
  if (!spendItOpen(s)) return null;
  const funds = fundsOf(s), budget = Math.floor(spareOf(s) * SPEND_SHARE);
  if (budget < 1000) return null;
  // food, water and kit: the biggest food target the shop share of the budget covers
  const target = foodTargetDays(funds);
  let best: ReturnType<typeof planQuickBuy> | null = null, days = 0;
  for (const d of [target, 180, 120, 90, 60, 30]) {
    if (d > target) continue;
    const q = planQuickBuy(s, {}, {}, { ids: BUNDLE_IDS, horizonDays: 90, stayInBudget: true, foodDays: d });
    if (q.addedCost <= budget * SHOP_SHARE) { best = q; days = d; break; }
  }
  const lines: OrderLine[] = [], items: string[] = [];
  const bag = (q: NonNullable<typeof best>) => {
    for (const [m, qty] of Object.entries(q.add) as Array<[MaterialId, number]>) if (qty > 0) { lines.push({ material: m, qty }); items.push(materialCount(m, qty, MATERIALS[m].name)); }
    for (const [id, n] of Object.entries(q.food) as Array<[FoodItemId, number]>) if (n > 0) lines.push(foodLine(id, n));
  };
  if (best) bag(best);
  const foodLines = lines.filter(l => l.food);
  const orderUsd = lines.length ? orderCost(lines, prices(s)) : 0;
  if (foodLines.length) items.unshift(`food to about ${pluralize(days, 'day')}`);
  let left = budget - orderUsd;
  // a first gun (only when the house has none), then a hired guard, both from the bank
  const bank = payWith(s) === 'bank';
  let gun = false, gunUsd = 0;
  const g = s.armory, m = GUN[GUN_MODEL];
  if (bank && g.guns.length + g.pending.length === 0 && shopOpen(s) && !s.breakins?.prohibited && !stateBan(s, m) && GUN_BOXES <= ammoLimit(s)) {
    const c = gunCost(s) + ammoCost(s);
    if (c <= left && c <= s.money) { gun = true; gunUsd = c; left -= c; items.push(`a ${m.name} and ${GUN_BOXES} boxes of ${CALIBER[m.cal].name.split(' (')[0]}`); }
  }
  let guard = false, guardUsd = 0;
  if (bank && guardCount(s) === 0 && !guardProblem(s) && left >= GUARD_MONTH * 3 && s.money >= GUARD_MONTH + gunUsd) { guard = true; guardUsd = GUARD_MONTH; items.push(`a contract guard (${usdShort(GUARD_MONTH)} a month)`); }
  if (!lines.length && !gun && !guard) return null;
  return { lines, foodDays: foodLines.length ? days : 0, gun, guard, orderUsd, gunUsd, guardUsd, total: orderUsd + gunUsd + guardUsd, items };
}

/** One line for the card: what it will buy and the total. */
export const spendItText = (p: SpendItPlan): string => `Buys ${p.items.join(', ')}. Total ${usdShort(p.total)}.`;

/** Buy the bundle (mutates the draft). Null when done, else why not. */
export function applySpendIt(s: GameState): string | null {
  const p = spendItPlan(s);
  if (!p) return 'There is nothing to buy now.';
  if (p.lines.length && placeOrder(s, p.lines) === null) return 'The shop cannot take that order now.';
  if (p.gun) { const why = buyGun(s, GUN_MODEL); if (!why) buyAmmo(s, GUN[GUN_MODEL].cal, GUN_BOXES); }
  if (p.guard) hireGuard(s);
  return null;
}

// ── the pantry early warning ──

/** The horizon of the early warning, and the safety share of the expected harvest that counts. */
export const PANTRY_HORIZON = 90, HARVEST_TRUST = 0.8, PANTRY_STEP = 10;
/** The pantry is topped up to this many days from the warning row. */
export const PANTRY_TOPUP_DAYS = 120;

export interface PantryOutlook {
  /** Days of food on the shelf and on order, and the day (from now) the shelf and the trusted harvest run out (Infinity: not within the horizon). */
  shelfDays: number;
  runOutDays: number;
}

/** Food on hand plus a cautious share of the harvest the place will make, read forward in ten-day steps. */
export function pantryOutlook(s: GameState): PantryOutlook | null {
  const need = dailyNeed(s);
  if (need <= 0) return null;
  const shelf = foodDaysCovered(s, {});
  let kcal = Math.max(0, daysOfFood(s)) * need;
  for (const o of s.orders) if (o.status === 'ordered') for (const l of o.lines) if (l.food) kcal += FOOD[l.food].kcal * (l.n ?? 0);
  for (let d = 0; d < PANTRY_HORIZON; d += PANTRY_STEP) {
    const at = { ...s, clock: { ...s.clock, t: s.clock.t + d + PANTRY_STEP / 2 } } as GameState;
    kcal += produce(at) * PANTRY_STEP * HARVEST_TRUST - need * PANTRY_STEP;
    if (kcal < 0) return { shelfDays: shelf, runOutDays: d + PANTRY_STEP };
  }
  return { shelfDays: shelf, runOutDays: Infinity };
}

/** The warning row's facts, or null while the pantry is fine (or the game is too young to judge). */
export function pantryLow(s: GameState): { runOutDays: number; lines: OrderLine[]; usd: number } | null {
  if (dayIndex(s.clock.t) < 7 || s.disaster.phase === 'impact' || s.disaster.phase === 'survival') return null;
  const o = pantryOutlook(s);
  if (!o || o.runOutDays > PANTRY_HORIZON) return null;
  const need = dailyNeed(s), units = pantryTopUp(need, foodDaysCovered(s, {}), PANTRY_TOPUP_DAYS);
  const lines = units.map(([id, n]) => foodLine(id, n));
  return { runOutDays: o.runOutDays, lines, usd: lines.length ? orderCost(lines, prices(s)) : 0 };
}
