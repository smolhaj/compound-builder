/**
 * Ice storm and grid-down warning days (docs/depth/ice_storm.md). On Standard the day before an ice storm (the weather warning) and the 10 to
 * 40 warning days of a grid-down disaster offer priced preparation, like the flood cards: firewood, one warm room, the pipes, the generator's
 * fuel, the animals and a neighbor. Each answer changes a number the gauge states in U.S. units before the ice comes, and is read back from the
 * saved card records (`disaster.fx.physical.cards`), so there is no new state and no save bump. Cozy and Hardcore are unchanged.
 *
 * Real-world anchors (stated assumptions where marked):
 *  - Ice accretion: the NWS issues an ice storm warning at 1/4 in of radial ice; utility lines and limbs start failing near 1/2 in; the 1998
 *    North American storm laid 3 to 4 in in places. The game draws 1/4, 1/2, 3/4 or 1 in (35, 35, 20, 10 percent; mean about 1/2 in).
 *  - Pipes: supply lines in outside walls and crawl spaces freeze when it stays near 20 F for hours (Red Cross, IBHS); the chance below rises
 *    as the forecast low falls and as the outage lengthens. A split line plus wet drywall costs about $2,500 and a day's work to put right
 *    (the $15,000 to $20,000 insurer average is for flooded finished rooms). Draining the lines removes the water; heat tape (about 5 W a foot)
 *    needs power; a trickle at the taps is the Red Cross advice and helps some. Assumed factors: drain x0.1, tape x0.25 (x0.8 with no power).
 *  - Firewood: the game's own storm burn (a face cord a day, sim/weatherThreats.ts) and the stove's demand (sim/heating.ts); a face cord is a
 *    third of a cord and a rush delivery runs about a quarter over the shop price. Heating one room is about half the burn of the whole house
 *    (assumed). A person cuts, splits and stacks about a cord (3 face cords) in a day by hand; 2 face cords in 6 hours allows for hunting deadfall.
 *  - Generator: `FUEL_L_PER_KWH` (0.45 L a kWh, about 8 kWh a gallon, a portable set at half load), a 5 gal can is 20 L. Essentials (freezer,
 *    refrigerator, well pump, lights, radio) are about 6 kWh a day (EIA: a refrigerator 1.2 to 1.6, a chest freezer about 1, a 1 hp pump an hour
 *    at 0.75); the whole place is yesterday's draw, or the U.S. average household, 29.6 kWh a day (EIA 2022).
 *  - Animals: livestock caught out in freezing rain lose condition; the loss below is an assumed 4 in 100 of every kind (newborns and the old
 *    first), and 1 in 100 with dry bedding and a windbreak ($60 of straw, 4 hours).
 * Pure. The dice at the hit use their own seeded stream, so no other draw moves.
 */
import type { GameState } from './state';
import { dayIndex } from './state';
import type { Card } from './physicalFelt';
import { fireDepthOn } from './fireResponse';
import { physicalOf } from './physical';
import { log } from './economy';
import { mulberry32 } from './rng';
import { isFinished } from './construction';
import { isHome } from './blueprints';
import { nightOf } from './housing';
import { demandNow, BURN_PER_DAY } from './heating';
import { FUEL_L_PER_KWH, FUEL_UNIT_L } from './utilities';
import { powerSummary } from './powerReport';
import { charge, costProblem } from './felt/cardFx';

export const iceDepthOn = fireDepthOn;

/** Prices, hours and anchors (see the file header). */
export const ICE = {
  /** Planning days for a grid-down warning (the first week; the outage itself may run for months). */
  gridDays: 7, gridWindow: 14,
  rushWoodUsd: 140, cutHours: 6, cutFace: 2, roomHours: 1,
  burstUsd: 2500, burstHours: 8, drainHours: 5, tapeUsd: 85, tapeHours: 3, dripHours: 1,
  bedUsd: 60, bedHours: 4, animalLoss: 0.04, animalBedLoss: 0.01,
  essentialsKwh: 6, houseKwh: 29.6, /** The shop price of a 5 gal can (sim/materials.ts). */ fuelUsd: 22, fuelHours: 1, checkHours: 3,
  woodPerStormDay: 1, roomBurn: 0.5, roomPipes: 1.5, roomCold: 0.5,
} as const;

