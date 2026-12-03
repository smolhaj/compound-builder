/**
 * What is left after the land, as a plain warning (new-game wizard). Below `LOW_CASH` the family can pay for a house,
 * a well and food but little else; below `TIGHT_CASH` the first month is a scramble. Pure; UI only, nothing is saved.
 */
export const LOW_CASH = 50_000;
export const TIGHT_CASH = 20_000;

/** Closing costs as a share of the land price. */
export const CLOSING_COSTS = 0.03;
/** Closing costs on a land purchase (3% of the price), paid at the table before day one. */
export const closingCost = (price: number): number => Math.round(price * CLOSING_COSTS);
/**
 * Cash in hand on day zero: the family's budget less the land and its closing costs, times the difficulty's money factor.
 * The wizard shows exactly this number, and `newGame` starts with it.
 */
export const startCash = (budget: number, price: number, money = 1): number => Math.round((budget - price - closingCost(price)) * money);
export type LandCashTone = 'ok' | 'warn' | 'bad';

export function landCashTone(left: number): LandCashTone {
  return left < TIGHT_CASH ? 'bad' : left < LOW_CASH ? 'warn' : 'ok';
}

/** One line for the wizard, or null when there is nothing to warn about. */
export function landCashWarning(left: number): string | null {
  const t = landCashTone(left);
  if (t === 'ok') return null;
  const usd = `$${Math.max(0, Math.round(left)).toLocaleString('en-US')}`;
  return t === 'bad'
    ? `Only ${usd} left after the land and closing costs. That barely covers food and a roof: pick cheaper land or a bigger family budget.`
    : `${usd} left after the land and closing costs. That is thin for a house, water and the first winter's food.`;
}
