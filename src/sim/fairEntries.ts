/**
 * What a family can enter at the county fair, and how the judge scores it (docs/depth/county_fair.md). Pure and seeded.
 *
 *   score (0 to 100) = 30 + 4.5 x the maker's skill (0 to 10) + 25 x the thing itself (0 to 1) + the judge's day (-5 to +5)
 *
 * The thing itself is read from the state: how long the jar has stood on the shelf, how fresh the flour is, the garden's year, the
 * animal's condition, its sickness and its breeding (sim/breedingLines.ts). A family can enter only what it has or makes; a blanket, a pair
 * of mittens or a dozen candles is shown once, so next year needs a new one.
 *
 * The other entries are named: neighbor households still at home, and two families from across the county in every class. Each has its own hand
 * for each class, better in what its place is good at, and drifts up and down over 6 to 11 years. A house that burned or has sickness in it
 * sends nothing.
 */
import { mulberry32 } from './rng';
import { calendarOf, dayIndex, type GameState } from './state';
import { apiaries, apiaryOf } from './bees';
import { bestHand, levelFor, type Practiced } from './skills';
import { gradeOf, lineName } from './breedingLines';
import { FRUIT, fruitYear, ORCHARD_KINDS, treesOf } from './orchard';
import { gardenFactor, gardensOf } from './crops';
import { gateFactor } from './runGates';
import { hasForge } from './farm';
import { hasMill, hasOven } from './kitchen';
import { foodUnits, takeFood } from './pantry';
import { isFinished } from './construction';
import { isHostile } from './neighborGrudge';
import { familyLabel } from './words';
import { coopCount, flockFactor } from './poultry';
import { hasSwine, swineOf } from './swine';
import type { Animal } from './livestock';
import type { NeighborKind } from './encounters';
import type { Person } from './family';
import type { EntryId } from './fairState';

export const ENTRY_IDS: readonly EntryId[] = ['jar', 'loaf', 'cheese', 'honey', 'syrup', 'pumpkin', 'apples', 'blanket', 'mittens', 'candles', 'knife', 'goat', 'cow', 'sheep', 'pig', 'rabbit', 'hen'];
export type FairClass = 'pantry' | 'garden' | 'craft' | 'stock';
export interface EntryDef { name: string; /** "June's blue ribbon for ..." */ noun: string; cls: FairClass; skill: Practiced; /** What entering it takes, in words. */ uses: string; /** What it needs, for the entry the family cannot make yet. */ needs: string; good: readonly NeighborKind[] }
export const ENTRIES: Record<EntryId, EntryDef> = {
  jar: { name: 'A jar of preserves', noun: 'preserves', cls: 'pantry', skill: 'cooking', uses: 'one quart from the shelf', needs: 'home-canned jars (a canner, lids and a garden)', good: ['widow', 'old_farmer'] },
  loaf: { name: 'A loaf of bread', noun: 'bread', cls: 'pantry', skill: 'cooking', uses: 'a little flour', needs: 'a wood oven and flour', good: ['young_family', 'widow'] },
  cheese: { name: 'A wheel of cheese', noun: 'cheese', cls: 'pantry', skill: 'cooking', uses: 'a pound of cheese', needs: 'milk goats or a cow, and cheese on the shelf', good: ['ranch', 'old_farmer'] },
  honey: { name: 'A jar of honey', noun: 'honey', cls: 'pantry', skill: 'husbandry', uses: 'a pint of honey', needs: 'beehives, and this year\'s honey taken', good: ['old_farmer', 'loner'] },
  syrup: { name: 'A jug of maple syrup', noun: 'maple syrup', cls: 'pantry', skill: 'cooking', uses: 'a pint of syrup', needs: 'a sugar bush, tapped in spring', good: ['old_farmer', 'loner'] },
  pumpkin: { name: 'A pumpkin', noun: 'the pumpkin', cls: 'garden', skill: 'gardener', uses: 'one pumpkin', needs: 'a finished garden', good: ['old_farmer', 'young_family'] },
  apples: { name: 'A plate of apples', noun: 'apples', cls: 'garden', skill: 'gardener', uses: 'five apples', needs: 'an apple tree old enough to bear', good: ['old_farmer', 'widow'] },
  blanket: { name: 'A wool blanket', noun: 'weaving', cls: 'craft', skill: 'cooking', uses: 'nothing: it comes home', needs: 'a blanket woven since the last one shown (sheep, yarn, Trade panel)', good: ['widow', 'young_family'] },
  mittens: { name: 'A pair of mittens', noun: 'knitting', cls: 'craft', skill: 'cooking', uses: 'nothing: they come home', needs: 'mittens knit since the last pair shown (yarn, Trade panel)', good: ['widow', 'young_family'] },
  candles: { name: 'A dozen candles', noun: 'candles', cls: 'craft', skill: 'cooking', uses: 'nothing: they come home', needs: 'candles dipped since the last dozen shown (lard, Trade panel)', good: ['prepper', 'widow'] },
  knife: { name: 'A forged knife', noun: 'the knife', cls: 'craft', skill: 'mechanic', uses: 'a little hardware and firewood', needs: 'a forge', good: ['loner', 'prepper'] },
  goat: { name: 'A milk doe', noun: 'the doe', cls: 'stock', skill: 'husbandry', uses: 'nothing: she comes home', needs: 'a goat in good health', good: ['ranch', 'young_family'] },
  cow: { name: 'The family cow', noun: 'the cow', cls: 'stock', skill: 'husbandry', uses: 'nothing: she comes home', needs: 'a cow in good health', good: ['ranch', 'old_farmer'] },
  sheep: { name: 'A ram', noun: 'the ram', cls: 'stock', skill: 'husbandry', uses: 'nothing: he comes home', needs: 'sheep in good health', good: ['ranch', 'old_farmer'] },
  pig: { name: 'A hog', noun: 'the hog', cls: 'stock', skill: 'husbandry', uses: 'nothing: it comes home', needs: 'pigs in good health', good: ['ranch', 'old_farmer'] },
  rabbit: { name: 'A meat rabbit', noun: 'the rabbit', cls: 'stock', skill: 'husbandry', uses: 'nothing: it comes home', needs: 'rabbits in good health', good: ['young_family', 'loner'] },
  hen: { name: 'A laying hen', noun: 'the hen', cls: 'stock', skill: 'husbandry', uses: 'nothing: she comes home', needs: 'a coop with hens in it', good: ['young_family', 'widow'] },
};

