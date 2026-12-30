/**
 * "A night in the barn" on a place with no barn (or a camp by the pond on one with no pond). The cards about people at the gate were written for a farm with one, so on every other place
 * the barn is put as what is there: a dry floor, the yard, the woodpile. The words only; what a card costs and gives is the same. Pure (tested).
 * Only lines about the family's own barn pass through here; a neighbor's barn keeps its name. (Captions of a fight: sim/captionLand.ts.)
 */
import type { GameState } from './state';
import { hasFarmPond } from './farmPond';

/** A barn of the family's own stands. */
export const hasBarn = (s: Pick<GameState, 'structures'>): boolean => s.structures.some(st => /barn$/.test(st.kind) && st.finishedAt !== null);

const RULES: ReadonlyArray<readonly [RegExp, string]> = [
  // the odd jobs and the traveler (sim/folkChains.ts)
  [/Supper and the barn, one night/g, 'Supper and a dry floor, one night'],
  [/sleep in the hay\. At dawn there is a pile of kindling by the kitchen door and the barn is swept/g, 'sleep on the floor by the stove. At dawn there is a pile of kindling by the kitchen door and the step is swept'],
  [/sets up in the tack room/g, 'sets up a cot under the lean-to'],
  [/They are out of the barn before the rooster/g, 'They are up and gone before the rooster'],
  [/The barn, soup and meds, kept apart/g, 'A tarp shelter, soup and meds, kept apart'],
  [/A bed in the barn/g, 'A bed out of the wind'],
  [/disappears into the barn and reappears with straw in his hair/g, 'disappears behind the house and reappears with leaves in his hair'],
  [/The barn, but not the table/g, 'The yard, but not the table'], [/The barn is lent/g, 'The yard is lent'],
  [/The barn has not looked that good since it was built/g, 'The yard has never looked that good'],
  [/Your barn has a floor and a stove/g, 'Your place has a floor and a stove'],
  [/clinic day in the barn/g, 'clinic day on the place'],
  // the seasonal cards (sim/seasonalEncounters.ts, sim/catCare.ts)
  [/sleep in the barn/g, 'sleep under a tarp by the field'],
  [/(A|a) thin cat in the barn/g, '$1 thin cat by the door'], [/(A|a) cat in the barn/g, '$1 cat in the house'],
  [/is sitting on a hay bale watching the door/g, 'is sitting on the chopping block watching the door'], [/there are tracks in the dust/g, 'there are tracks by the step'],
  [/goes to sleep in the hay/g, 'goes to sleep behind the stove'], [/it owns the hay loft/g, 'it owns the woodpile'], [/looked the barn over/g, 'looked the place over'],
  // the disaster cards (sim/felt/kinds/, read through sim/felt/cards.ts)
  [/The old tractor in the barn has a magneto and no electronics/g, 'An engine old enough to have a magneto and no electronics would still run'],
  [/The cellar, the barn and the pump house are all/g, 'The cellar, the sheds and the pump house are all'],
  [/Offer the barn and a stove/g, 'Offer a tarp shelter and a stove'], [/You gave them the barn/g, 'You gave them a shelter in the yard'],
  [/Put them in the barn with a stove and blankets/g, 'Put them under tarps in the yard with a stove and blankets'], [/You put them in the barn/g, 'You put them up in the yard'],
  [/move the household into the barn/g, 'move the household out under tarps'], [/Warm hay and a lot of tension/g, 'Cold ground and a lot of tension'], [/You moved into the barn/g, 'You moved out under tarps'],
  [/too close to the hay/g, 'too close to the dry grass'],
  [/between it and the barn might/g, 'between it and the house might'],
  [/snow on the barn roof/g, 'snow on the roof'], [/clear the barn and the house roofs/g, 'clear the roofs'],
  [/in the hay loft behind a false wall/g, 'behind a false wall'], [/The patrol checked the barn and left/g, 'The patrol checked the house and left'],
  [/Keep it out of the barn/g, 'Keep it out of the pens'], [/The barn is clean/g, 'The pens are clean'], [/at the barn door/g, 'at the pens'], [/You closed the barn to visitors/g, 'You closed the pens to visitors'],
  [/an empty barn\. A lot of hard feelings in the stall/g, 'empty pens. A lot of hard feelings'], [/The barn is empty by order/g, 'The pens are empty by order'],
  [/Scrub and whitewash the barn/g, 'Scrub and whitewash the pens'], [/You scrubbed the barn/g, 'You scrubbed the pens'], [/clean barn/g, 'clean pens'], [/Skip the barn this year/g, 'Skip the animals this year'],
  [/The animals stay in the barn behind a closed door/g, 'The animals stay out of sight behind a closed gate'],
  [/behind the barn/g, 'behind the house'],
  [/night in the barn/g, 'night under your roof'], [/in the barn/g, 'under your roof'],
];

/** A camp "by the pond" on a place with no pond. */
const hasPond = (s: GameState): boolean => hasFarmPond(s) || s.structures.some(st => st.kind === 'pond' && st.finishedAt !== null);
const NO_POND: ReadonlyArray<readonly [RegExp, string]> = [[/park by the pond/g, 'park on the back corner'], [/haul water from the pond/g, 'haul water from the yard'], [/man from the pond/g, 'man from the back corner']];

/** The line as this place would say it: unchanged with a barn, and with the barn put another way without one. */
export function ownBarn(s: GameState, text0: string): string {
  const text = /pond/.test(text0) && !hasPond(s) ? NO_POND.reduce((t, [re, to]) => t.replace(re, to), text0) : text0;
  return !/barn|[Hh]ay|tack room|the dust/.test(text) || hasBarn(s) ? text : RULES.reduce((t, [re, to]) => t.replace(re, to), text);
}
