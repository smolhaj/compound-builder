/**
 * Water treatment, the daily step and the readout (docs/depth/food.md). Pure.
 *
 * Where the water might be fouled (hauled creek water, a well too near a privy or the barn, rain off a roof into
 * a cistern) it is treated before it is drunk, once a day, by the method the family prefers; if that cannot be
 * done today it falls back down the list, and the log says so.
 *
 *  Boil     a rolling boil for a minute: takes out nearly everything (97 %). A person's drinking and cooking water
 *           burns about 2.4 lb of wood (0.003 face cord); free on a powered kitchen's electric range.
 *  Filter   a gravity filter (90 %); the cartridges wear (the old rate) and it does not stop everything. A
 *           reverse-osmosis set counts too (95 %, no wear).
 *  Bleach   plain unscented bleach, eight drops a gallon and a half hour's wait (85 %; creek water is cloudy and
 *           eats the dose: 70 %). A gallon bottle treats about 9,000 gal.
 *  Sun      clear bottles in a clear sun for six hours: free, only on a sunny day in the warm half of the year (75 %).
 *  None     the player's choice; the chance of dysentery is whatever the source gives.
 *
 * A finished filtration shed treats it all (99 %), free. Cozy and Hardcore keep the old rule unless the player picks
 * a method (sim/waterTreat.ts).
 */
import { calendarOf, dayIndex, type GameState } from './state';
import { logGate } from './nag';
import { mulberry32 } from './rng';
import { regionFor } from './climate';
import { wellFouling } from './sanitation';
import { kitchenPowered } from './kitchen';
import { gallonsText } from './units';
import { domeWellHousehold } from './dome/live';
import { DRINK_L, JUG_L, waterDaysStored } from './water';
import { isAuto, METHOD_LABEL, waterCareOf, waterMethod, WATER_METHODS, type WaterCare, type WaterMethod } from './waterTreat';
import { pluralize } from './words';

export const EFFECT = { boil: 0.97, filter: 0.9, ro: 0.95, bleach: 0.85, bleachCreek: 0.7, sun: 0.75, shed: 0.99 } as const;
/** Face cord a person's day of boiled water takes (0.003 ≈ 2.4 lb of seasoned wood), filter wear a person-day (the old rate), bleach a person-day (a gallon bottle = 5,000). */
export const WOOD_PP = 0.003, FILTER_PP = 0.0008, BLEACH_PP = 0.0002;
/** Risk of rain off a roof into the cistern (leaves, droppings), against creek water at 1. */
export const RAIN_RISK = 0.25;
/** Below this a well is not worth treating for. */
export const CLEAN_WELL = 0.05;

export type Source = 'creek' | 'well' | 'rain' | 'clean';
const ownWell = (s: GameState): boolean => s.structures.some(x => (x.kind === 'well_drilled' || x.kind === 'well_hand') && x.stage >= 5);
/** Where clean water comes from on a place with no well of its own kind, in words (null: nowhere, it is bought or carried in). */
const otherSource = (s: GameState): string | null => domeWellHousehold(s).litersPerDay > 0 ? 'Your water is from the well under the dome: nothing to treat.'
  : s.site.spring ? 'No well yet: your water is from the spring.'
  : s.structures.some(x => x.kind === 'reservoir' && x.stage >= 5) && (hasShed(s) || stock(s, 'water_filter') >= 1 || stock(s, 'ro_system') >= 1) ? 'No well yet: your water is from the reservoir, through the filter.' : null;
/** What the drinking water comes from and how fouled it is before any treatment (0–1). */
export function sourceOf(s: GameState): { kind: Source; risk: number } {
  if (s.utilities.hauling) return { kind: 'creek', risk: 1 };
  const f = wellFouling(s);
  if (f >= CLEAN_WELL) return { kind: 'well', risk: f };
  if (!ownWell(s) && s.structures.some(x => (x.kind === 'cistern' || x.kind === 'water_tower') && x.stage >= 5)) return { kind: 'rain', risk: RAIN_RISK };
  return { kind: 'clean', risk: 0 };
}

const people = (s: GameState) => s.personState.filter(ps => ps.needs.died == null && !ps.needs.left && !ps.needs.taken).length;
const stock = (s: GameState, k: string): number => (s.stock as unknown as Record<string, number>)[k] ?? 0;
const hasShed = (s: GameState) => s.structures.some(x => x.kind === 'filtration_shed' && x.stage >= 5);

/** Is it a clear, warm day (bottles in the sun)? */
export function sunnyToday(s: GameState): boolean {
  const { doy } = calendarOf(s.clock);
  return doy >= 100 && doy <= 290 && mulberry32(s.seed * 4423 + dayIndex(s.clock.t) * 17 + 5)() < Math.max(0.25, Math.min(0.92, 1 - regionFor(s.site).rainMm / 1800));
}

