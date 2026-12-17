/**
 * A flatbed delivery truck (lumber-yard style): cab over a black chassis,
 * hood, wooden flatbed with headboard, six wheels. ≈ 7 m long. Local frame:
 * front toward +z, wheels on y = 0.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { kitMaterial } from '../buildkit/materials';

const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);

const _cabs = new Set<{ m: THREE.MeshStandardMaterial; hex: number }>();
let _night = 0, _ash = 0;
/** The delivery truck's pale cab eases to about half its daytime albedo by full dark (it read as the brightest thing in the yard under the moon); 0 day .. 1 night. */
export function setTruckNight(night: number, ash = 0): void {
  const n = Math.max(0, Math.min(1, night)), a = Math.max(0, Math.min(1, ash));
  if (Math.abs(n - _night) < 0.01 && Math.abs(a - _ash) < 0.02) return;
  _night = n; _ash = a;
  for (const c of _cabs) c.m.color.setHex(c.hex).multiplyScalar((1 - 0.5 * n) * (1 - 0.58 * a));
}

export function buildTruck(cabColor = 0xada797): THREE.Group {
  const cab: THREE.BufferGeometry[] = [], black: THREE.BufferGeometry[] = [], glass: THREE.BufferGeometry[] = [], bed: THREE.BufferGeometry[] = [], chrome: THREE.BufferGeometry[] = [];
  const W = 0.39, wheelR = 0.08;
  black.push(box(0.3, 0.06, 1.12, 0, wheelR * 0.9, -0.02));                 // chassis rails
  cab.push(box(W, 0.26, 0.3, 0, 0.17, 0.33));                                 // cab body
  cab.push(box(W - 0.01, 0.12, 0.2, 0, 0.13, 0.53));                          // hood
  glass.push(box(W - 0.03, 0.1, 0.006, 0, 0.3, 0.484));                       // windscreen
  for (const s of [-1, 1]) glass.push(box(0.006, 0.09, 0.18, s * (W / 2 + 0.002), 0.3, 0.34));
  chrome.push(box(W - 0.02, 0.05, 0.012, 0, 0.12, 0.632));                    // grille / bumper
  bed.push(box(W + 0.02, 0.03, 0.74, 0, 0.17, -0.2));                         // flatbed deck
  bed.push(box(W + 0.02, 0.18, 0.025, 0, 0.2, 0.16));                         // headboard
  // detail: door seams and handles, wing mirrors on arms, headlights, tail lights' bar, an exhaust stack, a fuel tank, bed side boards and a tailboard, mudflaps
  for (const s of [-1, 1]) {
    const x = s * (W / 2 + 0.003);
    black.push(box(0.004, 0.2, 0.004, x, 0.07 + 0.1, 0.43));                            // door seam
    black.push(box(0.004, 0.2, 0.004, x, 0.17, 0.25));                                   // door seam, rear
    chrome.push(box(0.008, 0.006, 0.03, x + s * 0.002, 0.25, 0.28));                     // handle
    black.push(box(0.012, 0.045, 0.03, s * (W / 2 + 0.05), 0.31, 0.47));                 // mirror head
    black.push(box(0.05, 0.006, 0.006, s * (W / 2 + 0.025), 0.34, 0.47));                // mirror arm
    chrome.push(box(0.05, 0.03, 0.012, s * (W / 2 - 0.07), 0.15, 0.634));                // headlight
    black.push(box(0.015, 0.05, 0.1, s * 0.12, 0.09, -0.02));                            // fuel tank / step
    black.push(box(0.012, 0.07, 0.04, s * (W / 2 - 0.02), 0.02, -0.52));                 // mudflap
    bed.push(box(0.012, 0.045, 0.74, s * (W / 2 + 0.005), 0.2, -0.2));                   // bed side board
  }
  black.push(box(0.02, 0.22, 0.02, W / 2 + 0.02, 0.28, 0.15));                            // exhaust stack behind the cab
  bed.push(box(W + 0.02, 0.045, 0.012, 0, 0.2, -0.575));                                 // tailboard
  cab.push(box(W - 0.04, 0.01, 0.08, 0, 0.43, 0.43));                                    // roof visor
  for (const [z, s] of [[0.47, 1], [-0.2, 1], [-0.42, 1]] as const) for (const sx of [-1, 1]) {
    const wheel = new THREE.CylinderGeometry(wheelR, wheelR, 0.06, 12).rotateZ(Math.PI / 2).translate(sx * (W / 2 - 0.03) * s, wheelR, z);
    black.push(wheel);
  }
  const g = new THREE.Group();
  const add = (list: THREE.BufferGeometry[], mat: THREE.Material) => {
    const geo = mergeGeometries(list.map(x => x.toNonIndexed()));
    if (!geo) return;
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true; m.receiveShadow = true;
    g.add(m);
  };
  const cabMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(cabColor).multiplyScalar((1 - 0.5 * _night) * (1 - 0.58 * _ash)), roughness: 0.45, metalness: 0.3 });
  _cabs.add({ m: cabMat, hex: cabColor });
  add(cab, cabMat);
  add(black, new THREE.MeshStandardMaterial({ color: 0x1e1f21, roughness: 0.8 }));
  add(glass, kitMaterial('glass'));
  // (the flatbed has its own weathered grey-brown plank, tracked with the cab: the shared pale deck kit colour was the brightest patch of the truck under smoke)
  const bedMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0x7a6f5c).multiplyScalar((1 - 0.5 * _night) * (1 - 0.58 * _ash)), roughness: 0.85, metalness: 0 });
  _cabs.add({ m: bedMat, hex: 0x7a6f5c });
  add(bed, bedMat);
  add(chrome, new THREE.MeshStandardMaterial({ color: 0xb8bcc0, roughness: 0.25, metalness: 0.9 }));
  g.userData = { type: 'truck' };
  return g;
}
