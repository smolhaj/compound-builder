/**
 * Production chains and standing trade routes (economy and trade depth, owner decision 2026-12-01).
 *
 * Until now the place's raw goods dead-ended: wheat sat in a bucket, logs only fed a blueprint, a broken tool was a donor of
 * parts, wool did not exist and nothing could be sold. This module adds a few chains with real inputs and outputs, each a
 * recipe the family runs by hand (nothing runs on its own, so no existing run changes until the player uses one):
 *
 *   Bread     wheat (a bucket or home-grown) -> grain mill -> flour -> wood oven -> loaves
 *   Lumber    8 logs -> a bundle of lumber (a saw, a day at the woodpile): each bundle milled is $650 not spent at the yard
 *   Wool      shear the sheep in spring -> spin yarn -> weave blankets
 *   Light     rendered lard -> candles; (soap is the same shelf: sim/soap.ts)
 *   Iron      a broken tool + a little firewood -> hardware, at the forge
 *   Village   knit mittens from yarn, resole boots (tacks and dubbin), mend a worn tool at the forge (2026-12-01, content depth)
 *
 * Surplus sells and shortages buy at the **quote** (`quote`): a base value moved by the region's season length, the calendar
 * (flour with the hungry gap and the harvest, wool and candles with winter, lumber with the building season) and, once
 * the stores are shut, scarcity. A household pays 85% (a stranger) to 95% (an ally) of the quote and sells to the family
 * at 105% to 115% of it: the spread is stated in the panel.
 *
 * A **route** is a standing order with one named household: so much of one good every week, two weeks or month, paid in
 * cash while money works and in the household's spare goods after. Whether the household shows up on the day depends on
 * the ledger: an ally with a clean book almost always; a household with a grudge, or one the family owes, is late more often.
 * A late household tries again the next day. Three misses in a row drop the route (Cozy never drops one, it only waits).
 * At most three routes, a day's run per recipe at most `DAY_CAP`. Pure and seeded; no random draw at all for a run with no
 * routes, so a run that never opens the panel plays exactly as before.
 */
import { familyLabel, countOf } from './words';
import { barterPrices, move, moneyWorks, SPARE_PER_MEMBER, type StockGood } from './barter';
import { SPARE, SWAP_DAYS } from './neighborTrade';
import type { Neighbor, NeighborKind } from './encounters';

import { isHostile } from './neighborGrudge';
import { seasonFactor } from './barterSeason';
import { seasonOf } from './newsPool';
import { regionFor } from './climate';
import { seasons } from './regions';
import { foodUnits, takeFood, addFood } from './pantry';
import { addKitchenHours, hasHandMill, hasMill, hasOven } from './kitchen';
import { gateFactor, gateMix, practiceGate } from './runGates';
import { CLEAR_HOURS, dailyOf, hash01, type ChoreId } from './daily';
import { hasForge, hasSawmill, hasWorkshop } from './farm';
import { kitOf, TOOLS, readKit } from './tools';
import { makeSoap, soapProblem, SOAP } from './soap';
import { shockMult, shockWhy } from './tradeShocks';
import { calendarOf, dayIndex, type GameState } from './state';
import { log } from './economy';

/** What the chains make that is not in the pantry or the stockpile proper. */
export type ChainGood = 'bread' | 'wool' | 'yarn' | 'blanket' | 'candles' | 'mittens' | 'boots';
/** Everything a household will buy from the family. */
export type Sellable = ChainGood | 'flour' | 'lumber';
export const SELLABLE: readonly Sellable[] = ['flour', 'bread', 'wool', 'yarn', 'blanket', 'candles', 'lumber', 'mittens', 'boots'];
export const GOOD_NAME: Record<Sellable, { one: string; many: string; unit: string }> = {
  flour: { one: 'sack of flour', many: 'sacks of flour', unit: '25 lb sack' },
  bread: { one: 'loaf of bread', many: 'loaves of bread', unit: 'loaf' },
  wool: { one: 'lb of wool', many: 'lb of wool', unit: 'lb of raw wool' },
  yarn: { one: 'lb of yarn', many: 'lb of yarn', unit: 'lb of spun yarn' },
  blanket: { one: 'wool blanket', many: 'wool blankets', unit: 'blanket' },
  candles: { one: 'dozen candles', many: 'dozen candles', unit: 'dozen' },
  lumber: { one: 'bundle of lumber', many: 'bundles of lumber', unit: 'bundle (about 50 boards)' },
  mittens: { one: 'pair of knit mittens', many: 'pairs of knit mittens', unit: 'pair' },
  boots: { one: 'pair of boots resoled', many: 'pairs of boots resoled', unit: 'pair resoled' },
};
/** Base value of one unit (2025 dollars-equivalent). */
export const BASE_VALUE: Record<Sellable, number> = { flour: 22, bread: 4, wool: 5, yarn: 11, blanket: 85, candles: 14, lumber: 650, mittens: 9, boots: 18 };