const INCHES = [0.25, 0.5, 0.75, 1] as const;
export const inchesText = (i: number): string => i >= 1 ? '1 in' : i >= 0.75 ? '3/4 in' : i >= 0.5 ? '1/2 in' : '1/4 in';

/** Radial ice of the storm that hits on `at`: seeded, so the gauge and the hit agree. */
export function iceInches(s: Pick<GameState, 'seed'>, at: number): number {
  const x = mulberry32(s.seed * 7919 + at * 131 + 3)();
  return x < 0.35 ? INCHES[0] : x < 0.7 ? INCHES[1] : x < 0.9 ? INCHES[2] : INCHES[3];
}

export interface IceWatch {
  source: 'storm' | 'grid'; /** The card key: the day the storm hits. */ key: number;
  /** Days to plan for, forecast ice (0 for a grid-down), the forecast night low and whether it is cold enough to matter. */
  days: number; inches: number; lowF: number; cold: boolean;
}
const physDone = (s: GameState, name: string, key: number): string | undefined => (physicalOf(s).cards[`i_${name}_${key}`]?.done);
const home = (s: GameState) => s.structures.find(x => isHome(x.kind) && isFinished(x));

/** The warning in force (the day before an ice storm, or the warning days of a grid-down), or null. Standard only. */
export function iceWatch(s: GameState): IceWatch | null {
  if (!iceDepthOn(s)) return null;
  const day = dayIndex(s.clock.t), w = s.weather?.active;
  if (w && w.kind === 'ice_storm' && day < w.at) return { source: 'storm', key: w.at, days: w.until - w.at + 1, inches: iceInches(s, w.at), lowF: Math.round(nightOf(s, w.at, true).lowF - 15), cold: true };
  const d = s.disaster;
  if (d.kind === 'grid_down' && d.phase === 'warning' && s.clock.t < d.hitAt) {
    const key = dayIndex(d.hitAt), lowF = Math.round(nightOf(s, key, true).lowF);
    return { source: 'grid', key, days: ICE.gridDays, inches: 0, lowF, cold: lowF <= 28 };
  }
  return null;
}

/** The key of the storm or outage now under way whose answers apply (null: none). */
function activeKey(s: GameState): number | null {
  if (!iceDepthOn(s)) return null;
  const day = dayIndex(s.clock.t), w = s.weather?.active;
  if (w && w.kind === 'ice_storm' && day >= w.at && day <= w.until) return w.at;
  const d = s.disaster;
  if (d.kind === 'grid_down' && s.clock.t >= d.hitAt && s.clock.t < d.hitAt + ICE.gridWindow) return dayIndex(d.hitAt);
  return null;
}
/** The answer under the storm's key, or the grid-down's hit day (an ice-storm variant starts its storm the day it hits). */
function ans(s: GameState, name: string, key: number): string | undefined {
  return physDone(s, name, key) ?? (s.disaster.kind === 'grid_down' ? physDone(s, name, dayIndex(s.disaster.hitAt)) : undefined);
}

/** The factor on firewood burned: the family in the one warm room. */
export function iceRoomK(s: GameState): number {
  if (!s.disaster.fx?.physical) return 1;
  const k = activeKey(s);
  return k !== null && ans(s, 'room', k) === 'room' ? ICE.roomBurn : 1;
}
/** The factor on the cold's exposure: the same room. */
export const iceColdK = (s: GameState): number => (iceRoomK(s) < 1 ? ICE.roomCold : 1);
/** Face cords the storm's extra day burns (1, or half in the one room). */
export const stormWoodK = (s: GameState, kind: string): number => (kind === 'ice_storm' ? iceRoomK(s) * ICE.woodPerStormDay : 1);

/** The tree-on-a-roof chance scales with the ice on the limbs (1/2 in is the usual storm). */
export function iceTreeK(s: GameState, at: number): number {
  return iceDepthOn(s) ? Math.min(2.5, iceInches(s, at) / 0.5) : 1;
}

