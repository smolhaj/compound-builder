/**
 * What a raid caption names, and whether it is in the picture (docs/DECISIONS.md, "Every raid shot shows what its caption names"). The words of a scene are picked from the
 * plan (sim/siege.ts) and the shot by the camera operator (game/battle/director.ts); here the first tells the second what to show, and where no clean angle shows it
 * the caption says what is there instead. Pure (tested over every line).
 */
export interface Named { /** The people at the gate, whoever they are. */ crew: boolean; family: boolean; truck: boolean; fire: boolean; /** The line puts them at the gate, or along the fence or wall. */ gate?: boolean; wall?: boolean; /** The line says that nobody is there. */ empty?: boolean }
/** What a frame shows: raiders and residents large enough to make out and not hidden, a truck of theirs, a fire they lit. */
export interface Seen { crew: number; family: number; truck: boolean; fire: boolean; /** Of the crew in the picture, somebody by a gate, somebody by the line (absent: not known, taken as told). */ gate?: boolean; wall?: boolean }

/** Lines about the people of the place: what is left of the crew is out of the picture by its own words. */
const FAMILY = /^(The shooting stops|Somebody |The watch (changes|stays)|The house is quiet|The family (stays|keeps|holds|is (still )?at|waits)|Nobody (talks|on the place)|They draw back out of sight|Boots on [a-z ]+, going away)/;
/** Lines about a place with nobody in it. */
const PLACE = /^(The (ditch|roadside) is empty|Nothing moves|Nobody is (left )?in sight)/;
const TRUCK = /\b(trucks?|pickup|engines?)\b/i;
const FIRE = /\b(a fire|flames|smoke|orange light|something burns)\b/i;

const GATE = /\bat the gate\b/i;
const WALL = /\b(along|at|touch|test|reaches|walks|leave|leaves) the (fence|wall|wire|property line)( line)?\b/i;

export function namedIn(line: string): Named {
  const family = FAMILY.test(line), place = PLACE.test(line);
  const crew = !!line && !family && !place && !(FIRE.test(line) && !/\b(somebody|men)\b/i.test(line));
  return { crew, family, truck: TRUCK.test(line), fire: FIRE.test(line), ...(place ? { empty: true } : {}), ...(crew && GATE.test(line) ? { gate: true } : {}), ...(crew && WALL.test(line) ? { wall: true } : {}) };
}

/** Is everything the line names in the frame? */
export const shownIn = (n: Named, s: Seen): boolean => (!n.crew || s.crew > 0) && (!n.empty || s.crew === 0) && (!n.family || s.family > 0) && (!n.truck || s.truck) && (!n.fire || s.fire) && (!n.gate || s.gate !== false) && (!n.wall || s.wall !== false);

const PLAIN = {
  crewLead: ['They are out there, watching the house.', 'They have stopped, and they are looking this way.', 'Nobody out there is saying anything.'],
  // (a crew that stands off is most of a scene: many plain ones, all of them as true of a rush, a wait and men on their way off, so none comes round twice in a minute)
  crewFight: ['They are still out there.', 'It is not over yet.', 'There is still somebody out there.', 'They are still in sight.', 'Nobody looks away from them.', 'They are out there in plain sight.', 'They are not gone yet.', 'They can still be seen from the house.'],
  crewTail: ['They go back the way they came.'],
  crewHouse: ['They are in the house.', 'They go through the house, room by room.', 'Boots on the floorboards, from one room to the next.', 'The walls are thin. Every step is heard.'],
  crewIn: ['They are still on the place, and nobody is stopping them.'],
  familyLead: ['The family is at its posts, watching.', 'The family waits and does not talk.'],
  familyFight: ['The family holds where it is.', 'The family keeps its heads down and its eyes open.', 'Nobody on the place looks away.', 'The family is still at its posts.', 'Nobody on the place says much.', 'The family stays behind what cover it has.'],
  familyTail: ['Nobody on the place leaves their post yet.'],
} as const;
/** The words over the fight inside the house (its own cutaway pictures): never the scene's line about the wall and the yard outside. */
export const houseCaption = (k: number): string => PLAIN.crewHouse[k % PLAIN.crewHouse.length];
/** The words when a crew that broke the line goes (`shown`: the men are the picture; `loaded`: they took something). */
export const goingCaption = (shown: boolean, loaded: boolean): string => shown ? loaded ? 'They go the way they came, with what they can carry.' : 'They go the way they came.' : loaded ? 'They are on their way out with what they can carry.' : 'They are on their way out.';
/** A plain line that is true of the frame, for a shot that cannot show what the scene's own line names; none for a frame with nobody in it before the end. `k` turns the words over from shot to shot. */
export function plainCaption(s: Seen, part: 'lead' | 'fight' | 'tail', inside = false, k = 0): string {
  const pick = (l: readonly string[]): string => l[k % l.length];
  if (s.crew > 0) return pick(part === 'lead' ? PLAIN.crewLead : part === 'fight' ? PLAIN.crewFight : inside ? PLAIN.crewIn : PLAIN.crewTail);
  if (s.family > 0) return pick(part === 'lead' ? PLAIN.familyLead : part === 'fight' ? PLAIN.familyFight : PLAIN.familyTail);
  return part === 'tail' ? 'Nobody is left in sight.' : '';
}

/** The caption for a frame: the scene's line where the frame shows what it names, else a plain one. */
export const captionFor = (line: string, s: Seen, part: 'lead' | 'fight' | 'tail', inside = false, k = 0): string => (!line || shownIn(namedIn(line), s) ? line : plainCaption(s, part, inside, k));

/** The line with a head count that is true: "Two men get out" over a crew of eight reads "Men get out" (`n`: how many of them there are). */
export function trueToCount(line: string, n: number): string {
  if (n < 4 && /two more/i.test(line)) line = line.replace(/ while two more cross the road/, '');   // (four are named)
  if (n <= 2 || (n >= 4 && /two more/i.test(line))) return line;
  return line.replace(/\b(Two men|A pair of scouts)\b/g, 'Men').replace(/\b(two men|a couple of men)\b/g, 'men').replace(/^Two of them\b/, 'Some of them').replace(/^Two adults and three children\b/, 'Adults and children');
}
