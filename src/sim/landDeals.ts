/** Land deals that touch the county's books (split from landLadder.ts so land.ts has no load cycle through paperwork.ts). */
import { log } from './economy';
import { countyWorks, yearlyTax } from './paperwork';
import { acresOf, LAND_NAME, type Parcel } from './land';
import { lineUpkeepYear } from './landLadder';
import { onDeed, onFallThrough } from './neighborSale';
import { dayIndex, type GameState } from './state';

/** What buying this parcel at this price adds a year in property tax and in fence upkeep (shown before the player signs). */
export function yearlyCostOf(s: GameState, p: Parcel, price: number): { tax: number; line: number } {
  const taxBefore = yearlyTax(s), lineBefore = lineUpkeepYear(s);
  const was = { owner: p.owner, paid: p.paid };
  p.owner = 'you'; p.paid = price;
  const out = { tax: yearlyTax(s) - taxBefore, line: lineUpkeepYear(s) - lineBefore };
  p.owner = was.owner; p.paid = was.paid;
  return out;
}

/** Once a day: deeds record, or the deal falls through when the county is gone. */
export function landClosingDay(s: GameState): void {
  const day = dayIndex(s.clock.t);
  for (const p of s.land.parcels) {
    if (p.closes == null) continue;
    if (s.disaster.tracks.banks < 0.5 || s.disaster.tracks.law < 0.5) {
      const back = (p.paid ?? 0) + (p.fee ?? 0);
      s.money += back; p.paid = undefined; p.closes = p.fee = undefined; onFallThrough(s, p);
      log(s, `The deal on ${p.name} fell through: nobody is left at the county to record the deed. The $${back.toLocaleString('en-US')} came back.`);
      continue;
    }
    if (!countyWorks(s) || day < p.closes) continue;
    p.owner = 'you'; p.forSale = false; p.closes = p.fee = undefined;
    log(s, `The deed on ${p.name} is recorded: ${acresOf(p.rect)} acres of ${LAND_NAME[p.kind]} are yours.`);
    onDeed(s, p);   // a bought-out neighbor place brings its bundle (sim/neighborSale.ts)
  }
}