/** Every number of the judging, in one place. */
export const JUDGE = { BASE: 30, PER_SKILL: 4.5, THING: 25, DAY: 5, /** Below this no ribbon is given, whoever is on the table. */ FLOOR: 48, /** A blue at or over this can be best of show. */ BEST: 90,
  RIVAL_BASE: 53, RIVAL_SPREAD: 22, RIVAL_GOOD: 8, RIVAL_DRIFT: 8, RIVAL_DAY: 4, ACROSS: 2, COMES: 0.35, COMES_GOOD: 0.75 } as const;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const hash = (t: string): number => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
/** One seeded number in 0..1 for a fact of the fair (no shared dice are drawn). */
export const roll = (s: Pick<GameState, 'seed'>, tag: string): number => mulberry32(hash(`${s.seed}:fair:${tag}`))();

const stock = (s: GameState, k: string): number => (s.stock as unknown as Record<string, number>)[k] ?? 0;
const freshness = (s: GameState, id: 'home_canned' | 'cheese' | 'flour', days: number): number => clamp01(1 - (s.pantry?.items[id]?.age ?? 0) / days);
const madeSince = (s: GameState, id: 'blanket' | 'mittens' | 'candles', recipe: 'weave' | 'knit' | 'candles'): boolean => (s.chains?.made[recipe] ?? 0) > (s.fair?.shown[id] ?? 0) && (s.chains?.inv[id] ?? 0) >= 1;

/** Condition, health and breeding, 0 to 1: well fed 0.45, no sickness in the kind 0.2, breeding 0.35 (a named line, or champion services won). */
function animal(s: GameState, a: Animal, id: EntryId): { q: number; why: string } | null {
  const swine = a === 'pig' && hasSwine(s), n = Math.floor(stock(s, a)) + (swine ? 1 : 0);
  if (n < 1) return null;
  const sick = Math.ceil(s.farm?.herd?.sick[a] ?? 0);
  if (sick >= n) return null;
  const cond = clamp01(swine ? swineOf(s).cond : s.livestock?.condition[a] ?? 1), births = s.farm?.herd?.lines?.[a]?.births ?? 0;
  const line = gradeOf(births), blood = Math.min(3, s.fair?.blood[id] ?? 0), breed = Math.max(line, blood) / 3;
  return { q: 0.45 * cond + (sick ? 0 : 0.2) + 0.35 * breed, why: `${cond > 0.85 ? 'well fed' : cond > 0.5 ? 'a little thin' : 'thin'}, ${sick ? 'sickness in the pen' : 'healthy'}, ${line > 0 ? lineName(s, a) : blood > 0 ? 'champion blood' : 'no breeding to speak of'}` };
}

