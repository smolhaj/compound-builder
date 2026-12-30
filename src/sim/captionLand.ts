/**
 * Raid captions name only what stands on the place (docs/DECISIONS.md, "Raid captions and the land"): a line that speaks of a ditch, a treeline, a barn, a tower, a shed, a gravel drive,
 * a fence or a wall is reworded where there is none. The lines are written for a fenced homestead in timber (sim/siege.ts, sim/raiderKinds.ts); `landSeen` reads the
 * place once when the raid is staged and `trueToLand` puts the words right. Pure (tested over every line).
 */
import type { GameState } from './state';
import { PERIMETER, runFinished, type PerimeterKind } from './perimeter';
import { isFinished } from './construction';
import { isTower } from './towers';
import { parcelFor } from './roadState';

export interface LandSeen {
  /** A fence one sees through, a strand of wire in it, and a wall one does not. */
  fence: boolean; wire: boolean; wall: boolean;
  ditch: boolean; trees: boolean; barn: boolean; shed: boolean; tower: boolean;
  /** The drive is graveled (else it is a two-track). */
  gravel: boolean;
  /** A truck of theirs is in the picture (sim/raidCutscene.ts). */
  truck: boolean;
}

const WIRE: readonly PerimeterKind[] = ['barbed_wire', 'woven_wire', 'chain_link', 'iron_barbed'];
const FENCE: readonly PerimeterKind[] = [...WIRE, 'split_rail', 'thorn_hedge', 'wrought_iron', 'bar_fence', 'creek_bars', 'electric_steel'];
const SHED = /shed|barn|coop|garage|workshop|silo|storage/;

/** Timber near enough to be a treeline behind the crew: some of the ground 200 to 800 ft from the house is under trees. */
function treesNear(s: GameState, x: number, z: number): boolean {
  const p = parcelFor(s.site, s.seed);
  let n = 0;
  for (const r of [12, 20, 28, 38]) for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; if (p.natural(x + Math.cos(a) * r, z + Math.sin(a) * r).forest > 0.4) n++; }
  return n >= 5;
}

export function landSeen(s: GameState): LandSeen {
  const runs = s.perimeter.filter(r => runFinished(r) && !PERIMETER[r.kind].egressOnly && !PERIMETER[r.kind].vehicleWay), up = runs.filter(r => PERIMETER[r.kind].height > 0 && PERIMETER[r.kind].blocks.people > 0);
  const own = s.structures.filter(st => isFinished(st)), h = own[0] ?? { x: (s.site.home.x0 + s.site.home.x1) / 2, z: (s.site.home.z0 + s.site.home.z1) / 2 };
  return {
    fence: up.some(r => FENCE.includes(r.kind)), wire: up.some(r => WIRE.includes(r.kind)), wall: up.some(r => !FENCE.includes(r.kind)),
    ditch: runs.some(r => r.kind === 'ditch'), trees: treesNear(s, h.x, h.z),
    barn: own.some(st => /barn/.test(st.kind)), shed: own.some(st => SHED.test(st.kind)), tower: own.some(st => isTower(st.kind)), gravel: !!s.site.improvements.drive, truck: true,
  };
}

type Rule = readonly [RegExp, string];
/** `Along the …` at the head of a sentence keeps its capital. */
const swap = (line: string, rules: readonly Rule[]): string => rules.reduce((l, [re, to]) => l.replace(re, m => (/^[A-Z]/.test(m) ? to[0].toUpperCase() + to.slice(1) : to)), line);

