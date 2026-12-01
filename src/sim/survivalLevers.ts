/** The famine card's four levers (the shop, the neighbors). Kept apart from survivalCards.ts so the daily step stays out of the shop's import graph. */
import type { GameState, OrderLine } from './state';
import { dayIndex } from './state';
import { foodLine, orderCost, placeOrder, prices, payWith, log } from './economy';
import { dailyNeed, foodDaysCovered, fundsOf, pantryTopUp } from './shopQuickBuy';
import { livingReserve } from './spendGuard';
import { applyFx, homeNeighbors } from './felt/cardFx';
import { mulberry32 } from './rng';
import { ensureSurvival, survivalOf, RATION_K, RATION_DAYS, QUOTA_DAYS, HELP_CANNED, HELP_STANDING, STRETCH_LINE, type FamineLever } from './survivalCards';

/** What buying ahead would order: food to a target of days, cut to a share of the spare cash. Null when the shop is shut, nothing is short or no cash. */
export function famineBuy(s: GameState): { lines: OrderLine[]; usd: number; days: number } | null {
  const how = payWith(s);
  if (!how) return null;
  const need = dailyNeed(s), funds = fundsOf(s), spare = Math.max(0, funds - livingReserve(funds)) * 0.6;
  if (need <= 0 || spare < 200) return null;
  const covered = foodDaysCovered(s, {});
  for (const target of [360, 270, 180, 120, 90]) {
    const units = pantryTopUp(need, covered, target);
    if (!units.length) return null;
    const lines = units.map(([id, n]) => foodLine(id, n)), usd = orderCost(lines, prices(s));
    if (usd <= spare) return { lines, usd, days: target };
  }
  return null;
}

export interface LeverRow { id: FamineLever; label: string; hint: string; why: string | null }

/** The four levers, with why one cannot be taken now. */
export function famineLevers(s: GameState): LeverRow[] {
  const sv = survivalOf(s), taken = sv?.card?.taken ?? [];
  const buy = famineBuy(s), home = homeNeighbors(s).length > 0;
  const usd = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
  return [
    { id: 'stretch', label: 'Stretch the rations', hint: `Everyone eats about 15 percent less for ten months. Costs a little morale each day; nothing to buy.`, why: taken.includes('stretch') ? 'Already taken.' : null },
    { id: 'quota', label: 'Set a hunt, fish and forage quota', hint: 'Hunting and fishing trips go out half again as often for five months. Costs rest and some morale.', why: taken.includes('quota') ? 'Already taken.' : null },
    { id: 'buy', label: buy ? `Buy ahead: food to ${buy.days} days (${usd(buy.usd)})` : 'Buy ahead', hint: 'Orders staples and cans now, before the price follows the harvest.', why: taken.includes('buy') ? 'Already taken.' : !payWith(s) ? 'The shop will not deliver now.' : buy ? null : 'Nothing to buy, or not enough cash above the reserve.' },
    { id: 'help', label: 'Ask the neighbors for a share', hint: `About ${HELP_CANNED} units of canned food from the near neighbor; they will remember you asked.`, why: taken.includes('help') ? 'Already taken.' : home ? null : 'No neighbor is left at home.' },
  ];
}

/** Take one lever (mutates the draft). Returns a log line, or `{ why }`. */
export function takeLever(s: GameState, id: FamineLever): { line: string } | { why: string } {
  const sv = ensureSurvival(s);
  if (!sv.card || sv.card.kind !== 'famine') return { why: 'No plan is waiting.' };
  const row = famineLevers(s).find(l => l.id === id);
  if (!row) return { why: 'No such step.' };
  if (row.why) return { why: row.why };
  const r = mulberry32(s.seed * 4219 + dayIndex(s.clock.t) * 7 + id.length);
  let line = '';
  if (id === 'stretch') { sv.ration = { k: RATION_K, until: s.clock.t + RATION_DAYS }; line = STRETCH_LINE; }
  else if (id === 'quota') { sv.quota = { until: s.clock.t + QUOTA_DAYS }; line = 'A hunt, fish and forage quota is on for the lean months.'; }
  else if (id === 'buy') {
    const b = famineBuy(s);
    if (!b || placeOrder(s, b.lines) === null) return { why: 'The shop cannot take that order now.' };
    line = `Bought ahead: food to ${b.days} days, ${'$' + Math.round(b.usd).toLocaleString('en-US')}.`;
  } else {
    applyFx(s, { k: 'stock', id: 'canned', n: HELP_CANNED }, r);
    applyFx(s, { k: 'standing', n: -HELP_STANDING }, r);
    line = 'The neighbors shared what they could spare.';
  }
  sv.card.taken.push(id);
  log(s, line);
  return { line };
}

