/**
 * Delivery trips (DECISIONS 2026-12-05; docs/DEPTH_AUDIT.md "the cost of fetching a delivery from town").
 *
 * Goods do not appear for free. A county truck brings a big order to the road for the flat delivery fee (as it always has).
 * When the truck will not come, somebody has to go and get it:
 *   - the delivery service has thinned (the collapse clock's `deliveries` track below TRUCK_TRACK), or
 *   - the order is small (under SMALL_USD of goods: nobody sends a truck for a hinge) and a running vehicle with the fuel is at hand, or
 *   - the player chose to fetch it.
 * A fetched order pays no delivery fee. It costs labor hours (the drive, the counter, loading and unloading; on foot the walk, 3 mph),
 * fuel from the tank or the cans when a vehicle runs, wear on the truck, and a seeded road risk through the machinery the fleet already
 * has (`roadTrouble`: a breakdown or a deer; weather closures through `weatherDelay`). The hours are owed: they come out of the work the
 * family would otherwise do (sim/engine.ts takes them off the building and chore hours as they are worked).
 *
 * Batching: every fetched order placed before the run leaves rides the same run, so each extra order costs only its handling.
 * A hired errand (the caretaker or steward of sim/autopilot.ts: their service fee covers the shopping) is never a family trip.
 *
 * Pure and seeded (tested). The numbers are proposals.
 */
import { FOOD } from './pantry';
import { MATERIALS } from './materials';
import { weatherDelay } from './upkeep';
import { GAS_USD_L, driveTrip, roadTrouble, tripPlan } from './vehicles';
import { pushLog } from './logDigest';
import { gallonsText } from './units';
import type { GameState, Order, OrderLine } from './state';

/** Flat delivery fee for a truck-delivered order. */
export const DELIVERY_FEE = 75;
/** The county truck comes to the door while the delivery track is at least this (the order itself needs only 0.25). */
export const TRUCK_TRACK = 0.6;
/** Goods worth less than this are not sent by truck: fetch them when a vehicle runs. */
export const SMALL_USD = 100;
/** Days from order to a fetched pickup (the next day, the road and the weather allowing). */
export const FETCH_LEAD = 1;
/** Hours at the counter, hours handling each order and each $500 of goods loaded. */
export const COUNTER_H = 0.75, ORDER_H = 0.25, LOAD_H_PER_500 = 0.25;
/** Average road speed in a truck and on foot, miles an hour. */
export const DRIVE_MPH = 40, WALK_MPH = 3;
/** Wear a run puts on the vehicle (condition, 0 to 1). */
export const RUN_WEAR = 0.004;
/** Hours lost to each extra day a breakdown holds the run up. */
export const DAY_H = 8;

export type TripMode = 'truck' | 'fetch';
export interface OrderOpts {
  /** 'hired': the caretaker or steward shops (service fee, no family trip). */
  by?: 'family' | 'hired';
  /** The player picked "fetch it myself". */
  fetch?: boolean;
  /** The stalled projects the button stands for (sim/stalls.ts `stalledFor`): the goods are set aside for them first. */
  for?: readonly string[];
}

const isReal = (l: OrderLine) => l.qty > 0 || (l.food !== undefined && (l.n ?? 0) > 0);

/** An order's goods at list price (no delivery fee, no price level). */
export function listUsd(lines: readonly OrderLine[]): number {
  return lines.filter(isReal).reduce((a, l) => a + (l.food ? (FOOD[l.food].price ?? 0) * (l.n ?? 0) : (MATERIALS[l.material].price ?? 0) * l.qty), 0);
}

/** Does the county truck come to the door now. */
export const trucksRun = (s: GameState): boolean => s.disaster.tracks.deliveries >= TRUCK_TRACK;

/** The run to town: who goes how (a vehicle with fuel, or on foot), the distance and what it burns. */
export interface RunPlan { km: number; foot: boolean; vehicleId: string | null; liters: number; travelH: number }
export function runPlan(s: GameState): RunPlan {
  const miles = Math.max(1, s.site.miles), km = miles * 1.609;
  const p = tripPlan(s, km, 1);
  const byVehicle = !!p.truck && p.have >= p.liters;
  return { km, foot: !byVehicle, vehicleId: byVehicle ? p.truck!.id : null, liters: byVehicle ? p.liters : 0, travelH: 2 * miles / (byVehicle ? DRIVE_MPH : WALK_MPH) };
}

/** How an order of these lines is brought home. */
export function modeFor(s: GameState, lines: readonly OrderLine[], opts: OrderOpts = {}): TripMode {
  if (opts.by === 'hired') return 'truck';
  if (opts.fetch) return 'fetch';
  if (!trucksRun(s)) return 'fetch';
  if (listUsd(lines) < SMALL_USD && !runPlan(s).foot) return 'fetch';
  return 'truck';
}

/** The fetched order whose run has not left yet (a new fetched order rides along with it). */
export const pendingRun = (s: GameState): Order | undefined => s.orders.find(o => o.status === 'ordered' && o.fetch);

/** Hours a set of orders adds to a run (the handling only). */
export const handlingH = (listTotal: number, orders: number): number => ORDER_H * orders + LOAD_H_PER_500 * (listTotal / 500);