/** Can this method be done today for `n` people, and what would it take out? */
export function tryMethod(s: GameState, m: WaterMethod, n: number, creek: boolean): { eff: number; spend: () => void } | null {
  switch (m) {
    case 'boil': {
      if (kitchenPowered(s)) return { eff: EFFECT.boil, spend: () => undefined };
      const wood = WOOD_PP * n;
      return stock(s, 'firewood') >= wood ? { eff: EFFECT.boil, spend: () => { s.stock.firewood -= wood; const c = waterCareOf(s), y = calendarOf(s.clock).year; if (c.year !== y) { c.year = y; c.wood = 0; } c.wood = (c.wood ?? 0) + wood; } } : null;
    }
    case 'filter':
      if (stock(s, 'water_filter') >= 0.01) return { eff: EFFECT.filter, spend: () => { s.stock.water_filter = Math.max(0, s.stock.water_filter - FILTER_PP * n); } };
      return stock(s, 'ro_system') >= 1 ? { eff: EFFECT.ro, spend: () => undefined } : null;
    case 'bleach':
      return stock(s, 'water_bleach') >= BLEACH_PP * n ? { eff: creek ? EFFECT.bleachCreek : EFFECT.bleach, spend: () => { s.stock.water_bleach -= BLEACH_PP * n; } } : null;
    case 'sun':
      return sunnyToday(s) ? { eff: EFFECT.sun, spend: () => undefined } : null;
    default: return null;
  }
}

/** The order to try: the preferred method first, then the rest from the surest down. */
export const chain = (pref: WaterMethod): WaterMethod[] => (pref === 'none' || pref === 'auto' ? [] : [pref, ...(['boil', 'filter', 'bleach', 'sun'] as const).filter(m => m !== pref)]);

/** The first method in the chain that can be done today (nothing is spent until `spend()`). */
export function pickMethod(s: GameState, pref: WaterMethod, n: number, creek: boolean): { m: WaterMethod; t: NonNullable<ReturnType<typeof tryMethod>> } | null {
  for (const m of chain(pref)) { const t = tryMethod(s, m, n, creek); if (t) return { m, t }; }
  return null;
}
/** Share of the water's danger left if the daily step ran now: the same pick as purifyDay (a powered kitchen, RO, the sun and the fallback chain all count). */
export function estimateRiskLeft(s: GameState): number {
  if (hasShed(s)) return 1 - EFFECT.shed;
  const pref = waterMethod(s);
  if (pref === 'auto') return 1;
  const p = pickMethod(s, pref, Math.max(1, people(s)), sourceOf(s).kind === 'creek');
  return p ? 1 - p.t.eff : 1;
}

/** Once a day, from waterDay (after the jugs): treat the water by the method in force. Returns log lines. */
export function purifyDay(s: GameState): string[] {
  if (isAuto(s)) return [];
  const out: string[] = [], c = waterCareOf(s), pref = waterMethod(s), n = Math.max(1, people(s));
  const src = sourceOf(s);
  c.day = dayIndex(s.clock.t); c.risk = src.risk;
  if (hasShed(s)) { c.used = 'shed'; c.cut = EFFECT.shed; return out; }
  if (src.risk <= 0) { c.used = 'clean'; c.cut = 0; return out; }
  if (pref === 'none') { c.used = 'none'; c.cut = 0; return out; }
  const pick = pickMethod(s, pref, n, src.kind === 'creek');
  if (pick) {
    const { m, t } = pick;
    t.spend(); c.used = m; c.cut = t.eff;
    if (m !== pref && logGate(s, 'water-fallback', 5)) out.push(`Can't ${METHOD_LABEL[pref].toLowerCase()} today (${why(pref)}); the family is ${VERB[m]} instead.`);
    return out;
  }
  c.used = 'none'; c.cut = 0;
  if (logGate(s, 'water-untreated', 3)) out.push(`Nothing to treat the ${src.kind === 'creek' ? 'creek' : src.kind === 'rain' ? 'rain' : 'well'} water with today: no firewood to boil, no filter, no bleach, no clear sun. They are drinking it as it is. Dysentery follows bad water: boil it, filter it or bleach it.`);
  return out;
}
const VERB: Record<WaterMethod, string> = { auto: '', boil: 'boiling it', filter: 'running it through the filter', bleach: 'treating it with bleach', sun: 'setting bottles in the sun', none: '' };
function why(m: WaterMethod): string {
  return m === 'boil' ? 'no firewood' : m === 'filter' ? 'no filter' : m === 'bleach' ? 'no bleach' : m === 'sun' ? 'no clear sun' : '';
}