/** The thing itself, 0 to 1, with a plain reason; null when the place has none to show. */
export function thing(s: GameState, id: EntryId): { q: number; why: string } | null {
  const year = calendarOf(s.clock).year;
  switch (id) {
    case 'jar': { if (foodUnits(s, 'home_canned') < 0.1) return null; const f = freshness(s, 'home_canned', 600); return { q: 0.25 + 0.75 * f, why: f > 0.75 ? 'put up this season' : f > 0.4 ? 'last year\'s jars' : 'old jars' }; }
    case 'loaf': {
      if (!hasOven(s) || !(foodUnits(s, 'flour') >= 0.1 || (hasMill(s) && foodUnits(s, 'wheat_bucket') >= 0.1))) return null;
      const f = foodUnits(s, 'flour') >= 0.1 ? freshness(s, 'flour', 400) : 1, own = hasMill(s);
      return { q: 0.35 + 0.4 * f + (own ? 0.25 : 0), why: `${f > 0.6 ? 'fresh flour' : 'flour going stale'}, ${own ? 'ground here' : 'store flour'}` };
    }
    case 'cheese': { if ((s.farm?.herd?.cheeseLb ?? 0) < 1 || foodUnits(s, 'cheese') < 0.05) return null; const f = freshness(s, 'cheese', 365); return { q: 0.4 + 0.6 * f, why: f > 0.6 ? 'this year\'s milk' : 'an old wheel' }; }
    case 'honey': {
      const hives = apiaries(s).map(st => apiaryOf(s, st.id)).filter(p => p.honeyYear > 0 && p.year === year);
      if (!hives.length || foodUnits(s, 'honey') < 0.05) return null;
      const g = Math.max(...hives.map(p => p.strength)); return { q: 0.45 + 0.55 * clamp01(g), why: g > 0.6 ? 'strong hives' : 'weak hives' };
    }
    case 'syrup': { const m = s.farm?.maple; if (!m || m.syrup <= 0 || m.year !== year || foodUnits(s, 'maple_syrup') < 0.05) return null; return { q: 0.6 + 0.4 * clamp01(m.syrup / 10), why: 'this spring\'s run' }; }
    case 'pumpkin': { if (!gardensOf(s).length) return null; const g = gardenFactor(s); return { q: clamp01((g - 0.55) / 0.6), why: g > 1 ? 'a good garden year' : g > 0.8 ? 'a fair garden year' : 'a poor garden year' }; }
    case 'apples': {
      let best = 0;
      for (const st of s.structures) if (isFinished(st) && ORCHARD_KINDS.includes(st.kind)) { const n = treesOf(st.kind, 'apple'); if (n) best = Math.max(best, fruitYear(s, st, 'apple') / (n * FRUIT.apple.lb * 500)); }
      return best > 0.05 ? { q: 0.3 + 0.7 * clamp01(best), why: best > 0.7 ? 'a heavy, clean crop' : best > 0.35 ? 'a fair crop' : 'young trees or a hard year' } : null;
    }
    case 'blanket': return madeSince(s, 'blanket', 'weave') ? { q: 0.8, why: 'wool from your own sheep' } : null;
    case 'mittens': return madeSince(s, 'mittens', 'knit') ? { q: 0.65, why: 'your own yarn' } : null;
    case 'candles': return madeSince(s, 'candles', 'candles') ? { q: 0.6, why: 'dipped from your own lard' } : null;
    case 'knife': { if (!hasForge(s) || stock(s, 'hardware') < 0.05 || stock(s, 'firewood') < 0.1) return null; const g = gateFactor(s, 'forge'); return { q: 0.3 + 0.6 * g, why: g > 0.9 ? 'a true smith at the fire' : 'a smith still learning' }; }
    case 'goat': return animal(s, 'goat', id);
    case 'cow': return animal(s, 'cow', id);
    case 'sheep': return animal(s, 'sheep', id);
    case 'pig': return animal(s, 'pig', id);
    case 'rabbit': return animal(s, 'rabbit', id);
    case 'hen': { if (!coopCount(s)) return null; const f = flockFactor(s); return { q: 0.3 + 0.5 * f + 0.2 * Math.min(3, s.fair?.blood.hen ?? 0) / 3, why: f > 0.9 ? 'a young flock' : 'an old flock' }; }
  }
}

/** Take what entering uses up (the rest comes home) and mark a one-time piece as shown. */
export function spendEntry(s: GameState, id: EntryId): void {
  const f = s.fair!;
  if (id === 'jar') takeFood(s, 'home_canned', 1 / 12);
  else if (id === 'loaf') { if (foodUnits(s, 'flour') >= 0.04) takeFood(s, 'flour', 0.04); else takeFood(s, 'wheat_bucket', 0.04); }
  else if (id === 'cheese') takeFood(s, 'cheese', 0.02);
  else if (id === 'honey') takeFood(s, 'honey', 0.03);
  else if (id === 'syrup') takeFood(s, 'maple_syrup', 0.03);
  else if (id === 'knife') { s.stock.hardware = Math.max(0, s.stock.hardware - 0.05); s.stock.firewood = Math.max(0, s.stock.firewood - 0.1); }
  else if (id === 'blanket') f.shown.blanket = s.chains?.made.weave ?? 0;
  else if (id === 'mittens') f.shown.mittens = s.chains?.made.knit ?? 0;
  else if (id === 'candles') f.shown.candles = s.chains?.made.candles ?? 0;
}

