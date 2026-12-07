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
}

/** Cattle, sheep, goats and pigs lie sternal: the knees and hocks fold, the feet tuck in under the body. */
export const REST_HOOFED: RestCfg = { fore: [-0.95, 2.05, -0.55, 0.2], hind: [1.05, -2.05, 1.35, 0.15], neck: 0.18, head: 0.05 };

/** Cattle fold the forearm forward along the ground (knees down) so the hooves do not hang below the brisket. */
export const REST_CATTLE: RestCfg = { fore: [-0.9, 2.5, 0.15, 0.2], hind: [1.05, -2.05, 1.35, 0.15], neck: 0.18, head: 0.05, sink: 0.12 };

/** The lowest point of the model in a pose (rest-pose geometry, metres): the posed body's contact with the ground. */
export function lowestPoint(m: AnimalModel, st: Partial<AnimState>): number {
  const g = m.build(LODS[3]), pos = g.attributes.position, sk = g.attributes.aSkin;
  let lo = Infinity;
  for (let i = 0; i < pos.count; i++) lo = Math.min(lo, posePoint(m.spec, [pos.getX(i), pos.getY(i), pos.getZ(i)] as V3, sk.getX(i), { phase: 0, gait: 0, graze: 0, seed: 0.3, time: 0.01, ...st })[1]);
  g.dispose();
  return lo;
}

/** Give the model its lying pose (in place) and seat it: `lieDrop` puts the lowest point of the lying body at y = 0. */
export function withRest(m: AnimalModel, cfg: RestCfg = REST_HOOFED): AnimalModel {
  const bones = m.spec.bones as Array<BoneAnim | undefined>;
  for (const [base, a] of [[BONE.FL, cfg.fore], [BONE.FR, cfg.fore], [BONE.HL, cfg.hind], [BONE.HR, cfg.hind]] as const) {
    for (let k = 0; k < 4; k++) { const b = bones[base + k]; if (b) b.lie = a[k]; }
  }
  if (bones[BONE.NECK]) bones[BONE.NECK]!.lie = cfg.neck ?? 0;
  if (bones[BONE.HEAD]) bones[BONE.HEAD]!.lie = cfg.head ?? 0;
  m.spec.extra = true;
  const rp = (m.spec.rootPose ??= {});
  rp.lieDrop = 0;
  rp.lieDrop = lowestPoint(m, { lie: 1 }) + (cfg.sink ?? 0);
  return m;
}
