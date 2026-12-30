/**
 * Economy: buying materials. An order is paid when placed and delivered by
 * truck after a lead time (the county lumber yard / farm store delivers in
 * ~2 days; docs/DECISIONS.md: deliveries come by truck on the county road).
 */
import { MATERIALS, type MaterialId, type Stock } from './materials';
import { listCapped, materialCount, pluralize } from './words';
import { HEAVY, MUD_WHY, weatherDelay } from './upkeep';
import type { GameState, OrderLine } from './state';
import { truckHold } from './roadPost';
import { canOrder, priceFactor } from './disaster';
import { fxPriceMod } from './disasterFx';
import { CARRY_H } from './improvements';
import { adoptDog, coatName } from './pets';
import { receiveCat } from './catCare';
import { addFood, CAT_KCAL, FOOD, foodCount, type FoodItemId } from './pantry';
import { pushLog } from './logDigest';
import { claimOrder, stalledFor } from './stalls';
import { freightDrift } from './priceDrift';
import { DELIVERY_FEE as FEE, fetchDue, makeRun, modeFor, type OrderOpts } from './deliveryTrips';

/** A line's price at list (a named food at its own price). */
const linePrice = (l: OrderLine) => l.food ? (FOOD[l.food].price ?? 0) * (l.n ?? 0) : (MATERIALS[l.material].price ?? 0) * l.qty;
const isReal = (l: OrderLine) => l.qty > 0 || (l.food !== undefined && (l.n ?? 0) > 0);
/** A line's name in the log. */
const lineName = (l: OrderLine) => l.food ? foodCount(l.food, l.n ?? 0) : materialCount(l.material, l.qty, MATERIALS[l.material].name, String(l.qty));

/** An order line for `n` units of a named food. */
export function foodLine(id: FoodItemId, n: number): OrderLine {
  const it = FOOD[id];
  return { material: it.cat, qty: n * it.kcal / CAT_KCAL[it.cat], food: id, n };
}

/** Put a delivered line in the stockpile (a named food goes into the pantry by name). */
export function receive(s: GameState, l: OrderLine): void {
  // dogs are not goods: each one that arrives is a named pet (sim/pets.ts)
  if (l.material === 'dog' || l.material === 'puppy') { for (let k = 0; k < Math.floor(l.qty); k++) { const d = adoptDog(s, l.material === 'puppy' ? { puppy: true } : { training: 50, ageYears: 2 }); log(s, `${d.name}, a ${coatName(d)} ${d.breed}, has come home. Everyone wants to meet ${d.sex === 'f' ? 'her' : 'him'}.`); } return; }
  // cats are not goods either: each is a named pet (sim/catCare.ts)
  if (l.material === 'cat') { for (let k = 0; k < Math.floor(l.qty); k++) log(s, receiveCat(s)); return; }
  if (l.food && (l.n ?? 0) > 0) addFood(s, l.food, l.n ?? 0);
  else s.stock[l.material] += l.qty;
}


/** Days from order to delivery. */
export const LEAD_TIME_DAYS = 2;
/** Flat delivery fee per order. */
export const DELIVERY_FEE = FEE;

export type OrderProblem = 'empty' | 'not_for_sale' | 'cannot_afford' | 'no_deliveries';

/** Cost of an order; `factor` is the price level (panic buying in the warning signs, scarcity after; disaster.priceFactor). */
export function orderCost(lines: readonly OrderLine[], factor = 1): number {
  return Math.round(lines.reduce((a, l) => a + linePrice(l), 0) * factor) + (lines.length ? DELIVERY_FEE : 0);
}

/** Today's price level. */
export const prices = (s: GameState) => priceFactor(s.disaster, s.clock.t) * fxPriceMod(s) * freightDrift(s.seed, s.clock.t);   // (sim/disasters/<kind>.ts priceMods)

/**
 * What `placeOrder` charges for these lines today: the goods at today's prices, plus the delivery fee when a truck brings them (a small order, or any order once
 * the trucks thin out, is fetched from town and pays none). Every button that names a price for an order reads this, so the price shown is the price paid (ring166: a card
 * row said about $169 and charged $94).
 */
