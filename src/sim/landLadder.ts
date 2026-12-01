/**
 * The land ladder (late game, optional; owner brief 2026-12-01). Money that
 * piles up idle has somewhere real to go: more ground, bought one adjacent
 * forty at a time, each rung dearer and slower than the last.
 *
 *  Price     the nth parcel you buy costs RUNG_PRICE[n] x its asking price (a buyer
 *            with cash assembling a block is known to every seller in the county).
 *  Closing   after you sign, the county surveys the line, reviews the lot split and
 *            records the deed: 14 days for the first, 21 / 35 / 45 / 60 for the next,
 *            longer where the county is strict (paperwork.ts COUNTY.strict). Until it
 *            closes the land is the seller's (no edge for the next purchase to share).
 *            Survey and recording come to $1,200 plus 1.5 % of the price, paid at signing.
 *            If the county and the banks go down first the deal falls through and the
 *            money comes back (a title company that cannot record refunds).
 *  Tax       the price paid goes on the assessment (paperwork.ts `assessed`), so the
 *            property tax rises with it (and with Cozy's reassessment).
 *  Line      a longer property line costs fence and gate upkeep every season
 *            (`LINE_UPKEEP_UNIT_YEAR` a world unit of line past the home place's own sides).
 *  Payoff    grazing, hay and creek ground adds pasture (`extraPasture`, read by herd.ts);
 *            timber is fellable and the wild game range grows with the acres (both already
 *            run off `ownsAt` / `ownedRects`); more room for joiners' homes and fields.
 *
 * Pure (tested). Cozy keeps all of it; nothing here is forced.
 */
import { log } from './economy';
import { COUNTY, countyWorks, yearlyTax } from './paperwork';
import { acresOf, LAND_NAME, type Parcel, type Rect } from './land';
import { dayIndex, type GameState } from './state';

export const RUNG_PRICE: readonly number[] = [1, 1.15, 1.35, 1.6, 1.9];
export const CLOSING_DAYS: readonly number[] = [14, 21, 35, 45, 60];
export const SURVEY_FEE = 1200, RECORDING = 0.015;
/** Fence and gate upkeep, $ a year a world unit (6 m) of line beyond the home place's own four sides. */
export const LINE_UPKEEP_UNIT_YEAR = 9;
/** Share of bought ground that is usable grass (the rest is draws, rock and brush). */
export const PASTURE_SHARE: Record<string, number> = { grazing: 0.6, hay: 0.75, creek_bottom: 0.7, timber: 0.15 };

const boughtList = (s: GameState): Parcel[] => s.land.parcels.filter(p => p.paid != null);
/** How many parcels you have bought (closed or in contract): the rung you are on. */
export const rungCount = (s: GameState): number => boughtList(s).length;
/** The price multiplier for the next parcel. */
export const rungFactor = (s: GameState): number => RUNG_PRICE[Math.min(RUNG_PRICE.length - 1, rungCount(s))];
/** Survey and recording fees for a price. */
export const closingFee = (price: number): number => Math.round((SURVEY_FEE + price * RECORDING) / 10) * 10;
/** Days from signing to the deed: the rung's wait, longer in a strict county. */
export function closingDays(s: GameState): number {
  const base = CLOSING_DAYS[Math.min(CLOSING_DAYS.length - 1, rungCount(s))];
  return Math.round(base * (0.7 + 0.3 * COUNTY[s.site.region].strict));
}
/** Days left on a parcel in contract (null when it is not). */
export const daysToClose = (s: GameState, p: Parcel): number | null => (p.closes == null ? null : Math.max(0, Math.ceil(p.closes - dayIndex(s.clock.t))));

const rectsYours = (s: GameState): Rect[] => [s.site.home, ...s.land.parcels.filter(p => p.owner === 'you').map(p => p.rect)];

