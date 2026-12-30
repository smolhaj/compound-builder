/**
 * The odds each order gives the family, shown on the order card (raid fairness). Rehearses the pending raid a few times with each order, on seeds
 * other than the real fight's, so it tells the player what usually happens and never what will. Pure; the state is copied first.
 */
import type { GameState } from './state';
import { planBattle } from './battle';
import { battleOpts, fightParty } from './encounters';
import { orderOdds, type OrderOdds } from './raidFairness';
import type { RaidOrder } from './raidOrders';

export function previewOrderOdds(s: GameState, n = 6): OrderOdds[] | null {
  const e = s.gate.pending;
  if (!e || !e.armed || !['looters', 'gang', 'militia', 'patrol', 'requisition', 'horde'].includes(e.kind)) return null;
  const copy = structuredClone(s) as GameState, { size, opts } = fightParty(copy, e);   // (the crew the headline odds fight, less the friends who come, and as easily scared: play 189)
  return orderOdds((order, i) => {
    const orders: RaidOrder[] = order === 'hold' ? [] : [{ t: 0, order }];
    const b = planBattle(copy, size, copy.seed * 17 + e.day * 5 + 900 + i, battleOpts(e, { ...opts, ...(orders.length ? { orders } : {}) }));
    return b.result === 'repelled' || b.result === 'fled';
  }, n);
}