export type PipeFix = 'none' | 'drip' | 'tape' | 'drain';
/** Chance a supply line splits, from the forecast low, the days of outage and what the family did. `ans` is a hypothetical (the gauge shows each). */
export function burstChance(s: GameState, w: { days: number; lowF: number }, o: { fix: PipeFix; room: boolean }): number {
  const base = w.lowF >= 30 ? 0.02 : w.lowF >= 20 ? 0.1 : w.lowF >= 10 ? 0.25 : 0.4;
  const heated = s.stock.firewood >= w.days * ICE.woodPerStormDay * (o.room ? ICE.roomBurn : 1) ? 0.6 : 1;
  const powered = powerSummary(s).genKw > 0 && s.stock.fuel >= 2;
  const fix = o.fix === 'drain' ? 0.1 : o.fix === 'tape' ? (powered ? 0.25 : 0.8) : o.fix === 'drip' ? 0.6 : 1;
  return Math.min(0.9, base * Math.max(0.5, Math.min(1.5, w.days / 4)) * heated * (o.room ? ICE.roomPipes : 1) * fix);
}
const pipeOf = (s: GameState, key: number): PipeFix => { const d = ans(s, 'pipes', key); return d === 'drain' || d === 'tape' || d === 'drip' ? d : 'none'; };

export const animalCount = (s: GameState): number => ['goat', 'cow', 'pig', 'steer', 'rabbit', 'sheep'].reduce((n, a) => n + Math.floor((s.stock as unknown as Record<string, number>)[a] ?? 0), 0);
export const animalShare = (bedded: boolean): number => (bedded ? ICE.animalBedLoss : ICE.animalLoss);

/** Face cords the stove needs over the warning's days, in one room or the whole house. */
export function woodNeed(s: GameState, w: IceWatch, room: boolean): number {
  const base = w.days * BURN_PER_DAY * Math.max(0, demandNow(s)) * (room ? ICE.roomBurn : 1);
  return Math.ceil((w.source === 'storm' ? w.days * ICE.woodPerStormDay * (room ? ICE.roomBurn : 1) : 0) + base);
}
/** Generator cans (5 gal) for the days at a daily load, less the cans in hand. */
export function fuelCans(s: GameState, w: IceWatch, kwhPerDay: number): number {
  return Math.max(0, Math.ceil(w.days * kwhPerDay * FUEL_L_PER_KWH / FUEL_UNIT_L - s.stock.fuel));
}
export const houseKwh = (s: GameState): number => Math.round((s.utilities.report.drawKwh > 1 ? s.utilities.report.drawKwh : ICE.houseKwh) * 10) / 10;

const pct = (p: number): string => `${Math.round(p * 100)} in 100`;
const gal = (cans: number): number => Math.round(cans * FUEL_UNIT_L / 3.785 * 10) / 10;
const galFor = (days: number, kwh: number): number => Math.round(days * kwh * FUEL_L_PER_KWH / 3.785 * 10) / 10;

/** What the warning forecasts, as short lines (the gauge chips and the cards' bodies). */
export function iceGauges(s: GameState): string[] {
  const w = iceWatch(s);
  if (!w) return [];
  const room = physDone(s, 'room', w.key) === 'room', fix = (physDone(s, 'pipes', w.key) as PipeFix | undefined) ?? 'none', out: string[] = [];
  const homeOk = !!home(s);
  if (w.source === 'storm') out.push(`Ice storm forecast: ${inchesText(w.inches)} of ice for ${w.days} days, lows near ${w.lowF} F. A tree comes down on a roof about ${pct(Math.min(0.75, 0.3 * Math.min(1.5, s.site.timber) * iceTreeK(s, w.key)))} where the timber stands close to the buildings.`);
  else out.push(`Long outage: the co-op says days, maybe weeks. Plan the first ${w.days} days; lows near ${w.lowF} F${w.cold ? '' : ' (not freezing: no pipe or cold risk yet)'}.`);
  if (homeOk && w.cold) out.push(`Pipes: about ${pct(burstChance(s, w, { fix, room }))} split a line (about $${ICE.burstUsd.toLocaleString('en-US')} to fix); drained, about ${pct(burstChance(s, w, { fix: 'drain', room }))}.`);
  if (animalCount(s) > 0 && w.cold) out.push(`Animals: about ${pct(animalShare(physDone(s, 'stock', w.key) === 'bed'))} lost caught out in it; with dry bedding and a windbreak, ${pct(ICE.animalBedLoss)}.`);
  if (homeOk && w.cold) out.push(`Wood: about ${woodNeed(s, w, room)} face cords needed${room ? ' in one room' : ` (${woodNeed(s, w, true)} in one room)`}, ${Math.floor(s.stock.firewood)} on hand.`);
  if (powerSummary(s).genKw > 0) out.push(`Generator: ${s.stock.fuel} cans (${gal(s.stock.fuel)} gal) on hand; ${galFor(w.days, ICE.essentialsKwh)} gal runs the essentials for ${w.days} days, ${galFor(w.days, houseKwh(s))} gal the whole place.`);
  return out;
}

