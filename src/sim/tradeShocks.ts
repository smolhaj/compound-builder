/**
 * Price shocks (docs/depth/trade.md): an event (a raid, a storm, an epidemic) starts a dated shock on a few goods.
 * It begins 4 to 8 days after the event (the lead a rumor can ride on), then fades to 40% of its size over its length.
 * One shock per good (the largest wins). Standard difficulty only; with no state it is 1. Pure; no random draws.
 */
import { hash01 } from './daily';
import { dayIndex, type GameState } from './state';

export type ShockGood = 'fresh' | 'frozen' | 'canned' | 'staples' | 'fuel' | 'firewood' | 'meds' | 'seed' | 'hygiene' | 'ammo' | 'lumber';
export interface Shock { id: string; good: ShockGood; mult: number; from: number; until: number; why: string }
export interface Rumor { id: string; nid: string; good: ShockGood; claim: 'dear' | 'cheap'; said: number; check: number; done?: 'right' | 'wrong' }
export interface TradeDepth {
  shocks: Shock[];
  /** What the event watcher last saw: raids tallied, the kind of storm on, an epidemic going. */
  seen: { raids: number; storm: string | null; epi: boolean };
  rumors: Rumor[];
  /** Per source: rumors that proved right and wrong. */
  track: Record<string, { right: number; wrong: number }>;
  nextRumor: number;
  /** Day each household last did a service. */
  svc: Record<string, number>;
  tally: { lessons: number; mends: number; paid: number };
}
export const newTradeDepth = (): TradeDepth => ({ shocks: [], seen: { raids: -1, storm: null, epi: false }, rumors: [], track: {}, nextRumor: -1, svc: {}, tally: { lessons: 0, mends: 0, paid: 0 } });
export const depthOf = (s: GameState): TradeDepth => (s.tradeDepth ??= newTradeDepth());

/** Does this run use the depth (Standard only). */
export const depthOn = (s: GameState): boolean => (s.disaster.difficulty ?? 'standard') === 'standard';

/** A shock fades to this share of its size by its end. */
export const FADE_TO = 0.4;
export const MAX_SHOCKS = 8;

const keyOf = (good: string): ShockGood | null => (good.startsWith('ammo:') ? 'ammo' : good === 'ammo' || good === 'lumber' ? good : ['fresh', 'frozen', 'canned', 'staples', 'fuel', 'firewood', 'meds', 'seed', 'hygiene'].includes(good) ? (good as ShockGood) : null);

/** The size a shock has on a day (1 before it begins and after it ends). */
export function shockNow(x: Shock, t: number): number {
  if (t < x.from || t >= x.until) return 1;
  const f = 1 - (1 - FADE_TO) * ((t - x.from) / Math.max(1, x.until - x.from));
  return 1 + (x.mult - 1) * f;
}

/** The multiplier events put on a good today (1: none). Called inside barterPrices, so it must be cheap. */
export function shockMult(s: GameState, good: string): number {
  const d = s.tradeDepth;
  if (!d || !d.shocks.length) return 1;
  const k = keyOf(good);
  if (!k) return 1;
  let m = 1;
  for (const x of d.shocks) if (x.good === k) m = Math.max(m, shockNow(x, s.clock.t));
  return m;
}

/** What is moving a good now, for a price hover (null: nothing). */
export function shockWhy(s: GameState, good: string): string | null {
  const d = s.tradeDepth, k = keyOf(good);
  if (!d || !k) return null;
  const x = d.shocks.find(y => y.good === k && s.clock.t >= y.from && s.clock.t < y.until && shockNow(y, s.clock.t) > 1.03);
  return x ? x.why : null;
}