export function orderPrice(s: GameState, lines: readonly OrderLine[], opts: OrderOpts = {}): number {
  const real = lines.filter(isReal);
  return orderCost(real, prices(s)) - (real.length && modeFor(s, real, opts) === 'fetch' ? DELIVERY_FEE : 0);
}

export function orderProblem(s: GameState, lines: readonly OrderLine[], opts: OrderOpts = {}): OrderProblem | null {
  const real = lines.filter(isReal);
  if (real.length === 0) return 'empty';
  if (real.some(l => (l.food ? FOOD[l.food].price : MATERIALS[l.material].price) === null)) return 'not_for_sale';
  const how = payWith(s);
  if (!how) return 'no_deliveries';
  if (orderPrice(s, real, opts) > (how === 'bank' ? s.money : s.fin.cash)) return 'cannot_afford';
  return null;
}

/** What is left to spend on an order today (the bank, or the safe's cash when the banks are shut); 0 when nobody delivers. */
export function orderBudget(s: GameState): number {
  const how = payWith(s);
  return how === 'bank' ? s.money : how === 'cash' ? s.fin.cash : 0;
}

/** How much more cash the whole order wants than there is (0 when it can be paid). */
export function orderShortfall(s: GameState, lines: readonly OrderLine[]): number {
  return Math.max(0, orderPrice(s, lines) - orderBudget(s));
}

/**
 * The first step of an order that is more than the cash on hand: the lines in their order, each cut to the whole units the money still covers (the
 * delivery fee is kept back). Empty when not even one unit fits. Pure (tested).
 */
export function affordableFirstStep(s: GameState, lines: readonly OrderLine[]): OrderLine[] {
  const f = prices(s);
  let left = orderBudget(s) - DELIVERY_FEE;
  const out: OrderLine[] = [];
  for (const l of lines.filter(isReal)) {
    if (l.food) continue;   // (a named food is bought from the shelf, not cut down here)
    const unit = (MATERIALS[l.material].price ?? 0) * f;
    if (unit <= 0 || left < unit) continue;
    const qty = Math.min(l.qty, Math.floor(left / unit));
    if (qty <= 0) continue;
    out.push({ ...l, qty });
    left -= qty * unit;
  }
  return out;
}

/** How an order gets paid: from the bank, or (banks shut, trucks still running, the law mostly holding) cash from the safe. */
export function payWith(s: GameState): 'bank' | 'cash' | null {
  const t = s.disaster.tracks;
  if (canOrder(s.disaster, s.clock.t) && t.deliveries > 0.25 && t.banks > 0.25) return 'bank';
  return t.deliveries > 0.25 && t.law > 0.2 && s.fin?.cash > 0 ? 'cash' : null;
}

/**
 * Mud season holds only the heavy goods of a mixed order: the rest rides on the usual truck (a coordinator's default for the owner, polish 152: a
 * Plains or Mountain West start used to wait 37 days for its first sack of flour). Null when nothing heavy waits, or when the whole order is heavy.
 */
export function mudSplit(s: GameState, lines: readonly OrderLine[]): { heavy: OrderLine[]; light: OrderLine[]; days: number } | null {
  const heavy = lines.filter(l => HEAVY.includes(l.material)), light = lines.filter(l => !HEAVY.includes(l.material));
  if (!heavy.length || !light.length) return null;
  const wx = weatherDelay(s, heavy.map(l => l.material));
  return wx.why === MUD_WHY ? { heavy, light, days: wx.days } : null;
}

/** "The heavy goods (concrete, water tank) wait until about May 19 (mud season: ...); the rest comes in about 3 days." */
export function mudSplitText(s: GameState, heavy: readonly OrderLine[], heavyDue: number, lightDue: number): string {
  const names = [...new Set(heavy.map(l => MATERIALS[l.material].name.toLowerCase()))];
  const on = new Date(Date.UTC(s.clock.startYear, 0, s.clock.startDoy + Math.floor(heavyDue))).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
  return `The heavy goods (${listCapped(names)}) wait until about ${on} (${MUD_WHY}); the rest comes in about ${pluralize(Math.max(1, Math.round(lightDue - s.clock.t)), 'day')}.`;
}

