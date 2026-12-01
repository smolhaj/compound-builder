import type { GameState } from '../sim/state';

/** Whether the household has a gun to practice with (the range button). */
export const hasGuns = (g: GameState): boolean => g.armory.guns.length > 0;

export interface WorstNeed { tone: 'good' | 'warn' | 'bad'; what: string }
/** The one need to flag on a person's folded row (UI pass 2): health, stress, morale or a note (hurt, hungry, dose), worst first. Pure. */
export function worstNeed(v: { health: number; morale: number; stress: number; note?: string }): WorstNeed {
  if (v.health <= 30) return { tone: 'bad', what: `health ${Math.round(v.health)}` };
  if (v.stress >= 65) return { tone: 'bad', what: `stress ${Math.round(v.stress)}` };
  if (v.health <= 60) return { tone: 'warn', what: `health ${Math.round(v.health)}` };
  if (v.note) return { tone: 'warn', what: v.note.split(',')[0].split(':')[0] };
  if (v.stress >= 40) return { tone: 'warn', what: `stress ${Math.round(v.stress)}` };
  if (v.morale <= 30) return { tone: 'warn', what: `morale ${Math.round(v.morale)}` };
  return { tone: 'good', what: 'fine' };
}
