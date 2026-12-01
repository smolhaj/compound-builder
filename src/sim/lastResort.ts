/**
 * Cash that matters (owner-requested 2026-12-01, after playtests found wiped runs holding $75,000 to $1.35 million and idle zombies at $1.0 million;
 * the repair bill was about 1 percent of a rich family's income). Two halves, pure and seeded; every number is on this page.
 *
 *  Weight of wealth  (all difficulties, from the second year)
 *    Reassessment    the county's appraisal of what is built scales the property tax: +25 % at $2 million of built value, capped at +50 %.
 *    Carrying cash   idle money above $150,000 costs 6 % a year (advisers, fees, shakedowns, inflation), billed each quarter and never more than
 *                    6 % of the excess; 12 % a year once the banks have failed (money buys less and everybody knows who has it), but not under a
 *                    standing, powered shell (sim/domeShelter.ts: the outside cannot reach those inside). Cozy pays half.
 *    Staff overhead  guards beyond the third cost 12 % of a wage on top (a second shift lead, insurance, a cook, gear).
 *  Last resort  (cash into survival, only once ordinary buying has failed, at punishing prices, each capped; Cozy pays 20 % less)
 *    Freight         30 days of canned food for the household from a hauler a long way off: 8 times the shelf price plus a $2,500 convoy fee,
 *                    delivered in 6 days, one in 20 days, six in a game. Only while the shop and the bank will not do it.
 *    Hired guns      a 30-day contract guard (sim/guards.ts, prepaid, never quits early, never a plant) at 3 times the agency month,
 *                    only when no agency is sending guards (the collapse), up to three at a time.
 *    Buy-out         a broker offers cash for a person held by a raider crew (sim/rescue.ts): $45,000 (savage x1.5, hard x1.2), one try a
 *                    person, 3 in 4 (savage 3 in 5) when they are still held; if it fails the money is gone and the crew will not deal again.
 */
import { MATERIALS } from './materials';
import { prices, payWith } from './economy';
import { log } from './economy';
import { GUARD_MONTH, failed, guardCount, hireGuard, mercProblem, permanentCollapse, wageDay } from './guards';
import { openCaptives, bringHome, LEAD_COLD, leadAge } from './rescue';
import { domeCover } from './domeShelter';
import { builtValue } from './moneySinks';
import { hasEstate } from './estate';
import { dayIndex, type GameState } from './state';
import { mulberry32 } from './rng';

export const REASSESS_PER_USD = 0.25 / 2_000_000, REASSESS_CAP = 0.5;
export const DRAG = { from: 150_000, rate: 0.06, rateCollapse: 0.12, cap: 0.06, startDay: 365, every: 91, cozy: 0.5 };
export const OVERHEAD = { free: 3, share: 0.12 };
export const FREIGHT = { mult: 8, fee: 2500, days: 30, kcalDay: 2000, wait: 6, cooldown: 20, max: 6 };
export const MERC = { mult: 3, days: 30, max: 3 };
export const BUYOUT = { base: 45_000, temper: { savage: 1.5, hard: 1.2, desperate: 1 } as Record<string, number>, p: { savage: 0.6, hard: 0.75, desperate: 0.75 } as Record<string, number> };
export const COZY_DISCOUNT = 0.8;

export interface WealthState {
  /** Dollars taken by the weight of wealth (reassessment is in the tax bill, not here), by kind. */
  dragPaid: number; overheadPaid: number;
  /** Last quarter billed (day index / 91). */
  quarter: number;
  /** Dollars and counts spent on the last resorts. */
  spent: number; freights: number; lastFreight: number;
  /** Food on the road: arrives on `day`. */
  inbound: Array<{ day: number; cases: number }>;
  mercs: number;
  /** People a broker was paid for (one try each). */
  bought: string[];
}
export const newWealth = (): WealthState => ({ dragPaid: 0, overheadPaid: 0, quarter: -1, spent: 0, freights: 0, lastFreight: -999, inbound: [], mercs: 0, bought: [] });
export const wealthOf = (s: GameState): WealthState => (s.wealth ??= newWealth());

