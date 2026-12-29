/**
 * Neighbors in a crisis (GDS 5.5, 10.5: a mutual-aid pact, neighbors who remember who helped). Two small, one-way
 * rules, both deterministic and both only ever adding help (no defensive number moves):
 *
 *  Relief     the day after a raid that was held or lost (read from the gate's tallies), households in the pact or on
 *             good terms (over 40) within 8 miles bring canned food (a case a head) and hands for a building; a lost
 *             fight brings twice the hands. The family owes half of what they bring (sim/neighborLedger.ts).
 *  Barn raising  when a household in the pact or on good terms (30+) loses its farm to fire, the family sends three
 *             cases and a day's work if it answers neighbors and can spare it (credit, goodwill, humanity); a pact
 *             member left without help cools. Answered once per fire.
 */
import { familyLabel, listText } from './words';
import { addWork, blockedReason, isFinished } from './construction';
import { barterOf, barterPrices, LABOR_DAY, WORK_PARTY_H } from './barter';
import type { Neighbor } from './encounters';
import { ledgerOf, recordFavor } from './neighborLedger';
import { lifeOf } from './neighborLife';
import { inPact } from './pact';
import { isHostile } from './neighborGrudge';
import { dayIndex, type GameState } from './state';

/** How far a household comes from, how well it must think of the family, and the word it takes to ride. */
export const RELIEF_KM = 13, RELIEF_MIN = 40, RAISE_MIN = 30;
/** Cases the family sends to a burned-out household. */
export const RAISE_CASES = 3;

const word = (n: Neighbor) => familyLabel(n.name).replace(/^the/, 'The');

/** Households that come to the family's relief. */
export const reliefHouses = (s: GameState): Neighbor[] =>
  s.neighbors.filter(n => n.status === 'home' && n.members > 0 && n.km <= RELIEF_KM && !isHostile(s, n.id) && (inPact(s, n.id) || n.disposition > RELIEF_MIN));

export function reliefDay(s: GameState): string[] {
  const out: string[] = [];
  if (s.ending && !s.ending.continued) return out;
  const L = ledgerOf(s);
  const day = dayIndex(s.clock.t);
  const tally = s.gate.raidsHeld + s.gate.raidsLost;
  // a new raid since yesterday: relief comes tomorrow (the first read only sets the mark)
  if (L.raids < 0) { L.raids = tally; L.lost = s.gate.raidsLost; }
  else if (tally > L.raids) { L.relief = { day: day + 1, lost: s.gate.raidsLost > L.lost }; L.raids = tally; L.lost = s.gate.raidsLost; }
  if (L.relief && day >= L.relief.day) {
    const { lost } = L.relief;
    L.relief = null;
    const p = barterPrices(s);
    const who = reliefHouses(s).slice(0, 3);
    for (const n of who) {
      const cases = Math.max(1, Math.min(4, n.members));
      s.stock.canned += cases;
      const hours = n.members * WORK_PARTY_H * (lost ? 2 : 1);
      const st = s.structures.find(x => !isFinished(x) && blockedReason(s, x) === null);
      if (st) addWork(s, st, hours);
      recordFavor(s, n.id, -0.5 * (cases * p.canned + (hours / 8) * (p.labor || LABOR_DAY)));
      n.disposition = Math.min(100, n.disposition + 1);
    }
    if (who.length) out.push(`${listText(who.map((n, i) => i ? familyLabel(n.name) : word(n)))} came over after the trouble with ${who.reduce((a, n) => a + Math.min(4, n.members), 0)} cases of food and ${lost ? 'a full day of hands' : 'a few hands'}.`);
  }
  // a barn raising for a neighbor whose farm burned
  for (const n of s.neighbors) {
    if (n.status !== 'home' || n.members <= 0 || L.answered[n.id] !== undefined || isHostile(s, n.id)) continue;
    const l = s.locals?.lives[n.id] ?? lifeOf(s, n);
    if (l.farm !== 'burned' || l.burnedDay === undefined || day - l.burnedDay > 3 || day < l.burnedDay) continue;
    const pact = inPact(s, n.id);
    if (!pact && n.disposition < RAISE_MIN) continue;
    L.answered[n.id] = day;
    if (barterOf(s).helpNeighbors && s.stock.canned >= RAISE_CASES) {
      s.stock.canned -= RAISE_CASES;
      const p = barterPrices(s);
      recordFavor(s, n.id, RAISE_CASES * p.canned + (p.labor || LABOR_DAY));
      n.disposition = Math.min(100, n.disposition + 6);
      s.gate.humanity = Math.min(100, s.gate.humanity + 1);
      out.push(`${word(n)} lost their farm to fire. You sent ${RAISE_CASES} cases of food and a day's work to the raising.`);
    } else if (pact) {
      n.disposition = Math.max(-100, n.disposition - 3);
      out.push(`${word(n)} lost their farm to fire and you could not help. A pact member remembers that.`);
    }
  }
  return out;
}