export type RecipeId = 'mill' | 'bake' | 'saw' | 'shear' | 'spin' | 'weave' | 'candles' | 'soap' | 'forge' | 'knit' | 'resole' | 'mend';
export interface Recipe { id: RecipeId; chain: ChainId; name: string; in: string; out: string; hours: number }
export type ChainId = 'bread' | 'lumber' | 'wool' | 'light' | 'iron' | 'village';
export const CHAINS: ReadonlyArray<{ id: ChainId; name: string; blurb: string }> = [
  { id: 'bread', name: 'Bread', blurb: 'Wheat to flour to loaves. Flour goes rancid in a year; wheat keeps for decades, so mill as you need it.' },
  { id: 'lumber', name: 'Lumber', blurb: 'Logs from the woodlot to boards for the next building: every bundle milled is $650 not paid at the yard.' },
  { id: 'wool', name: 'Wool', blurb: 'A spring shearing, then yarn, then blankets to sell or keep. Needs sheep.' },
  { id: 'light', name: 'Candles and soap', blurb: 'The pig\'s lard makes candles for the dark and soap for the wash.' },
  { id: 'iron', name: 'Iron', blurb: 'A broken tool is scrap iron: at the forge it becomes hardware again.' },
  { id: 'village', name: 'Village trades', blurb: 'The weaver, the cobbler and the blacksmith of a place that mends what it has: mittens from yarn, boots resoled, a worn tool brought back at the forge.' },
];
export const RECIPES: Record<RecipeId, Recipe> = {
  mill: { id: 'mill', chain: 'bread', name: 'Mill flour', in: '1 bucket of wheat', out: '1.25 sacks of flour', hours: 1.5 },
  bake: { id: 'bake', chain: 'bread', name: 'Bake', in: '1 sack of flour, a little firewood', out: '24 loaves', hours: 3 },
  saw: { id: 'saw', chain: 'lumber', name: 'Saw lumber', in: '8 logs (6 with a sawmill)', out: '1 bundle of lumber, a face cord of offcuts', hours: 8 },
  shear: { id: 'shear', chain: 'wool', name: 'Shear', in: 'the sheep, once in spring', out: '4 lb of wool a head', hours: 0.5 },
  spin: { id: 'spin', chain: 'wool', name: 'Spin yarn', in: '4 lb of wool', out: '3 lb of yarn', hours: 3 },
  weave: { id: 'weave', chain: 'wool', name: 'Weave a blanket', in: '4 lb of yarn', out: '1 blanket', hours: 6 },
  candles: { id: 'candles', chain: 'light', name: 'Dip candles', in: 'half a pail of lard', out: '2 dozen candles', hours: 1.5 },
  soap: { id: 'soap', chain: 'light', name: 'Boil soap', in: 'a pail of lard, half a face cord of firewood', out: '3 months of hygiene supplies', hours: SOAP.hours },
  knit: { id: 'knit', chain: 'village', name: 'Knit mittens', in: '1 lb of yarn', out: '4 pairs of mittens', hours: 1.5 },
  resole: { id: 'resole', chain: 'village', name: 'Resole boots', in: 'a little hardware (tacks), a little lard (dubbin)', out: '6 pairs of boots resoled', hours: 3 },
  mend: { id: 'mend', chain: 'village', name: 'Mend a worn tool', in: 'a worn tool (not broken), a little hardware and firewood, a forge', out: 'the tool back to use, a little more worn each time', hours: 2 },
  forge: { id: 'forge', chain: 'iron', name: 'Forge hardware', in: 'a broken tool, a little firewood', out: '0.3 kit of hardware', hours: 3 },
};
export const RECIPE_ORDER: readonly RecipeId[] = ['mill', 'bake', 'saw', 'shear', 'spin', 'weave', 'candles', 'soap', 'forge', 'knit', 'resole', 'mend'];
/** Most runs of one recipe in a day. */
export const DAY_CAP = 4;
/** Logs to a bundle of lumber, and the offcuts that come with it. */
export const LOGS_PER_BUNDLE = 8, OFFCUTS = 1;
/** With a sawmill (a thin band blade wastes less wood, the carriage does the lifting): fewer logs a bundle and fewer hours. */
export const SAWMILL_LOGS_PER_BUNDLE = 6, SAWMILL_SAW_HOURS = 3;
/** Logs and hours a bundle takes: with the sawmill, as far as the sawyer's hand gives (nobody who knows it: a little better than the pit saw). */
export const logsPerBundle = (s: GameState): number => (hasSawmill(s) ? Math.round(gateMix(s, 'sawmill', SAWMILL_LOGS_PER_BUNDLE, LOGS_PER_BUNDLE)) : LOGS_PER_BUNDLE);
export const sawHours = (s: GameState): number => (hasSawmill(s) ? Math.round(gateMix(s, 'sawmill', SAWMILL_SAW_HOURS, RECIPES.saw.hours) * 10) / 10 : RECIPES.saw.hours);
/** Sacks of flour from a bucket of wheat: the hand mill's own; a mill house gives it as far as the miller's hand does. */
export const FLOUR_PER_BUCKET = 1.25;
export const flourYield = (s: GameState): number => (hasHandMill(s) ? FLOUR_PER_BUCKET : Math.round(FLOUR_PER_BUCKET * gateFactor(s, 'grain_mill') * 100) / 100);
export const SHEEP_LB = 4;
/** The chore backlog is full beyond this: the work waits a day. */
const BACKLOG_FULL = 85;

