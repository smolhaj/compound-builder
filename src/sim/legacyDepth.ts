/**
 * Legacy depth (content depth, 2026-12-01): what a family hands down. Two small payoffs on top of Established and Founded (sim/founded.ts):
 *
 *   Heirlooms   when the place becomes Established, when it becomes Founded and when a generation passes, the family keeps one thing
 *               from how it lived: the seed box if it saved seed, a blanket woven on the place, a beam the neighbors signed at a barn
 *               raising, the smith's mended hatchet. The pool is fixed (14) and the pick is deterministic: the first one the family's own
 *               history earns, in the order below, else a plain one that every house has. Each pays 10 dynasty points, once.
 *   Epilogues   when the last living member of a generation of the family is gone and a later generation is on the place, the chronicle
 *               gets a named epilogue: who they were, how long the place knew them, what they left.
 *
 * Points and words only: no resource, no threat and no survival number changes, so nothing here moves the balance. The dome rule needs
 * nothing (nothing outside touches it). Pure; no random draws.
 */
import type { GameState } from './state';
import { dayIndex } from './state';
import { award, chronicle } from './lineage';
import { seasonalOf } from './seasonalEncounters';

export interface Heirloom { id: string; name: string; text: string; year: number; why: 'established' | 'founded' | 'generation' }
interface Def { id: string; name: string; text: string; earned: (s: GameState) => boolean }

const made = (s: GameState, id: 'weave' | 'knit' | 'resole' | 'mend' | 'forge' | 'candles' | 'bake'): number => s.chains?.made[id] ?? 0;
const seen = (s: GameState, id: keyof NonNullable<ReturnType<typeof seasonalOf>['seen']>): number => s.gate.seasonal?.seen[id] ?? 0;

/** The pool, most specific first. The last two are plain and are always earned. */
export const HEIRLOOMS: readonly Def[] = [
  { id: 'seed_box', name: 'The seed box', text: 'A wooden box of paper twists, each marked in pencil with a name and a year, kept dry through every hard winter.', earned: s => (s.farm?.seeds?.kept ?? 0) > 0 || (s.stock.seed_saved ?? 0) > 0 },
  { id: 'seed_shoebox', name: 'A shoebox of swapped seed', text: 'Twists from three farms up the valley, most of them in handwriting nobody living can name.', earned: s => seen(s, 'seed_swap') > 0 },
  { id: 'signed_beam', name: 'The signed beam', text: 'A short length of barn timber with the names of the whole road burned into it the Saturday the frame went up.', earned: s => seen(s, 'barn_raising') > 0 },
  { id: 'smith_hatchet', name: 'The smith\'s hatchet', text: 'A hatchet the wandering smith mended so many times it has had three handles and one head, and still hangs by the door.', earned: s => seen(s, 'wandering_smith') > 0 || made(s, 'mend') > 0 },
  { id: 'hive_box', name: 'The swarm box', text: 'A plain hive body painted a pale green by the children, the first one the family caught in the orchard.', earned: s => seen(s, 'bee_swarm') > 0 },
  { id: 'ice_saw', name: 'The ice saw', text: 'A long, toothed blade with a worn wooden grip, last used on the pond the winter the whole road cut together.', earned: s => seen(s, 'ice_cutters') > 0 },
  { id: 'blanket', name: 'The first blanket', text: 'A heavy wool blanket woven on the place from its own sheep, with one crooked stripe nobody has ever fixed.', earned: s => made(s, 'weave') > 0 },
  { id: 'mittens', name: 'A pair of knit mittens', text: 'Small, gray and patched at the thumb, knit from the first yarn the place spun.', earned: s => made(s, 'knit') > 0 },
  { id: 'boots', name: 'The resoled boots', text: 'A pair of boots resoled so often the leather is mostly tacks and dubbin; they are not for wearing any more.', earned: s => made(s, 'resole') > 0 },
  { id: 'anvil', name: 'A small anvil', text: 'Forged iron that came out of a broken tool and into a hundred repairs.', earned: s => made(s, 'forge') > 0 },
  { id: 'candlestick', name: 'The candlestick', text: 'Tin, dented, and kept for the nights the lights went out and the family sat together.', earned: s => made(s, 'candles') > 0 },
  { id: 'bread_board', name: 'The bread board', text: 'Scarred by a thousand loaves, from a wood oven the family built itself.', earned: s => made(s, 'bake') > 0 },
  { id: 'ledger', name: 'The place ledger', text: 'A cloth-bound book of what was planted, what came in and who was born, in four or five hands.', earned: () => true },
  { id: 'table', name: 'The kitchen table', text: 'Everyone has eaten at it, and it has been mended more than once.', earned: () => true },
];
export const HEIRLOOM_POINTS = 10;

