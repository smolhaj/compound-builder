/**
 * What is said inside a house names only the rooms and floors that the house has (the sister of sim/captionLand.ts, which does it for the land). The line pools are written for any house:
 * a man in a one-story cabin called out the stairs, the closets upstairs and the cellar. `houseSeen` reads the family's home once when the raid is staged; the line picker
 * (sim/raidDialogue.ts `LineDirector.house`) leaves out a line the house cannot bear, and `trueToHouse` rewords one that was written into the scene. Pure (tested over every line).
 */
import type { GameState } from './state';
import { isHome } from './blueprints';
import { isFinished } from './construction';

export interface HouseSeen { /** A floor above, with a stair to it. */ upstairs: boolean; /** A basement, or a root cellar on the place. */ cellar: boolean; attic: boolean; hall: boolean; bedroom: boolean; pantry: boolean; couch: boolean }
type Room = keyof HouseSeen;

/** The rooms of each home as its kit piece builds them (game/buildkit; a kids' loft up a ladder is not an upstairs, and shelves are not a pantry). A home not listed has none of them. */
const ROOMS: Readonly<Record<string, readonly Room[]>> = {
  timber_cabin: ['bedroom'], cottage: ['bedroom'], guest_house: [], moms_house: ['bedroom'], adobe_house: ['bedroom'], stilted_house: ['bedroom', 'couch'],
  travel_trailer: ['couch'], rv_camper: ['couch'], trailer: ['bedroom', 'couch'], modular_home: ['bedroom', 'couch'],
  farmhouse: ['upstairs', 'cellar', 'bedroom', 'couch'], log_house: ['upstairs', 'bedroom', 'couch'], container_house: ['upstairs', 'bedroom', 'couch'],
  stone_house: ['upstairs', 'hall', 'bedroom', 'couch'], timber_frame: ['upstairs', 'hall', 'bedroom', 'couch'],
  lodge: ['upstairs', 'cellar', 'bedroom', 'couch'], lodge_solar: ['upstairs', 'cellar', 'bedroom', 'couch'], lodge_plinth: ['upstairs', 'bedroom', 'couch'],
};

export function houseSeen(s: Pick<GameState, 'structures'>): HouseSeen {
  const own = s.structures.filter(isFinished), home = own.find(st => isHome(st.kind)), has = (r: Room): boolean => !!home && !!ROOMS[home.kind]?.includes(r);
  return { upstairs: has('upstairs'), cellar: has('cellar') || own.some(st => st.kind === 'root_cellar'), attic: false, hall: has('hall'), bedroom: has('bedroom'), pantry: has('pantry'), couch: has('couch') };
}

const NAMES: ReadonlyArray<readonly [RegExp, Room]> = [
  [/\b(up|down)?stairs?\b|\bsecond floor\b/i, 'upstairs'], [/\bcellar\b|\bbasement\b/i, 'cellar'], [/\battic\b/i, 'attic'], [/\bhall\b/i, 'hall'], [/\bbedrooms?\b|\bclosets?\b/i, 'bedroom'], [/\bpantry\b/i, 'pantry'], [/\bcouch\b/i, 'couch'],
];
/** Does the house have every room and floor the line names? */
export const fitsHouse = (line: string, h: HouseSeen): boolean => NAMES.every(([re, r]) => h[r] || !re.test(line));

const PUT: Readonly<Record<Room, ReadonlyArray<readonly [RegExp, string]>>> = {
  upstairs: [[/a step on the stairs/gi, 'a step in the next room'], [/(barks|creaks|is shouting) downstairs/gi, '$1 in the front room'], [/^upstairs\b/gi, 'back there'], [/^stairs\b/gi, 'next door'], [/intruder downstairs/gi, 'intruder in the house'], [/kids, downstairs/gi, 'kids, to the back'], [/\b(up|down)stairs\b/gi, 'in the next room'], [/\bthe stairs?\b/gi, 'the door'], [/\bstairs?\b/gi, 'door'], [/\bsecond floor\b/gi, 'next room']],
  cellar: [[/\binto the (cellar|basement)\b/gi, 'into the house'], [/\bdown the (cellar|basement)\b/gi, 'to the back'], [/\b(cellar|basement)\b/gi, 'back room']],
  attic: [[/\battic\b/gi, 'roof']],
  hall: [[/\bhall\b/gi, 'front room']],
  bedroom: [[/\bthe bedroom door\b/gi, 'the back door'], [/\bbedrooms?\b/gi, 'back room'], [/\bclosets?\b/gi, 'corner']],
  pantry: [[/\bpantry\b/gi, 'shelves']],
  couch: [[/\bcouch\b/gi, 'table']],
};
/** The line with every room that is not there put another way. */
export function trueToHouse(line: string, h: HouseSeen): string {
  let l = line;
  for (const [re, room] of NAMES) if (!h[room] && re.test(l)) for (const [from, to] of PUT[room]) l = l.replace(from, (m: string, ...g: unknown[]) => { const t = to.replace('$1', typeof g[0] === 'string' ? g[0] : ''); return /^[A-Z]/.test(m) ? t[0].toUpperCase() + t.slice(1) : t; });
  return l;
}
