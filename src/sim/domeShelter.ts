/**
 * The arcology shelter rule (owner decision, docs/DECISIONS.md 2026-11-30): a STANDING, POWERED arcology whose barrier is up, over the home, makes
 * everyone inside it 100 percent safe from every threat that comes from OUTSIDE, on every difficulty. One pure helper, `domeImmune`, is asked by each
 * path that could hurt, take or kill a person (a raid, a wave, the sniper, the draft, fallout, a fire, a flood, a quake, a storm, the cold, the dead
 * walking) and by each path that could break a building under the shell. It never decides a roll: it only says "this does not reach them".
 *
 * What is NOT covered, on purpose: hunger, thirst, illness, old age, childbirth, the dome's own power, air, food or water running out (the condition
 * below fails then, and with it the immunity), and a chosen risk (anyone out on a scavenging run, at the day job, on the road, drafted away, or in a
 * tunnel outside the shell). Crops, animals and outbuildings outside the shell can still be lost.
 *
 * The condition, all of it (`domeCover`):
 *   standing     a finished dome of the arcology tier (kind `dome_arcology` or a sized `dome_arcology_N`), not a site still going up or a wreck;
 *   over the home the shell circle holds the household's home;
 *   powered      the dome's plant is running (`planPowered`: wired, on the load list's served side, not seized, the substation not lost and the
 *                batteries not spent, and power on the place);
 *   barrier up   no panel of the shell is down (`shellOpen`): a hole in the glazing is a hole in the ring.
 * Dome down or unpowered: no immunity at all. Pure of rendering; deterministic from the state.
 */
import type { GameState, Structure } from './state';
import { isHome } from './blueprints';
import { isFinished } from './construction';
import { domeOf, domesOf as liveDomes, planPowered, stateOf } from './dome/live';
import { shellOpen } from './dome/siege';

/** Every kind of threat from outside that a standing, powered arcology turns back (the tests walk this list). */
export const OUTSIDE_THREATS = [
  'raid', 'siege', 'insider', 'sniper', 'draft', 'requisition', 'occupation',
  'fallout', 'fire', 'flood', 'quake', 'storm', 'snow', 'ash', 'cold', 'heat', 'emp', 'grid_down',
  'zombies', 'wildlife', 'impact',
] as const;
export type OutsideThreat = typeof OUTSIDE_THREATS[number];

/** Tasks that put a person outside the shell: a run, a day job, the road, a town house. (Everything else, including the watch on the shell, is inside.) */
const OUTSIDE_TASKS: ReadonlySet<string> = new Set(['away', 'gone', 'job', 'town']);

export interface DomeCover { id: string; x: number; z: number; r: number }

/** The arcology that covers the home right now (standing, powered, barrier up), or null. One cheap read: nothing is saved. */
export function domeCover(g: GameState): DomeCover | null {
  if (!g.structures.length) return null;
  const fin = g.structures.filter(isFinished), home = fin.find(st => isHome(st.kind)) ?? fin[0];
  if (!home) return null;
  for (const d of liveDomes(g)) {
    if (d.tier !== 'arcology' || Math.hypot(home.x - d.st.x, home.z - d.st.z) >= d.r) continue;
    if (shellOpen(g, d.st.id)) continue;                       // a panel is down: the ring is open
    const ref = domeOf(g, d.st.id);
    if (!ref || !planPowered(g, ref, stateOf(g, ref))) continue;  // unpowered: the shield is off
    return { id: d.st.id, x: d.st.x, z: d.st.z, r: d.r };
  }
  return null;
}

/**
 * Does a standing arcology feed, water and power the household right now? Same condition as `domeImmune` (standing, over the home, barrier up), and
 * the arcology's own plant is integral (owner decision 2026-11-30): its hydroponic beds, kitchens, water plant and power plant are part of it, sized to
 * its capacity, so nobody under it goes hungry or thirsty and it never needs the compound's power. Dome down or a panel out: no supply.
 */
