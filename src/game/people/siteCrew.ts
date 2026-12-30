/**
 * Hired hands at work, drawn as people of the household's own figure layer (FamilyRenderer extras): work clothes and hard hats, a hammer, a shovel or a length of lumber,
 * and the family's walk. Their places come from the dressed site (buildkit/siteDress.ts); who is there now from the sim (sim/siteHands.ts `hiredHands`). Look only.
 * Poses are a pure function of time (`workerAt`, tested). SCALE v2: a person 0.28 tall.
 */
import * as THREE from 'three';
import { FIG_POSE, FIG_TOOL, stridePhase } from '../../engine/world/people/figureKit';
import { hiredWear, type Climate } from '../../engine/world/people/roleWear';
import type { Wear, WearSeason } from '../../engine/world/people/crowdWear';
import type { SiteCrew, SiteWorker } from '../buildkit/siteDress';
import type { StaffFigure } from './DomeStaff';

/** A loaded man's pace (units a second), and how long he stands at each end to lift and set down. */
export const CARRY_PACE = 0.2, CARRY_PAUSE = 1.6;

/** Where a hand is and what he does at time `t`, in the site's own frame (y up from the pad, rot 0 = facing +z). */
export function workerAt(w: SiteWorker, t: number): { x: number; y: number; z: number; rot: number; pose: number; tool: number; phase: number; amp: number } {
  if (w.walk) {
    const { dx, dz, dy = 0 } = w.walk, L = Math.hypot(dx, dz), leg = L / CARRY_PACE, cycle = 2 * (leg + CARRY_PAUSE), s = (((t + w.phase * cycle) % cycle) + cycle) % cycle;
    const there = s < leg + CARRY_PAUSE, u = there ? Math.min(1, s / leg) : 1 - Math.min(1, (s - leg - CARRY_PAUSE) / leg), moving = there ? s < leg : s - leg - CARRY_PAUSE < leg, yaw = Math.atan2(dx, dz);
    // (out with a load, back with empty hands)
    return { x: w.x + dx * u, y: w.y + dy * u, z: w.z + dz * u, rot: yaw + (there ? 0 : Math.PI), pose: there ? FIG_POSE.CARRY : FIG_POSE.STAND, tool: FIG_TOOL.NONE, phase: moving ? stridePhase((there ? u : 2 - u) * L, 1, 0.5) : 0, amp: moving ? 0.5 : 0 };
  }
  const pose = w.pose === 'dig' ? FIG_POSE.DIG : w.pose === 'carry' ? FIG_POSE.CARRY : FIG_POSE.REACH;
  return { x: w.x, y: w.y, z: w.z, rot: w.rot, pose, tool: w.pose === 'dig' ? FIG_TOOL.SHOVEL : w.pose === 'hammer' ? FIG_TOOL.HAMMER : FIG_TOOL.NONE, phase: 0, amp: 0 };
}

const wears = new Map<string, Wear>();
const P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), F = new THREE.Vector3();
/** The hands at work on one dressed site, in the world: `n` of its places are filled. */
export function crewFigures(group: THREE.Object3D, crew: SiteCrew, n: number, t: number, ctx: { season: WearSeason; climate: Climate }): StaffFigure[] {
  group.updateWorldMatrix(true, false);
  group.matrixWorld.decompose(P, Q, S);
  F.set(0, 0, 1).applyQuaternion(Q);
  const turn = Math.atan2(F.x, F.z);
  return crew.workers.slice(0, n).map((w, i) => {
    const key = `${crew.seed}|${i}|${ctx.season}|${ctx.climate}`, a = workerAt(w, t);
    let wear = wears.get(key);
    if (!wear) { if (wears.size > 400) wears.clear(); wears.set(key, wear = hiredWear(crew.seed, i, ctx)); }
    P.set(a.x, a.y, a.z).applyMatrix4(group.matrixWorld);
    return { wear, pose: { x: P.x, y: P.y, z: P.z, rot: a.rot + turn, scale: 1, pose: a.pose, tool: a.tool, phase: a.phase, amp: a.amp } };
  });
}
