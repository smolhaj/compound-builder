/**
 * A dog or a cat asleep in a ring, nose to tail, on its own bed or cushion: about 0.52 m across for a lab. The breed's own coat and ears; no legs to pose. Drawn by
 * the pet renderers in place of the standing model while the pet lies on the bed its house has (people/dogGoals `beds`), so the pet is never in two places.
 */
import { BONE, REGION, blob, skin, toGeometry, tube, type Lod, type Mesh, type Ring, type V3 } from '../../livestock/animalKit';
import type { AnimalModel } from '../../livestock/animalParts';

const S0 = skin(BONE.ROOT);
const at = (deg: number, r: number, y: number): V3 => [Math.cos(deg * Math.PI / 180) * r, y, Math.sin(deg * Math.PI / 180) * r];
const R = 0.145;

function build(cat: boolean, floppy: boolean, k: number, lod: Lod): ReturnType<typeof toGeometry> {
  const out: Mesh[] = [], n = lod.detail === 0 ? 0 : lod.detail === 1 ? 1 : 2, seg = (full: number) => Math.max(4, full - n);
  const ring = (p: V3, w: number, h = w, dn = h, region: number = REGION.BODY): Ring => ({ p, w, h, dn, skin: S0, coat: 1, region, col: [1, 1, 1] });
  const H = REGION.HEAD, L = REGION.LEG, T = REGION.TAIL, sub = lod.detail ? 1 : 2;
  // the back, from the rump round to the neck: wide haunches, a slimmer waist, the rib cage, then down into the neck
  out.push(tube([ring(at(-8, R, 0.075), 0.06, 0.055, 0.07), ring(at(20, R, 0.1), 0.1, 0.085, 0.1), ring(at(62, R, 0.1), 0.098, 0.08, 0.1), ring(at(104, R, 0.1), 0.096, 0.085, 0.1), ring(at(148, R, 0.105), 0.1, 0.09, 0.105),
    ring(at(190, R * 1.02, 0.1), 0.084, 0.076, 0.095), ring(at(224, R * 1.04, 0.095), 0.06, 0.058, 0.07)], { seg: seg(10), sub, capStart: true, capEnd: true }));
  // the folded thigh on the outside of the haunch, the shoulder, and the foreleg laid along the front
  out.push(blob(at(14, R * 1.32, 0.085), [0.062, 0.078, 0.095], { seg: seg(8), rings: 4, skin: S0, yaw: -0.3, coat: 1, col: [1, 1, 1] }));
  out.push(blob(at(170, R * 1.3, 0.085), [0.05, 0.068, 0.075], { seg: seg(7), rings: 4, skin: S0, coat: 1, col: [1, 1, 1] }));
  out.push(tube([ring(at(196, R * 1.5, 0.03), 0.024, 0.024, 0.024, L), ring(at(240, R * 1.55, 0.024), 0.02, 0.02, 0.02, L), ring(at(272, R * 1.5, 0.022), 0.024, 0.02, 0.02, L)], { seg: seg(6), capEnd: true }));
  // the head on its paws, the muzzle toward the tail
  out.push(tube([ring(at(236, R * 1.03, 0.1), 0.052, 0.052, 0.052, H), ring(at(256, R * 1.02, 0.1), 0.062, 0.056, 0.055, H), ring(at(272, R, 0.088), 0.048, 0.042, 0.044, H), ring(at(282, R, 0.078), 0.034, 0.03, 0.03, H)], { seg: seg(9), sub, capStart: true, capEnd: true }));
  const M = REGION.ACC1;
  out.push(tube([ring(at(278, R, 0.078), 0.034, 0.029, 0.029, M), ring(at(cat ? 286 : 292, R * 0.99, 0.069), 0.029, 0.024, 0.024, M), ring(at(cat ? 290 : 300, R * 0.98, 0.066), 0.022, 0.018, 0.018, M)], { seg: seg(7), capEnd: true }));
  if (lod.detail < 2) {
    out.push(blob(cat ? at(295, R * 0.98, 0.07) : at(307, R * 0.97, 0.072), [0.011, 0.01, 0.009], { seg: 5, rings: 2, skin: S0, region: REGION.NOSE, col: [0.04, 0.035, 0.035], flat: true }));
    for (const s of [-1, 1]) out.push(blob(at(268, R + s * 0.044, 0.105), [0.004, 0.0025, 0.009], { seg: 5, rings: 2, skin: S0, region: REGION.EYE, col: [0.04, 0.03, 0.03], flat: true }));   // (shut)
  }
  // ears: drop or folded ones over the side of the head, pricked ones up
  for (const s of [-1, 1]) {
    const e = at(252, R * 1.02 + s * 0.036, 0.142), E = REGION.EAR;
    if (!floppy) { const h = cat ? 0.05 : 0.075; out.push(tube([ring(e, 0.024, 0.01, 0.01, E), ring([e[0], e[1] + h * 0.55, e[2]], 0.014, 0.006, 0.006, E), ring([e[0], e[1] + h, e[2]], 0.002, 0.002, 0.002, E)], { seg: seg(6), up: [0, 0, 1] })); }
    else out.push(tube([ring(e, 0.026, 0.01, 0.01, E), ring(at(254, R * 1.02 + s * 0.06, 0.125), 0.028, 0.009, 0.009, E), ring(at(262, R * 1.02 + s * 0.068, 0.088), 0.014, 0.006, 0.006, E)], { seg: seg(6), up: [0, 0, 1], capEnd: true }));
  }
  // the tail laid round the front, over the paws
  const t0 = cat ? 0.026 : 0.024;
  out.push(tube([ring(at(-12, R * 1.2, 0.06), t0, t0, t0, T), ring(at(-36, R * 1.42, 0.034), t0, t0, t0, T), ring(at(-62, R * 1.5, 0.03), t0 * 1.05, t0 * 1.05, t0 * 1.05, T), ring(at(-82, R * 1.44, 0.038), t0 * 0.95, t0 * 0.95, t0 * 0.95, REGION.ACC3), ring(at(-98, R * 1.34, 0.05), t0 * 0.4, t0 * 0.4, t0 * 0.4, REGION.ACC3)], { seg: seg(6), sub, capEnd: true }));
  const g = toGeometry(out); g.scale(k, k, k); g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}

/** The curled form of a pet's standing model, its coats kept (heights in the coat patterns moved down to a body that lies). */
export function curledModel(of: AnimalModel): AnimalModel {
  const cat = of.id === 'cat', floppy = !cat && of.id !== 'dog_shepherd', k = cat ? 0.72 : Math.min(1.12, 0.35 + of.length * 0.75);
  const breeds = of.spec.breeds.map(b => ({ ...b, bellyY: 0.03 * k, dorsal: 0.13 * k, belt: [0.02, 0.2 * k] as [number, number], leg: b.leg, legMix: b.leg ? b.legMix : 0 }));
  return {
    id: `curl_${of.id}`, build: lod => build(cat, floppy, k, lod), withers: 0.19 * k, length: 0.52 * k, stride: 1, graze: { neck: 0, head: 0 },
    spec: { bones: [{ pivot: [0, 0, 0], parent: -1 }], breeds, root: { bob: 0, pitch: 0, hop: false, cy: 0, cz: 0 }, grazeFreq: 1, key: `curl_${of.id}`, extra: true },
  };
}
export const curledId = (id: string): string => `curl_${id}`;
