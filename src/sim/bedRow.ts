/**
 * "11 of 13 have no bed" as a row the player can act on (playthru 111: nine years with $50k to $290k in the bank and no row). The bed line was
 * left to the Shelter chip, and the first-hour "roof" goal stays ticked once it has been met, so a family that grew had nothing to press.
 * This picks the home the bank can pay for today and still keep the living reserve: the one recommendation (sim/homeAdvice.ts) when it is
 * affordable, else the most beds the money does cover; with no home in reach, sleeping bags or tents. Nothing new is built or priced here. Pure.
 */
import { BLUEPRINTS, HOME_BEDS, isHome, totalBill } from './blueprints';
import { isFinished, planProblem } from './construction';
import { homeAdvice, kitUsd } from './homeAdvice';
import { housingFixes, housingShortfall } from './housing';
import { orderCost, orderProblem, prices } from './economy';
import { livingReserve, permitSpend, usdShort } from './spendGuard';
import { nobodyHome } from './orphans';
import type { GoalAct } from './firstHour';
import type { GameState, OrderLine } from './state';
import { sentenceName } from './kindName';
import { pluralize } from './words';

/** A home that has waited this many days for materials is not on its way: its beds do not count. */
export const DEAD_HOME_DAYS = 30;
const POOL = ['modular_home', 'cottage', 'guest_house', 'moms_house', 'timber_cabin'] as const;

export interface BedRow { title: string; sub: string; act: { label: string; act: GoalAct } }

/** Homes going up that will really be finished: not one stuck for a month (a log house on a lot with no pines). */
const waitingLong = (s: GameState, id: string): boolean => { const m = s.stalls?.[`s:${id}`]; return !!m && s.clock.t - m.since >= DEAD_HOME_DAYS; };

export function bedRow(s: GameState): BedRow | null {
  if (!s.people.length || nobodyHome(s) || s.weekend?.mode === 'split') return null;
  const sh = housingShortfall(s);
  if (sh.noBed <= 0) return null;
  const going = s.structures.filter(x => isHome(x.kind) && !x.unplaced && !isFinished(x)), alive = going.filter(x => !waitingLong(s, x.id));
  if (alive.length) return null;   // a home is on its way: its own rows (order, crew, logs) lead
  if (!s.structures.some(x => isHome(x.kind) && !x.unplaced && (isFinished(x) || waitingLong(s, x.id)))) return null;   // no home yet: the roof goal and the starter plan have it
  const view = going.length ? { ...s, structures: s.structures.filter(x => !going.includes(x)) } : s;
  const people = sh.people, title = `${sh.noBed} of ${people} ${sh.noBed === 1 ? 'has' : 'have'} no bed`;
  const adv = homeAdvice(view);
  const room = (kind: string, usd: number): boolean => s.money - usd - permitSpend(s, kind) >= livingReserve(s.money);
  const canBuy = (kind: string): boolean => !planProblem(s, kind) && !(totalBill(BLUEPRINTS[kind]).logs ?? 0) && orderProblem(s, [{ material: 'lumber', qty: 1 }]) === null;
  const rows = POOL.map(kind => ({ kind: kind as string, usd: kitUsd(s, kind), beds: HOME_BEDS[kind] ?? 0 })).filter(r => canBuy(r.kind) && room(r.kind, r.usd));
  const pick = (adv && rows.find(r => r.kind === adv.kind)) ?? rows.sort((a, b) => Math.min(b.beds, sh.noBed) - Math.min(a.beds, sh.noBed) || a.usd - b.usd)[0];
  if (pick) {
    const name = pick.kind === 'moms_house' ? "Mom's house" : `a ${sentenceName(pick.kind)}`, after = sh.noBed - pick.beds;
    return { title, sub: `${name[0].toUpperCase()}${name.slice(1)} adds ${pluralize(pick.beds, 'bed')} for about ${usdShort(pick.usd)} of materials; you have ${usdShort(s.money)}.${after > 0 ? ` ${after} more to go after it.` : ''}`,
      act: { label: `Stake ${name} (~${usdShort(pick.usd)})`, act: { type: 'stake', kind: pick.kind } } };
  }
  // no home in reach: what the shop sells for tonight
  const lines: OrderLine[] = housingFixes(s, k => kitUsd(s, k)).filter(f => f.action === 'buy').map(f => ({ material: f.item as OrderLine['material'], qty: f.qty }));
  const ordered = (m: string) => s.orders.some(o => o.status === 'ordered' && o.lines.some(l => l.material === m)), buy = lines.filter(l => !ordered(l.material));
  if (buy.length && !orderProblem(s, buy)) {
    const cost = orderCost(buy, prices(s)), what = buy.map(l => (l.material === 'tent' ? pluralize(l.qty, 'tent') : pluralize(l.qty, 'sleeping bag'))).join(' and ');
    return { title, sub: 'A home is out of reach of the bank today. Bags and tents keep people warm and dry until it is not.', act: { label: `Order ${what} (${usdShort(cost)})`, act: { type: 'order', lines: buy } } };
  }
  return null;
}
