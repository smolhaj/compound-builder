/**
 * Temperament (pure, seeded by the person's id, nothing stored): two visible traits per person, each with ONE concrete
 * modifier and a tooltip, plus what the bonds of bonds.ts now cost or give. The mind layer (mind.ts) and the fight
 * (battle.ts through defenderTraits.ts) read these; the People panel shows them.
 *
 *   cheerful     lifts their own mood: +2 on the daily reading ("a cheerful nature")
 *   worrier      weighs on them under threat or just after a fight: +2 ("a worrier's nerves")
 *   night owl    the roster likes them for the night watch (fit x1.15)
 *   early bird   the roster likes them less for the night watch (fit x0.9)
 *   steady hands freezes 15 % less at the alarm (fightNerves)
 *   tender       takes a loss harder: grief x1.2
 *
 *   rivals       two who are "at odds" (bonds.ts) and put on the same work duty for two hours or more today each work at 0.94
 *                (a quiet, standing version of the Rift quarrel's 0.93)
 *   friends      a friend or mentor at home, or whoever carried you in under fire, steadies you in a fight: 15 % less freeze,
 *                and the fight's `traits` count them in (defenderTraits.ts)
 *   lost friend  a friend or mentor who dies is grieved like kin (bonds.ts notes who was close; grief.ts keeps it)
 */
import type { GameState } from './state';
import type { Person } from './family';
import { DUTY } from './daily';

export type TraitId = 'cheerful' | 'worrier' | 'night_owl' | 'early_bird' | 'steady_hands' | 'tender';
export interface Trait { id: TraitId; name: string; tip: string }
export const TRAITS: Record<TraitId, Trait> = {
  cheerful: { id: 'cheerful', name: 'cheerful', tip: 'Looks on the bright side: a steady lift to their own mood every day.' },
  worrier: { id: 'worrier', name: 'worrier', tip: 'Lies awake over it: weighs on them more while the place is under threat or just after a fight.' },
  night_owl: { id: 'night_owl', name: 'night owl', tip: 'Sharper after dark: the roster prefers them for the night watch.' },
  early_bird: { id: 'early_bird', name: 'early bird', tip: 'Up with the light and flat by midnight: the roster prefers them off the night watch.' },
  steady_hands: { id: 'steady_hands', name: 'steady hands', tip: 'Freezes less at the alarm: about 15 percent fewer seconds lost when a fight starts.' },
  tender: { id: 'tender', name: 'tender-hearted', tip: 'Feels a loss deeply: grief weighs about 20 percent more.' },
};
const ORDER: TraitId[] = ['cheerful', 'worrier', 'night_owl', 'early_bird', 'steady_hands', 'tender'];
/** Pairs that cannot sit in one person. */
const CLASH: Array<[TraitId, TraitId]> = [['night_owl', 'early_bird'], ['cheerful', 'worrier']];

export const TEMPER = {
  cheerful: 2, worrier: 2, nightOwl: 1.15, earlyBird: 0.9, steadyFreeze: 0.85, tenderGrief: 1.2,
  /** Work rate of a person put on a duty beside a rival (2+ shared hours today). */
  rivalWork: 0.94, rivalHours: 2,
  /** Fight: freeze multiplier with a friend (or whoever carried you) at home, and the nerve points the traits block adds. */
  friendFreeze: 0.85, friendNerve: 5, carriedNerve: 9,
} as const;

const hash = (t: string) => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };

/** Two traits from the person's id (the same person always has the same two). */
export function traitsFor(p: Pick<Person, 'id' | 'first'>): Trait[] {
  const h = hash(`${p.id}${p.first}temper`);
  const a = ORDER[h % ORDER.length];
  let b = ORDER[(h >>> 8) % ORDER.length];
  if (b === a) b = ORDER[(ORDER.indexOf(a) + 1 + ((h >>> 16) % (ORDER.length - 1))) % ORDER.length];
  if (CLASH.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) b = ORDER.find(t => t !== a && !CLASH.some(([x, y]) => (x === a && y === t) || (x === t && y === a)) && t !== b)!;
  return [TRAITS[a], TRAITS[b]];
}
export const hasTrait = (p: Pick<Person, 'id' | 'first'>, id: TraitId): boolean => traitsFor(p).some(t => t.id === id);

