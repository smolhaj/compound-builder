/**
 * The last one standing (playtest 2026-11: three prepper games ended "still going" with one survivor, a slow death with no
 * warning). When exactly one person is left alive on a place that has had a family, the game says so once, plainly, names
 * what is most likely to kill them next and what can still be done, and keeps a line on the Compound board until it is no
 * longer true. Pure: the log and chronicle lines are the only writes; nothing is added to the save (the chronicle line is the
 * "already said" mark, keyed by the person's name).
 */
import type { GameState } from './state';
import { chronicle } from './lineage';
import { fosterHome } from './orphans';

export interface LastOne { name: string; need: string; hope: string }

/** Marks the chronicle line, so the warning comes once per person. */
const MARK = 'Last one standing: ';

/** The one person alive on the place, when a family has been lost around them (null for a place that never had a family, and for a wipe). */
export function lastOne(s: GameState): LastOne | null {
  const alive = s.people.map((p, i) => ({ p, n: s.personState[i]?.needs })).filter(x => x.n && x.n.died == null && !x.n.left);
  if (alive.length !== 1) return null;
  if (s.people.length < 2 || s.ending?.kind === 'wipe') return null;
  const { p, n } = alive[0];
  // what is closest to killing them
  const thirsty = s.utilities.report.shortL > s.utilities.report.useL * 0.5;
  const need = n.health < 40 || n.hurt.length ? 'wounds or illness'
    : n.hunger > 5000 || (!s.food.fromStores && s.food.ateKcal < s.food.needKcal * 0.9) ? 'hunger'
    : thirsty || (n.dry ?? 0) > 0 ? 'thirst'
    : (n.chill ?? 0) > 0 ? 'the cold'
    : 'being alone: nobody to stand a watch, mend a wound or work the land';
  const hope = s.gate.pending ? 'Someone is at the gate: taking them in is the way back.'
    : fosterHome(s) ? 'Take in whoever comes to the gate, or go to the neighbors.'
    : 'Take in whoever comes to the gate: it is the only way the family goes on.';
  return { name: p.first, need, hope };
}

/** One line for the log, the Compound board and the Years page. */
export const lastOneText = (l: LastOne): string => `${l.name} is the last one on the place. If ${l.name} goes, the family goes. Watch ${l.need}. ${l.hope}`;

/** Once a day: say it the first time (log + chronicle). Returns the log lines. */
export function lastOneDay(s: GameState): string[] {
  const l = lastOne(s);
  if (!l) return [];
  const mark = `${MARK}${l.name}.`;
  if (s.lineage.chronicle.some(e => e.text.startsWith(mark))) return [];
  chronicle(s, 'threat', `${mark} ${lastOneText(l)}`);
  return [lastOneText(l)];
}