const NO_DITCH: readonly Rule[] = [
  [/lie in the ditch along/gi, 'lie flat along'], [/men in the ditch at the edge/gi, 'men low at the edge'], [/scouts in the ditch, close/gi, 'scouts at the roadside, close'],
  [/walks the road ditch/gi, 'walks the roadside'], [/a fire in the ditch/gi, 'a fire at the roadside'], [/(in|at) the ditch/gi, 'at the roadside'], [/along the ditch/gi, 'along the road'], [/the ditch/gi, 'the roadside'],
];
const NO_TREES: readonly Rule[] = [
  [/along the whole treeline/gi, 'along the whole road'], [/break from the treeline/gi, 'break from the road'], [/along the treeline/gi, 'along the road'], [/at the tree ?line/gi, 'at the edge of the field'], [/from the treeline/gi, 'from the road'], [/the tree ?line/gi, 'the road'],
];
const NO_BARN: readonly Rule[] = [[/, the tower and the barn/gi, ' and the tower'], [/behind the barn/gi, 'behind the house'], [/the barn/gi, 'the yard']];
const NO_TOWER: readonly Rule[] = [[/the gate and the tower/gi, 'the gate and the house'], [/, the tower and the barn/gi, ' and the barn'], [/the tower/gi, 'the house']];
const NO_SHED: readonly Rule[] = [[/the yard and the sheds/gi, 'the yard and take what they find'], [/the house and the sheds/gi, 'the house, room by room'], [/the nearest shed/gi, 'the nearest door']];
const NO_TRUCK: readonly Rule[] = [
  [/engines cut off, one after another. the men stop talking/gi, 'the voices on the road stop, one after another'], [/climbs out of the trucks/gi, 'comes up the road'], [/walk back to the trucks/gi, 'walk back down the road'],
  [/shouting and banging on a truck door/gi, 'shouting and beating on a sheet of tin'], [/lean on the horn of a truck and shout/gi, 'stand in the road and shout'],
];
/** One truck is drawn, never a line of them. */
const ONE_TRUCK: readonly Rule[] = [[/the trucks/gi, 'the truck'], [/engines cut off, one after another/gi, 'an engine cuts off']];
const NO_GRAVEL: readonly Rule[] = [[/boots on gravel/gi, 'boots on the drive'], [/up the gravel/gi, 'up the drive']];
/** A fence and no wall. */
const NO_WALL: readonly Rule[] = [[/the wall stays manned/gi, 'the watch stays at its posts'], [/behind the wall/gi, 'behind the house'], [/the wall/gi, 'the fence']];
/** A fence with no wire in it. */
const NO_WIRE: readonly Rule[] = [[/the wire/gi, 'the fence']];
/** A wall and no fence. */
const NO_FENCE: readonly Rule[] = [
  [/far fence/gi, 'far wall'], [/the fence line/gi, 'the wall'], [/touch the wire/gi, 'touch the wall'], [/the corner post and shakes it/gi, 'the corner of the wall and looks up'], [/the thin spot|a way through the fence/gi, 'a way over the wall'],
  [/leave the fence/gi, 'leave the wall'], [/the wire/gi, 'the wall'], [/the fence/gi, 'the wall'], [/\bfence\b/gi, 'wall'],
];
/** Neither. */
const OPEN_LAND: readonly Rule[] = [
  [/the wall stays manned/gi, 'the watch stays at its posts'], [/behind the wall/gi, 'behind the house'], [/run for the wall/gi, 'run for the house'], [/the wall/gi, 'the house'],
];

/** The line with every feature that is not on the place put another way. `unfenced`: the words for a place with neither fence nor wall (sim/siege.ts). */
export function trueToLand(line: string, land: LandSeen, unfenced: (l: string) => string): string {
  let l = line;
  if (!land.ditch) l = swap(l, NO_DITCH);
  if (!land.trees) l = swap(l, NO_TREES);
  if (!land.barn) l = swap(l, NO_BARN);
  if (!land.tower) l = swap(l, NO_TOWER);
  if (!land.shed) l = swap(l, NO_SHED);
  l = swap(l, land.truck ? ONE_TRUCK : NO_TRUCK);
  if (!land.gravel) l = swap(l, NO_GRAVEL);
  if (!land.fence && !land.wall) return unfenced(swap(l, OPEN_LAND));
  if (!land.fence) return swap(l, NO_FENCE);
  if (!land.wire) l = swap(l, NO_WIRE);
  return land.wall ? l : swap(l, NO_WALL);
}