export const heirloomsOf = (s: GameState): Heirloom[] => (s.lineage.heirlooms ??= []);

/** The next heirloom the family's history earns that it does not hold yet (null once all 14 are kept). */
export function nextHeirloom(s: GameState): Def | null {
  const have = new Set(heirloomsOf(s).map(h => h.id));
  return HEIRLOOMS.find(d => !have.has(d.id) && d.earned(s)) ?? null;
}

function keep(s: GameState, why: Heirloom['why']): Heirloom | null {
  const d = nextHeirloom(s);
  if (!d) return null;
  const h: Heirloom = { id: d.id, name: d.name, text: d.text, year: Math.floor(dayIndex(s.clock.t) / 365), why };
  heirloomsOf(s).push(h);
  award(s.lineage, 'legacy', HEIRLOOM_POINTS);
  return h;
}

const ORDINAL = ['founding', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth'];
const alive = (s: GameState, id: string): boolean => { const p = s.personState.find(x => x.id === id); return !!p && p.needs.died == null && !p.needs.left; };

/** The family's people of one generation (kin only), living or not. */
export const generationOf = (s: GameState, gen: number) => s.people.filter(p => p.kin && (p.gen ?? 1) === gen);

/** The epilogue for a generation that has passed (words only). */
export function epilogueText(s: GameState, gen: number, heirloom: Heirloom | null): string {
  const people = generationOf(s, gen), names = people.map(p => p.first);
  const list = names.length <= 1 ? (names[0] ?? 'the first of the line') : names.length === 2 ? `${names[0]} and ${names[1]}` : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  const L = s.lineage, year = Math.floor(dayIndex(s.clock.t) / 365);
  const ord = ORDINAL[Math.max(0, Math.min(ORDINAL.length - 1, gen))];
  const left = heirloom ? ` ${heirloom.name} is theirs to hand down.` : '';
  return `The ${ord} generation of the ${L.family} place is gone: ${list}. They kept it ${year} years between them and left the next ones a place that stands.${left}`;
}

/**
 * Once a day: a generation whose last member is gone (with a later one living) gets its epilogue and an heirloom, once. Established and
 * Founded keep an heirloom the day they are reached (`legacyMarks`, called from the same place as the tiers).
 * Returns log lines.
 */
export function legacyDay(s: GameState): string[] {
  const L = s.lineage, out: string[] = [];
  const done = (L.epilogues ??= []);
  const gens = [...new Set(s.people.filter(p => p.kin).map(p => p.gen ?? 1))].sort((a, b) => a - b);
  for (const g of gens) {
    if (done.includes(g)) continue;
    const mine = generationOf(s, g);
    if (!mine.length || mine.some(p => alive(s, p.id))) continue;
    if (!gens.some(h => h > g && generationOf(s, h).some(p => alive(s, p.id)))) continue;
    done.push(g);
    const h = keep(s, 'generation');
    chronicle(s, 'milestone', epilogueText(s, g, h));
    out.push(`A generation is gone from the place. The chronicle has its epilogue${h ? `, and the family keeps ${h.name.toLowerCase()}` : ''}.`);
  }
  return out;
}

/** Called the day the place becomes Established or Founded: the family keeps one heirloom and the chronicle names it. */
export function legacyMark(s: GameState, why: 'established' | 'founded'): string | null {
  const h = keep(s, why);
  if (!h) return null;
  chronicle(s, 'milestone', `Kept for the family: ${h.name.toLowerCase()}. ${h.text}`);
  return `The family keeps ${h.name.toLowerCase()}.`;
}
