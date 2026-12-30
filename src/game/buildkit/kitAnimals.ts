/**
 * kitAnimals — the few animals that are part of a building's mesh (no renderer moves them): the dog curled up on its bed, the cat asleep on the chair, the trout
 * and the crayfish in the pond. Lofted bodies from the same toolkit as the living ones (game/livestock/animalKit), in the kit's own materials so they add no draw
 * call. Meters; everything that walks is drawn by the livestock, wildlife, dog and cat renderers.
 */
import * as THREE from 'three';
import { append, blob, newMesh, skin, tube, type Mesh, type Ring, type V3 } from '../livestock/animalKit';
import { M } from './interior';
import type { KitMaterialId } from './materials';

type Add = (m: KitMaterialId, g: THREE.BufferGeometry) => void;
const S0 = skin(0);
const ring = (p: V3, w: number, h = w, dn = h): Ring => ({ p, w, h, dn, skin: S0 });

/** The mesh as kit geometry in world units, with its own smooth normals. */
function geo(m: Mesh, k = M): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(m.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(m.nor, 3)); g.setIndex(m.idx);
  g.scale(k, k, k);
  g.userData.smooth = true;
  return g;
}

interface Curl { size: number; coat: KitMaterialId; mark: KitMaterialId; dark: KitMaterialId; cat: boolean }
/** An animal asleep in a ring, nose to tail, lying on y = 0: about 0.52 m across at size 1. */
export function curledPet(add: Add, o: Curl): void {
  const R = 0.145, at = (deg: number, r: number, y: number): V3 => [Math.cos(deg * Math.PI / 180) * r, y, Math.sin(deg * Math.PI / 180) * r], k = o.size * M;
  const coat = newMesh(), mark = newMesh(), dark = newMesh();
  // the back, from the rump round to the neck: wide haunches, a slimmer waist, the rib cage, then down into the neck
  append(coat, tube([ring(at(-8, R, 0.075), 0.06, 0.055, 0.07), ring(at(20, R, 0.1), 0.1, 0.085, 0.1), ring(at(62, R, 0.1), 0.098, 0.08, 0.1), ring(at(104, R, 0.1), 0.096, 0.085, 0.1), ring(at(148, R, 0.105), 0.1, 0.09, 0.105),
    ring(at(190, R * 1.02, 0.1), 0.084, 0.076, 0.095), ring(at(224, R * 1.04, 0.095), 0.06, 0.058, 0.07)], { seg: 7, sub: 1, capStart: true, capEnd: true }));
  // the folded thigh on the outside of the haunch, the shoulder, and the foreleg laid along the front
  append(coat, blob(at(14, R * 1.32, 0.085), [0.062, 0.078, 0.095], { seg: 6, rings: 3, skin: S0, yaw: -0.3 }));
  append(coat, blob(at(170, R * 1.3, 0.085), [0.05, 0.068, 0.075], { seg: 5, rings: 3, skin: S0 }));
  append(mark, tube([ring(at(196, R * 1.5, 0.03), 0.024), ring(at(240, R * 1.55, 0.024), 0.02), ring(at(272, R * 1.5, 0.022), 0.024, 0.02)], { seg: 4, capEnd: true }));
  // the head on its paws, the muzzle toward the tail
  const hd = at(256, R * 1.02, 0.1), mz = at(300, R * 0.98, 0.066);
  append(coat, tube([ring(at(236, R * 1.03, 0.1), 0.052), ring(hd, 0.062, 0.056, 0.055), ring(at(272, R * 1.0, 0.088), 0.048, 0.042, 0.044), ring(at(282, R, 0.078), 0.034, 0.03)], { seg: 6, capStart: true, capEnd: true }));
  append(mark, tube([ring(at(278, R, 0.078), 0.034, 0.029), ring(at(o.cat ? 286 : 292, R * 0.99, 0.069), 0.029, 0.024), ring(o.cat ? at(290, R * 0.98, 0.066) : mz, 0.022, 0.018)], { seg: 6, capEnd: true }));
  const nose = o.cat ? at(295, R * 0.98, 0.07) : at(307, R * 0.97, 0.072);
  append(dark, blob(nose, [0.011, 0.01, 0.009], { seg: 5, rings: 2, skin: S0 }));
  // ears: a dog's folded over the side of the head, a cat's pricked
  for (const s of [-1, 1]) {
    const e = at(252, R * 1.02 + s * 0.036, 0.142);
    if (o.cat) append(coat, tube([ring(e, 0.022, 0.012), ring([e[0], e[1] + 0.03, e[2]], 0.011, 0.007), ring([e[0], e[1] + 0.05, e[2]], 0.002, 0.002)], { seg: 5, up: [0, 0, 1] }));
    else append(dark, tube([ring(e, 0.026, 0.01), ring(at(254, R * 1.02 + s * 0.06, 0.125), 0.028, 0.009), ring(at(262, R * 1.02 + s * 0.068, 0.088), 0.014, 0.006)], { seg: 5, up: [0, 0, 1], capEnd: true }));
  }
  // the tail laid round the front, over the paws
  const t0 = o.cat ? 0.026 : 0.024;
  append(coat, tube([ring(at(-12, R * 1.2, 0.06), t0), ring(at(-36, R * 1.42, 0.034), t0), ring(at(-62, R * 1.5, 0.03), t0 * 1.05)], { seg: 4 }));
  append(mark, tube([ring(at(-62, R * 1.5, 0.03), t0 * 1.05), ring(at(-82, R * 1.44, 0.038), t0 * 0.95), ring(at(-98, R * 1.34, 0.05), t0 * 0.4)], { seg: 4, capEnd: true }));
  add(o.coat, geo(coat, k)); add(o.mark, geo(mark, k)); add(o.dark, geo(dark, k));
}