/** The decision cards for the warning (Standard only). */
export function iceCards(s: GameState, kind: Card['kind']): Card[] {
  const w = iceWatch(s);
  if (!w) return [];
  const P = physicalOf(s), open = (n: string) => !P.cards[`i_${n}_${w.key}`]?.done, id = (n: string) => `i_${n}_${w.key}`, out: Card[] = [];
  const h = home(s), room = physDone(s, 'room', w.key) === 'room';
  const cold = w.cold;
  if (h && cold && open('wood')) {
    const need = woodNeed(s, w, room), have = Math.floor(s.stock.firewood), short = Math.max(0, need - have), n = Math.max(1, Math.min(8, short));
    out.push({ id: id('wood'), kind, title: 'Wood before the ice', body: `The stove needs about ${need} face cords over ${w.days} days${room ? ' in one room' : ''} and you have ${have}. ${short > 0 ? `You are ${short} short.` : 'You have enough, with little to spare.'} Cut deadfall now or have a rush load dropped at the gate.`, choices: [
      { id: 'cut', label: `Cut and stack deadfall: ${ICE.cutHours} hours, +${ICE.cutFace} face cords` },
      { id: 'buy', label: `Rush a delivery of ${n} face cord${n === 1 ? '' : 's'}`, usd: n * ICE.rushWoodUsd },
      { id: 'skip', label: 'Make do with the pile' }] });
  }
  if (h && cold && open('room')) out.push({ id: id('room'), kind, title: 'One warm room', body: `Heating one room with the stove burns about half the wood of the whole house, and keeps the little and the old out of the cold. A closed-off house leaves the pipes in cold rooms: the chance a line splits goes up by half unless they are drained.`, choices: [
    { id: 'room', label: `Everyone in the one room with the stove (${ICE.roomHours} hour to set up)` },
    { id: 'spread', label: 'Heat the house as usual' }] });
  if (h && cold && open('pipes')) {
    const fix = (f: PipeFix) => Math.round(burstChance(s, w, { fix: f, room }) * 100);
    out.push({ id: id('pipes'), kind, title: 'The water lines', body: `With a forecast low near ${w.lowF} F and ${w.days} days of outage, about ${fix('none')} in 100 houses split a supply line (about $${ICE.burstUsd.toLocaleString('en-US')} and a day's work). Draining takes the water out of the pipes: ${fix('drain')} in 100, but no running water until the power is back and you refill. Heat tape needs power: ${fix('tape')} in 100 with a generator and fuel. A trickle at the taps: ${fix('drip')} in 100.`, choices: [
      { id: 'drain', label: `Shut the main and drain the lines (${ICE.drainHours} hours, haul water)` },
      { id: 'tape', label: `Heat tape on the exposed runs (${ICE.tapeHours} hours)`, usd: ICE.tapeUsd },
      { id: 'drip', label: `Leave the taps trickling (${ICE.dripHours} hour)` },
      { id: 'none', label: 'Leave them' }] });
  }
  if (powerSummary(s).genKw > 0 && open('gen')) {
    const e = fuelCans(s, w, ICE.essentialsKwh), a = fuelCans(s, w, houseKwh(s));
    out.push({ id: id('gen'), kind, title: 'Fuel for the generator', body: `You have ${s.stock.fuel} cans (${gal(s.stock.fuel)} gal). The essentials (freezer, refrigerator, well pump, lights, radio) draw about ${ICE.essentialsKwh} kWh a day; the whole place about ${houseKwh(s)}. At the game's burn of ${FUEL_L_PER_KWH} L a kWh that is ${e} more can${e === 1 ? '' : 's'} for the essentials and ${a} for everything over ${w.days} days.`, choices: [
      { id: 'essentials', label: `Fuel for the essentials: ${e} can${e === 1 ? '' : 's'}`, usd: e * ICE.fuelUsd },
      { id: 'house', label: `Fuel for the whole place: ${a} can${a === 1 ? '' : 's'}`, usd: a * ICE.fuelUsd },
      { id: 'skip', label: 'Run it on what is in the cans' }] });
  }
  if (animalCount(s) > 0 && cold && open('stock')) out.push({ id: id('stock'), kind, title: 'The animals', body: `Stock caught out in freezing rain loses condition and the young and old go first: about ${pct(ICE.animalLoss)} of every kind. Dry bedding and a windbreak cut that to ${pct(ICE.animalBedLoss)}.`, choices: [
    { id: 'bed', label: `Bed them down and close the windward side (${ICE.bedHours} hours)`, usd: ICE.bedUsd },
    { id: 'leave', label: 'Leave them as they are' }] });
  if (s.neighbors.some(n => n.status === 'home') && open('check')) out.push({ id: id('check'), kind, title: 'The neighbor down the road', body: 'The old couple down the road have a wood stove and not much wood. In the last big ice the lines were down for days and the road was glass. Somebody should look in before it starts.', choices: [
    { id: 'check', label: `Drive over with a face cord and look in (${ICE.checkHours} hours)` },
    { id: 'call', label: 'Call and tell them to come here if it gets bad' },
    { id: 'skip', label: 'They manage' }] });
  return out;
}

