/**
 * Standing orders: the partial-autopilot slope (docs/DECISIONS.md 2026-11-30). Playtests showed two cliffs: a family whose player does nothing
 * starved by day 75 to 126, and one who builds and then acts rarely lost the stores, the pump and the seed one at a time with nothing between
 * "fully played" and "abandoned". A household can now be put on a standing policy, and neglect costs a slice of the output instead of all of it:
 *
 *   off         the default: nothing is done for you.
 *   caretaker   restocks the pantry (staples, soap and paper, firewood in cold weather) from the shop once a week, to about two weeks of food.
 *   steward     all of that, to about a month of food, plus: seed ahead of the sowing window, spare hardware kits and the spare pump, the pump and
 *               the fried part put right when the kit is on the shelf, the chimney swept in the fall, and a hired hand (a few person-hours a day at
 *               a fraction of a family member's pace) on whatever crop or repair chore has fallen behind.
 *
 * It is deliberately worse than playing: the pantry target is a month, not a year; every order carries a service fee; the hand works at 60 percent
 * pace and is paid; the whole routine runs on a monthly budget (a share of the cash beyond the living reserve) and stops when the shop and the bank
 * stop (it is a shopping list, not a miracle); and it never starts a building, answers a card or fights. The active bot still wins on every
 * measure (src/sim/autopilot.test.ts, scripts/playtest.test.ts LAPSE). Pure and seeded (no randomness at all); the engine calls `autopilotDay` once a day.
 */
import { householdsOf } from './quarters';
import { addChoreWork, dailyOf, type Duty } from './daily';
import { orderCost, orderProblem, payWith, placeOrder, prices } from './economy';
import { daysOfFood, wholeFoodDays, KCAL, needOf } from './needs';
import { firewoodLead } from './heating';
import { livingReserve, committedCrewWages } from './spendGuard';
import { repairPump, replaceFried, SPARE_FOR } from './utilities';
import { SWEEP_USD, sweepChimney, chimneyState } from './upkeep';
import { calendarOf, dayIndex, type GameState, type OrderLine } from './state';
import { sowWindow } from './crops';
import { answerAsk, answerProblem, safeAnswer, type AskKind } from './weekAsk';
import { usdShort as fmtUsd } from './spendGuard';

export type AutoPolicy = 'off' | 'caretaker' | 'steward';
export const AUTO_POLICIES: readonly AutoPolicy[] = ['off', 'caretaker', 'steward'];
export const POLICY_NAME: Record<AutoPolicy, string> = { off: 'Off', caretaker: 'Caretaker', steward: 'Steward' };
export const POLICY_HINT: Record<AutoPolicy, string> = {
  off: 'Nothing is done for you.',
  caretaker: 'Once a week, restocks food, soap and paper and (in cold weather) firewood from the shop, to about two weeks of food. Stops when the shop does.',
  steward: 'Everything the caretaker does, to a month of food, plus seed before the sowing window, spare hardware kits, pump and part repairs, the fall chimney sweep, and a hired hand on whichever crop or repair chore has fallen behind.',
};

/** Days of food the standing order keeps on the shelf (a prepper keeps 365). */
export const FOOD_DAYS: Record<AutoPolicy, number> = { off: 0, caretaker: 14, steward: 28 };
/** Once the warning signs are up (the news turns) the routine stocks deeper, still far under a prepper's year. */
export const WARNING_DAYS: Record<AutoPolicy, number> = { off: 0, caretaker: 45, steward: 90 };
/** Rich households stock deeper (2026-12-01): the warning-time target by cash in the open account, and a deeper peacetime floor from $100k. */
export const RICH_WARNING_DAYS: ReadonlyArray<{ cash: number; caretaker: number; steward: number }> = [{ cash: 50_000, caretaker: 120, steward: 180 }, { cash: 150_000, caretaker: 180, steward: 270 }];
export const RICH_PEACE_DAYS: ReadonlyArray<{ cash: number; caretaker: number; steward: number }> = [{ cash: 100_000, caretaker: 45, steward: 60 }, { cash: 300_000, caretaker: 90, steward: 120 }];
const richCash = (s: GameState): number => { const how = payWith(s); return how === 'bank' ? s.money : how === 'cash' ? s.fin.cash : Math.max(s.money, s.fin.cash); };
export function foodDays(s: GameState, p: AutoPolicy): number {
  if (p === 'off') return 0;
  const cash = richCash(s);
  if (s.disaster.kind && s.clock.t >= s.disaster.warnAt) {
    let d = WARNING_DAYS[p];
    for (const r of RICH_WARNING_DAYS) if (cash >= r.cash) d = Math.max(d, r[p]);
    return d;
  }
  let d = FOOD_DAYS[p];
  for (const r of RICH_PEACE_DAYS) if (cash >= r.cash) d = Math.max(d, r[p]);
  return d;
}
/** Every standing order costs this much more than the same order placed by hand (the service and rush fee). */
export const SERVICE_FEE = 0.12;
/** Share of the cash beyond the living reserve the routine may spend in 30 days. */
export const BUDGET_SHARE: Record<AutoPolicy, number> = { off: 0, caretaker: 0.08, steward: 0.14 };
/** A month's budget is never less than this (a poor family still gets its flour). */
export const BUDGET_FLOOR = 900;
/** Days between restocking visits. */
export const RESTOCK_EVERY = 7;
/** The hired hand: person-hours a day across the households on steward, the pace relative to a family member, and the hourly wage. */
export const HAND_HOURS = 4;
export const HAND_PACE = 0.6;
export const HAND_WAGE = 18;
/** The hand only goes where a chore has fallen this far behind (the family keeps what it keeps up). */
export const HAND_FROM = 40;
/** Cold-weather firewood: below this many cords on the pile the routine orders a few more. */
export const WOOD_MIN = 3;
export const WOOD_BUY = 5;
/** Once the warning signs are up the routine lays in the winter ahead before the shop closes (sim/heating.ts `firewoodLead`), up to this many cords at a visit. */
export const WOOD_WARN_CAP = 24;
/** The routine keeps this many hardware kits and (with a drilled well) one spare pump. */
export const KITS = 2;