const STORMS: Record<string, { goods: Array<[ShockGood, number]>; days: number; why: string }> = {
  blizzard: { goods: [['firewood', 1.3], ['fuel', 1.2]], days: 40, why: 'a hard storm: everyone is burning more' },
  ice_storm: { goods: [['firewood', 1.3], ['fuel', 1.2]], days: 40, why: 'an ice storm: everyone is burning more' },
  flood: { goods: [['hygiene', 1.25], ['staples', 1.15]], days: 30, why: 'the flood: stores lost to the water' },
  flash_flood: { goods: [['hygiene', 1.25], ['staples', 1.15]], days: 30, why: 'the flood: stores lost to the water' },
  hurricane_remnants: { goods: [['hygiene', 1.25], ['staples', 1.15]], days: 30, why: 'the flood: stores lost to the water' },
  hail: { goods: [['fresh', 1.25], ['canned', 1.12]], days: 45, why: 'a lost crop: food is short' },
  heat_wave: { goods: [['fresh', 1.25], ['canned', 1.12]], days: 45, why: 'a lost crop: food is short' },
  derecho: { goods: [['fresh', 1.25], ['canned', 1.12]], days: 45, why: 'a lost crop: food is short' },
  tornado: { goods: [['lumber', 1.25], ['firewood', 1.1]], days: 35, why: 'rebuilding after the storm' },
  windstorm: { goods: [['lumber', 1.25], ['firewood', 1.1]], days: 35, why: 'rebuilding after the storm' },
  lightning_fire: { goods: [['lumber', 1.25], ['firewood', 1.1]], days: 35, why: 'rebuilding after the fire' },
};

function addShock(s: GameState, tag: string, good: ShockGood, mult: number, lead: number, days: number, why: string): void {
  const d = depthOf(s), t = s.clock.t;
  const x: Shock = { id: `${tag}:${good}`, good, mult, from: t + lead, until: t + lead + days, why };
  const old = d.shocks.find(y => y.good === good && y.until > t);
  if (old) { if (old.mult >= mult && old.until >= x.until - 5) return; d.shocks = d.shocks.filter(y => y !== old); }
  d.shocks.push(x);
  // news of it goes around before it bites: the next rumor comes within a day or two
  const day = dayIndex(t);
  if (d.nextRumor < 0 || d.nextRumor > day + 2) d.nextRumor = day + 1 + Math.floor(hash01(`${tag}:news`, s.seed) * 2);
  if (d.shocks.length > MAX_SHOCKS) d.shocks.shift();
}

/** Once a day: watch for the events, start shocks, drop the spent ones. Returns log lines. */
export function shocksDay(s: GameState): string[] {
  if (!depthOn(s)) return [];
  const d = depthOf(s), t = s.clock.t, day = dayIndex(t), out: string[] = [];
  const lead = (tag: string) => 4 + Math.floor(hash01(`${tag}:lead`, s.seed) * 5);
  const raids = s.gate.raidsHeld + s.gate.raidsLost;
  if (d.seen.raids < 0) d.seen.raids = raids;
  else if (raids > d.seen.raids) {
    d.seen.raids = raids;
    const tag = `raid${raids}`, l = lead(tag);
    addShock(s, tag, 'ammo', 1.3, l, 30, 'word of the raid: everyone wants shells');
    addShock(s, tag, 'meds', 1.2, l, 30, 'word of the raid: everyone wants bandages');
    out.push('Word of the raid is going round. Shells and bandages will be dear for a month.');
  }
  const kind = s.weather?.active?.kind ?? null;
  if (kind) d.seen.storm = kind;
  else if (d.seen.storm) {
    const def = STORMS[d.seen.storm], tag = `storm${day}`;
    if (def) for (const [g, m] of def.goods) addShock(s, tag, g, m, lead(tag), def.days, def.why);
    d.seen.storm = null;
  }
  const epi = !!s.medical?.epidemic;
  if (epi && !d.seen.epi) { addShock(s, `epi${day}`, 'meds', 1.35, lead(`epi${day}`), 30, 'sickness is going round'); addShock(s, `epi${day}`, 'hygiene', 1.15, lead(`epi${day}`), 30, 'sickness is going round'); }
  d.seen.epi = epi;
  if (d.shocks.some(x => x.until <= t)) d.shocks = d.shocks.filter(x => x.until > t);
  return out;
}