/** Settle one of the cards above. Records the answer itself; returns the line shown. */
export function resolveIce(s: GameState, cardId: string, choice: string): string {
  const P = physicalOf(s), name = cardId.replace(/^i_/, '').replace(/_\d.*$/, '');
  const mark = (done: string) => { P.cards[cardId] = { t: s.clock.t, done }; };
  const say = (t: string) => { log(s, t); return t; };
  const r = () => 0.5;
  const pay = (usd: number, hours: number, to: string, why: string): string | null => {
    const problem = s.money < usd ? `${why} costs $${usd.toLocaleString('en-US')}.` : costProblem(s, { hours });
    if (problem) { mark(to); return problem; }
    charge(s, { money: usd, hours }, r);
    return null;
  };
  let line: string;
  if (name === 'wood') {
    const w = iceWatch(s);
    if (choice === 'cut') { const p = pay(0, ICE.cutHours, 'skip', 'The work'); if (p) return p; s.stock.firewood += ICE.cutFace; line = say(`Deadfall is cut and stacked: ${ICE.cutFace} face cords.`); }
    else if (choice === 'buy') {
      const room = w ? physDone(s, 'room', w.key) === 'room' : false, short = w ? Math.max(0, woodNeed(s, w, room) - Math.floor(s.stock.firewood)) : 1, n = Math.max(1, Math.min(8, short));
      const p = pay(n * ICE.rushWoodUsd, 0, 'skip', 'The wood'); if (p) return p; s.stock.firewood += n; line = say(`${n} face cord${n === 1 ? '' : 's'} came on the rush load.`);
    } else line = say('Making do with the woodpile.');
  } else if (name === 'room') {
    if (choice === 'room') { const p = pay(0, ICE.roomHours, 'spread', 'The move'); if (p) return p; line = say('Beds and the stove are in one room; the doors are shut on the rest.'); } else line = say('The whole house stays heated.');
  } else if (name === 'pipes') {
    if (choice === 'drain') { const p = pay(0, ICE.drainHours, 'none', 'The work'); if (p) return p; line = say('The main is shut and the lines are drained; water comes from jugs.'); }
    else if (choice === 'tape') { const p = pay(ICE.tapeUsd, ICE.tapeHours, 'none', 'Heat tape'); if (p) return p; line = say('Heat tape is on the exposed runs.'); }
    else if (choice === 'drip') { const p = pay(0, ICE.dripHours, 'none', 'The work'); if (p) return p; line = say('The taps are set to trickle.'); }
    else line = say('The pipes are left as they are.');
  } else if (name === 'gen') {
    const w = iceWatch(s), n = w ? fuelCans(s, w, choice === 'house' ? houseKwh(s) : ICE.essentialsKwh) : 0;
    if (choice === 'skip' || n === 0) line = say(n === 0 && choice !== 'skip' ? 'There is already fuel enough.' : 'The generator runs on what is in the cans.');
    else { const p = pay(n * ICE.fuelUsd, ICE.fuelHours, 'skip', 'The fuel'); if (p) return p; s.stock.fuel += n; line = say(`${n} can${n === 1 ? '' : 's'} of fuel (${gal(n)} gal) are in the shed.`); }
  } else if (name === 'stock') {
    if (choice === 'bed') { const p = pay(ICE.bedUsd, ICE.bedHours, 'leave', 'Straw and boards'); if (p) return p; line = say('The animals are bedded down behind a windbreak.'); } else line = say('The animals are left as they are.');
  } else {
    if (choice === 'check') {
      const p = pay(0, ICE.checkHours, 'skip', 'The trip'); if (p) return p;
      s.stock.firewood = Math.max(0, s.stock.firewood - 1);
      for (const n of s.neighbors) if (n.status === 'home') n.disposition = Math.min(100, n.disposition + 6);
      s.gate.humanity = Math.min(100, s.gate.humanity + 2); P.flags.helped = ((P.flags.helped as number) ?? 0) + 1;
      line = say('You left a face cord and a lantern with the old couple and checked their stove.');
    } else if (choice === 'call') { for (const n of s.neighbors) if (n.status === 'home') n.disposition = Math.min(100, n.disposition + 2); line = say('You called and told them the door is open.'); }
    else line = say('You left the neighbors to it.');
  }
  mark(choice);
  return line;
}