const here = (s: GameState, id: string): boolean => { const n = s.personState.find(x => x.id === id)?.needs; return !!n && n.died == null && !n.taken && !n.left; };

/** Daily-reading points from temperament: [weighs, helps] entries to add. */
export function temperReading(p: Person, threatened: boolean): { weighs: Array<[string, number]>; helps: Array<[string, number]> } {
  const weighs: Array<[string, number]> = [], helps: Array<[string, number]> = [];
  if (hasTrait(p, 'cheerful')) helps.push(['a cheerful nature', TEMPER.cheerful]);
  if (threatened && hasTrait(p, 'worrier')) weighs.push(["a worrier's nerves", TEMPER.worrier]);
  return { weighs, helps };
}

/** The roster's multiplier for a duty from temperament (1 = none). */
export function temperFit(p: Pick<Person, 'id' | 'first'>, duty: string): number {
  if (duty !== 'watch') return 1;
  return hasTrait(p, 'night_owl') ? TEMPER.nightOwl : hasTrait(p, 'early_bird') ? TEMPER.earlyBird : 1;
}

/** Grief multiplier for a person. */
export const temperGrief = (p: Person): number => (hasTrait(p, 'tender') ? TEMPER.tenderGrief : 1);

/** Others at home who are this person's rivals (bonds.ts tag). */
export function rivalsOf(s: GameState, pid: string): string[] {
  const B = s.bonds;
  if (!B) return [];
  const out: string[] = [];
  for (const k in B.pairs) {
    if (B.pairs[k].tag !== 'rival') continue;
    if (!k.startsWith(pid + '|') && !k.endsWith('|' + pid)) continue;
    const o = k.startsWith(pid + '|') ? k.slice(pid.length + 1) : k.slice(0, k.length - pid.length - 1);
    if (here(s, o)) out.push(o);
  }
  return out.sort();
}

/** Hours today two people are on the same work duty (the plan's rows). */
export function sharedWorkHours(s: GameState, a: string, b: string): number {
  const hrs = s.daily?.plan?.hours;
  const ra = hrs?.[a], rb = hrs?.[b];
  if (!ra || !rb) return 0;
  let n = 0;
  for (let h = 0; h < 24; h++) if (ra[h] === rb[h] && DUTY[ra[h]]?.work) n++;
  return n;
}

/** 1, or `rivalWork` when a rival is on the same duty beside them for two hours or more. */
export function rivalFriction(s: GameState, pid: string): number {
  if (!s.bonds) return 1;
  return rivalsOf(s, pid).some(o => sharedWorkHours(s, pid, o) >= TEMPER.rivalHours) ? TEMPER.rivalWork : 1;
}

/** Who has this person's back at home: a friend or mentor who is here, or the one who carried them in under fire. */
export function backing(s: GameState, pid: string): { friend: string | null; carrier: string | null } {
  const B = s.bonds;
  let friend: string | null = null, carrier: string | null = null;
  if (!B) return { friend, carrier };
  for (const k in B.pairs) {
    if (!k.startsWith(pid + '|') && !k.endsWith('|' + pid)) continue;
    const bd = B.pairs[k];
    const o = k.startsWith(pid + '|') ? k.slice(pid.length + 1) : k.slice(0, k.length - pid.length - 1);
    if (!here(s, o)) continue;
    if (bd.carriedBy === o) carrier = o;
    if ((bd.tag === 'friend' || bd.tag === 'mentor') && (friend === null || o < friend)) friend = o;
  }
  return { friend, carrier };
}
/** Fight freeze multiplier: a friend or carrier at home steadies them. */
export function backingFreeze(s: GameState, pid: string): number {
  const b = backing(s, pid);
  return b.friend || b.carrier ? TEMPER.friendFreeze : 1;
}

/** Tooltip for a person's tag line. */
export const temperTip = (p: Person): string => traitsFor(p).map(t => `${t.name}: ${t.tip}`).join('\n');

/** Pin: the roster's standing assignment for this person (plan.focus), toggled in one click. */
export function pinnedDuty(s: GameState, pid: string): string | null { return s.daily?.plan?.focus?.[pid] ?? null; }
