/**
 * Captions that say how the crew is holding itself ("Two men lie flat at the edge of the field") follow the men in the picture (pure, tested).
 * The words are picked from the plan before anyone is drawn; a man may have stood up, been pushed out of a bush or gone down on a knee since. The cutscene
 * asks the renderer how each raider was drawn and puts the true verb in; the rest of the line stays as it was written.
 */
/** How a figure was drawn: flat on the chest, down on a knee, on his feet, walking or running, or down hurt. */
export type Posture = 'flat' | 'low' | 'standing' | 'moving' | 'down';

/** The one posture the whole crew is in, or null when they differ (the hurt and the dead do not count). */
export function crewPosture(crew: readonly Posture[]): Exclude<Posture, 'down'> | null {
  const up = crew.filter((p): p is Exclude<Posture, 'down'> => p !== 'down');
  return up.length && up.every(p => p === up[0]) ? up[0] : null;
}

const VERB: Record<Exclude<Posture, 'down'>, string> = { flat: 'lie flat', low: 'crouch', standing: 'stand', moving: 'move' };
const PLURAL = /\b(Two men|The scouts|A pair of scouts|They|The men) (lie flat|lie|crouch|stand)\b/;

/** The line with its posture words made true for `crew` (null: not drawn yet, or nobody to look at: the line as written). */
export function captionForPoses(line: string, crew: readonly Posture[] | null): string {
  if (!crew?.some(p => p !== 'down')) return line;
  const p = crewPosture(crew);
  const said = PLURAL.exec(line);
  if (said) {
    if (p === 'flat' && said[2] === 'lie') return line;
    // (men in different postures: a verb that is true of all of them)
    return line.replace(PLURAL, `$1 ${p ? VERB[p] : 'wait'}`);
  }
  if (line.includes(', crouched,')) return p === 'low' ? line : line.replace(', crouched,', p === 'flat' ? ', flat on the ground,' : ',');
  return line;
}
