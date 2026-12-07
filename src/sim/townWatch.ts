/**
 * Town watch (docs/townroad/town-watch.md): what the nearby town looks like as the services fail, as far as the family can know.
 * Pure, no saved state. The picture is a function of the outside-world tracks; whether the family knows it is a function of what
 * reached the place lately (a passer-by seen, a trade at the line, a watcher on duty).
 */
import { dayIndex, type GameState } from './state';
import { log } from './economy';
import { tracksAt, type Track } from './disaster';
import { roadOf, afterHit } from './roadPassers';
import { sightUnits } from './roadWarn';

export type Band = 0 | 1 | 2 | 3;   // 0 bare/dark/none ... 3 normal
const band = (v: number): Band => (v >= 0.75 ? 3 : v >= 0.4 ? 2 : v >= 0.12 ? 1 : 0);

export interface TownPicture {
  shelves: Band; pumps: Band; law: Band; clinic: Band; lights: Band; banks: Band;
  /** Places burned or looted, 0-3, from how lawless the collapse is. */
  burned: Band;
}

const LAWLESS = new Set(['lawless', 'civil_war', 'wildfire', 'zombies', 'invasion']);

export function townPicture(s: GameState, t = s.clock.t): TownPicture {
  const d = s.disaster, tr = tracksAt(d, t) as Record<Track, number>;
  const since = d.kind ? t - d.hitAt : -1;
  const worse = 3 - band(Math.min(tr.law, tr.stores));
  const burned = (d.kind && since >= 0 && LAWLESS.has(d.kind) ? Math.min(3, Math.floor(since / 6) + (worse >= 2 ? 1 : 0)) : worse >= 3 && since >= 5 ? 1 : 0) as Band;
  return { shelves: band(tr.stores), pumps: band(tr.fuel), law: band(tr.law), clinic: band(tr.medical), lights: band(tr.grid), banks: band(tr.banks), burned };
}

export const townSignature = (p: TownPicture): string => `${p.shelves}${p.pumps}${p.law}${p.clinic}${p.lights}${p.banks}${p.burned}`;

/** Days since anything from town reached the place (Infinity: nothing has). */
export function townNewsAge(s: GameState): number {
  const r = s.road;
  if (!r) return sightUnits(s) >= 16 ? 0 : Infinity;
  const day = dayIndex(s.clock.t);
  let best = sightUnits(s) >= 16 ? 0 : Infinity;   // a watcher on the road, a tower or cameras: about 100 ft or more
  for (const x of r.recent) if (x.seen) best = Math.min(best, day - x.day);
  for (const p of r.passes) if (p.done && p.fate === 'traded') best = Math.min(best, day - Math.floor(p.at));
  return best;
}
export const FRESH_DAYS = 3;

/** Does the family know how the town stands? Cozy always; Standard and Hardcore only on a fresh sighting. */
export const townKnown = (s: GameState): boolean => s.disaster.difficulty === 'cozy' || townNewsAge(s) <= FRESH_DAYS;

const LINES: Record<keyof TownPicture, readonly [string, string, string, string]> = {
  shelves: ['The grocery shelves are bare.', 'Shelves are mostly empty; people queue for what comes in.', 'Some goods are short; limits on bread and milk.', 'The stores look stocked.'],
  pumps: ['Every pump is dry; cars sit abandoned at the station.', 'One pump has fuel, with a long line.', 'Fuel is rationed at the station.', 'The pumps are working.'],
  law: ['No deputies; the sheriff\'s office is shut.', 'A lone patrol, and a roadblock at the bridge.', 'Fewer patrols than before.', 'Patrols as usual.'],
  clinic: ['The clinic and pharmacy are shut.', 'The pharmacy turns people away; the clinic sees only the worst cases.', 'The clinic runs short hours.', 'The clinic is open.'],
  lights: ['The town is dark at night.', 'Only a few lights, from generators.', 'Rolling outages in town.', 'The streetlights are on.'],
  banks: ['The bank is shuttered; cash is refused.', 'A line outside the bank; withdrawals limited.', 'Limits at the bank counter.', 'The bank is open.'],
  burned: ['', 'A shop on Main Street is burned out.', 'Several burned places; windows boarded all down Main.', 'Whole blocks of the town have burned.'],
};
const ORDER: Array<keyof TownPicture> = ['shelves', 'pumps', 'law', 'clinic', 'lights', 'banks', 'burned'];

/** Lines about the town for the road panel: only the ones that have changed from normal, worst first. Empty if the family cannot know. */
export function townLines(s: GameState): string[] {
  if (!afterHit(s) || !townKnown(s)) return [];
  const p = townPicture(s);
  const out: Array<[number, string]> = [];
  for (const k of ORDER) {
    const v = p[k];
    if (k === 'burned') { if (v > 0) out.push([3 - v, LINES.burned[v]]); continue; }
    if (v < 3) out.push([v, LINES[k][v]]);
  }
  return out.sort((a, b) => a[0] - b[0]).map(x => x[1]).slice(0, 4);
}

/** The panel's one-line state of what is known. */
export function townKnowledgeNote(s: GameState): string {
  if (!afterHit(s)) return '';
  if (townKnown(s)) return '';
  return 'Nothing has come from town lately. A watch on the road, or a trade at the line, would tell you.';
}

/** Once a day: if the picture of the town changed since yesterday and the family can know it, one line in the log. */
export function townDay(s: GameState): void {
  if (!afterHit(s) || !townKnown(s)) return;
  const now = townSignature(townPicture(s)), before = townSignature(townPicture(s, s.clock.t - 1));
  if (now === before) return;
  const l = townLines(s);
  if (l.length) log(s, `Word from town: ${l[0]}`);
}