export interface Route {
  id: string;
  nid: string;
  good: Sellable;
  qty: number;
  /** Days between runs. */
  every: number;
  /** The day it is next due. */
  due: number;
  /** Late days in a row (the household did not show) and short deliveries in a row (the family did not have it). */
  late: number;
  short: number;
  runs: number;
  /** The last thing that happened, for the panel. */
  last: string;
}
export interface ChainsState {
  inv: Partial<Record<ChainGood, number>>;
  routes: Route[];
  nextRoute: number;
  /** Year of the last shearing. */
  shorn: number;
  /** Runs by recipe: total, and today's. */
  made: Partial<Record<RecipeId, number>>;
  today: { day: number; n: Partial<Record<RecipeId, number>> };
  /** Day of the last purchase from each household. */
  bought: Record<string, number>;
  /** Dollars-equivalent sold on routes, and routes dropped. */
  sold: number;
  dropped: number;
}
export const newChains = (): ChainsState => ({ inv: {}, routes: [], nextRoute: 1, shorn: -1, made: {}, today: { day: -1, n: {} }, bought: {}, sold: 0, dropped: 0 });
export const chainsOf = (s: GameState): ChainsState => (s.chains ??= newChains());
const held = (s: GameState, g: ChainGood) => s.chains?.inv[g] ?? 0;
const addInv = (s: GameState, g: ChainGood, n: number) => { const c = chainsOf(s); c.inv[g] = Math.max(0, (c.inv[g] ?? 0) + n); };

/** How many of a sellable the family holds. */
export function holding(s: GameState, g: Sellable): number {
  if (g === 'flour') return foodUnits(s, 'flour');
  if (g === 'lumber') return s.stock.lumber;
  return held(s, g);
}
function take(s: GameState, g: Sellable, n: number): void {
  if (g === 'flour') takeFood(s, 'flour', n);
  else if (g === 'lumber') s.stock.lumber = Math.max(0, s.stock.lumber - n);
  else addInv(s, g, -n);
}

// ─────────────────────────────────────────────────────────────────────────
// Prices
// ─────────────────────────────────────────────────────────────────────────

export interface Quote { value: number; /** What moved it, a short phrase (null: nothing). */ why: string | null; factor: number }
/** Frost-free days at this place: a short season is a cold place that wants wool. */
const frostFree = (s: GameState): number => { const [last, first] = regionFor(s.site).frost; return first - last; };
/** Today's value of one unit, with what moved it. Region, calendar and scarcity; held to 0.8 to 1.5 of the base. */
export function quote(s: GameState, g: Sellable): Quote {
  const doy = calendarOf(s.clock).doy, w = seasons(regionFor(s.site)), se = seasonOf(doy);
  let f = 1; const why: string[] = [];
  const bump = (x: number, t: string) => { if (Math.abs(x - 1) >= 0.04) { f *= x; why.push(t); } };
  if (g === 'flour' || g === 'bread') {
    const x = seasonFactor('staples', doy, w);
    bump(x, x > 1 ? 'the hungry gap' : 'the harvest is in');
  } else if (g === 'lumber') {
    bump(se === 'spring' || se === 'summer' ? 1.08 : se === 'winter' ? 0.95 : 1, se === 'winter' ? 'building is slow in winter' : 'building season');
  } else {
    bump(se === 'winter' ? 1.2 : se === 'fall' ? 1.1 : se === 'summer' ? 0.92 : 1, se === 'winter' ? 'winter demand' : se === 'fall' ? 'cold coming' : 'warm weather');
    const ff = frostFree(s);
    bump(ff < 150 ? 1.1 : ff > 250 ? 0.9 : 1, ff < 150 ? 'a short, cold season' : 'a long, warm season');
  }
  const t = s.disaster.tracks, scarce = 1 - Math.min(t.stores, t.banks);
  if (scarce > 0.05) bump(1 + 0.4 * scarce, 'the stores are shut');
  bump(shockMult(s, g), shockWhy(s, g) ?? 'events');   // a raid, a storm or an epidemic (sim/tradeShocks.ts)
  f = Math.max(0.8, Math.min(1.5, f));
  return { value: BASE_VALUE[g] * f, why: why.length ? why.join(', ') : null, factor: f };
}
/** Share of the quote a household pays the family (85% at a stranger's goodwill, 95% at an ally's) and charges it (115% to 105%). */
const warm = (n: Neighbor) => Math.max(0, Math.min(1, n.disposition / 100));
export const payShare = (n: Neighbor): number => 0.85 + 0.1 * warm(n);
export const chargeShare = (n: Neighbor): number => 1.15 - 0.1 * warm(n);