/** The steward's answer to each weekly ask: keep the house in repair and put food by. */
export const STEWARD_ANSWER: Record<AskKind, string> = { ration: 'keep', repair: 'fix', preserve: 'can', town_trip: 'stock_up', crew: 'day', boundary: 'survey', dispute: 'settle', major_repair: 'replace', woodpile: 'buy', supper: 'go', lessons: 'lamp' };

export interface AutopilotState {
  /** The default policy for any household without its own. */
  policy: AutoPolicy;
  /** Per household (id of its first member): own policy. */
  byHousehold: Record<string, AutoPolicy>;
  /** Day the routine last shopped, the day its 30-day window opened and what it spent in the window. */
  lastShop: number;
  windowStart: number;
  windowSpent: number;
  /** Lifetime totals (the panel's receipt). */
  spent: number;
  handHours: number;
  orders: number;
  fixes: number;
  /** Last thing it said it did (one line on the panel). */
  note?: string;
}
export const newAutopilot = (): AutopilotState => ({ policy: 'off', byHousehold: {}, lastShop: -99, windowStart: 0, windowSpent: 0, spent: 0, handHours: 0, orders: 0, fixes: 0 });
export const autopilotOf = (s: GameState): AutopilotState => (s.autopilot ??= newAutopilot());

const rank = (p: AutoPolicy): number => AUTO_POLICIES.indexOf(p);

/** A household's policy (its own, else the default). */
export function policyOf(s: GameState, householdId: string): AutoPolicy {
  const a = s.autopilot;
  return a ? a.byHousehold[householdId] ?? a.policy : 'off';
}

/** Set the default (no household id) or one household's policy. Returns an error text or null. */
export function setAutopilot(s: GameState, policy: AutoPolicy, householdId?: string): string | null {
  if (!AUTO_POLICIES.includes(policy)) return 'unknown policy';
  const a = autopilotOf(s);
  if (!householdId) { a.policy = policy; a.byHousehold = {}; return null; }
  if (!householdsOf(s.people).some(h => h.id === householdId)) return 'no such household';
  a.byHousehold[householdId] = policy;
  return null;
}

export interface Cover { /** Living people on caretaker or better, and on steward. */ care: number; steward: number; all: number; /** Kcal a day of those on each policy. */ careKcal: number; stewardKcal: number; /** The food target in kcal: each person's day times their policy's days. */ foodKcal: number; heads: number }

/** Who the routine covers: living people by their household's policy. */
export function coverOf(s: GameState): Cover {
  const alive = new Set(s.personState.filter(ps => ps.needs.died == null && !ps.needs.left).map(ps => ps.id));
  const living = s.people.filter(p => alive.has(p.id));
  const c: Cover = { care: 0, steward: 0, all: living.length, careKcal: 0, stewardKcal: 0, foodKcal: 0, heads: 0 };
  if (!s.autopilot || !living.length) return c;
  for (const h of householdsOf(living)) {
    const pol = policyOf(s, h.id);
    if (pol === 'off') continue;
    for (const p of h.members) {
      const k = needOf(p);
      c.care++; c.heads++;
      c.careKcal += k;
      c.foodKcal += k * foodDays(s, pol);
      if (pol === 'steward') { c.steward++; c.stewardKcal += k; }
    }
  }
  return c;
}