// ── the other tables ────────────────────────────────────────────────────

const ACROSS = ['Hollis', 'Pruitt', 'Salazar', 'Okafor', 'Tran', 'Moreau', 'Castillo', 'Lund', 'Abbott', 'Sorensen'] as const;
export interface Rival { name: string; /** The hand they show this year, before the judge's day. */ level: number; nid?: string }
/** The slow rise and fall of a family's hand in a class: a period of 6 to 11 years, up to `RIVAL_DRIFT` either way. */
export function drift(s: Pick<GameState, 'seed'>, who: string, id: EntryId, year: number): number {
  const p = 6 + 5 * roll(s, `${who}:${id}:period`);
  return JUDGE.RIVAL_DRIFT * Math.sin(2 * Math.PI * (year / p + roll(s, `${who}:${id}:phase`)));
}
/** Who else enters a class this year, best hand first. */
export function rivals(s: GameState, id: EntryId, year = calendarOf(s.clock).year): Rival[] {
  const out: Rival[] = [], day = dayIndex(s.clock.t), d = s.disaster.difficulty ?? 'standard', edge = d === 'cozy' ? -4 : d === 'hardcore' ? 3 : 0;
  const level = (who: string, good: boolean) => Math.min(94, JUDGE.RIVAL_BASE + edge + JUDGE.RIVAL_SPREAD * roll(s, `${who}:${id}:hand`) + (good ? JUDGE.RIVAL_GOOD : 0) + drift(s, who, id, year));
  for (const n of s.neighbors) {
    if (n.status !== 'home' || n.members <= 0 || isHostile(s, n.id)) continue;
    const life = s.locals?.lives[n.id];
    if (life?.farm === 'burned' || (life?.sick && life.sick.until > day)) continue;
    const good = ENTRIES[id].good.includes(n.kind);
    if (roll(s, `${n.id}:${id}:enters`) >= (good ? JUDGE.COMES_GOOD : JUDGE.COMES)) continue;
    out.push({ name: familyLabel(n.name), level: level(n.id, good), nid: n.id });
  }
  const near = new Set(s.neighbors.map(n => familyLabel(n.name)));
  const from = Math.floor(roll(s, `${id}:across`) * ACROSS.length);
  for (let k = 0, got = 0; k < ACROSS.length && got < JUDGE.ACROSS; k++) { const last = ACROSS[(from + k * 3) % ACROSS.length], label = familyLabel(last); if (near.has(label)) continue; got++; out.push({ name: label, level: level(last, false) }); }
  return out.sort((a, b) => b.level - a.level);
}

// ── the family's own entry ──────────────────────────────────────────────

export type Guess = 'strong' | 'fair' | 'long';
export const GUESS_WORD: Record<Guess, string> = { strong: 'A strong entry', fair: 'A fair chance', long: 'A long shot' };
export interface EntryRow { id: EntryId; maker: Person; skill: number; /** Expected score, before the judge's day. */ score: number; why: string; guess: Guess; /** The best hand it is up against. */ beat: Rival }
export const expected = (skill: number, q: number): number => JUDGE.BASE + JUDGE.PER_SKILL * Math.max(0, Math.min(10, skill)) + JUDGE.THING * clamp01(q);

/** One entry as it stands today, or null when the place has none. */
export function entryRow(s: GameState, id: EntryId): EntryRow | null {
  const t = thing(s, id), maker = t && bestHand(s, ENTRIES[id].skill);
  if (!t || !maker) return null;
  const skill = levelFor(s, maker, ENTRIES[id].skill), score = expected(skill, t.q), field = rivals(s, id);
  const third = field[2]?.level ?? 0;
  const guess: Guess = score >= field[0].level + 3 && score >= JUDGE.FLOOR + 5 ? 'strong' : score >= Math.max(third, JUDGE.FLOOR) - 2 ? 'fair' : 'long';
  return { id, maker, skill, score, why: t.why, guess, beat: field[0] };
}
/** Everything the place could enter today, the best chance first. */
export const entryRows = (s: GameState): EntryRow[] => ENTRY_IDS.map(id => entryRow(s, id)).filter((r): r is EntryRow => !!r).sort((a, b) => (b.score - b.beat.level) - (a.score - a.beat.level));
/** What it could enter with a little more work (for the sheet's last line). */
export const missingRows = (s: GameState): EntryId[] => ENTRY_IDS.filter(id => !thing(s, id));
