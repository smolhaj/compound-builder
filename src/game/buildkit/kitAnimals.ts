/**
 * kitAnimals — the few animals that are part of a building's mesh (no renderer moves them): the trout and the crayfish in the pond. Lofted bodies from the same toolkit as the living ones (game/livestock/animalKit), in the kit's own materials so they add no draw
 * call. Meters; everything that walks is drawn by the livestock, wildlife, dog and cat renderers.
 */
import * as THREE from 'three';
import { append, newMesh, skin, tube, type Mesh, type Ring, type V3 } from '../livestock/animalKit';
import { M } from './interior';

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
