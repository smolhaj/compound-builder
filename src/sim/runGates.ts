/**
 * Hands to run a building (GDS section 2.3 "skills gate what can be built and run", section 5.3 "a mechanic can run the gasifier").
 *
 * Four finished buildings want a trained hand to give their full effect: the medical bay (the clinic, a bunker's bay, a fitted
 * suite) wants a medic, the forge a smith, the sawmill a sawyer and the grain mill a miller. The game has Medic, Builder, Mechanic,
 * Gardener, Hunter, Negotiator, Teacher and Radio only, so a smith, sawyer and miller are the Mechanics skill under their trade
 * names (DECISIONS 2026-12-05).
 *
 * Soft, like sim/hands.ts: nothing is switched off. For every level the best hand on the place is short, the building gives 20
 * points less of its effect, never below 40 percent. Practice raises the skill (every run at the forge, the saw or the stones is
 * practice for whoever does it, and sim/medical.ts treats the sick), so the effect comes back as the family learns. The game has
 * no hired or visiting professional yet; a joiner, a neighbor who moves in or a grown child with the skill counts like anyone else.
 *
 * Pure. The numbers are proposals.
 */
import { bestHand, practice } from './skills';
import type { GameState } from './state';

export type GateKind = 'clinic' | 'forge' | 'sawmill' | 'grain_mill';
export type GateSkill = 'medic' | 'mechanic';
export interface RunGate { skill: GateSkill; level: number; trade: string; /** What the building does, for the note. */ does: string }

export const RUN_GATES: Readonly<Record<GateKind, RunGate>> = {
  clinic: { skill: 'medic', level: 3, trade: 'medic', does: 'heals wounds faster, cuts infection and slows an epidemic' },
  forge: { skill: 'mechanic', level: 3, trade: 'smith', does: 'lightens the toll of a repair and tempers new steel tools' },
  sawmill: { skill: 'mechanic', level: 3, trade: 'sawyer', does: 'saws a bundle of lumber from fewer logs in fewer hours' },
  grain_mill: { skill: 'mechanic', level: 2, trade: 'miller', does: 'turns a bucket of wheat into more flour' },
};
export const GATE_KINDS = Object.keys(RUN_GATES) as GateKind[];
/** Which building kinds are run by which gate (a bunker's medical room is a medical bay too). */
export const GATE_OF_KIND: Readonly<Partial<Record<string, GateKind>>> = { clinic: 'clinic', bunker_medical: 'clinic', forge: 'forge', sawmill: 'sawmill', grain_mill: 'grain_mill' };

/** Effect lost per level short, and the least a building gives. */
export const GATE_STEP = 0.2, GATE_FLOOR = 0.4;

/** The best Medic or Mechanics among the grown people on the place. */
export function bestSkill(s: GameState, k: GateSkill): number {
  let best = 0;
  for (const p of s.people) {
    if (p.kid && p.age < 14) continue;
    const n = s.personState.find(x => x.id === p.id)?.needs;
    if (!n || n.died != null || n.taken || n.left) continue;
    best = Math.max(best, p.skills[k] ?? 0);
  }
  return best;
}

/** The share of the building's effect it gives now: 1 with the hand, down to 0.4 with none. */
export function gateFactor(s: GameState, kind: GateKind): number {
  const g = RUN_GATES[kind], short = Math.max(0, g.level - bestSkill(s, g.skill));
  return Math.max(GATE_FLOOR, 1 - GATE_STEP * short);
}

/** A value between `none` (no building) and `full` (the building, tended): the effect scaled by the share the hand gives. */
export const gateMix = (s: GameState, kind: GateKind, full: number, none: number): number => none + (full - none) * gateFactor(s, kind);

/** The line for the building's panel: why it gives less and what helps, or null when the hand is there. */
export function gateNote(s: GameState, kind: GateKind): string | null {
  const g = RUN_GATES[kind], f = gateFactor(s, kind);
  if (f >= 1) return null;
  const name = g.skill === 'medic' ? 'Medicine' : 'Mechanics';
  return `Nobody here is a ${g.trade} yet (${name} ${g.level}; the best hand has ${Math.floor(bestSkill(s, g.skill))}): it runs at ${Math.round(f * 100)} percent of its full effect (tended, it ${g.does}). It still works, and every hour spent at it is practice.`;
}

/** The short form for a list row: "no smith yet, 60 percent". */
export function gateShort(s: GameState, kind: GateKind): string | null {
  const f = gateFactor(s, kind);
  return f < 1 ? `no ${RUN_GATES[kind].trade} yet, ${Math.round(f * 100)} percent` : null;
}

/** A medical bay's multiplier (`full` is what a tended bay does, 1 is no bay), pulled toward 1 as the medic falls short. */
export const bayMul = (s: GameState, full: number): number => gateMix(s, 'clinic', full, 1);

/** Hours of practice at a building's trade for the best hand on the place (the one who would do it). Returns who, or null. */
export function practiceGate(s: GameState, kind: GateKind, hours: number): string | null {
  const p = bestHand(s, RUN_GATES[kind].skill) ?? s.people.find(x => !(x.kid && x.age < 14));
  if (!p) return null;
  practice(s, p.id, RUN_GATES[kind].skill, hours);
  return p.id;
}
