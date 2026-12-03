/**
 * What is left after the land, as a plain warning (new-game wizard). Below `LOW_CASH` the family can pay for a house,
 * a well and food but little else; below `TIGHT_CASH` the first month is a scramble. Pure; UI only, nothing is saved.
 */
export const LOW_CASH = 50_000;
export const TIGHT_CASH = 20_000;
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
    ? `Only ${usd} left after the land. That barely covers food and a roof: pick cheaper land or a bigger family budget.`
    : `${usd} left after the land. That is thin for a house, water and the first winter's food.`;
}
