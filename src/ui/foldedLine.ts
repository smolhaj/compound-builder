import type { Person } from '../sim/family';
import type { GameState } from '../sim/state';
import { kinTitle } from '../sim/kin';
import { moodText } from '../sim/mind';
import { generationNote } from '../sim/generations';
import { familyNote } from '../sim/familyChoices';
import { COURSES, enrollmentOf } from '../sim/courses';

/**
 * The one line of state under a folded person row: a hurt, hunger, then mood or fear; when none of those, who they are to the house
 * and the class they are taking (so a kid or an elder says something without opening). `notes` is the comma list of hurts and hunger.
 */
export function foldedLine(game: GameState, p: Person, notes: string): string {
  const ns = notes ? notes.split(', ') : [];
  const state = [ns.find(x => x !== 'hungry') ?? '', ns.includes('hungry') ? 'hungry' : '', moodText(game, p), generationNote(game, p) ?? ''].filter(Boolean).join(' · ');
  if (state) return state;
  const e = enrollmentOf(game, p.id);
  return [p.rel ? kinTitle(p, game.people) : '', familyNote(game, p), e ? `taking ${COURSES[e.course].name.toLowerCase()}, ${Math.round(100 * e.done / COURSES[e.course].hours)}%` : ''].filter(Boolean).join(' · ');
}