/** What each kind of household will buy from the family. */
export const APPETITE: Record<NeighborKind, readonly Sellable[]> = {
  old_farmer: ['flour', 'wool', 'lumber', 'boots'],
  young_family: ['bread', 'blanket', 'candles', 'mittens'],
  prepper: ['candles', 'yarn', 'lumber', 'boots'],
  widow: ['bread', 'yarn', 'blanket', 'candles', 'mittens'],
  ranch: ['flour', 'bread', 'lumber', 'boots'],
  loner: ['candles', 'bread', 'flour', 'mittens'],
};

// ─────────────────────────────────────────────────────────────────────────
// Recipes
// ─────────────────────────────────────────────────────────────────────────

const today = (s: GameState) => { const c = chainsOf(s), d = dayIndex(s.clock.t); if (c.today.day !== d) c.today = { day: d, n: {} }; return c.today; };
function backlog(s: GameState, chore: ChoreId, hours: number): void {
  const lv = dailyOf(s).chores.levels;
  lv[chore] = Math.min(100, lv[chore] + hours * 100 / CLEAR_HOURS[chore]);
}
const busy = (s: GameState, chore: ChoreId): boolean => dailyOf(s).chores.levels[chore] >= BACKLOG_FULL;
const hasSaw = (s: GameState): boolean => readKit(s).items.some(t => t.cond > 0 && (TOOLS[t.kind].roles.cut ?? 0) > 0 && TOOLS[t.kind].price !== null);
const brokenTool = (s: GameState) => readKit(s).items.find(t => t.cond <= 0);
/** A tool that is worn (below half) but not broken: the smith can bring it back to this condition. */
export const MEND_TO = 0.6;
const wornTool = (s: GameState) => readKit(s).items.filter(t => t.cond > 0 && t.cond < 0.5 && t.max > 0.4).sort((a, b) => a.cond - b.cond)[0];
/** A pantry item the mill can grind: a bucket of wheat, or the home-grown sack. */
const grain = (s: GameState): 'wheat_bucket' | 'home_dry' | null => foodUnits(s, 'wheat_bucket') >= 1 ? 'wheat_bucket' : foodUnits(s, 'home_dry') >= 1 ? 'home_dry' : null;
const shearingWindow = (s: GameState): boolean => { const g0 = seasons(regionFor(s.site)).garden[0], d = calendarOf(s.clock).doy; return d >= g0 - 35 && d < g0 + 35; };

/** Why a recipe cannot run now (null: it can). The first thing missing, in plain words. */
export function problem(s: GameState, id: RecipeId): string | null {
  const n = today(s).n[id] ?? 0;
  if (n >= DAY_CAP) return 'done enough for today';
  switch (id) {
    case 'mill':
      if (!hasMill(s)) return 'needs a grain mill (Shop, Food)';
      if (!grain(s)) return 'needs wheat: a sealed bucket or the home-grown sack';
      if (busy(s, 'kitchen')) return 'the kitchen is behind: catch up first';
      return null;
    case 'bake':
      if (!hasOven(s)) return 'needs a wood oven (Build, Food)';
      if (foodUnits(s, 'flour') < 1) return 'needs a sack of flour (mill some)';
      if (s.stock.firewood < 0.05) return 'needs a little firewood';
      if (busy(s, 'kitchen')) return 'the kitchen is behind: catch up first';
      return null;
    case 'saw':
      if (!hasSaw(s)) return 'needs a working saw';
      if (s.stock.logs < logsPerBundle(s)) return `needs ${logsPerBundle(s)} logs (you have ${Math.floor(s.stock.logs)})`;
      if (busy(s, 'woodpile')) return 'the woodpile is behind: catch up first';
      return null;
    case 'shear': {
      const sheep = Math.floor(s.stock.sheep ?? 0);
      if (sheep < 1) return 'needs sheep';
      if (chainsOf(s).shorn === calendarOf(s.clock).year) return 'already sheared this year';
      if (!shearingWindow(s)) return 'shearing is in spring, before the heat';
      return null;
    }
    case 'spin': return held(s, 'wool') < 4 ? 'needs 4 lb of wool' : busy(s, 'kitchen') ? 'the kitchen is behind: catch up first' : null;
    case 'weave': return held(s, 'yarn') < 4 ? 'needs 4 lb of yarn' : busy(s, 'kitchen') ? 'the kitchen is behind: catch up first' : null;
    case 'candles': return foodUnits(s, 'lard') < 0.5 ? 'needs lard (butcher a pig)' : busy(s, 'kitchen') ? 'the kitchen is behind: catch up first' : null;
    case 'soap': return soapProblem(s);
    case 'knit': return held(s, 'yarn') < 1 ? 'needs a pound of yarn (spin some)' : busy(s, 'kitchen') ? 'the kitchen is behind: catch up first' : null;
    case 'resole':
      if (s.stock.hardware < 0.05) return 'needs a little hardware for tacks';
      if (foodUnits(s, 'lard') < 0.1) return 'needs a little lard for dubbin (butcher a pig)';
      return busy(s, 'gear') ? 'the gear is behind: catch up first' : null;
    case 'mend':
      if (!hasForge(s)) return 'needs a forge (Build, Home and work)';
      if (!wornTool(s)) return 'needs a worn tool that is not yet broken';
      if (s.stock.hardware < 0.05 || s.stock.firewood < 0.1) return 'needs a little hardware and firewood';
      return null;
    case 'forge':
      if (!hasForge(s)) return 'needs a forge (Build, Home and work)';
      if (!brokenTool(s)) return 'needs a broken tool to melt down';
      if (s.stock.firewood < 0.15) return 'needs a little firewood for the fire';
      return null;
  }
}

