/**
 * restPose — lets the hoofed farm animals (cow, steer, sheep, goat, pig) lie down: a `lie` bias on every leg bone (folded under the barrel,
 * the way a cow, a ewe or a hog lies on its brisket) and the root drop that seats the belly on the ground. It rides on the `iExtra` channel the
 * wildlife and the dogs already use (animalMaterial `extra`), so a resting animal costs nothing more than a standing one.
 */
import { BONE, LODS, type V3 } from './animalKit';
import type { BoneAnim } from './animalMaterial';
import { posePoint, type AnimState } from './animalPose';
import type { AnimalModel } from './animalParts';

export interface RestCfg {
  /** Lie bias of the four bones of a fore and a hind leg (rad, shoulder / hip to pastern). */
  fore: [number, number, number, number];
  hind: [number, number, number, number];
  /** Neck / head pitch when lying (rad; the head is carried up, chewing the cud). */
  neck?: number; head?: number;
  /** Extra sink (m) past the lowest point: the udder or belly hair pressed into the grass, so the barrel rests on the ground. */
  sink?: number;
  /** Seat the barrel (root-bone vertices) on the ground instead of the lowest part of the body: for an animal whose folded knees would otherwise set the drop and leave the belly hovering. */
  seatBelly?: boolean;
  /** The lower tail laid out to the side (rad). */
  tailSide?: number;
  /** The order it goes down in (parts of the 0..1 lying amount): the fore knees fold first, the hindquarters settle, the body sinks; reversed on the way up (hind rises first). */
  win?: { fore: readonly [number, number]; /** The knee and below fold a beat after the shoulder swings back, so the foot goes back and under (kneeling), not out in front. */ foreLow: readonly [number, number]; hind: readonly [number, number]; neck: readonly [number, number]; drop: readonly [number, number] };
}
/** (Fitted so the lowest point of the body stays within about 3 cm of the ground the whole way down, for the cow and the sheep: no hovering, no sinking.) */
export const REST_ORDER = { fore: [0, 0.3], foreLow: [0.12, 0.5], hind: [0.25, 0.75], neck: [0.5, 1], drop: [0.2, 0.62] } as const;

/** Cattle, sheep, goats and pigs lie sternal: the knees and hocks fold, the feet tuck in under the body. */
export const REST_HOOFED: RestCfg = { fore: [-0.95, 2.05, -0.55, 0.2], hind: [1.05, -2.05, 1.35, 0.15], neck: 0.18, head: 0.05 };

/** The goat's cannon bones are long and its joints sit differently from the sheep's: the sheep's angles left the forelegs reaching ahead and the hind legs trailing, so the body hovered at standing height. Found by a grid search (no leg part below the belly line, hoof tips under the barrel: fore hoof z 0.20, hind z -0.25, in goat metres); `seatBelly` drops the body to the barrel, not to the lowest knee. */
export const REST_GOAT: RestCfg = { fore: [0, 2, -3, 0.3], hind: [0.9, -1.8, 1, 0.6], neck: 0.18, head: 0.05, seatBelly: true };

/** The pig and the sheep, fitted the same way as the goat (no leg part below the belly line; fore hooves at 70 percent and hind hooves at 30 percent of the body length): the sheep's old angles left the pig's legs out in front and behind like a swimmer. */
export const REST_PIG: RestCfg = { fore: [-0.8, 1.4, -2, 0], hind: [1.1, -1.4, 0.8, 0.6], neck: 0.18, head: 0.05, seatBelly: true, sink: 0.015 };
export const REST_SHEEP: RestCfg = { fore: [-0.4, 1.4, -2.2, 0.3], hind: [0.3, -1.2, 1.4, 0.3], neck: 0.18, head: 0.05, seatBelly: true, sink: 0.015 };

/**
 * Cattle lie on the brisket with the knees on the ground just ahead of the chest, the cannon folded back under it, the hocks down beside the udder and the hind feet
 * forward along the belly; the tail's switch is laid to one side. (Seated by the barrel: seated by its lowest point the cow hung in the air on the tip of her tail.)
 */
export const REST_CATTLE: RestCfg = { fore: [0.7, 0.25, -2.6, 0.1], hind: [0.75, -0.95, 1.7, 0.1], neck: 0.18, head: 0.05, sink: 0.06, seatBelly: true, tailSide: 1.45,
  win: { ...REST_ORDER, hind: [0.25, 0.65], drop: [0.2, 0.72] } };

/** The lowest point of the model in a pose (rest-pose geometry, metres): the posed body's contact with the ground. */
export function lowestPoint(m: AnimalModel, st: Partial<AnimState>, only?: (bone: number) => boolean): number {
  const g = m.build(LODS[3]), pos = g.attributes.position, sk = g.attributes.aSkin;
  let lo = Infinity;
  for (let i = 0; i < pos.count; i++) if (!only || only(Math.round(sk.getX(i)))) lo = Math.min(lo, posePoint(m.spec, [pos.getX(i), pos.getY(i), pos.getZ(i)] as V3, sk.getX(i), { phase: 0, gait: 0, graze: 0, seed: 0.3, time: 0.01, ...st })[1]);
  g.dispose();
  return lo;
}

/** Give the model its lying pose (in place) and seat it: `lieDrop` puts the lowest point of the lying body at y = 0. */
export function withRest(m: AnimalModel, cfg: RestCfg = REST_HOOFED): AnimalModel {
  const w = cfg.win ?? REST_ORDER, bones = m.spec.bones as Array<BoneAnim | undefined>;
  for (const [base, a] of [[BONE.FL, cfg.fore], [BONE.FR, cfg.fore], [BONE.HL, cfg.hind], [BONE.HR, cfg.hind]] as const) {
    for (let k = 0; k < 4; k++) { const b = bones[base + k]; if (b) { b.lie = a[k]; const fl = base === BONE.FL || base === BONE.FR; b.lieWin = [...(fl ? (k === 0 ? w.fore : w.foreLow) : w.hind)] as [number, number]; } }
  }
  if (bones[BONE.NECK]) { bones[BONE.NECK]!.lie = cfg.neck ?? 0; bones[BONE.NECK]!.lieWin = [...w.neck]; }
  if (bones[BONE.HEAD]) { bones[BONE.HEAD]!.lie = cfg.head ?? 0; bones[BONE.HEAD]!.lieWin = [...w.neck]; }
  if (cfg.tailSide && bones[BONE.TAIL2]) { bones[BONE.TAIL2]!.lie = cfg.tailSide; bones[BONE.TAIL2]!.lieWin = [0.15, 0.6]; }
  m.spec.extra = true;
  const rp = (m.spec.rootPose ??= {});
  rp.lieDrop = 0; rp.dropWin = [...w.drop];
  rp.lieDrop = lowestPoint(m, { lie: 1 }, cfg.seatBelly ? b => b === BONE.ROOT : undefined) + (cfg.sink ?? 0);
  return m;
}