/** Heads lost to the weather: every head rolls once. */
function loseHeadRoll(s: GameState, share: number, r: () => number): number {
  let n = 0;
  for (const a of ['goat', 'cow', 'pig', 'steer', 'rabbit', 'sheep'] as const) {
    const have = Math.floor(s.stock[a] ?? 0);
    let gone = 0;
    for (let i = 0; i < have; i++) if (r() < share) gone++;
    if (gone > 0) { (s.stock as unknown as Record<string, number>)[a] = have - gone; n += gone; }
  }
  return n;
}

/**
 * The hit: a split line and the animals the weather took, from what the family answered. `at` is the day the storm (or the outage) begins.
 * Standard only; returns the lines for the day's news.
 */
export function iceStormHit(s: GameState, at: number, source: 'storm' | 'grid'): string[] {
  const out: string[] = [];
  if (!iceDepthOn(s)) return out;
  const r = mulberry32(s.seed * 977 + at * 31 + 5);
  const w = s.weather?.active;
  const days = source === 'storm' && w && w.kind === 'ice_storm' ? w.until - w.at + 1 : ICE.gridDays;
  const lowF = Math.round(nightOf(s, at, true).lowF - (source === 'storm' ? 15 : 0));
  if (lowF > 28 && source === 'grid') return out;
  const room = ans(s, 'room', at) === 'room';
  if (home(s)) {
    const p = burstChance(s, { days, lowF }, { fix: pipeOf(s, at), room });
    if (r() < p) {
      s.money = Math.max(0, s.money - ICE.burstUsd);
      out.push(`A supply line split in the cold and flooded the floor. The plumber and the drywall came to $${ICE.burstUsd.toLocaleString('en-US')}.`);
    } else if (pipeOf(s, at) === 'drain') out.push('The drained lines came through the cold without a split.');
  }
  if (animalCount(s) > 0) {
    const n = loseHeadRoll(s, animalShare(ans(s, 'stock', at) === 'bed'), r);
    if (n > 0) out.push(`${n} head of stock died in the cold and the ice.`);
  }
  for (const t of out) log(s, t);
  return out;
}