const priceMult = (s: GameState): number => (hasEstate(s) ? COZY_DISCOUNT : 1);
const usd = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;

// ── the weight of wealth ──────────────────────────────────────────────────────────────────────

/** Multiplier on the property tax from what is built (1 to 1.5). */
export const reassessFactor = (s: GameState): number => 1 + Math.min(REASSESS_CAP, builtValue(s) * REASSESS_PER_USD);

/** The quarterly charge for idle cash (0 when under the line or in the first year). */
export function dragBill(s: GameState): number {
  if (dayIndex(s.clock.t) < DRAG.startDay) return 0;
  const excess = Math.max(0, s.money - DRAG.from);
  if (excess <= 0) return 0;
  const shell = !!domeCover(s);
  const yearly = (s.disaster.tracks.banks < 0.5 && !shell) ? DRAG.rateCollapse : DRAG.rate;
  return Math.round(Math.min(excess * DRAG.cap, excess * yearly / 4) * (hasEstate(s) ? DRAG.cozy : 1));
}

/** Daily wage overhead for the guards past the third (the hired guns pay their own way up front). */
export function overheadDay(s: GameState): number {
  const n = (s.guards?.staff ?? []).filter(g => g.until == null).length;
  return Math.round(Math.max(0, n - OVERHEAD.free) * wageDay(s) * OVERHEAD.share);
}

// ── the last resorts ──────────────────────────────────────────────────────────────────────────

/** Food from afar. */
export function freightCases(s: GameState): number {
  const living = s.personState.filter(p => p.needs.died == null).length;
  return Math.max(1, Math.ceil(living * FREIGHT.days * FREIGHT.kcalDay / 6000));
}
export const freightQuote = (s: GameState): number => Math.round((freightCases(s) * (MATERIALS.canned.price ?? 38) * prices(s) * FREIGHT.mult + FREIGHT.fee) * priceMult(s));
export function freightProblem(s: GameState): string | null {
  const w = wealthOf(s), day = dayIndex(s.clock.t);
  if (s.clock.t < s.disaster.hitAt) return 'the shops are open: order it the ordinary way';
  if (payWith(s) !== null && s.disaster.tracks.stores >= 0.5) return 'the shops and the bank still work: order it the ordinary way';
  if (w.freights >= FREIGHT.max) return 'no hauler will make another run';
  if (w.inbound.length) return 'a convoy is already on the road';
  if (day - w.lastFreight < FREIGHT.cooldown) return `the last convoy was ${day - w.lastFreight} days ago: wait ${FREIGHT.cooldown - (day - w.lastFreight)} more`;
  if (s.money < freightQuote(s)) return 'not enough money';
  return null;
}
export function buyFreight(s: GameState): string | null {
  const why = freightProblem(s);
  if (why) return why;
  const w = wealthOf(s), day = dayIndex(s.clock.t), cost = freightQuote(s), cases = freightCases(s);
  s.money -= cost; w.spent += cost; w.freights++; w.lastFreight = day;
  w.inbound.push({ day: day + FREIGHT.wait, cases });
  log(s, `A hauler took ${usd(cost)} up front for ${cases} cases of canned food, ${FREIGHT.wait} days out. He was clear that he does not come twice for the same money.`);
  return null;
}

