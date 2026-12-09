/**
 * How the family takes a hard choice (docs/depth/dilemmas.md). Pure: it reads who the people are (faith, a service background, a tender nature)
 * and nudges their strain; there is no random draw, the line each person gets is chosen by a hash of their id.
 *
 *  lean   mercy    the family took a cost to help someone
 *         hard     the family kept what it had and someone paid for it
 *         crooked  the family lied, dealt with people it should not, or kept something it should not
 *  devout   a faith kept (mind.faithOf): eased by mercy, carries a hard choice and a crooked one
 *  hardened an Army or police background, or a household whose humanity has fallen under 30: eased by a hard choice, short with a costly mercy
 *  tender   the temperament trait (temperament.ts): carries any hard choice, and a death most of all
 * Nobody else moves. Kids are never put through it (they hear it from the others).
 */
import type { GameState } from './state';
import { backgroundOf, type Person } from './family';
import { faithOf, hardened, psyOf, shock } from './mind';
import { hasTrait } from './temperament';
import { bondsRift } from './bonds';

export type Lean = 'mercy' | 'hard' | 'crooked';
export type Stance = 'devout' | 'hardened' | 'tender';

const clamp = (v: number) => Math.max(0, Math.min(100, v));
const hash = (t: string) => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
const here = (s: GameState, p: Person): boolean => { const n = s.personState.find(x => x.id === p.id)?.needs; return !!n && n.died == null && !n.taken && !n.left; };

/** The grown people at home. */
export const grownHome = (s: GameState): Person[] => s.people.filter(p => !p.kid && here(s, p));

/** What kind of person this is, for the choice (a person may be more than one; an order of weight, devout first). */
export function stancesOf(s: GameState, p: Person): Stance[] {
  const out: Stance[] = [];
  if (faithOf(s, p)) out.push('devout');
  if (backgroundOf(p) || hardened(s)) out.push('hardened');
  if (hasTrait(p, 'tender')) out.push('tender');
  return out;
}

/** Strain points (stress, low mood) a stance takes from a lean; positive weighs, negative eases. */
export const REACT = {
  mercy: { devout: [-3, -2], hardened: [2, 0], tender: [-2, -1] },
  hard: { devout: [6, 4], hardened: [-2, 0], tender: [6, 3] },
  crooked: { devout: [4, 2], hardened: [0, 0], tender: [1, 1] },
} as const satisfies Record<Lean, Record<Stance, readonly [number, number]>>;
/** Extra trauma when someone died of the choice (devout and tender only), and the mercy cost that sets a hardened person against it. */
export const DEATH_TRAUMA = 4;

/** One line each, chosen by the person (never the sim's random stream). `{n}` is the person's first name. */
export const LINES: Record<Lean, Partial<Record<Stance, readonly string[]>>> = {
  mercy: {
    devout: ['{n} reads a psalm after supper and sleeps well.', '{n} says it was right and does not say it twice.', '{n} leaves a lamp in the window for them.'],
    hardened: ['{n} counts what is left in the pantry, twice, and says nothing.', '{n}: "That was a lot of food for strangers."', '{n}: "Hell of a price." and goes out to check the wall.'],
    tender: ['{n} hums over the dishes for the first time in a week.', '{n} says they looked warmer when they left.', '{n} keeps asking if they got home.'],
  },
  hard: {
    devout: ['{n} does not eat. Says grace anyway.', '{n} sits at the kitchen table past midnight with the Bible shut.', '{n} keeps looking at the road.'],
    hardened: ['{n}: "We have our own to feed."', '{n} shrugs. "Somebody had to say no."', '{n}: "It is not ours to carry. I am sorry, but it is not."'],
    tender: ['{n} goes out to the barn where nobody has to see.', '{n} will not talk about it for two days.', '{n} does the dishes twice.'],
  },
  crooked: {
    devout: ['{n} will not look at the man who shook hands on it.', '{n} says a lie is a lie even when it feeds you.', '{n} goes quiet at supper.'],
    hardened: ['{n}: "Everybody is doing it."', '{n} says the county can count its own beans.', '{n} does not seem bothered.'],
    tender: ['{n} cannot sleep.', '{n} asks twice if anyone will find out.', '{n} wants it over with.'],
  },
};

export interface ReactOpts {
  /** The choice cost the family something real (food, medicine, money). */
  costly?: boolean;
  /** Somebody died of it, or is likely to. */
  death?: boolean;
  /** Tag for the line pick, so two choices do not always speak the same line. */
  tag: string;
}

/** Apply the family's reaction to a lean; returns up to two lines (the most affected person, then one who disagrees). */
export function react(s: GameState, lean: Lean, o: ReactOpts): string[] {
  const rows: Array<{ p: Person; st: Stance; weight: number }> = [];
  for (const p of grownHome(s)) {
    for (const st of stancesOf(s, p)) {
      let [stress, low] = REACT[lean][st] as readonly [number, number];
      if (lean === 'mercy' && st === 'hardened' && !o.costly) { stress = 0; low = 0; }
      const ps = psyOf(s, p.id);
      ps.stress = clamp(ps.stress + stress); ps.low = clamp(ps.low + low);
      if (o.death && (st === 'devout' || st === 'tender') && lean !== 'mercy') shock(s, p.id, 'witness', DEATH_TRAUMA);
      rows.push({ p, st, weight: Math.abs(stress) + Math.abs(low) + (o.death && st !== 'hardened' ? DEATH_TRAUMA : 0) });
    }
  }
  const lines: string[] = [];
  const speak = (r: { p: Person; st: Stance }) => {
    const pool = LINES[lean][r.st];
    if (pool?.length) lines.push(pool[hash(r.p.id + o.tag) % pool.length].replace('{n}', r.p.first));
  };
  const ranked = [...rows].filter(r => r.weight > 0).sort((a, b) => b.weight - a.weight || (a.p.id < b.p.id ? -1 : 1));
  if (ranked[0]) speak(ranked[0]);
  // the one who sees it the other way, if there is one (a devout and a hardened person at the same table)
  const first = ranked[0];
  const other = first && rows.find(r => r.p.id !== first.p.id && r.st !== first.st && ((first.st === 'devout' && r.st === 'hardened') || (first.st === 'hardened' && r.st === 'devout')));
  if (other) speak(other);
  // two who see it differently and live together: a rift (bonds.ts), once, always the same pair
  if (lean !== 'crooked' && (o.costly || o.death)) {
    const dev = rows.find(r => r.st === 'devout'), hard = rows.find(r => r.st === 'hardened' && r.p.id !== dev?.p.id);
    if (dev && hard) bondsRift(s, dev.p.id, hard.p.id);
  }
  return lines;
}