export const domeSupplies = (g: GameState): boolean => domeCover(g) !== null;

/** Is this person under the shell (alive, on the place, not out on a run, a day job, the road or a draft)? */
export function personInside(g: GameState, personId: string): boolean {
  const ps = g.personState.find(x => x.id === personId);
  if (!ps) return false;
  const n = ps.needs;
  if (n.taken || n.left) return false;
  return !OUTSIDE_TASKS.has(ps.task as string);
}

/** Does this structure stand under the shell (inside the circle)? */
export function structureInside(cover: DomeCover, st: Pick<Structure, 'x' | 'z'>): boolean {
  return Math.hypot(st.x - cover.x, st.z - cover.z) < cover.r;
}

/**
 * Is the threat turned back for `who`? With a person id: that person must be inside the shell. With a structure: it must stand under the shell. With
 * nothing: the household's home as a whole (the question a raid or a wave asks before it plans a fight). The threat kind documents the caller and
 * keeps the door open for a per-kind exception; today every outside threat is covered the same way.
 */
export function domeImmune(g: GameState, _threat: OutsideThreat, who?: { personId?: string; structure?: Pick<Structure, 'x' | 'z'> }): boolean {
  const c = domeCover(g);
  if (!c) return false;
  if (who?.personId !== undefined) return personInside(g, who.personId);
  if (who?.structure) return structureInside(c, who.structure);
  return true;
}

/** The in-world line for a threat the shell turned back (US English, plain). */
export const SHELTER_LINES: Record<OutsideThreat, string> = {
  raid: 'They came up to the shell and could not touch it. Rounds rang off the panels, nobody inside was hurt, and the crew left at dawn.',
  siege: 'The siege line sat outside the shell for days and got nowhere. Nobody inside was hurt, and the crews drifted away.',
  insider: 'The man who was to open a door for them found the airlock interlocked and the control block holding it shut. Nobody got in.',
  sniper: 'A rifle cracked from the ridge and the round flattened on a panel. Nobody inside is in his sights.',
  draft: 'The draft board came to the shell, read the list at the airlock and went away: they have no way in and no one outside to take.',
  requisition: 'The requisition crew stood at the airlock with a quota and no way through. They took nothing from under the shell.',
  occupation: 'The patrol drove the perimeter and put a sign on the gate. Nobody came through the shell, and nobody inside was disturbed.',
  fallout: 'The dust fell on the shell and the ground outside. The air under it stayed clean, and nobody inside took a dose.',
  fire: 'The fire burned to the edge of the shell and no farther. The panels shed the heat and the buildings under them were untouched.',
  flood: 'The water rose around the footing and stopped at the skirt. Nothing under the shell got wet.',
  quake: 'The ground shook and the space frame rode it out. Nothing under the shell fell, and nobody inside was hurt.',
  storm: 'The wind and the hail hammered the shell and did nothing to it. Nothing under it was damaged.',
  snow: 'Snow slid off the shell as fast as it fell. Nothing under it took the load.',
  ash: 'Ash piled up outside and sheeted off the shell. Nothing under it needed shoveling.',
  cold: 'It was bitter outside. Under the shell the plant held the air at a livable temperature, and nobody was chilled.',
  heat: 'It was brutal outside. Under the shell the plant held the air at a livable temperature, and nobody was overcome.',
  emp: 'The pulse crossed the shell and the grid went dark outside. The dome\'s own hardened plant kept running.',
  grid_down: 'The lines went dead outside. The dome\'s own plant kept the lights, the air and the water going.',
  zombies: 'They crowded at the panels and clawed at the airlock and could not open it. Nobody inside was bitten.',
  wildlife: 'Something big prowled the perimeter and could not get under the shell. Nobody inside was touched.',
  impact: 'The shock wave rolled over the shell and the space frame held. Nothing under it was thrown down.',
};

/** One line of what the shell did, for a log or a card. */
export const shelterLine = (threat: OutsideThreat): string => SHELTER_LINES[threat];