/** True when any living household is on a standing policy. */
export const autopilotOn = (s: GameState): boolean => !!s.autopilot && coverOf(s).care > 0;

/** Cash the routine may still spend this window, never taking the account under the living reserve. */
export function budgetLeft(s: GameState, level: AutoPolicy): number {
  const a = autopilotOf(s), how = payWith(s);
  if (!how) return 0;
  const cash = how === 'bank' ? s.money : s.fin.cash;
  const spare = Math.max(0, cash - livingReserve(cash) - (how === 'bank' ? committedCrewWages(s) : 0));
  const cap = Math.max(BUDGET_FLOOR, Math.round(spare * BUDGET_SHARE[level]));
  return Math.max(0, Math.min(cap - a.windowSpent, spare));
}

const pendingOf = (s: GameState): Record<string, number> => {
  const p: Record<string, number> = {};
  for (const o of s.orders) if (o.status === 'ordered') for (const l of o.lines) p[l.material] = (p[l.material] ?? 0) + l.qty;
  return p;
};

/** What the routine would order today for the covered households (pure; no spending). */
export function shoppingList(s: GameState, cov: Cover = coverOf(s)): OrderLine[] {
  if (cov.care === 0) return [];
  const lines: OrderLine[] = [];
  const pend = pendingOf(s), st = s.stock as unknown as Record<string, number>;
  const have = (m: string) => (st[m] ?? 0) + (pend[m] ?? 0);
  const add = (material: string, qty: number) => { if (qty > 0) lines.push({ material, qty: Math.ceil(qty) } as OrderLine); };
  // food: staples to the policy's days (what is already put by counts, kcal for kcal)
  const kcalHave = s.stock.staples * KCAL.staples + s.stock.canned * KCAL.canned + (pend.staples ?? 0) * KCAL.staples;
  if (kcalHave < cov.foodKcal) add('staples', (cov.foodKcal - kcalHave) / KCAL.staples);
  // soap and paper: a month a head
  if (have('hygiene') < cov.heads) add('hygiene', cov.heads - have('hygiene'));
  // firewood in the cold half of the year
  const doy = calendarOf(s.clock).doy;
  if ((doy > 270 || doy < 100) && have('firewood') + s.upkeep.green.reduce((a, g) => a + g.ricks, 0) < WOOD_MIN) add('firewood', WOOD_BUY);
  // the warning signs: the shop will close at the hit and green wood takes nine months, so the winter's wood is bought now, in any season
  if (s.disaster.kind && s.disaster.phase === 'warning' && s.clock.t >= s.disaster.warnAt) { const l = firewoodLead(s); add('firewood', Math.min(WOOD_WARN_CAP, l.short - (pend.firewood ?? 0))); }
  if (cov.steward > 0) {
    // seed ahead of the sowing window: a unit for each field and a few to spare, from three weeks before it opens until it closes
    const [w0, w1] = sowWindow(s), fields = s.structures.filter(x => x.kind === 'field' || x.kind === 'garden').length;
    if (fields > 0 && doy >= w0 - 21 && doy <= w1 && have('seed') < fields) add('seed', fields - have('seed') + 1);
    // spare kits for the pump and the parts, and a spare pump for the drilled well
    if (have('hardware') < KITS) add('hardware', KITS - have('hardware'));
    if (s.structures.some(x => x.kind === 'well_drilled') && have('pump') < 1) add('pump', 1);
  }
  return lines;
}

const fee = (usd: number): number => Math.round(usd * SERVICE_FEE);

/** Pay a service fee from the same account the order used. */
function chargeFee(s: GameState, usd: number): void {
  if (payWith(s) === 'cash') s.fin.cash -= usd; else s.money -= usd;
}

/** Wages for the hired hand, from the open account (the hand does not come when nothing is open). */
function payHand(s: GameState, usd: number): boolean {
  const how = payWith(s);
  if (!how) return false;
  if ((how === 'bank' ? s.money : s.fin.cash) < usd) return false;
  if (how === 'cash') s.fin.cash -= usd; else s.money -= usd;
  return true;
}

/** The three duties the hand works on. */
const HAND_DUTIES: Duty[] = ['fields', 'garden', 'repairs'];