/** Run one recipe. Returns the problem, or null when it ran. Writes its own line to the log. */
export function run(s: GameState, id: RecipeId): string | null {
  const why = problem(s, id);
  if (why) return why;
  const c = chainsOf(s);
  switch (id) {
    case 'mill': {
      const g = grain(s)!;
      const y = flourYield(s);
      takeFood(s, g, 1); addFood(s, 'flour', y); addKitchenHours(s, RECIPES.mill.hours);
      if (!hasHandMill(s)) practiceGate(s, 'grain_mill', RECIPES.mill.hours);
      log(s, `Ground a bucket of wheat into ${y} sacks of flour.`);
      break;
    }
    case 'bake':
      takeFood(s, 'flour', 1); s.stock.firewood -= 0.05; addInv(s, 'bread', 24); addKitchenHours(s, RECIPES.bake.hours);
      log(s, 'A baking day: 24 loaves out of the oven.');
      break;
    case 'saw': {
      const n = logsPerBundle(s), mill = hasSawmill(s);
      s.stock.logs -= n; s.stock.lumber += 1; s.stock.firewood += OFFCUTS * 0.3; backlog(s, 'woodpile', sawHours(s));
      if (mill) practiceGate(s, 'sawmill', sawHours(s));
      log(s, `${mill ? `Ran ${n} logs through the sawmill` : `Sawed ${n} logs`} into a bundle of lumber (about $650 at the yard) and the offcuts for the stove.`);
      break;
    }
    case 'shear': {
      const sheep = Math.floor(s.stock.sheep ?? 0);
      addInv(s, 'wool', sheep * SHEAR_LB()); c.shorn = calendarOf(s.clock).year; backlog(s, 'animals', sheep * RECIPES.shear.hours);
      log(s, `Sheared ${sheep} sheep: ${sheep * SHEAR_LB()} lb of wool.`);
      break;
    }
    case 'spin': addInv(s, 'wool', -4); addInv(s, 'yarn', 3); addKitchenHours(s, RECIPES.spin.hours); log(s, 'Spun 3 lb of yarn.'); break;
    case 'weave': addInv(s, 'yarn', -4); addInv(s, 'blanket', 1); addKitchenHours(s, RECIPES.weave.hours); log(s, 'Wove a wool blanket.'); break;
    case 'candles': takeFood(s, 'lard', 0.5); addInv(s, 'candles', 2); addKitchenHours(s, RECIPES.candles.hours); log(s, 'Dipped two dozen candles.'); break;
    case 'soap': { const e = makeSoap(s); if (e) return e; break; }
    case 'knit': addInv(s, 'yarn', -1); addInv(s, 'mittens', 4); addKitchenHours(s, RECIPES.knit.hours); log(s, 'Knit four pairs of mittens from a pound of yarn.'); break;
    case 'resole':
      s.stock.hardware -= 0.05; takeFood(s, 'lard', 0.1); addInv(s, 'boots', 6); backlog(s, 'gear', RECIPES.resole.hours);
      log(s, 'A cobbler\'s day: six pairs of boots resoled and greased.');
      break;
    case 'mend': {
      const t = wornTool(s)!;
      t.cond = Math.min(t.max, Math.max(t.cond, MEND_TO)); t.max = Math.max(0.35, t.max - gateMix(s, 'forge', 0.03, 0.06)); t.cond = Math.min(t.cond, t.max); t.repairs += 1;
      s.stock.hardware -= 0.05; s.stock.firewood -= 0.1; backlog(s, 'gear', RECIPES.mend.hours); practiceGate(s, 'forge', RECIPES.mend.hours);
      log(s, 'The smith\'s fire: a worn tool brought back to use (a repair always costs it a little).');
      break;
    }
    case 'forge': {
      const t = brokenTool(s)!, kit = kitOf(s);
      kit.items.splice(kit.items.indexOf(t), 1);
      const kitH = Math.round(0.3 * gateFactor(s, 'forge') * 100) / 100;
      s.stock.firewood -= 0.15; s.stock.hardware += kitH; backlog(s, 'gear', RECIPES.forge.hours); practiceGate(s, 'forge', RECIPES.forge.hours);
      log(s, `Melted a broken tool down at the forge: ${kitH} kit of hardware.`);
      break;
    }
  }
  c.made[id] = (c.made[id] ?? 0) + 1;
  const t = today(s); t.n[id] = (t.n[id] ?? 0) + 1;
  return null;
}
const SHEAR_LB = () => SHEEP_LB;