export interface TripQuote {
  mode: TripMode;
  /** Delivery fee paid (0 for a fetched order). */
  fee: number;
  /** Person-hours this order adds. */
  hours: number;
  liters: number;
  /** What the fuel is worth at the pump (the gas still comes out of the tank or the cans). */
  fuelUsd: number;
  foot: boolean;
  /** Days until it is home. */
  days: number;
  /** It rides a run already planned: only the handling is added. */
  joins: boolean;
}

/** What an order would cost in trips, before it is placed. */
export function tripQuote(s: GameState, lines: readonly OrderLine[], opts: OrderOpts = {}): TripQuote {
  const real = lines.filter(isReal), mode = modeFor(s, real, opts);
  if (mode === 'truck') return { mode, fee: DELIVERY_FEE, hours: 0, liters: 0, fuelUsd: 0, foot: false, days: 2 + Math.floor(s.site.miles / 15), joins: false };
  const run = runPlan(s), pend = pendingRun(s), list = listUsd(real);
  const joins = !!pend;
  const hours = handlingH(list, 1) + (joins ? 0 : run.travelH + COUNTER_H);
  const days = joins ? Math.max(0, pend!.dueAt - s.clock.t) : FETCH_LEAD + weatherDelay(s, []).days;
  return { mode, fee: 0, hours, liters: joins ? 0 : run.liters, fuelUsd: joins ? 0 : Math.round(run.liters * GAS_USD_L), foot: run.foot, days, joins };
}

/** The day a new fetched order is due: on the run already planned, or the next trip. */
export function fetchDue(s: GameState): number {
  const pend = pendingRun(s);
  return pend ? pend.dueAt : s.clock.t + FETCH_LEAD + weatherDelay(s, []).days;
}

export interface ErrandState {
  /** Person-hours of trips still to be worked off (taken from building and chore hours). */
  owed: number;
  /** Runs made, person-hours they took, liters burned, runs on foot, orders that rode a run with another, hours lost to the road. */
  runs: number; hours: number; liters: number; foot: number; batched: number; lost: number;
}
export const newErrand = (): ErrandState => ({ owed: 0, runs: 0, hours: 0, liters: 0, foot: 0, batched: 0, lost: 0 });
export const errandOf = (s: GameState): ErrandState => (s.errand ??= newErrand());

/** Work `hours` off the debt; returns the hours taken (the family spent them on the road, not on the job). */
export function takeErrand(s: GameState, hours: number): number {
  const e = s.errand;
  if (!e || e.owed <= 1e-9 || hours <= 0) return 0;
  const t = Math.min(e.owed, hours);
  e.owed -= t;
  return t;
}

/**
 * The run to town for these due fetched orders (one trip for all of them): burns the fuel, rolls the road, owes the hours.
 * Returns the log lines. The caller puts the goods in the stockpile.
 */
export function makeRun(s: GameState, orders: readonly Order[]): string[] {
  const e = errandOf(s), run = runPlan(s);
  const goods = orders.reduce((a, o) => a + listUsd(o.lines), 0);
  let hours = run.travelH + COUNTER_H + handlingH(goods, orders.length), line = '', extra = '';
  const what = orders.length === 1 ? 'an order' : `${orders.length} orders in one trip`;
  if (run.vehicleId) {
    const v = s.vehicles?.find(x => x.id === run.vehicleId);
    if (v) {
      driveTrip(s, v, run.km, run.liters, RUN_WEAR);
      const t = roadTrouble(s, v, run.km, 40 + orders.length);
      if (t.extraDays > 0) { hours += t.extraDays * DAY_H; e.lost += t.extraDays * DAY_H; }
      if (t.line) extra = ` ${t.line}`;
    }
    e.liters += run.liters;
    line = `A run to town for ${what}: about ${Math.round(hours * 10) / 10} hours and ${gallonsText(run.liters)} of fuel.${extra}`;
  } else {
    e.foot++;
    line = `A walk to town for ${what}: about ${Math.round(hours)} hours there and back with the goods on their backs.`;
  }
  e.runs++; e.hours += hours; e.owed += hours; e.batched += Math.max(0, orders.length - 1);
  pushLog(s.log, s.clock.t, line);
  return [line];
}

/** One plain line for the Shop and Supplies: what getting this order home costs. */
export function tripLine(q: TripQuote): string {
  const h = (n: number) => (n < 1.05 ? `${Math.max(5, Math.round(n * 60 / 5) * 5)} minutes` : `${Math.round(n * 10) / 10} hours`);
  if (q.mode === 'truck') return `Delivered to the road by truck in about ${q.days} days; $${q.fee} delivery fee.`;
  const how = q.foot ? 'on foot (no running truck with fuel)' : 'in the truck';
  if (q.joins) return `You fetch it: it rides the run to town already planned (in ${Math.max(1, Math.ceil(q.days))} day${Math.ceil(q.days) > 1 ? 's' : ''}), about ${h(q.hours)} more handling. No delivery fee.`;
  return `You fetch it ${how}: about ${h(q.hours)} of the family's time${q.liters ? ` and ${gallonsText(q.liters)} of fuel` : ''}, home in ${Math.max(1, Math.ceil(q.days))} day${Math.ceil(q.days) > 1 ? 's' : ''}. No delivery fee.`;
}