/** Length of the outer line of a block of rects (world units; edges two rects share are not line). */
export function lineLength(rects: readonly Rect[]): number {
  let total = 0;
  const near = (a: number, b: number) => Math.abs(a - b) < 0.01;
  for (const r of rects) {
    // the four sides: [fixed coordinate, from, to, is a z-line (constant z)]
    const sides: Array<[number, number, number, boolean, 1 | -1]> = [[r.z0, r.x0, r.x1, true, -1], [r.z1, r.x0, r.x1, true, 1], [r.x0, r.z0, r.z1, false, -1], [r.x1, r.z0, r.z1, false, 1]];
    for (const [c, a, b, zLine, out] of sides) {
      let shared = 0;
      for (const o of rects) {
        if (o === r) continue;
        // a neighbor sits on the far side of this edge
        if (zLine) {
          const edge = out === 1 ? o.z0 : o.z1;
          if (near(edge, c)) shared += Math.max(0, Math.min(b, o.x1) - Math.max(a, o.x0));
        } else {
          const edge = out === 1 ? o.x0 : o.x1;
          if (near(edge, c)) shared += Math.max(0, Math.min(b, o.z1) - Math.max(a, o.z0));
        }
      }
      total += Math.max(0, b - a - shared);
    }
  }
  return total;
}
export const propertyLine = (s: GameState): number => lineLength(rectsYours(s));
/** The line beyond the home place's own four sides (what the upkeep bills). */
export const extraLine = (s: GameState): number => Math.max(0, propertyLine(s) - lineLength([s.site.home]));
export const lineUpkeepYear = (s: GameState): number => Math.round(extraLine(s) * LINE_UPKEEP_UNIT_YEAR);

/** Acres of usable grass the bought ground adds. */
export const extraPasture = (s: GameState): number =>
  s.land.parcels.reduce((a, p) => a + (p.owner === 'you' ? acresOf(p.rect) * (PASTURE_SHARE[p.kind] ?? 0.5) : 0), 0);

/** What buying this parcel at this price adds a year in property tax and in fence upkeep (shown before the player signs). */
export function yearlyCostOf(s: GameState, p: Parcel, price: number): { tax: number; line: number } {
  const taxBefore = yearlyTax(s), lineBefore = lineUpkeepYear(s);
  const was = { owner: p.owner, paid: p.paid };
  p.owner = 'you'; p.paid = price;
  const out = { tax: yearlyTax(s) - taxBefore, line: lineUpkeepYear(s) - lineBefore };
  p.owner = was.owner; p.paid = was.paid;
  return out;
}

/** What the land does for the place: a plain list for the Land tab. */
export function payoffLines(s: GameState): string[] {
  const mine = s.land.parcels.filter(p => p.owner === 'you');
  if (!mine.length) return [];
  const by = (k: string) => mine.filter(p => p.kind === k).reduce((a, p) => a + acresOf(p.rect), 0);
  const out: string[] = [];
  const g = Math.round(extraPasture(s));
  if (g > 0) out.push(`${g} more acres of grass for stock`);
  if (by('timber') > 0) out.push(`${by('timber')} acres of timber to mark and fell`);
  if (by('creek_bottom') > 0) out.push(`${by('creek_bottom')} acres of creek bottom (water and game)`);
  if (by('hay') > 0) out.push(`${by('hay')} acres of hay ground`);
  out.push('room for more joiners, fields and a longer stand-off');
  return out;
}

function clear(p: Parcel): void {
  p.closes = undefined; p.fee = undefined;
}

/** Once a day: deeds record, or the deal falls through when the county is gone. */
export function landClosingDay(s: GameState): void {
  const day = dayIndex(s.clock.t);
  for (const p of s.land.parcels) {
    if (p.closes == null) continue;
    if (s.disaster.tracks.banks < 0.5 || s.disaster.tracks.law < 0.5) {
      const back = (p.paid ?? 0) + (p.fee ?? 0);
      s.money += back; p.paid = undefined; clear(p);
      log(s, `The deal on ${p.name} fell through: nobody is left at the county to record the deed. The $${back.toLocaleString('en-US')} came back.`);
      continue;
    }
    if (!countyWorks(s) || day < p.closes) continue;
    p.owner = 'you'; p.forSale = false; clear(p);
    log(s, `The deed on ${p.name} is recorded: ${acresOf(p.rect)} acres of ${LAND_NAME[p.kind]} are yours.`);
  }
}

/** Test and tool helper: close every contract now. */
export function closeAllNow(s: GameState): void {
  for (const p of s.land.parcels) if (p.closes != null) { p.owner = 'you'; p.forSale = false; clear(p); }
}