// ─────────────────────────────────────────────────────────────────────────
// Selling, buying and routes
// ─────────────────────────────────────────────────────────────────────────

/** Most routes at once. */
export const MAX_ROUTES = 3;
export const EVERY_CHOICES: readonly number[] = [7, 14, 30];
const word = (n: Neighbor) => familyLabel(n.name).replace(/^the/, 'The');
const nameOf = (g: Sellable, q: number) => (q === 1 ? GOOD_NAME[g].one : GOOD_NAME[g].many);
const isCozy = (s: GameState) => s.disaster.difficulty === 'cozy';

/** How likely a household is to be there on the day: the ledger and the grudge decide (0 when it will not deal). */
export function reliability(s: GameState, n: Neighbor): number {
  if (n.status !== 'home' || n.members <= 0 || isHostile(s, n.id) || n.disposition < 0) return 0;
  const h = s.ledger?.houses[n.id];
  const stage = h?.grudge ?? 0, credit = h?.credit ?? 0;
  let p = 0.72 + 0.2 * warm(n) - 0.12 * stage;
  if (credit <= -20) p -= 0.08;   // the family owes them: they are sore about it
  if (credit >= 60) p -= 0.04;    // they owe the family and are slow to find it
  if (isCozy(s)) p += 0.08;
  return Math.max(0.3, Math.min(0.98, p));
}

/** A household's spare cash for a standing order, per member per day (2026-12-02 cap: trade stays a supplement; it was one lump of SPARE_PER_MEMBER a run, so a weekly order could drain $400 a head every week). */
export const ROUTE_SPARE_PER_DAY = 0.006;
/** How many units of the good the household can spare on a run, fractional: its spare per day times the days between runs, over the price. */
const spareUnits = (s: GameState, n: Neighbor, g: Sellable, every: number): number =>
  SPARE_PER_MEMBER * ROUTE_SPARE_PER_DAY * every * n.members / (quote(s, g).value * payShare(n));
/** Most the household can pay in one run, in whole units (at least one for the order form). */
function capQty(s: GameState, n: Neighbor, g: Sellable, every: number): number {
  return Math.max(1, Math.ceil(spareUnits(s, n, g, every) - 1e-9));
}
/** What it really takes on this run: the whole units it can spare, plus one more with the odds of the fraction left over (seeded), so a good dearer than the household's spare sells now and then, not every run. */
function runQty(s: GameState, n: Neighbor, g: Sellable, every: number, key: string): number {
  const f = spareUnits(s, n, g, every), whole = Math.floor(f);
  return whole + (hash01(`${key}:cap`, s.seed) < f - whole ? 1 : 0);
}

/** Why a route cannot be set up (null: it can). */
export function routeProblem(s: GameState, nid: string, g: Sellable, qty: number, every: number = 7): string | null {
  const n = s.neighbors.find(x => x.id === nid);
  if (!n || n.status !== 'home' || n.members <= 0) return 'Nobody is home there.';
  if (isHostile(s, nid) || n.disposition < 10) return `${word(n)} do not trust you enough for a standing order.`;
  if (!APPETITE[n.kind].includes(g)) return `${word(n)} have no use for ${GOOD_NAME[g].many}.`;
  const c = chainsOf(s);
  if (c.routes.length >= MAX_ROUTES) return `Most ${MAX_ROUTES} standing orders at once.`;
  if (c.routes.some(r => r.nid === nid && r.good === g)) return 'You already supply them with that.';
  if (!(qty >= 1) || qty > capQty(s, n, g, every)) return `${word(n)} can take up to ${capQty(s, n, g, every)} at a time.`;
  return null;
}
export function addRoute(s: GameState, nid: string, g: Sellable, qty: number, every: number): string | null {
  const why = routeProblem(s, nid, g, qty, every);
  if (why) return why;
  const c = chainsOf(s), n = s.neighbors.find(x => x.id === nid)!;
  c.routes.push({ id: `r${c.nextRoute++}`, nid, good: g, qty, every, due: dayIndex(s.clock.t) + every, late: 0, short: 0, runs: 0, last: 'Not yet run.' });
  return `${word(n)} will take ${qty} ${nameOf(g, qty)} every ${every === 7 ? 'week' : every === 14 ? 'two weeks' : 'month'}.`;
}
export function cancelRoute(s: GameState, id: string): void {
  const c = chainsOf(s);
  c.routes = c.routes.filter(r => r.id !== id);
}

