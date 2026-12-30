/**
 * The weather day step and the frost-cover action (docs/depth/weather.md). Standard difficulty only. Reads the pure weather of
 * sim/dailyWeather.ts and keeps three small things in `s.weather`: the signs tally (`lore`), this year's frost damage (`frost`) and the
 * dry spell (`dry`). Logs the outlook warnings the player learns from: frost tonight, a dry spell, the drive in mud.
 */
import { calendarOf, dayIndex, type GameState } from './state';
import { castFor, castWords, frostDates, muddyDay, oddsWords, weatherDepthOn, weatherOn } from './dailyWeather';
import { weatherOf } from './weatherThreats';
import { gardensOf, plotFor, fieldsOf, sowWindow } from './crops';
import { logGate } from './nag';
import { gallonsText } from './units';

/** Litres a bed is watered a day in a dry spell, and the drinking reserve (a day per head) kept back from it. */
export const BED_WATER_L = 150, RESERVE_L_PER_HEAD = 12 * 3;
export const GARDEN_FROST_CUT = 0.3, GARDEN_FROST_CAP = 0.4, FIELD_FROST_CUT = 0.12, FIELD_FROST_CAP = 0.3, FALL_CUT = 0.1;
export const DRY_AFTER = 14;

const heads = (s: GameState): number => s.personState.filter(p => p.needs.died == null).length;

/** Why the beds cannot be covered tonight (null when they can). */
export function coverProblem(s: GameState): string | null {
  if (!weatherDepthOn(s)) return 'Not in this difficulty.';
  const beds = gardensOf(s).length;
  if (!beds) return 'There is no garden to cover.';
  const day = dayIndex(s.clock.t);
  if (s.weather?.frost?.covered === day) return 'The beds are already covered tonight.';
  if ((s.stock.hay ?? 0) < beds) return `Covering ${beds === 1 ? 'the bed' : `${beds} beds`} takes a bale of hay each.`;
  return null;
}

/** Cover the garden for tonight: a bale of hay a bed. Returns the problem, or null when done. */
export function coverBeds(s: GameState): string | null {
  const why = coverProblem(s);
  if (why) return why;
  const w = weatherOf(s), beds = gardensOf(s).length, { year } = calendarOf(s.clock);
  s.stock.hay -= beds;
  w.frost = { ...(w.frost && w.frost.year === year ? w.frost : { year, garden: 0, field: 0, told: -9 }), covered: dayIndex(s.clock.t) } as NonNullable<typeof w.frost>;
  return null;
}

/** Once a day, at the start of the day. Returns log lines. */
export function weatherDepthDay(s: GameState): string[] {
  const out: string[] = [];
  if (!weatherDepthOn(s)) return out;
  const w = weatherOf(s), day = dayIndex(s.clock.t), { doy, year } = calendarOf(s.clock);
  const fd = frostDates(s, year), today = weatherOn(s, day), night = weatherOn(s, day - 1);

  // the signs tally: yesterday's read of today, checked against today
  const lore = (w.lore ??= { n: 0, right: 0, lastDay: -1 });
  if (lore.lastDay !== day) {
    const c = castFor(s, day - 1, 1, 'signs');
    lore.n++;
    if (c.frost === today.frost && c.rain === (today.rain > 0)) lore.right++;
    lore.lastDay = day;
  }

  // last night's frost
  const f = (w.frost && w.frost.year === year ? w.frost : (w.frost = { year, garden: 0, field: 0, covered: -9, told: -9 }));
  if (night.frost && doy >= 2) {
    const nDoy = doy - 1, spring = nDoy < fd.first - 30;
    const beds = gardensOf(s);
    const [w0] = sowWindow(s);
    if (beds.length && nDoy >= w0 + 3) {
      if (f.covered === day - 1) { if (logGate(s, 'frost-saved', 3)) out.push('A frost last night, and the beds were covered: the garden came through.'); }
      else if (spring) {
        if (f.garden < GARDEN_FROST_CAP) { f.garden = Math.min(GARDEN_FROST_CAP, f.garden + GARDEN_FROST_CUT); out.push('A late frost caught the garden uncovered: the tender plants are blackened. Hay over the beds the night a frost is forecast saves them.'); }
      } else if (nDoy === fd.first) { f.garden = Math.min(GARDEN_FROST_CAP, f.garden + FALL_CUT); out.push('The first hard frost of fall took what was still standing in the garden. Cover the beds, or pick the last of it, when the outlook shows frost.'); }
    }
    if (spring) {
      let hit = 0;
      for (const fl of fieldsOf(s)) { const p = plotFor(s, fl); if (p.sown && p.sown.y === year && p.sown.doy <= nDoy - 3) hit++; }
      if (hit && f.field < FIELD_FROST_CAP) { f.field = Math.min(FIELD_FROST_CAP, f.field + FIELD_FROST_CUT); out.push('A frost nipped the young crop in the fields: some will need to come up again. (The family sows when the outlook shows no frost; a wrong forecast is how it happens.)'); }
    }
  }
  // tonight and tomorrow, as the family reads them
  if (today.frost || castFor(s, day, 0).frost) {
    const c = castFor(s, day, 0);
    if (castWords(s, c).frost && gardensOf(s).length && logGate(s, 'frost-warn', 1)) out.push(`Frost likely tonight (${c.source === 'radio' ? 'the radio' : 'the signs'}, ${oddsWords(c.odds)}). Cover the beds if they are up.`);
  }

  // dry spell
  const d = (w.dry && w.dry.year === year ? w.dry : (w.dry = { run: w.dry?.run ?? 0, year, stress: 0, fdays: 0, told: -99 }));
  const y = weatherOn(s, day - 1);
  d.run = y.rain >= 0.3 && !y.snow ? 0 : d.run + 1;
  if (doy > fd.last && doy < fd.first && d.run >= DRY_AFTER) {
    const beds = gardensOf(s).length;
    d.fdays += fieldsOf(s).length ? 1 : 0;
    if (beds) {
      const need = BED_WATER_L * beds, reserve = RESERVE_L_PER_HEAD * heads(s);
      if (s.stock.greywater >= 1) { /* the graywater beds are watered for free */ }
      else if (s.utilities.storedL - need >= reserve) { s.utilities.storedL -= need; if (logGate(s, 'dry-water', 5)) out.push(`Dry for ${d.run} days. The garden is being watered by hand: ${gallonsText(need)} a day from the tank.`); }
      else d.stress++;
    }
    if (d.told !== d.run && d.run === DRY_AFTER) { d.told = d.run; out.push(`No real rain for ${DRY_AFTER} days. The garden wants ${gallonsText(BED_WATER_L)} a bed a day, and the fields will thin. Keep the drinking water first; graywater and a bigger tank help.`); }
  }

  // mud
  if (muddyDay(s) && !s.site.improvements.drive && s.orders.some(o => o.status === 'ordered') && logGate(s, 'mud-day', 6))
    out.push('The drive is mud after the rain: a truck would be a day late. A gravel drive fixes it for good.');
  return out;
}
