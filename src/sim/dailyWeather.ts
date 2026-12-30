/**
 * Ordinary weather, and the outlook (docs/depth/weather.md). Pure and stateless: every number is a function of the game seed, the day and
 * the place, so the picture and the sums always agree and a replay is exact. Standard difficulty only (`weatherDepthOn`).
 *
 *  Day       `weatherOn(s, day)`: high, low, rain (spells, snow when cold) and whether the night is a frost.
 *  Frost     `frostDates(s, year)`: this year's real last and first frost, the region's median plus a seeded spread (late ones happen).
 *  Outlook   `outlook(s, ahead)`: what the family reads for tonight and the days to come, from folk signs or a radio, with the odds
 *            it states. A forecast is wrong exactly as often as it says (seeded, so it is the same wrong forecast on a reload).
 *  Work      `weatherWorkRate(s, duty, hour)`: outdoor work slows in the heat of the afternoon, the deep cold, rain and mud.
 *  Mud       `muddyDay(s)`: rain in the last three days (and the spring thaw in cold country).
 */
import { calendarOf, dayIndex, type GameState } from './state';
import { mulberry32 } from './rng';
import { regionFor } from './climate';
import { dayPeakF, slowActive, summerness } from './slowClimate';
import { forecastLeadScale } from './forecastLoss';
import { castBoost } from './legacyWorks';
import type { Duty } from './daily';
import { OUTDOOR_DUTIES } from './heatWork';

/** Cozy and Hardcore run exactly as before: only Standard has ordinary weather with consequences. */
export const weatherDepthOn = (s: Pick<GameState, 'disaster'>): boolean => (s.disaster.difficulty ?? 'standard') === 'standard';

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const roll = (seed: number, a: number, b: number, salt: number): number => mulberry32((Math.imul(seed | 0, 9301) + Math.imul(a | 0, 4099) + Math.imul(b | 0, 131) + salt * 7919) >>> 0)();

/** Smooth seeded noise in -1..1 with a feature size of `period` days. */
function smooth(seed: number, day: number, period: number, salt: number): number {
  const b = Math.floor(day / period), f = day / period - b, t = f * f * (3 - 2 * f);
  const a = roll(seed, b, 0, salt) * 2 - 1, c = roll(seed, b + 1, 0, salt) * 2 - 1;
  return a + (c - a) * t;
}

export interface DayWeather {
  highF: number; lowF: number;
  /** 0 none; otherwise how hard it rains (0.3 drizzle to 1.5 downpour). */
  rain: number;
  /** The precipitation is snow (it was cold). */
  snow: boolean;
  frost: boolean;
}

export interface FrostDates { last: number; first: number }
const frostCache = new Map<string, FrostDates>();
/** This year's real last spring frost and first fall frost (day of year). */
export function frostDates(s: Pick<GameState, 'seed' | 'site'>, year: number): FrostDates {
  const [m0, m1] = regionFor(s.site).frost;
  const key = `${s.seed}|${year}|${m0}|${m1}`;
  const hit = frostCache.get(key);
  if (hit) return hit;
  const r1 = roll(s.seed, year, 1, 11), r2 = roll(s.seed, year, 2, 12);
  const last = Math.round(m0 + (r1 - 0.5) * 20 + (r1 > 0.85 ? 8 : 0));
  const first = Math.max(last + 40, Math.round(m1 - (r2 - 0.5) * 18 - (r2 > 0.9 ? 7 : 0)));
  const out = { last, first };
  if (frostCache.size > 64) frostCache.clear();
  frostCache.set(key, out);
  return out;
}

/** Day of year and year of a day index (the clock's start date counted in). */
export function calOf(s: Pick<GameState, 'clock'>, day: number): { doy: number; year: number } {
  const days = s.clock.startDoy - 1 + day;
  return { doy: (((days % 365) + 365) % 365) + 1, year: s.clock.startYear + Math.floor(days / 365) };
}

