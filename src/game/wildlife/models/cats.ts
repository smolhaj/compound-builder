/**
 * The family cats: one model on the quadruped builder with the cat face (predators.ts: the cougar's short round head), scaled to a house cat (about 0.25 m
 * at the shoulder, a cat's body 0.45 m; the instance scale is 1/6 so a person is 0.28 and a cat 0.04 tall at the withers). Four coats from the game's
 * `CAT_COATS` (the cat's `tone` picks one). Pointed ears, a long thin upright tail, small paws.
 */
import type { Breed } from '../../livestock/animalMaterial';
import { quadModel } from '../../livestock/animalQuad';
import type { AnimalModel } from '../../livestock/animalParts';
import { canid, hexLin, type Canid } from './predators';
import { CAT_COATS } from '../../../sim/catCare';
import { LODS, type V3 } from '../../livestock/animalKit';
import { posePoint, type AnimState } from '../../livestock/animalPose';

const WHITE: V3 = [0.9, 0.88, 0.84];
const mixc = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const cc = (name: string, o: Partial<Breed> & { base: V3 }): Breed => ({ name, style: 0, fur: 0.5, furFreq: 90, nose: [0.1, 0.05, 0.05], acc1Mix: 0.9, acc2Mix: 0, acc3Mix: 0, belly: o.base, bellyMix: 0, bellyY: 0.45, ...o });

function coats(): Breed[] {
  const body = (i: number) => hexLin(CAT_COATS[i].body), trim = (i: number) => hexLin(CAT_COATS[i].trim);
  return [
    // brown tabby: darker patches over the back
    cc(CAT_COATS[0].name, { base: body(0), style: 1, patch: trim(0), cover: 0.55, scale: 10, belly: mixc(body(0), WHITE, 0.25), bellyMix: 0.4, acc1: trim(0), acc1Mix: 0.7 }),
    cc(CAT_COATS[1].name, { base: body(1), acc1: body(1), acc1Mix: 0.9, nose: [0.03, 0.03, 0.03] }),
    cc(CAT_COATS[2].name, { base: body(2), style: 1, patch: trim(2), cover: 0.5, scale: 9, belly: mixc(body(2), WHITE, 0.45), bellyMix: 0.5, acc1: trim(2), acc1Mix: 0.7 }),
    // tuxedo: black with a white chest, belly and paws
    cc(CAT_COATS[3].name, { base: body(3), leg: trim(3), legMix: 0.85, belly: trim(3), bellyMix: 0.95, acc1: trim(3), acc1Mix: 0.9, face: mixc(body(3), trim(3), 0.3), faceMix: 0.4 }),
  ];
}

const SPEC: Canid = {
  id: 'cat', k: 0.34, chest: 0.9, width: 0.95, legK: 0.8, muzzle: 0.5, skullW: 1.2, head: 1.2, neckK: 1.0, limbW: 1.5, shoulder: 1.0, slope: -0.02, stretch: 1.05, face: 'cat',
  ear: { kind: 'prick', len: 0.07, wd: 0.06 }, tail: { kind: 'long', len: 0.42, thick: 0.7 }, tipAcc: true, paws: 1.1, withers: 0.25, length: 0.5, stride: 0.35, breeds: coats(), pets: true,
};
export const CAT_MODEL_ID = 'cat';
function settle(m: AnimalModel): AnimalModel {
  const g = m.build(LODS[0]), pos = g.attributes.position, sk = g.attributes.aSkin, rp = (m.spec.rootPose ??= {});
  const lowest = (st: Partial<AnimState>): number => {
    let lo = Infinity;
    for (let i = 0; i < pos.count; i++) lo = Math.min(lo, posePoint(m.spec, [pos.getX(i), pos.getY(i), pos.getZ(i)], sk.getX(i), { phase: 0, gait: 0, graze: 0, seed: 0.3, time: 0.01, ...st })[1]);
    return lo;
  };
  rp.sitDrop = 0; rp.lieDrop = 0;
  rp.sitDrop = lowest({ graze: 1 }); rp.lieDrop = lowest({ lie: 1 });
  g.dispose();
  return m;
}
export const CAT_MODEL = (): AnimalModel => settle(quadModel(canid(SPEC)));
