/**
 * Swap days with the named households (GDS 10.5, 10.10: "traders and neighbors haggle"; barter values move with
 * scarcity). Each household has a standing offer that turns over weekly: what it has to spare comes from its kind,
 * what it lacks from the season. Priced at barter value with the usual markup (`trade`), one swap per household
 * a week so trading is a rhythm and not a way to farm goodwill. Also `repay`, which settles a debt in goods. Pure.
 */
import { familyLabel, countOf } from './words';
import { barterPrices, have, move, trade, type Good, type Lot, type StockGood } from './barter';
import type { Neighbor, NeighborKind } from './encounters';
import { houseOf, ledgerOf, recordFavor } from './neighborLedger';
import { isHostile } from './neighborGrudge';
import { seasonOf } from './newsPool';
import { regionFor } from './climate';
import { seasons } from './regions';
import { calendarOf, dayIndex, type GameState } from './state';

/** Days between swaps with one household. */
export const SWAP_DAYS = 7;
/** What each kind of household has to spare, in rotation by week. */
export const SPARE: Record<NeighborKind, readonly StockGood[]> = {
  old_farmer: ['staples', 'seed', 'fresh'],
  young_family: ['fresh', 'hygiene', 'canned'],
  prepper: ['meds', 'fuel', 'canned'],
  widow: ['canned', 'hygiene', 'fresh'],
  ranch: ['frozen', 'firewood', 'fresh'],
  loner: ['firewood', 'fuel', 'staples'],
};

/** What the season has households short of, most wanted first. */
export function wanted(s: GameState): readonly StockGood[] {
  const doy = calendarOf(s.clock).doy, w = seasons(regionFor(s.site));
  if (doy >= w.harvest[0] - 60 && doy < w.harvest[0]) return ['canned', 'staples', 'meds'];   // the hungry gap
  if (doy >= w.garden[0] - 45 && doy < w.garden[0] + 10) return ['seed', 'fuel', 'canned'];   // planting
  const se = seasonOf(doy);
  if (se === 'winter') return ['firewood', 'fuel', 'canned'];
  if (se === 'fall') return ['hygiene', 'meds', 'fuel'];
  return ['fuel', 'meds', 'hygiene'];
}

export interface Offer { give: Lot; get: Lot; /** Dollars-equivalent each way. */ giveValue: number; getValue: number; line: string }

const word = (n: Neighbor) => familyLabel(n.name).replace(/^the/, 'The');
const NAME: Record<StockGood, string> = { fresh: 'baskets of fresh food', frozen: 'packs of freezer meat', canned: 'cases of canned food', staples: 'sacks of staples', fuel: 'cans of fuel', firewood: 'face cords of firewood', meds: 'med kits', seed: 'seed lots', hygiene: 'hygiene kits' };

/** This week's standing offer from a household (null: nobody home). */
export function offerFor(s: GameState, n: Neighbor): Offer | null {
  if (n.status !== 'home' || n.members <= 0) return null;
  const day = dayIndex(s.clock.t), week = Math.floor(day / SWAP_DAYS);
  const sp = SPARE[n.kind];
  const getG = sp[week % sp.length];
  const wants = wanted(s).filter(g => g !== getG);
  const giveG = wants[(week + (n.id.length)) % wants.length];
  const p = barterPrices(s);
  const target = 60 + 20 * Math.min(n.members, 4);
  const getQ = Math.max(1, Math.min(6, Math.round(target / Math.max(1, p[getG]))));
  const markup = 1 + Math.max(0, 50 - n.disposition) / 200;
  const giveQ = Math.max(1, Math.ceil(getQ * p[getG] * markup / Math.max(0.01, p[giveG]) - 1e-9));
  return {
    give: { good: giveG, qty: giveQ }, get: { good: getG, qty: getQ },
    giveValue: giveQ * p[giveG], getValue: getQ * p[getG],
    line: `${word(n)} would swap ${countOf(getQ, NAME[getG])} for ${countOf(giveQ, NAME[giveG])}.`,
  };
}

/** Why the family cannot swap with this household now (null: it can). */
export function swapProblem(s: GameState, id: string): string | null {
  const n = s.neighbors.find(x => x.id === id);
  if (!n || n.status !== 'home' || n.members <= 0) return 'Nobody is home there.';
  if (isHostile(s, id)) return `${word(n)} won't deal with you until the debt is settled.`;
  if (n.disposition < 0) return `${word(n)} won't deal with you.`;
  const h = s.ledger?.houses[id];
  const left = h ? SWAP_DAYS - (dayIndex(s.clock.t) - h.lastSwap) : 0;
  if (left > 0) return `You swapped with ${word(n)} this week; try again in ${left} ${left === 1 ? 'day' : 'days'}.`;
  const o = offerFor(s, n);
  if (!o) return 'Nobody is home there.';
  if (have(s, o.give.good) < o.give.qty) return `You don't have ${countOf(o.give.qty, NAME[o.give.good as StockGood])} to swap.`;
  return null;
}

/** Take this week's offer. Returns the message to show. */
export function swap(s: GameState, id: string): string {
  const why = swapProblem(s, id);
  if (why) return why;
  const n = s.neighbors.find(x => x.id === id)!;
  const o = offerFor(s, n)!;
  const r = trade(s, [o.give], [o.get], id);
  if (!r.ok) return r.line;
  houseOf(s, id).lastSwap = dayIndex(s.clock.t);
  return `${o.line} Done.`;
}

/** Goods the family settles a debt with, in order. */
const PAY_WITH: readonly StockGood[] = ['staples', 'hygiene', 'firewood', 'fuel', 'canned'];

/** Pay down what the family owes a household in goods (up to $200 a time). Returns the message to show. */
export function repay(s: GameState, id: string): string {
  const n = s.neighbors.find(x => x.id === id);
  const h = s.ledger?.houses[id];
  if (!n || n.status !== 'home' || n.members <= 0) return 'Nobody is home there.';
  if (!h || h.credit > -20) return 'You owe them nothing.';
  const p = barterPrices(s);
  let left = Math.min(200, -h.credit), paid = 0;
  const gave: string[] = [];
  for (const g of PAY_WITH) {
    if (left <= 0) break;
    const q = Math.min(Math.floor(have(s, g)), Math.ceil(left / p[g]));
    if (q <= 0) continue;
    move(s, g as Good, -q);
    paid += q * p[g]; left -= q * p[g];
    gave.push(countOf(q, NAME[g]));
  }
  if (paid <= 0) return 'You have nothing to pay it with.';
  recordFavor(s, id, paid);
  n.disposition = Math.min(100, n.disposition + 1);
  if (h.credit > -20) ledgerOf(s).debtsRepaid++;
  return `You paid ${word(n)} ${gave.join(' and ')}.`;
}
