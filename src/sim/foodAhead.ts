/**
 * Days of food put by counting what is already on order (a month of staples on the truck is a month on the shelf for the card's purposes).
 * `needs.daysOfFood` counts the shelf only; `shopQuickBuy.foodDaysCovered` adds named foods in a cart or on order; this adds every ordered
 * food line, named or a staples crate. Pure.
 */
import { daysOfFood, FOODS, KCAL } from './needs';
import { dailyNeed } from './shopQuickBuy';
import type { GameState } from './state';

export function foodDaysAhead(s: GameState): number {
  const need = dailyNeed(s);
  if (need <= 0) return Infinity;
  let kcal = 0;
  for (const o of [...s.orders.filter(x => x.status === 'ordered'), ...(s.roadside ?? [])]) for (const l of o.lines) if ((FOODS as string[]).includes(l.material)) kcal += l.qty * KCAL[l.material as keyof typeof KCAL];
  return Math.max(0, daysOfFood(s)) + kcal / need;
}