/** Once a day. Returns log lines. */
export function autopilotDay(s: GameState): string[] {
  const out: string[] = [];
  if (!s.autopilot) return out;
  const a = s.autopilot, today = dayIndex(s.clock.t);
  const cov = coverOf(s);
  if (cov.care === 0) return out;
  if (today - a.windowStart >= 30) { a.windowStart = today; a.windowSpent = 0; }
  const how = payWith(s);
  if (!how) return out;   // no deliveries, no bank: nobody shops and nobody comes to work

  // restocking visit
  if (today - a.lastShop >= RESTOCK_EVERY) {
    a.lastShop = today;
    const level: AutoPolicy = cov.steward > 0 ? 'steward' : 'caretaker';
    let lines = shoppingList(s, cov);
    // within the budget: drop the last lines until it fits (food comes first in the list)
    while (lines.length && orderCost(lines, prices(s)) * (1 + SERVICE_FEE) > budgetLeft(s, level)) lines = lines.slice(0, -1);
    if (lines.length && !orderProblem(s, lines, { by: 'hired' })) {
      const cost = orderCost(lines, prices(s));
      if (placeOrder(s, lines, { by: 'hired' })) {
        const f = fee(cost);
        chargeFee(s, f);
        a.windowSpent += cost + f; a.spent += cost + f; a.orders++;
        a.note = `Standing order, day ${today}: ${lines.map(l => `${l.qty} ${l.material}`).join(', ')} (${fmtUsd(cost + f)} with the ${fmtUsd(f)} service fee).`;
        out.push(a.note);
      }
    }
  }

  if (cov.steward > 0) {
    // the weekly ask (sim/weekAsk.ts): answered with a safe default (never the lean week, never putting a repair off)
    const ask = s.weekly?.ask;
    if (ask) { const pick = (answerProblem(s, STEWARD_ANSWER[ask.kind]) ? safeAnswer(s, Infinity) : null) ?? STEWARD_ANSWER[ask.kind], line = answerProblem(s, pick) ? null : answerAsk(s, pick); if (line) { a.fixes++; out.push(`The steward answered this week's ask: ${line}`); } }
    // repairs with what is on the shelf
    for (const id of [...s.utilities.broken]) if (repairPump(s, id)) { a.fixes++; out.push('The standing repair order put the pump right.'); }
    for (const id of [...s.utilities.fried]) if (SPARE_FOR[s.structures.find(x => x.id === id)?.kind ?? ''] && replaceFried(s, id) === null) { a.fixes++; out.push('The standing repair order fitted a spare part.'); }
    const doy = calendarOf(s.clock).doy;
    if (doy >= 255 && doy < 265 && chimneyState(s) !== 'clean') {
      const pro = s.disaster.tracks.stores >= 0.5 && s.disaster.tracks.banks >= 0.5;
      if (!pro || budgetLeft(s, 'steward') >= SWEEP_USD) {
        if (pro) { a.windowSpent += SWEEP_USD; a.spent += SWEEP_USD; }
        sweepChimney(s); a.fixes++;
        out.push('The chimney was swept for the fall by the standing order.');
      }
    }
    // the hired hand: where a chore has fallen behind, at a fraction of a family member's pace, for wages
    const lv = dailyOf(s).chores.levels;
    const behind = HAND_DUTIES.filter(d => Math.max(...(d === 'fields' ? ['haying', 'harvest', 'sowing', 'weeds'] : d === 'garden' ? ['weeds', 'greenhouse', 'orchard'] : ['fences', 'gear', 'plant']).map(c => lv[c as keyof typeof lv] ?? 0)) >= HAND_FROM);
    if (behind.length) {
      const share = cov.steward / Math.max(1, cov.all);
      const hours = HAND_HOURS * share, wage = Math.round(hours * HAND_WAGE);
      if (wage > 0 && budgetLeft(s, 'steward') >= wage && payHand(s, wage)) {
        a.windowSpent += wage; a.spent += wage; a.handHours += hours;
        for (const d of behind) addChoreWork(s, d, hours / behind.length * HAND_PACE);
      }
    }
  }
  return out;
}

/** A one-glance read for the panel and the manual: days of food on the shelf and what the routine has spent. */
export function autopilotReport(s: GameState): { cover: Cover; days: number; budget: number; spent: number; hours: number; orders: number; fixes: number; note: string | null } {
  const a = autopilotOf(s), cover = coverOf(s);
  const level: AutoPolicy = cover.steward > 0 ? 'steward' : cover.care > 0 ? 'caretaker' : 'off';
  return { cover, days: wholeFoodDays(s, Infinity), budget: level === 'off' ? 0 : budgetLeft(s, level), spent: a.spent, hours: Math.round(a.handHours), orders: a.orders, fixes: a.fixes, note: a.note ?? null };
}

export { rank as policyRank };

