/**
 * Hands for the job (GDS section 2.3 "skill required" and section 5.3 "a mason crew can build the stone wall").
 *
 * Some materials want a trained hand: a log house wants a log builder, a stone house or wall a mason, a poured wall
 * someone who has worked concrete, a steel wall someone who can weld. The family's own work on such a piece runs at a
 * slower pace for every level the best hand on the place is short of it ("learning on the job": the hours still count
 * toward the skill, so the pace comes back as the family learns). A hired crew brings its own hands and is never slowed,
 * and so the answer to "nobody here is a mason" is a crew, a course or a stranger at the gate. Nothing is ever blocked.
 *
 * Pure. The numbers are proposals (DECISIONS 2026-12-05): 20 percent a level short, never below 40 percent.
 */
import type { GameState } from './state';

/** The best Carpentry or Mechanics among the grown people on the place (a copy of skills.bestLevel for the two Person skills, so construction need not import the skills module: it reaches the armory and cycles). */
export function bestHand(s: GameState, k: HandSkill): number {
  let best = 0;
  for (const p of s.people) {
    if (p.kid && p.age < 14) continue;
    const n = s.personState.find(x => x.id === p.id)?.needs;
    if (!n || n.died != null || n.taken || n.left) continue;
    best = Math.max(best, p.skills[k] ?? 0);
  }
  return best;
}

export type HandSkill = 'builder' | 'mechanic';
export interface HandNeed { skill: HandSkill; level: number; trade: string }

/** What a piece or a run wants, by kind id. Anything not listed wants no more than an ordinary hand. */
export const HAND_NEEDS: Readonly<Record<string, HandNeed>> = {
  log_house: { skill: 'builder', level: 4, trade: 'log builder' },
  lodge: { skill: 'builder', level: 4, trade: 'log builder' },
  log_palisade: { skill: 'builder', level: 4, trade: 'log builder' },
  stone_house: { skill: 'builder', level: 5, trade: 'mason' },
  stone_wall: { skill: 'builder', level: 5, trade: 'mason' },
  adobe_house: { skill: 'builder', level: 4, trade: 'earth builder' },
  concrete_wall: { skill: 'builder', level: 4, trade: 'mason' },
  steel_wall: { skill: 'mechanic', level: 4, trade: 'welder' },
  container_house: { skill: 'mechanic', level: 4, trade: 'welder' },
};

/** Pace lost per level short, and the slowest pace. */
export const HAND_STEP = 0.2, HAND_FLOOR = 0.4;

export const handNeed = (kind: string): HandNeed | null => HAND_NEEDS[kind] ?? null;

/** The best level among the people on the place for this need. */
export const bestHandLevel = (s: GameState, n: HandNeed): number => bestHand(s, n.skill);

/** 1 when someone on the place has the level, less for each level short. */
export function handFactor(s: GameState, kind: string): number {
  const n = handNeed(kind);
  if (!n) return 1;
  const short = Math.max(0, n.level - bestHandLevel(s, n));
  return Math.max(HAND_FLOOR, 1 - HAND_STEP * short);
}

/** The line for the Projects tab: why the work is slow and what helps, or null when the hands are there. */
export function handNote(s: GameState, kind: string): string | null {
  const n = handNeed(kind);
  if (!n) return null;
  const best = bestHandLevel(s, n), f = handFactor(s, kind);
  if (f >= 1) return null;
  const pct = Math.round(f * 100), name = n.skill === 'builder' ? 'Carpentry' : 'Mechanics';
  return `Nobody here is a ${n.trade} yet (${name} ${n.level}; the best hand has ${Math.floor(best)}): the family works at ${pct} percent pace and learns as it goes. A hired crew brings its own.`;
}

/** The short form for a list row: "no mason yet, 60 percent pace". */
export function handShort(s: GameState, kind: string): string | null {
  const n = handNeed(kind), f = handFactor(s, kind);
  return n && f < 1 ? `no ${n.trade} yet, ${Math.round(f * 100)} percent pace` : null;
}