/** One cache for every state: keyed by all the inputs a day's weather reads (the seed, the day, the place's climate numbers and the day's seasonal high, which carries the slow-climate disasters), so a clone, a reload or a climate change can never see a stale day. */
const dayCache = new Map<string, DayWeather & { mud?: boolean }>();

/** The weather of a day (day index, as `dayIndex(clock.t)`). */
export function weatherOn(s: GameState, day: number): DayWeather {
  const { doy, year } = calOf(s, day);
  const R = regionFor(s.site);
  const peak = dayPeakF(s, doy);
  const key = `${s.seed}|${day}|${year}|${s.site.region}|${R.frost[0]},${R.frost[1]},${R.rainMm},${R.janLowF}|${peak.toFixed(2)}`;
  const hit = dayCache.get(key);
  if (hit) return hit;
  const wint = 1 - summerness(doy);
  const highF = Math.round(peak + (7 + 6 * wint) * smooth(s.seed, day, 5, 21));
  const dry = clamp(1.15 - R.rainMm / 900, 0.1, 0.95);
  const lowBase = highF - (15 + 13 * dry);
  // frost: the nights of the cold half of the year; the real last and first are guaranteed frosts, the stretch before them mostly so
  const fd = frostDates(s, year);
  const warmWinter = R.janLowF >= 32;
  let frost = false;
  if (doy < fd.last || doy > fd.first) {
    const d = doy < fd.last ? fd.last - doy : doy - fd.first;
    const p = Math.min(1, 0.5 + 0.025 * d) * (warmWinter ? 0.35 : 1);
    frost = roll(s.seed, day, 3, 13) < p;
  } else if (doy === fd.last || doy === fd.first) frost = true;
  let lowF = Math.round(lowBase);
  if (frost) lowF = Math.min(lowF, 31 - Math.floor(roll(s.seed, day, 4, 14) * 5)); else lowF = Math.max(lowF, 34 + Math.floor(roll(s.seed, day, 5, 15) * 3));
  // rain falls in spells: a slow wave plus a daily draw
  const pRain = clamp(0.06 + R.rainMm / 2800, 0.07, 0.42);
  const wave = smooth(s.seed, day, 3, 22) * 0.5 + 0.5;   // rain comes in spells: a slow wave lifts and lowers the daily odds
  const wet = roll(s.seed, day, 6, 16) < pRain * (0.4 + 1.2 * wave);
  const rain = wet ? Math.round((0.3 + 1.2 * roll(s.seed, day, 7, 17) ** 1.6) * 10) / 10 : 0;
  const out: DayWeather = { highF, lowF: Math.min(lowF, highF - 4), rain, snow: rain > 0 && highF <= 34, frost };
  if (dayCache.size > 400) dayCache.clear();
  dayCache.set(key, out);
  return out;
}

// ── The outlook ────────────────────────────────────────────────────────────

export type CastSource = 'signs' | 'radio';
/** A shortwave radio (hand crank) or a ham rig brings the weather service; after a satellite loss it is no better than the sky. */
export function castSource(s: GameState): CastSource {
  const radio = (s.stock.sw_radio ?? 0) >= 1 || (s.stock.ham_rig ?? 0) >= 1;
  return radio && forecastLeadScale(s) >= 1 ? 'radio' : 'signs';
}

/** The family's tally of how often the signs held (kept in s.weather.lore). */
export interface Lore { n: number; right: number; lastDay: number }
export const LORE_FULL_DAYS = 150;

/** The chance a forecast `ahead` days out is right (1 to 3). */
export function castAccuracy(s: GameState, source: CastSource, ahead: number): number {
  if (source === 'radio') return clamp(0.92 - 0.06 * (ahead - 1), 0.5, 0.95);
  const n = s.weather?.lore?.n ?? 0;
  const up = castBoost(s);   // (an observatory's log and glass: sim/legacyWorks.ts)
  return clamp(0.62 + 0.18 * Math.min(1, n / LORE_FULL_DAYS) - 0.07 * (ahead - 1), 0.4, 0.85) + up;
}

