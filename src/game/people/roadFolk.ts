/**
 * People on the county road drawn as figures of the household's own layer (FamilyRenderer extras): walkers with their packs, riders in a truck bed, cyclists and motorcyclists,
 * and the felt layer's people at the roadside (a line at a checkpoint, evacuees, soldiers). Look only. What someone wears comes from who he travels with. SCALE v2: a person 0.28 tall.
 */
import { FIG_POSE, stridePhase } from '../../engine/world/people/figureKit';
import { climateOfCold, seedOf, wearForRole, type Role } from '../../engine/world/people/roleWear';
import type { Wear, WearSeason } from '../../engine/world/people/crowdWear';
import { seasonState } from '../../engine/world/season/seasonState';
import type { StaffFigure } from './DomeStaff';

const wears = new Map<string, Wear>();
/** The season and the cold the people out there dress for. */
export const outdoors = (): { season: WearSeason; cold: number } => ({ season: (seasonState.visual === 'winter' && !seasonState.climate.freeze ? 'fall' : seasonState.visual) as WearSeason, cold: seasonState.params.cold });
/** The clothes of somebody on the road (the same person each time he is asked for). */
export function folkWear(id: string, role: Role, pack: boolean): Wear {
  const { season, cold } = outdoors(), climate = climateOfCold(cold), key = `${id}|${role}|${pack ? 1 : 0}|${season}|${climate}`;
  let w = wears.get(key);
  if (!w) {
    if (wears.size > 600) wears.clear();
    const seed = seedOf(id), b = wearForRole(seed, role, { season, climate, female: seed % 5 < 2, age: 20 + seed % 45 });
    wears.set(key, w = { ...b, hasPack: pack });
  }
  return w;
}

/** How somebody on the road holds himself. */
export type Going = 'walk' | 'stand' | 'ride' | 'sit';
/** One of them. `s`: how far he has come along the road (his stride follows it). */
export function roadFigure(id: string, role: Role, how: Going, pack: boolean, x: number, y: number, z: number, rot: number, s = 0, scale = 1): StaffFigure {
  const phase = how === 'walk' ? stridePhase(Math.abs(s), 1, 0.5) : how === 'ride' ? s * 9 : 0;
  return { wear: folkWear(id, role, pack), pose: { x, y, z, rot, scale, pose: how === 'ride' ? FIG_POSE.BIKE : how === 'sit' ? FIG_POSE.LAWN : FIG_POSE.STAND, phase: phase % 6283.19, amp: how === 'walk' ? 0.5 : 0 } };
}