/** A trout from above (0.6 m, the pond's biggest): a tapered body bent as it swims (`bend`), paired fins, the tail; facing local +x turned by `a`. */
export function troutGeo(x: number, z: number, a: number, y: number, bend = 0.03): THREE.BufferGeometry {
  const m = newMesh(), P = (t: number, w: number, h: number): Ring => ring([bend * Math.sin(t * 9), 0, t], w, h);
  append(m, tube([P(0.3, 0.012, 0.012), P(0.24, 0.042, 0.032), P(0.12, 0.06, 0.042), P(-0.04, 0.054, 0.04), P(-0.18, 0.026, 0.024), P(-0.25, 0.012, 0.022)], { seg: 6, capStart: true }));
  const tx = bend * Math.sin(-0.25 * 9);
  for (const s of [-1, 1]) {
    append(m, tube([P(-0.24, 0.01, 0.006), ring([tx + s * 0.03, 0.0, -0.31], 0.022, 0.004), ring([tx + s * 0.062, 0.0, -0.37], 0.006, 0.003)], { seg: 4 }));           // the tail's lobes
    append(m, tube([ring([bend + s * 0.045, -0.01, 0.17], 0.022, 0.004), ring([bend + s * 0.1, -0.014, 0.1], 0.012, 0.003)], { seg: 4, capEnd: true }));                          // the pectoral fins
  }
  return geo(m).rotateY(Math.PI / 2 - a).translate(x, y, z);
}

/** A crayfish on the shallow bottom: a jointed tail and fan, the carapace, two claws held out ahead; facing `a`. */
export function crayfishGeo(x: number, z: number, a: number, y: number): THREE.BufferGeometry {
  const m = newMesh();
  append(m, tube([ring([0, 0, 0.075], 0.008, 0.007), ring([0, 0, 0.045], 0.022, 0.016), ring([0, 0, 0.0], 0.026, 0.018), ring([0, 0, -0.035], 0.02, 0.013), ring([0, 0, -0.07], 0.015, 0.01), ring([0, 0, -0.09], 0.032, 0.005), ring([0, 0, -0.108], 0.022, 0.003)], { seg: 5, capStart: true, capEnd: true }));
  for (const s of [-1, 1]) append(m, tube([ring([s * 0.02, 0, 0.04], 0.006), ring([s * 0.05, 0, 0.07], 0.006), ring([s * 0.045, 0, 0.1], 0.015, 0.009), ring([s * 0.032, 0, 0.14], 0.004, 0.003)], { seg: 4, capEnd: true }));
  return geo(m).rotateY(Math.PI / 2 - a).translate(x, y, z);
}
