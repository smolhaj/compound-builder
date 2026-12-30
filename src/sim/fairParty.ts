/** Who goes to the county fair, who stays, and what they ride in (sim/countyFair.ts). Pure. */
import { isAbsent } from './weekender';
import { isAway } from './rescue';
import { levelFor } from './skills';
import { roadVehicles, VEHICLES, type Vehicle } from './vehicles';
import type { GameState } from './state';
import { entryRow } from './fairEntries';
import type { EntryId } from './fairState';
import type { Person } from './family';

/** The most a family takes: a hamlet sends a party, not the hamlet. */
export const PARTY_MAX = 10;

const living = (s: GameState, i: number): boolean => { const n = s.personState[i]?.needs; return !!n && n.died == null && !n.taken && !n.left; };
/** Everybody free to go today: on the place, alive, not on another errand, not badly hurt. */
export const awayFrom = (s: GameState): Person[] => s.people.filter((p, i) => living(s, i) && !isAway(s, p.id) && !isAbsent(s, p.id) && s.personState[i].needs.hurt.reduce((a, h) => Math.max(a, h.sev), 0) < 50);

/** The trucks for `n` people (the roomiest first, one grown driver each), and the seats they give. No truck that runs: a neighbor on good terms has room for two. */
export function seatsFor(s: GameState, n: number, drivers = n): { cars: Vehicle[]; seats: number } {
  const cars: Vehicle[] = [];
  let seats = 0;
  for (const v of [...roadVehicles(s)].filter(v => v.fuel > 0 || s.stock.fuel > 0).sort((a, b) => VEHICLES[b.kind].seats - VEHICLES[a.kind].seats || (a.id < b.id ? -1 : 1))) {
    if (seats >= n || cars.length >= Math.max(1, drivers) || cars.length >= 3) break;
    cars.push(v); seats += VEHICLES[v.kind].seats;
  }
  if (!cars.length && s.neighbors.some(x => x.status === 'home' && x.members > 0 && x.disposition > 0)) return { cars, seats: 2 };
  return { cars, seats };
}

/** The party when `stay` grown people keep the place: guards stay first, then the elders, then whoever made none of the `entries`, then the best shots; when the seats run out, grown people give theirs up before the young do. */
export function partyOf(s: GameState, stay: number, entries: readonly EntryId[] = []): { going: Person[]; home: Person[] } {
  const made = new Set(stay > 0 ? entries.map(id => entryRow(s, id)?.maker.id) : []);
  const free = awayFrom(s), grown = free.filter(p => !p.kid);
  const keep = [...grown].sort((a, b) => Number(!!b.guard) - Number(!!a.guard) || Number(!!b.elder) - Number(!!a.elder) || Number(made.has(a.id)) - Number(made.has(b.id)) || levelFor(s, b, 'shooting') - levelFor(s, a, 'shooting') || (a.id < b.id ? -1 : 1)).slice(0, Math.max(0, Math.min(stay, grown.length)));
  const can = grown.filter(p => !keep.includes(p)), kids = can.length ? free.filter(p => p.kid) : [];
  const { seats } = seatsFor(s, Math.min(PARTY_MAX, can.length + kids.length), can.length);
  const room = Math.min(PARTY_MAX, seats), drive = [...can].sort((a, b) => Number(made.has(b.id)) - Number(made.has(a.id))), going = can.length ? [drive[0], ...kids, ...drive.slice(1)].slice(0, room) : [];
  const ids = new Set(going.map(p => p.id));
  return { going, home: s.people.filter((p, i) => living(s, i) && !ids.has(p.id)) };
}