/** What a household pays in once the shops are shut: this week's spare good. */
function payGood(s: GameState, n: Neighbor): StockGood {
  const sp = SPARE[n.kind];
  return sp[Math.floor(dayIndex(s.clock.t) / SWAP_DAYS) % sp.length];
}
/** The payment for a load of `q`: cash while money works, the household's spare good after (at least one unit or cash-equivalent). */
function pay(s: GameState, n: Neighbor, g: Sellable, q: number): { text: string; dollars: number } {
  const dollars = q * quote(s, g).value * payShare(n);
  if (moneyWorks(s)) { s.money += Math.round(dollars); return { text: `$${Math.round(dollars).toLocaleString('en-US')}`, dollars }; }
  const pg = payGood(s, n), price = barterPrices(s)[pg];
  const units = Math.max(1, Math.round(dollars / Math.max(0.01, price) * 10) / 10);
  move(s, pg, units);
  return { text: countOf(units, PAY_NAME[pg]), dollars };
}
const PAY_NAME: Record<StockGood, string> = { fresh: 'baskets of fresh food', frozen: 'packs of freezer meat', canned: 'cases of canned food', staples: 'sacks of staples', fuel: 'cans of fuel', firewood: 'face cords of firewood', meds: 'med kits', seed: 'seed lots', hygiene: 'hygiene kits' };

/** Once a day: run every route that is due. Returns log lines. Does nothing, and draws nothing, with no routes. */
export function chainsDay(s: GameState): string[] {
  const c = s.chains;
  if (!c || !c.routes.length) return [];
  const day = dayIndex(s.clock.t), out: string[] = [];
  for (const r of [...c.routes]) {
    if (day < r.due) continue;
    const n = s.neighbors.find(x => x.id === r.nid);
    if (!n || n.status !== 'home' || n.members <= 0) { c.routes = c.routes.filter(x => x !== r); out.push('A standing order ended: nobody is home there any more.'); continue; }
    const stage = s.ledger?.houses[r.nid]?.grudge ?? 0;
    const p = reliability(s, n);
    if (stage >= 2 || p <= 0) { r.last = 'On hold: they are not dealing.'; r.due = day + 7; continue; }
    if (hash01(`${r.id}:${day}`, s.seed) > p) {
      r.late++; r.due = day + 1;
      r.last = `${word(n)} did not come today.`;
      if (r.late >= 3 && !isCozy(s)) { c.routes = c.routes.filter(x => x !== r); c.dropped++; out.push(`You dropped the standing order with ${word(n)}: three no-shows.`); }
      else if (r.late === 1) out.push(`${word(n)} did not show for the load today; you will try again tomorrow.`);
      continue;
    }
    r.late = 0;
    const have_ = holding(s, r.good), q = Math.min(r.qty, Math.floor(have_ + 1e-9));
    if (q < Math.ceil(r.qty / 2)) {
      r.short++; r.due = day + r.every; r.last = `Short: you had ${Math.floor(have_)} of ${r.qty}.`;
      n.disposition = Math.max(-100, n.disposition - 1);
      out.push(`You were short for ${word(n)}: ${Math.floor(have_)} of the ${r.qty} ${GOOD_NAME[r.good].many} they wanted.`);
      if (r.short >= 3 && !isCozy(s)) { c.routes = c.routes.filter(x => x !== r); c.dropped++; out.push(`${word(n)} found another supplier.`); }
      continue;
    }
    r.short = 0;
    const cap = runQty(s, n, r.good, r.every, `${r.id}:${day}`), deliver = Math.min(q, cap);
    if (deliver < 1) { r.due = day + r.every; r.last = `${word(n)} had no cash to spare this time.`; continue; }
    take(s, r.good, deliver);
    const paid = pay(s, n, r.good, deliver);
    n.disposition = Math.min(100, n.disposition + 0.4);
    c.sold += paid.dollars; r.runs++; r.due = day + r.every;
    r.last = `Delivered ${deliver} ${nameOf(r.good, deliver)}; paid ${paid.text}.`;
    out.push(`${word(n)} took ${deliver} ${nameOf(r.good, deliver)} and paid ${paid.text}.`);
  }
  return out;
}