export interface Cast {
  ahead: number; day: number;
  frost: boolean; rain: boolean; hot: boolean;
  /** The odds the forecast states for itself, 0..1. */
  odds: number;
  source: CastSource;
}

/** What the family reads for the day `ahead` days from `fromDay` (0 = tonight). Wrong as often as it says, the same way every time. */
export function castFor(s: GameState, fromDay: number, ahead: number, source = castSource(s)): Cast {
  const day = fromDay + ahead, truth = weatherOn(s, day);
  const acc = ahead === 0 ? Math.min(0.97, castAccuracy(s, source, 1) + 0.06) : castAccuracy(s, source, ahead);
  const flip = (salt: number) => roll(s.seed, day * 8 + ahead, source === 'radio' ? 1 : 2, 30 + salt) >= acc;
  return {
    ahead, day, odds: acc, source,
    frost: truth.frost !== flip(0), rain: (truth.rain > 0) !== flip(1), hot: (truth.highF >= 90) !== flip(2),
  };
}

/** How far outside the usual frost dates a wrong reading may still say frost, days. */
const FROST_SLACK = 30;
/**
 * An outlook in a few words. The odds and the tally are the signs' own; what is said must still suit the season: a wrong reading of a June night is not
 * frost, nor a hot day in January (play 189: "In three days: frost" on June 14 under 76 degrees).
 */
export function castWords(s: GameState, c: Cast): { text: string; frost: boolean } {
  const { doy } = calOf(s, c.day), [last, first] = regionFor(s.site).frost;
  const frost = c.frost && (doy < last + FROST_SLACK || doy > first - FROST_SLACK), hot = c.hot && dayPeakF(s, doy) >= 72;
  return { text: [frost && 'frost', c.rain && 'rain', hot && 'hot'].filter(Boolean).join(', ') || 'fair', frost };
}

/** Tonight and the next three days, as the family reads them. */
export function outlook(s: GameState): Cast[] {
  const day = dayIndex(s.clock.t);
  return [0, 1, 2, 3].map(a => castFor(s, day, a));
}

/** The odds in words, honest and plain. */
export function oddsWords(p: number): string {
  const n = Math.round(p * 10);
  return `about ${n} in 10`;
}

// ── Mud, and work in the weather ───────────────────────────────────────────

/** How wet the ground is today: rain of the last three days (snow does not count), 0 .. ~2.5. */
export function groundWet(s: GameState, day = dayIndex(s.clock.t)): number {
  let w = 0;
  [1, 0.6, 0.35].forEach((k, i) => { const d = weatherOn(s, day - i); if (d.rain > 0 && !d.snow) w += k * d.rain; });
  return w;
}
/** Today the ground is mud: heavy rain just fell, or the thaw in cold country (three weeks before the last frost to a week after). */
export function muddyDay(s: GameState, day = dayIndex(s.clock.t)): boolean {
  if (!weatherDepthOn(s)) return false;
  const w = weatherOn(s, day) as DayWeather & { mud?: boolean };
  if (w.mud !== undefined) return w.mud;
  return (w.mud = muddyCompute(s, day));
}
function muddyCompute(s: GameState, day: number): boolean {
  const R = regionFor(s.site), { doy } = calOf(s, day);
  const thaw = R.cold >= 0.9 && doy >= R.frost[0] - 20 && doy <= R.frost[0] + 7 && !weatherOn(s, day).frost;
  return groundWet(s, day) >= 1.0 || (thaw && groundWet(s, day) >= 0.3);
}

/** The air at an hour of the day (F): the low near 3 a.m., the high near 3 p.m. */
export function airAt(w: DayWeather, hour: number): number {
  return w.lowF + (w.highF - w.lowF) * (0.5 - 0.5 * Math.cos(2 * Math.PI * (hour - 3) / 24));
}

/** The duties that haul and dig: the mud costs them more. */
const MUD_DUTIES: ReadonlySet<Duty> = new Set<Duty>(['build', 'wood', 'water']);
export const WORK_FLOOR = 0.6;

