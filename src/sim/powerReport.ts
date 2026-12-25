/**
 * What the Utilities tab says about power: kW made, used and stored in numbers people can read,
 * and why the sun is not reaching the batteries when it is not (the playtest's "batteries 0 % for
 * 1,900 days with solar made"). Pure.
 *
 *  Installed  the nameplate kW of every working array (a 20 kW farm is the benchmark) and the kWh
 *             of every working battery.
 *  Yesterday  made / used / stored; the sun that was made and wasted (no cable to a load, a full
 *             bank, no battery on the grid-tied place).
 *  Islands    a source or bank not on a cable (sim/hookups.ts says which and what to do); equipment
 *             standing together shares a bus (utilities.ts `joinBank`), so an array and the battery
 *             container beside it count as one bank.
 */
import { isFinished } from './construction';
import type { GameState } from './state';
import { BANK_KINDS, plant, UTILITY } from './utilities';
import { needsHookup } from './hookups';
import { KIT } from '../game/buildkit/kit';
import { once } from './readOnce';

/** One decimal, no trailing noise: 4.8, 20, 0.4 (never 4.800000000000001). */
export const fmtKw = (x: number): string => {
  const v = Math.round(x * 10) / 10;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
};

export interface PowerProblem { id: string; building: string; text: string }

export interface PowerSummary {
  /** Nameplate kW of working arrays, kWh of working batteries, the generator's kW. */
  solarKw: number; batteryKwh: number; genKw: number;
  /** Yesterday, kWh: made (solar + generator), used by the loads, wasted, and the battery's charge now. */
  madeKwh: number; usedKwh: number; wastedKwh: number; storedKwh: number;
  /** Sold back to the co-op yesterday (kWh) and what it paid (dollars): net metering while the grid is up. */
  exportKwh: number; creditUsd: number;
  /** Battery charge 0–100 (whole percent). */
  batteryPct: number;
  /** A bank of panels, batteries or a generator joined to a cable or to each other counts as a bank. */
  banks: number;
  problems: PowerProblem[];
  /** One short line for the top of the section, or null when all is well. */
  headline: string | null;
}

export const powerSummary = (s: GameState): PowerSummary => once(s, 'powerSummary', () => powerSummaryNow(s));
function powerSummaryNow(s: GameState): PowerSummary {
  const u = s.utilities, r = u.report;
  const fin = s.structures.filter(isFinished);
  const working = fin.filter(st => !u.fried.includes(st.id));
  const solarKw = working.reduce((a, st) => a + (UTILITY[st.kind]?.solarKw ?? 0), 0);
  const batteryKwh = working.reduce((a, st) => a + (UTILITY[st.kind]?.batteryKwh ?? 0), 0) * (1 - u.batteryFade);
  const genKw = working.reduce((a, st) => a + (UTILITY[st.kind]?.genKw ?? 0), 0);
  const p = plant(s);
  // which sources and banks are not on a cable is sim/hookups.ts's job; this reads its answer
  const problems: PowerProblem[] = needsHookup(s).filter(h => h.kind === 'power_link').map(h => ({ id: h.id, building: h.name, text: `${KIT[h.name]?.name ?? h.name}: ${h.todo}` }));
  const made = r.solarKwh + r.genKwh, wasted = r.wastedKwh ?? 0;
  let headline: string | null = null;
  if (problems.length) headline = problems[0].text;
  else if (wasted >= 1 && made > 0) headline = `${fmtKw(wasted)} kWh made yesterday went unused: ${batteryKwh > 0 ? 'the batteries were full' : 'there is no battery to take it'}. More batteries or more loads would use it.`;
  else if (batteryKwh > 0 && u.batteryKwh < 0.5 && made < 0.1 && solarKw > 0) headline = 'The batteries are flat and the sun was thin yesterday.';
  return {
    solarKw, batteryKwh, genKw,
    madeKwh: made, usedKwh: r.drawKwh, wastedKwh: wasted, exportKwh: r.exportKwh ?? 0, creditUsd: r.creditUsd ?? 0, storedKwh: u.batteryKwh,
    batteryPct: batteryKwh > 0 ? Math.round(Math.min(1, u.batteryKwh / batteryKwh) * 100) : 0,
    banks: new Set(p.nodes.filter(n => BANK_KINDS.includes(n.kind)).map(n => p.power.get(n.id))).size,
    problems, headline,
  };
}