/** Days each method would last on what is in stock (Infinity: nothing to run out of), and what a day costs. */
export function supplyDays(s: GameState, m: WaterMethod): number {
  const n = Math.max(1, people(s));
  switch (m) {
    case 'boil': return kitchenPowered(s) ? Infinity : stock(s, 'firewood') / (WOOD_PP * n);
    case 'filter': return stock(s, 'ro_system') >= 1 ? Infinity : stock(s, 'water_filter') / (FILTER_PP * n);
    case 'bleach': return stock(s, 'water_bleach') / (BLEACH_PP * n);
    case 'sun': return Infinity;
    default: return 0;
  }
}

export interface WaterReadout {
  source: Source; risk: number;
  pref: WaterMethod; auto: boolean; shed: boolean;
  /** What is being done today (or `none` with a source at risk). */
  used: WaterCare['used']; cut: number;
  /** Gallons of drinking water in storage and the days it lasts, and the days the preferred method's supply lasts. */
  storedDays: number; methodDays: number;
  /** Chance the water makes someone sick today, as a percent, after treatment. */
  sickPct: number;
  line: string; tone: 'good' | 'warn' | 'bad';
}
const SRC_NAME: Record<Source, string> = { creek: 'hauled creek water', well: 'well water near a privy or the barn', rain: 'rain from the roof', clean: 'a clean well' };
export function waterReadout(s: GameState): WaterReadout {
  const c = s.waterCare, auto = isAuto(s), pref = waterMethod(s), src = sourceOf(s), shed = hasShed(s);
  const used = auto ? (src.risk > 0 ? 'none' : 'clean') : (c?.used ?? 'clean'), cut = auto ? 0 : (c?.cut ?? 0);
  const sick = src.kind === 'creek' ? 0.006 * (1 - cut) : src.kind === 'well' ? 0.005 * src.risk * (1 - cut) : src.kind === 'rain' ? 0.002 * (1 - cut) : 0;
  const storedDays = waterDaysStored(s);
  const methodDays = auto ? Infinity : supplyDays(s, pref);
  let line: string, tone: WaterReadout['tone'] = 'good';
  if (shed) line = 'The filtration shed treats all of it. Safe to drink.';
  else if (src.risk <= 0) line = ownWell(s) ? 'Your water is from a clean well: nothing to treat.' : otherSource(s) ?? 'No well yet: the place has no water of its own to treat.';
  else if (auto) { line = `Drinking ${SRC_NAME[src.kind]}. The old rule: any filter, firewood on hand or a filtration shed counts as treated.`; tone = 'warn'; }
  else if (used === 'none') { line = pref === 'none' ? `Drinking ${SRC_NAME[src.kind]} untreated (your choice).` : `Drinking ${SRC_NAME[src.kind]} untreated: nothing to treat it with today.`; tone = 'bad'; }
  else if (used === 'clean' || used === 'shed') { line = `Drinking ${SRC_NAME[src.kind]}. Nothing has been treated yet today: the family will ${pref === 'boil' ? 'boil it' : pref === 'filter' ? 'filter it' : pref === 'bleach' ? 'bleach it' : pref === 'sun' ? 'set it in the sun' : 'leave it'} when the day runs.`; tone = 'warn'; }
  else { line = `Treating ${SRC_NAME[src.kind]}: ${used === 'boil' ? 'boiled' : used === 'filter' ? 'filtered' : used === 'bleach' ? 'bleached' : 'set in the sun'} (${Math.round(cut * 100)} % of the danger taken out).`; if (used !== pref) tone = 'warn'; }
  return { source: src.kind, risk: src.risk, pref, auto, shed, used, cut, storedDays, methodDays, sickPct: Math.round(sick * 10000) / 100, line, tone };
}

/** The plan lines the Water page and the Food plan show: what is treated, how long the fuel lasts, what to buy. */
export function waterPlanLines(s: GameState): string[] {
  const r = waterReadout(s), out: string[] = [r.line];
  const n = Math.max(1, people(s));
  if (!r.shed && r.risk > 0 && !r.auto && r.pref !== 'none') {
    const d = r.methodDays;
    if (Number.isFinite(d)) {
      out.push(`${METHOD_LABEL[r.pref]}: supplies for ${d >= 365 ? 'more than a year' : d >= 1 ? `${Math.floor(d)} days` : 'less than a day'}${r.pref === 'boil' && !kitchenPowered(s) ? ` (about ${(WOOD_PP * n * 800).toFixed(1)} lb of wood a day)` : ''}.`);
      if (d < 14) out.push(`Fewer than two weeks of ${r.pref === 'boil' ? 'firewood' : r.pref === 'filter' ? 'filter cartridges' : 'bleach'}: a spare method matters.`);
    }
  }
  const liters = s.utilities.storedL + (s.stock.water_jugs ?? 0) * JUG_L;
  if (liters > 0) out.push(`Stored water: ${gallonsText(liters)}, ${pluralize(Math.floor(waterDaysStored(s)), 'day')} of everything, ${pluralize(Math.floor(liters / (n * DRINK_L)), 'day')} of drinking and cooking only.`);
  return out;
}
export { WATER_METHODS };
