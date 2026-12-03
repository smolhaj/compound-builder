/**
 * "Fix the basics": one button for the first-month chores that only cost money, in one costed confirm with a total
 * (docs/review/PLAY_FINDINGS.md, early-game session). It buys a month of staples when the shelf is thin (the shop's own quick-buy plan),
 * books the cheapest motel when people have no roof, and hires the crew when the home's supplies are already ordered or in hand.
 * Each step is skipped when it does not apply or the cash does not cover it. Pure (tested); the store runs `applyFixBasics` on a draft.
 */
import { isHome } from './blueprints';
import { isFinished } from './construction';
import { crewProblem, crewQuote, crewsOn, hireCrew } from './crews';
import type { FoodItemId } from './pantry';
import { foodLine, orderCost, orderProblem, placeOrder, prices } from './economy';
import { housingShortfall } from './housing';
import { PRESETS, foodDaysCovered, planPreset } from './shopQuickBuy';
import { rentalQuote, startRental } from './shelterBridge';
import { structureNeedLines } from './structureNeed';
import { FOOD_NUDGE_DAYS } from './spendGuard';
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

  // food: under two weeks put by (counting what is on order): the 30-day pantry's missing part
  if (s.people.length && foodDaysCovered(s, {}) < FOOD_NUDGE_DAYS) {
    const plan = planPreset(s, PRESETS.find(p => p.id === 'pantry30')!, {}, {}, true);
    const lines = Object.entries(plan.food).map(([id, n]) => foodLine(id as FoodItemId, n as number)).filter(l => (l.n ?? 0) > 0);
    if (lines.length && !orderProblem(s, lines)) {
      const usd = orderCost(lines, prices(s));
      if (take(usd)) { steps.push({ id: 'food', label: 'A month of food for the shelf', usd }); out.food = lines; }
    }
  }

  const home = s.structures.find(st => isHome(st.kind) && !isFinished(st) && !st.unplaced && !st.pre);
  // motel: people without a roof while a house is going up
  if (home && !s.rental && housingShortfall(s).outside > 0) {
    const q = rentalQuote(s, 'motel');
    if (take(q.upfront + q.nightly)) steps.push({ id: 'motel', label: `${q.name}: ${q.units === 1 ? 'a room' : `${q.units} rooms`} at $${q.nightly.toLocaleString('en-US')} a night`, usd: q.upfront + q.nightly });
  }
  // crew: the supplies are ordered or in hand, nobody is on the house, and the market lets one be hired
  if (home && !crewsOn(s, home.id) && !structureNeedLines(s, home).length && !crewProblem(s, home)) {
    const usd = crewQuote(home).usd;
    if (take(usd)) { steps.push({ id: 'crew', label: `A crew of four to finish the house`, usd }); out.crewId = home.id; }
  }
  out.total = steps.reduce((a, x) => a + x.usd, 0);
  return out;
}

/**
 * Do it on a draft. Each step is checked again, so a step that no longer applies is left out and the rest still run.
 * "A crew is already on it" is a no-op, not a failure. Returns what was done.
 */
export function applyFixBasics(s: GameState): { done: FixStepId[]; note: string } {
  const plan = fixBasicsPlan(s), done: FixStepId[] = [];
  for (const st of plan.steps) {
    if (st.id === 'food' && plan.food.length && placeOrder(s, plan.food) !== null) done.push('food');
    else if (st.id === 'motel' && startRental(s, 'motel') === null) done.push('motel');
    else if (st.id === 'crew' && plan.crewId) { const why = hireCrew(s, plan.crewId); if (why === null || /already on it/.test(why)) done.push('crew'); }
  }
  return { done, note: done.length ? 'Done. The basics are covered.' : 'Nothing needed fixing.' };
}
