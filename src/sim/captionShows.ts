/**
 * What a raid caption names, and whether it is in the picture (docs/DECISIONS.md, "Every raid shot shows what its caption names"). The words of a scene are picked from the
 * plan (sim/siege.ts) and the shot by the camera operator (game/battle/director.ts); here the first tells the second what to show, and where no clean angle shows it
 * the caption says what is there instead. Pure (tested over every line).
 */
export interface Named { /** The people at the gate, whoever they are. */ crew: boolean; family: boolean; truck: boolean; fire: boolean }
/** What a frame shows: raiders and residents large enough to make out and not hidden, a truck of theirs, a fire they lit. */
export interface Seen { crew: number; family: number; truck: boolean; fire: boolean }

/** Lines about the people of the place: what is left of the crew is out of the picture by its own words. */
const FAMILY = /^(The shooting stops|Somebody |The watch (changes|stays)|The house is quiet|The family (stays|keeps|holds|is at)|Nobody (talks|on the place)|They draw back out of sight|Boots on [a-z ]+, going away)/;
/** Lines about a place with nobody in it. */
const PLACE = /^(The (ditch|roadside) is empty|Nothing moves|Nobody is (left )?in sight)/;
const TRUCK = /\b(trucks?|pickup|engines?)\b/i;
const FIRE = /\b(a fire|flames|smoke|orange light|something burns)\b/i;

export function namedIn(line: string): Named {
  const family = FAMILY.test(line), place = PLACE.test(line);
  return { crew: !!line && !family && !place && !(FIRE.test(line) && !/\b(somebody|men)\b/i.test(line)), family, truck: TRUCK.test(line), fire: FIRE.test(line) };
}

/** Is everything the line names in the frame? */
export const shownIn = (n: Named, s: Seen): boolean => (!n.crew || s.crew > 0) && (!n.family || s.family > 0) && (!n.truck || s.truck) && (!n.fire || s.fire);

/** A plain line that is true of the frame, for a shot that cannot show what the scene's own line names. */
export function plainCaption(s: Seen, part: 'lead' | 'fight' | 'tail', inside = false): string {
  if (part === 'tail' && s.crew > 0) return inside ? 'They are still on the place, and nobody is stopping them.' : 'They go back the way they came.';
  if (part !== 'tail' && s.crew > 0) return part === 'lead' ? 'They are out there, watching the house.' : 'They are still out there.';
  if (s.family > 0) return part === 'lead' ? 'The family is at its posts, watching.' : part === 'fight' ? 'The family holds where it is.' : 'Nobody on the place leaves their post yet.';
  return part === 'tail' ? 'Nobody is left in sight.' : 'Nothing moves yet.';
}

/** The caption for a frame: the scene's line where the frame shows what it names, else a plain one. */
export const captionFor = (line: string, s: Seen, part: 'lead' | 'fight' | 'tail', inside = false): string => (!line || shownIn(namedIn(line), s) ? line : plainCaption(s, part, inside));
