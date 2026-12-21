/**
 * The energy ledger (depth: power, tools and repair). Pure, reads only.
 *
 * Answers the sizing question before the first December: what do the panels make on a winter day against what the
 * place draws, how many days do the batteries cover the gap, how many days does the fuel cover it. Panels:
 * nameplate kW x `sunHours` at the solstice x 0.8 system losses (the same factors `balanceDay` uses), with a 0.8
 * gray-day haircut in winter. Hydro and wind are taken from yesterday's report as they came. The load is yesterday's
 * draw; the numbers are an honest estimate, not a promise.
 */
import { FUEL_L_PER_KWH, FUEL_UNIT_L, sunHours } from './utilities';
import { powerSummary, fmtKw } from './powerReport';
import type { GameState } from './state';

export const WINTER_DOY = 355, SUMMER_DOY = 172, GRAY_WINTER = 0.8, SYSTEM = 0.8;

export interface EnergyLedger {
  solarKw: number; loadKwh: number;
  summerKwh: number; winterKwh: number;
  /** Winter kWh a day the place must find elsewhere (0 when the panels carry it). */
  winterGapKwh: number;
  batteryKwh: number;
  /** Days the full batteries alone would cover the winter gap; null when there is no gap. */
  batteryDays: number | null;
  genKw: number;
  /** Days the fuel on hand would cover the winter gap by generator; null when there is no gap or no generator. */
  fuelDays: number | null;
  /** The one-line verdict, or null when there is nothing to size (no load yet). */
  verdict: string | null;
}

export function energyLedger(s: GameState): EnergyLedger {
  const ps = powerSummary(s), r = s.utilities.report;
  const extra = (r.hydroKwh ?? 0) + (r.windKwh ?? 0);
  const summer = ps.solarKw * sunHours(SUMMER_DOY) * SYSTEM + extra;
  const winter = ps.solarKw * sunHours(WINTER_DOY) * SYSTEM * GRAY_WINTER + extra;
  const load = r.drawKwh;
  const gap = Math.max(0, load - winter);
  const batteryDays = gap > 0.05 && ps.batteryKwh > 0 ? ps.batteryKwh * 0.8 / gap : null;
  const fuelL = Math.max(0, s.stock.fuel * FUEL_UNIT_L - s.utilities.fuelL);
  const fuelDays = gap > 0.05 && ps.genKw > 0 ? fuelL / (gap * FUEL_L_PER_KWH) : null;
  let verdict: string | null = null;
  if (load >= 0.5) {
    if (s.utilities.grid && ps.solarKw <= 0) verdict = 'All of it comes off the county grid; if the grid goes, nothing here makes power.';
    else if (gap <= 0.05) verdict = `The panels should carry a winter day (${fmtKw(winter)} made against ${fmtKw(load)} used).`;
    else {
      const cover = [batteryDays !== null ? `batteries ${batteryDays < 1 ? 'under a day' : `${Math.round(batteryDays)} day${Math.round(batteryDays) === 1 ? '' : 's'}`}` : null, fuelDays !== null ? `fuel on hand ${Math.floor(fuelDays)} day${Math.floor(fuelDays) === 1 ? '' : 's'}` : null].filter(Boolean).join(', ');
      verdict = `A winter day runs about ${fmtKw(gap)} kWh short of what the place uses${cover ? ` (covered: ${cover})` : ''}. More panels, more batteries, or less load before December.`;
    }
  }
  return { solarKw: ps.solarKw, loadKwh: load, summerKwh: summer, winterKwh: winter, winterGapKwh: gap, batteryKwh: ps.batteryKwh, batteryDays, genKw: ps.genKw, fuelDays, verdict };
}
