/**
 * "Fix the basics": one button for the first-month chores that only cost money, in one costed confirm with a total
 * (docs/review/PLAY_FINDINGS.md, early-game session). It buys a month of staples when the shelf is thin (the shop's own quick-buy plan),
 * books the cheapest motel when people have no roof, and hires the crew when the home's supplies are already ordered or in hand.
 * Each step is skipped when it does not apply or the cash does not cover it. Pure (tested); the store runs `applyFixBasics` on a draft.
 */
import { isHome } from './blueprints';
import { isFinished } from './construction';
import { crewProblem, crewQuote, crewsOn, hireCrew } from './crews';
import { orderCost, orderProblem, placeOrder, prices } from './economy';
import { housingShortfall } from './housing';
import { dailyNeed } from './shopQuickBuy';
import { foodDaysAhead } from './foodAhead';
import { KCAL } from './needs';
import { rentalQuote, startRental } from './shelterBridge';
import { structureNeedLines } from './structureNeed';
import { FOOD_NUDGE_DAYS, FOOD_NUDGE_TARGET_DAYS } from './spendGuard';
import type { GameState, OrderLine } from './state';

export type FixStepId = 'food' | 'motel' | 'crew';
export interface FixStep { id: FixStepId; /** "A month of staples". */ label: string; usd: number }
export interface FixBasics {
  steps: FixStep[];
  total: number;
  /** The staples order (when the food step is on). */
  food: OrderLine[];
  /** The home the crew would finish (when the crew step is on). */
  crewId: string | null;
}

/** What the button would do right now, and what it would cost. `steps` is empty when there is nothing to fix. */
export function fixBasicsPlan(s: GameState): FixBasics {
  const steps: FixStep[] = [], out: FixBasics = { steps, total: 0, food: [], crewId: null };
  let cash = s.money;
  const take = (usd: number) => { if (usd > cash) return false; cash -= usd; return true; };

  // food: under two weeks put by (counting what is on order): a month of staples, the same order and price the card's "Stock food" line quotes
  // (sim/spendGuard.ts foodNudge); the shop's quick-buy supplies the household's need and what is already covered
  if (s.people.length && dailyNeed(s) > 0 && foodDaysAhead(s) < FOOD_NUDGE_DAYS) {
    const qty = Math.max(1, Math.ceil((FOOD_NUDGE_TARGET_DAYS - foodDaysAhead(s)) * dailyNeed(s) / KCAL.staples));
    const lines: OrderLine[] = [{ material: 'staples', qty }];
    if (!orderProblem(s, lines)) {
      const usd = orderCost(lines, prices(s));
      if (take(usd)) { steps.push({ id: 'food', label: 'A month of staples for the shelf', usd }); out.food = lines; }
    }
  }

  const home = s.structures.find(st => isHome(st.kind) && !isFinished(st) && !st.unplaced && !st.pre);
  // motel: people without a roof while a house is going up
  if (home && !s.rental && housingShortfall(s).outside > 0) {
    const q = rentalQuote(s, 'motel');
    // (the rental asks for the first night on hand as well, but only the up-front part leaves the account today; the nights after that bill as they pass)
    if (cash >= q.upfront + q.nightly && take(q.upfront)) steps.push({ id: 'motel', label: `${q.name}: ${q.units === 1 ? 'a room' : `${q.units} rooms`} at $${q.nightly.toLocaleString('en-US')} a night, the first night now`, usd: q.upfront });
  }
  // crew: the supplies are ordered or in hand, nobody is on the house, and the market lets one be hired
  if (home && !crewsOn(s, home.id) && !structureNeedLines(s, home).length && !crewProblem(s, home)) {
    const usd = crewQuote(home).usd;
    if (take(usd)) { steps.push({ id: 'crew', label: 'A crew of four to finish the house (billed as they work)', usd }); out.crewId = home.id; }
  }
  out.total = steps.reduce((a, x) => a + x.usd, 0);
  return out;
}

/**
 * True when the plan is only the staples order and a card row already offers that same order as its own one-tap button: the second button
 * ("Fix the basics ($415)" beside "Stock a month of staples ($415)") would be a duplicate, so the card shows one.
 */
export function fixBasicsDuplicatesRow(plan: FixBasics, rows: readonly { act?: { act: { type: string; kind?: string; tab?: string; lines?: readonly OrderLine[] } } }[]): boolean {
  if (!plan.steps.length) return false;
  // UX 120: every step the button would take is already a button on a visible row (staples order, a motel rental, a crew hire)
  const offered = (id: FixStepId) => rows.some(r => {
    const a = r.act?.act;
    if (!a) return false;
    if (id === 'food') return (a.type === 'order' && !!a.lines?.length && a.lines.every(l => l.material === 'staples')) || (a.type === 'shop' && a.tab === 'food');   // (the card's "Food for N days on the shelf: open the food shelf" row is the same errand)
    if (id === 'motel') return a.type === 'rent' && a.kind === 'motel';
    return a.type === 'crew';
  });
  return plan.steps.every(x => offered(x.id));
}

/**
 * Do it on a draft. Each step is checked again, so a step that no longer applies is left out and the rest still run.
 * "A crew is already on it" is a no-op, not a failure. Returns what was done.
 */
const STEP_WORD: Record<FixStepId, string> = { food: 'staples', motel: 'a motel room', crew: 'a crew' };
/** What the one button buys, said in the label (UX 115: it sat under a power-cable row and read as that row's button): "Buy staples ($415)", "Buy staples and a crew ($9,900)". */
export function fixBasicsLabel(plan: FixBasics): string {
  const w = plan.steps.map(x => STEP_WORD[x.id]), list = w.length > 1 ? `${w.slice(0, -1).join(', ')} and ${w[w.length - 1]}` : w[0] ?? 'the basics';
  // (a crew is hired and a room rented: "Buy a crew ($32,200)" stood on the card)
  const verb = plan.steps.some(x => x.id === 'food') ? 'Buy' : plan.steps.length > 1 ? 'Pay for' : plan.steps[0]?.id === 'crew' ? 'Hire' : 'Rent';
  return `${verb} ${list} ($${Math.round(plan.total).toLocaleString('en-US')})`;
}

/** The line above the button: what it is for ("Buy a crew ($32,200)" stood there with nothing said). */
const STEP_WHY: Record<FixStepId, string> = { food: 'under two weeks of food is put by', motel: 'not everyone has a roof tonight', crew: 'a crew of four would finish the house sooner than the family alone' };
export function fixBasicsReason(plan: FixBasics): string {
  const w = plan.steps.map(x => STEP_WHY[x.id]), t = w.length > 1 ? `${w.slice(0, -1).join(', ')}, and ${w[w.length - 1]}` : w[0] ?? '';
  return t && t[0].toUpperCase() + t.slice(1);
}

export function applyFixBasics(s: GameState): { done: FixStepId[]; note: string } {
  const plan = fixBasicsPlan(s), done: FixStepId[] = [];
  for (const st of plan.steps) {
    if (st.id === 'food' && plan.food.length && placeOrder(s, plan.food) !== null) done.push('food');
    else if (st.id === 'motel' && startRental(s, 'motel') === null) done.push('motel');
    else if (st.id === 'crew' && plan.crewId) { const why = hireCrew(s, plan.crewId); if (why === null || /already on it/.test(why)) done.push('crew'); }
  }
  return { done, note: done.length ? 'Done. The basics are covered.' : 'Nothing needed fixing.' };
}