/** Place an order (mutates the draft). Returns the order id (of the part that comes first, when mud season splits it) or null. */
export function placeOrder(s: GameState, lines: readonly OrderLine[], opts: OrderOpts = {}): string | null {
  if (orderProblem(s, lines, opts)) return null;
  const real = lines.filter(isReal).map(l => ({ ...l }));
  // fetched from town (sim/deliveryTrips.ts): no delivery fee, and the family makes the run
  const fetch = modeFor(s, real, opts) === 'fetch', served = opts.by === 'hired' ? [] : stalledFor(s, real, opts.for);   // (the steward's spare kits are nobody's project)
  const cost = orderPrice(s, real, opts);
  const id = `o${s.nextId++}`;
  if (payWith(s) === 'cash') s.fin.cash -= cost; else s.money -= cost;
  if (fetch) {
    s.orders.push({ id, lines: real, cost, placedAt: s.clock.t, dueAt: fetchDue(s), status: 'ordered', fetch: true });
    claimOrder(s, served);
    log(s, `Ordered ${listCapped(real.map(lineName))} — $${cost.toLocaleString('en-US')}, to be fetched from town (no delivery fee).`);
    return id;
  }
  const lead = s.clock.t + LEAD_TIME_DAYS + Math.floor(s.site.miles / 15);
  const mud = mudSplit(s, real);
  if (mud) {
    // one bill and one delivery fee, paid above: the two loads carry their shares of it
    const lightCost = Math.min(cost, orderCost(mud.light, prices(s))), lightDue = lead + weatherDelay(s, mud.light.map(l => l.material)).days, heavyDue = lead + mud.days;
    s.orders.push({ id, lines: mud.light, cost: lightCost, placedAt: s.clock.t, dueAt: lightDue, status: 'ordered' });
    s.orders.push({ id: `o${s.nextId++}`, lines: mud.heavy, cost: cost - lightCost, placedAt: s.clock.t, dueAt: heavyDue, status: 'ordered' });
    claimOrder(s, served);
    log(s, `Ordered ${listCapped(real.map(lineName))} — $${cost.toLocaleString('en-US')}. ${mudSplitText(s, mud.heavy, heavyDue, lightDue)}`);
    return id;
  }
  const wx = weatherDelay(s, real.map(l => l.material));
  s.orders.push({ id, lines: real, cost, placedAt: s.clock.t, dueAt: lead + wx.days, status: 'ordered' });
  claimOrder(s, served);
  log(s, `Ordered ${listCapped(real.map(lineName))} — $${cost.toLocaleString('en-US')}.${wx.why ? ` It'll be ${pluralize(wx.days, 'day')} late (${wx.why}).` : ''}`);
  return id;
}

/** Deliver due orders to the stockpile. */
export function deliverOrders(s: GameState): void {
  // fetched orders that are due go home in one run to town
  const run = s.orders.filter(o => o.status === 'ordered' && o.fetch && s.clock.t >= o.dueAt);
  if (run.length) {
    makeRun(s, run);
    for (const o of run) { o.status = 'delivered'; for (const l of o.lines) receive(s, l); }
    log(s, `Brought home from town: ${listCapped(run.flatMap(o => o.lines.map(lineName)))}.`);
  }
  for (const o of s.orders) {
    if (o.status !== 'ordered' || o.fetch || s.clock.t < o.dueAt) continue;
    // a block on the county road holds the truck (sim/roadPassers.ts); neighbors are never stopped
    const hold = truckHold(s, o);
    if (hold > 0) { o.dueAt = s.clock.t + hold; log(s, 'The delivery truck was held up at the roadblock on the county road.'); continue; }
    o.status = 'delivered';
    const what = listCapped(o.lines.map(l => l.food ? foodCount(l.food, l.n ?? 0) : materialCount(l.material, l.qty, MATERIALS[l.material].name, String(l.qty))));
    // no drive yet, or the bridge on it is down: the truck leaves it at the road (at the creek) and the family carries it in
    if (!s.site.improvements.drive || s.roadBridge?.down || s.perimeter.some(r => r.collapsed || r.dropped)) {      // (no drive, the bridge down, or a tunnel choked with rubble: the truck leaves it at the road)
      // each good is its own pile: what needs no carrying (concrete, a septic tank, a rig) is delivered to its place, and
      // a small item is not stuck behind two hundred hours of lumber (QA stall hunt: a drive-less lot waited weeks on one sack)
      const piles = o.lines.map(l => ({ l, hours: (CARRY_H[l.material] ?? 0.2) * l.qty }));
      const heavy = piles.filter(p => p.hours > 0.5);
      if (heavy.length) {
        for (const p of piles) {
          if (p.hours > 0.5) (s.roadside ??= []).push({ lines: [{ ...p.l }], hours: p.hours, done: 0 });
          else receive(s, p.l);
        }
        const hours = heavy.reduce((a, p) => a + p.hours, 0);
        log(s, `The truck left ${what} at the road: about ${pluralize(Math.round(hours), 'hour')} of carrying to get it in.`);
        continue;
      }
    }
    for (const l of o.lines) receive(s, l);
    log(s, `The delivery truck dropped off ${what}.`);
  }
}

/**
 * Materials on the way to the stockpile: on order and not yet delivered, plus what the truck left at the road
 * (no drive, a downed bridge) until the family has carried it in. Counting the road pile matters: without it
 * "Order what the plans need" and the stuck card asked for the same bill a second time while it sat at the gate.
 */
export function onOrder(s: GameState): Partial<Stock> {
  const out: Partial<Stock> = {};
  for (const o of s.orders) if (o.status === 'ordered') for (const l of o.lines) out[l.material] = (out[l.material] ?? 0) + l.qty;
  for (const r of s.roadside ?? []) for (const l of r.lines) if (!l.food) out[l.material] = (out[l.material] ?? 0) + l.qty;
  return out;
}

export function log(s: GameState, text: string): void {
  pushLog(s.log, s.clock.t, text);
}

/**
 * A load of one good reaches the stockpile a whole unit at a time as it is carried in, not all at once at the end
 * (QA: 9 fieldstone sat behind 74 hours of carrying a 37-unit pile; a family with day jobs waited a month for them).
 */
export function releaseCarried(s: GameState, r: GameState['roadside'][number]): void {
  if (r.lines.length !== 1) return;
  const l = r.lines[0], per = CARRY_H[l.material] ?? 0;
  if (l.food || per <= 0 || l.qty <= 1) return;
  const k = Math.min(Math.floor(r.done / per + 1e-9), Math.floor(l.qty - 1e-9));
  if (k < 1) return;
  receive(s, { ...l, qty: k });
  l.qty -= k; r.hours -= k * per; r.done -= k * per;
}

/** Is any of this good sitting at the road waiting to be carried in? */
export const atTheRoad = (s: GameState, m: MaterialId): boolean => (s.roadside ?? []).some(r => r.lines.some(l => l.material === m && !l.food && l.qty > 0));

/** What is never left lying at the road behind the lumber. */
const CARRY_FIRST: ReadonlySet<MaterialId> = new Set<MaterialId>(['staples', 'canned', 'fresh', 'frozen', 'water_jugs', 'meds', 'antibiotics']);
/** Carry person-hours of deliveries in from the road (oldest first); returns the hours used. */
export function addCarryWork(s: GameState, hours: number, wanted?: ReadonlySet<MaterialId>): number {
  let left = hours;
  // food, water and medicine come in first (an hour or two: a month of staples sat behind 300 hours of lumber while the card said "1 day of food"),
  // then the load a waiting project needs; otherwise the oldest
  const need = s.roadside.findIndex(r => r.lines.some(l => l.food || CARRY_FIRST.has(l.material)));
  if (need >= 0) { if (need > 0) s.roadside.unshift(...s.roadside.splice(need, 1)); }
  else if (wanted?.size && s.roadside.length > 1) {
    const i = s.roadside.findIndex(r => r.lines.some(l => wanted.has(l.material)));
    if (i > 0) s.roadside.unshift(...s.roadside.splice(i, 1));
  }
  while (left > 1e-9 && s.roadside.length) {
    const r = s.roadside[0];
    const use = Math.min(left, r.hours - r.done);
    r.done += use; left -= use;
    releaseCarried(s, r);
    if (r.done >= r.hours - 1e-9) {
      for (const l of r.lines) receive(s, l);
      s.roadside.shift();
      log(s, 'Carried the last of the delivery in from the road.');
    }
  }
  return hours - left;
}