/** What a household has to sell the family now (this week's spare good), at what price, and why the family cannot buy (null: it can). */
export function buyOffer(s: GameState, n: Neighbor): { good: StockGood; qty: number; cost: number; per: number } | null {
  if (n.status !== 'home' || n.members <= 0) return null;
  const g = payGood(s, n), per = barterPrices(s)[g] * chargeShare(n);
  const qty = Math.max(1, Math.min(6, Math.round((60 + 20 * Math.min(n.members, 4)) / Math.max(1, per))));
  return { good: g, qty, per, cost: qty * per };
}
export function buyProblem(s: GameState, nid: string): string | null {
  const n = s.neighbors.find(x => x.id === nid);
  if (!n || n.status !== 'home' || n.members <= 0) return 'Nobody is home there.';
  if (isHostile(s, nid) || n.disposition < 0) return `${word(n)} will not deal with you.`;
  const last = chainsOf(s).bought[nid] ?? -999, left = SWAP_DAYS - (dayIndex(s.clock.t) - last);
  if (left > 0) return `You bought from ${word(n)} this week; try again in ${left} ${left === 1 ? 'day' : 'days'}.`;
  const o = buyOffer(s, n)!;
  const cash = moneyWorks(s) ? s.money : s.fin.cash;
  if (cash < o.cost) return `It would cost $${Math.round(o.cost).toLocaleString('en-US')}; you have $${Math.floor(cash).toLocaleString('en-US')} to spend.`;
  return null;
}
/** Buy this week's spare good for cash (the bank while money works, the safe's cash after). */
export function buy(s: GameState, nid: string): string {
  const why = buyProblem(s, nid);
  if (why) return why;
  const n = s.neighbors.find(x => x.id === nid)!, o = buyOffer(s, n)!;
  if (moneyWorks(s)) s.money -= Math.round(o.cost); else s.fin.cash -= Math.round(o.cost);
  move(s, o.good, o.qty);
  chainsOf(s).bought[nid] = dayIndex(s.clock.t);
  n.disposition = Math.min(100, n.disposition + 0.5);
  return `You bought ${countOf(o.qty, PAY_NAME[o.good])} from ${word(n)} for $${Math.round(o.cost).toLocaleString('en-US')}.`;
}

// ─────────────────────────────────────────────────────────────────────────
// What the panel shows
// ─────────────────────────────────────────────────────────────────────────

export interface RecipeLine { recipe: Recipe; /** null: it can run now. */ waiting: string | null; made: number }
export interface ChainLine { chain: typeof CHAINS[number]; steps: RecipeLine[]; /** One line of what the chain holds. */ holds: string }
function holdsLine(s: GameState, id: ChainId): string {
  const f = (n: number) => (Math.round(n * 10) / 10).toLocaleString('en-US');
  switch (id) {
    case 'bread': return `Flour ${f(foodUnits(s, 'flour'))} sacks, bread ${Math.floor(held(s, 'bread'))} loaves`;
    case 'lumber': return `Logs ${Math.floor(s.stock.logs)}, lumber ${f(s.stock.lumber)} bundles`;
    case 'wool': return `Wool ${f(held(s, 'wool'))} lb, yarn ${f(held(s, 'yarn'))} lb, blankets ${Math.floor(held(s, 'blanket'))}`;
    case 'light': return `Lard ${f(foodUnits(s, 'lard'))} pails, candles ${f(held(s, 'candles'))} dozen`;
    case 'iron': return `Broken tools ${readKit(s).items.filter(t => t.cond <= 0).length}, hardware ${f(s.stock.hardware)} kits`;
    case 'village': return `Mittens ${Math.floor(held(s, 'mittens'))} pairs, boots resoled ${Math.floor(held(s, 'boots'))} pairs, worn tools ${readKit(s).items.filter(t => t.cond > 0 && t.cond < 0.5).length}`;
  }
}
/** Every chain with each step's state, for the Trade and production panel. */
export function chainLines(s: GameState): ChainLine[] {
  const c = s.chains;
  return CHAINS.map(ch => ({
    chain: ch, holds: holdsLine(s, ch.id),
    steps: RECIPE_ORDER.filter(id => RECIPES[id].chain === ch.id).map(id => ({ recipe: RECIPES[id], waiting: problem(s, id), made: c?.made[id] ?? 0 })),
  }));
}
/**
 * Whether any chain is worth showing now: the family has a sheep, a mill, an oven, a saw with logs, a forge, lard, or has used one.
 * (Owning the equipment is enough: a mill with no wheat yet, an oven with no flour yet or a forge with nothing to melt used to hide the whole
 * panel, so the lines that say what each chain waits on never showed to the family that had just bought the tool. docs/DORMANT_SYSTEMS.md.)
 */
export function chainsRelevant(s: GameState): boolean {
  if (s.chains && (s.chains.routes.length || Object.keys(s.chains.made).length)) return true;
  return RECIPE_ORDER.some(id => id !== 'soap' && !problem(s, id)) || s.stock.sheep >= 1 || s.stock.logs >= 1 || hasWorkshop(s) || hasMill(s) || hasOven(s) || hasForge(s) || hasSawmill(s);
}

/** Surplus lines: what the family holds that a household would buy, with the quote and who wants it. */
export function surplusLines(s: GameState): Array<{ good: Sellable; qty: number; quote: Quote; buyers: string[] }> {
  return SELLABLE.filter(g => holding(s, g) >= 1).map(g => ({
    good: g, qty: Math.floor(holding(s, g)), quote: quote(s, g),
    buyers: s.neighbors.filter(n => n.status === 'home' && n.members > 0 && n.disposition >= 10 && APPETITE[n.kind].includes(g)).map(n => n.id),
  }));
}