/** Hired guns. */
export const mercQuote = (s: GameState): number => Math.round(GUARD_MONTH * MERC.mult * priceMult(s));
export function mercHireProblem(s: GameState): string | null {
  if (!(failed(s) || permanentCollapse(s))) return 'an agency is still sending guards: hire one the ordinary way';
  const on = (s.guards?.staff ?? []).filter(g => g.until != null).length;
  if (on >= MERC.max) return `${MERC.max} hired guns is all that will come`;
  const why = mercProblem(s);
  if (why) return why;
  if (s.money < mercQuote(s)) return 'not enough money';
  return null;
}
export function hireMerc(s: GameState): string | null {
  const why = mercHireProblem(s);
  if (why) return why;
  const cost = mercQuote(s), before = guardCount(s);
  if (hireGuard(s, { days: MERC.days })) return 'no room on the roster';
  const g = s.guards.staff[s.guards.staff.length - 1];
  s.money -= cost; const w = wealthOf(s); w.spent += cost; w.mercs++;
  log(s, `${g.name}, an ex-contractor, took ${usd(cost)} for ${MERC.days} days on the gate (${String(g.shift).padStart(2, '0')}:00 to ${String((g.shift + 8) % 24).padStart(2, '0')}:00). Paid in full up front; he leaves when the month is out. (${before + 1} on the roster.)`);
  return null;
}

/** Buying a person back. */
export function buyoutQuote(s: GameState, pid: string): number {
  const c = openCaptives(s).find(x => x.pid === pid);
  return c ? Math.round(BUYOUT.base * (BUYOUT.temper[c.temper] ?? 1) * priceMult(s)) : 0;
}
export function buyoutProblem(s: GameState, pid: string): string | null {
  if (wealthOf(s).bought.includes(pid)) return 'a broker has already tried';
  const c = openCaptives(s).find(x => x.pid === pid);
  if (!c) return 'no one to buy back';
  if (c.known === 'dead') return 'they are known dead';
  if (wealthOf(s).bought.includes(pid)) return 'a broker has already tried';
  if (s.rescue?.raid && !s.rescue.raid.resolved && s.rescue.raid.captive === pid) return 'a party is out there now';
  const l = c.leads.filter(x => !x.far).pop();
  if (!l || leadAge(s, l) > LEAD_COLD) return 'a broker needs a lead on where they are';
  if (s.money < buyoutQuote(s, pid)) return 'not enough money';
  return null;
}
export function buyOut(s: GameState, pid: string): string | null {
  const why = buyoutProblem(s, pid);
  if (why) return why;
  const c = openCaptives(s).find(x => x.pid === pid)!, w = wealthOf(s), cost = buyoutQuote(s, pid);
  s.money -= cost; w.spent += cost; w.bought.push(pid);
  const name = s.people.find(p => p.id === pid)?.first ?? 'them';
  const r = mulberry32(s.seed * 3571 + dayIndex(s.clock.t) * 11 + pid.length * 7 + pid.charCodeAt(pid.length - 1));
  const ok = c.status === 'held' && r() < (BUYOUT.p[c.temper] ?? 0.7);
  if (ok) { log(s, `A broker took ${usd(cost)} and came back with ${name}.`); bringHome(s, c, 'ransom'); return null; }
  c.deals = false;
  log(s, `A broker took ${usd(cost)} and came back with nothing. The crew will not deal with him again.`);
  return null;
}

// ── once a day ────────────────────────────────────────────────────────────────────────────────

/** Deliveries land, the quarter's carrying cost and the guard overhead are paid. Returns log lines. */
export function wealthDay(s: GameState): string[] {
  const out: string[] = [], w = wealthOf(s), day = dayIndex(s.clock.t);
  for (const d of [...w.inbound]) if (day >= d.day) {
    w.inbound = w.inbound.filter(x => x !== d);
    s.stock.canned = (s.stock.canned ?? 0) + d.cases;
    out.push(`The convoy came through: ${d.cases} cases of canned food at the gate.`);
  }
  const oh = overheadDay(s);
  if (oh > 0 && s.money > 0) { const pay = Math.min(oh, s.money); s.money -= pay; w.overheadPaid += pay; }
  const q = Math.floor(day / DRAG.every);
  if (q > w.quarter) {
    w.quarter = q;
    const bill = dragBill(s);
    if (bill > 0) { s.money -= bill; w.dragPaid += bill; out.push(`The quarter's cost of carrying cash: ${usd(bill)} (fees, advisers, favors and what it buys less of).`); }
  }
  return out;
}