export interface WorkNow { rate: number; why: string | null }
/** Multiplier on a person's outdoor work rate this hour (1 for an indoor duty, in Cozy and Hardcore, or in fine weather) and the main reason. */
export function weatherWork(s: GameState, duty: Duty, hour: number): WorkNow {
  if (!OUTDOOR_DUTIES.has(duty) || !weatherDepthOn(s)) return { rate: 1, why: null };
  const day = dayIndex(s.clock.t), w = weatherOn(s, day), t = airAt(w, hour);
  let rate = 1, why: string | null = null, worst = 0;
  const take = (cost: number, reason: string) => { rate *= 1 - cost; if (cost > worst) { worst = cost; why = reason; } };
  // a runaway-heat disaster already slows outdoor work by wet-bulb (sim/heatWork.ts) and its delta is in today's high: count the heat once
  if (t > 90 && !slowActive(s, 'runaway_heat')) take(clamp((t - 90) * 0.02, 0, 0.3), 'the heat');
  if (t < 15) take(clamp((15 - t) * 0.01, 0, 0.3), 'the cold');
  if (w.rain > 0 && hour >= 6 && hour < 20) take(w.snow ? 0.1 : 0.15, w.snow ? 'the snow' : 'the rain');
  if (MUD_DUTIES.has(duty) && muddyDay(s, day)) take(0.1, 'the mud');
  return { rate: Math.max(WORK_FLOOR, rate), why };
}
export const weatherWorkRate = (s: GameState, duty: Duty, hour: number): number => weatherWork(s, duty, hour).rate;

/** Share of a year's garden or field crop the weather has kept (frost nights, a dry spell): 1 in a fine year, in Cozy and Hardcore, or before any trouble. */
export function weatherYieldK(s: GameState, kind: 'garden' | 'field'): number {
  const w = s.weather;
  if (!w || !weatherDepthOn(s)) return 1;
  const year = calendarOf(s.clock).year;
  const f = w.frost && w.frost.year === year ? (kind === 'garden' ? w.frost.garden : w.frost.field) : 0;
  const d = w.dry && w.dry.year === year ? (kind === 'garden' ? Math.min(0.15, 0.012 * w.dry.stress) : Math.min(0.12, 0.006 * w.dry.fdays)) : 0;
  return (1 - f) * (1 - d);
}

/** The sowing waits while frost is in tonight's or tomorrow's outlook (the family sows by the forecast it has; a wrong one is how seedlings get nipped). */
export function sowHold(s: GameState, w0: number): boolean {
  // the weather day step makes `lore` on its first day: a state it has never run on (a bare fixture calling the farm step) has no outlook to wait on
  if (!weatherDepthOn(s) || !s.weather?.lore) return false;
  const { doy } = calendarOf(s.clock), day = dayIndex(s.clock.t);
  return doy < w0 + 20 && (castFor(s, day, 0).frost || castFor(s, day, 1).frost);
}

/** The one reading of today's sky for other systems (docs/depth/weather.md "Hook"): food, solar, drying and the rest should read this and not roll their own. */
export function skyToday(s: GameState, day = dayIndex(s.clock.t)): { sunny: boolean; rainy: boolean; snowy: boolean; hot: boolean; warm: boolean; frost: boolean; highF: number; lowF: number } {
  const w = weatherOn(s, day), storm = s.weather?.active;
  const stormy = !!storm && day >= storm.at && day <= storm.until && ['flood', 'flash_flood', 'hurricane_remnants', 'hail', 'derecho', 'tornado', 'windstorm', 'blizzard', 'ice_storm'].includes(storm.kind);
  const heatWave = !!storm && storm.kind === 'heat_wave' && day >= storm.at && day <= storm.until;
  return { sunny: w.rain === 0 && !stormy, rainy: w.rain > 0 || stormy, snowy: w.snow || (!!storm && (storm.kind === 'blizzard' || storm.kind === 'ice_storm') && stormy), hot: w.highF >= 90 || heatWave, warm: w.highF >= 70, frost: w.frost, highF: w.highF, lowF: w.lowF };
}
