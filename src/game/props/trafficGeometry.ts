/**
 * Geometry for the life on the county road (game/RoadTraffic.ts): every kind is ONE merged, vertex-colored geometry (position, normal,
 * color only) so the whole road is a single batched draw. Body panels are baked white where the paint varies per vehicle (the instance
 * color tints them), fixed colors elsewhere. SCALE v2: a car is 0.75 x 0.31, a bus 2.0 long, a person 0.28. Local frame: front toward
 * +z, wheels on y = 0, centered on the middle of the vehicle.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildVehicle } from './vehicleGeometry';
import { buildTruck } from './truckGeometry';
import type { MemberKind } from '../../sim/roadTraffic';

type G = THREE.BufferGeometry;
interface Piece { g: G; c: number }
const box = (w: number, h: number, d: number, x: number, y: number, z: number): G => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);
const wheel = (r: number, w: number, x: number, z: number): G => new THREE.CylinderGeometry(r, r, w, 12).rotateZ(Math.PI / 2).translate(x, r, z);
const WHITE = 0xffffff, BLACK = 0x26272a, GLASS = 0x28343b, CHROME = 0x9a9ea2, LAMP = 0xf2ecc8;

/** Merge pieces into one vertex-colored, non-indexed geometry. */
function bake(pieces: Piece[]): G {
  const parts = pieces.map(({ g, c }) => {
    const ng = g.index ? g.toNonIndexed() : g.clone();
    for (const k of Object.keys(ng.attributes)) if (k !== 'position' && k !== 'normal') ng.deleteAttribute(k);
    const col = new THREE.Color(c), n = ng.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
    ng.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return ng;
  });
  return mergeGeometries(parts, false)!;
}

/** Flatten a vehicle group (game/props/vehicleGeometry, truckGeometry) to colored pieces, material color per mesh. */
function fromGroup(grp: THREE.Group): Piece[] {
  const out: Piece[] = [];
  grp.updateMatrixWorld(true);
  grp.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mat = m.material as THREE.MeshStandardMaterial;
    const glass = mat.transparent || (mat.name ?? '').includes('glass');
    out.push({ g: m.geometry.clone().applyMatrix4(m.matrixWorld), c: glass ? GLASS : (mat.color?.getHex() ?? WHITE) });
  });
  return out;
}

function sedan(): Piece[] {
  const W = 0.31, L = 0.75;
  const p: Piece[] = [
    { g: box(W, 0.1, L, 0, 0.055, 0), c: WHITE },
    { g: box(W - 0.03, 0.085, 0.4, 0, 0.155, -0.04), c: WHITE },
    { g: box(W - 0.01, 0.06, 0.38, 0, 0.165, -0.04), c: GLASS },
    { g: box(W + 0.01, 0.03, 0.02, 0, 0.06, L / 2), c: CHROME }, { g: box(W + 0.01, 0.03, 0.02, 0, 0.06, -L / 2), c: CHROME },
    { g: box(0.05, 0.022, 0.01, 0.1, 0.13, L / 2 + 0.003), c: LAMP }, { g: box(0.05, 0.022, 0.01, -0.1, 0.13, L / 2 + 0.003), c: LAMP },
  ];
  for (const z of [0.26, -0.25]) for (const s of [-1, 1]) p.push({ g: wheel(0.058, 0.04, s * (W / 2 - 0.015), z), c: BLACK });
  return p;
}

function van(): Piece[] {
  const W = 0.33, L = 0.85;
  const p: Piece[] = [
    { g: box(W, 0.2, L, 0, 0.07, 0), c: WHITE },
    { g: box(W - 0.02, 0.1, 0.22, 0, 0.27, 0.2), c: WHITE },
    { g: box(W - 0.01, 0.07, 0.2, 0, 0.275, 0.21), c: GLASS },
    { g: box(W + 0.01, 0.03, 0.02, 0, 0.06, L / 2), c: CHROME },
    { g: box(0.05, 0.022, 0.01, 0.11, 0.15, L / 2 + 0.003), c: LAMP }, { g: box(0.05, 0.022, 0.01, -0.11, 0.15, L / 2 + 0.003), c: LAMP },
  ];
  for (const z of [0.28, -0.27]) for (const s of [-1, 1]) p.push({ g: wheel(0.062, 0.045, s * (W / 2 - 0.015), z), c: BLACK });
  return p;
}

function bus(): Piece[] {
  const W = 0.43, L = 2;
  const Y = 0xe6b21c;
  const p: Piece[] = [
    { g: box(W, 0.4, L - 0.2, 0, 0.1, -0.1), c: Y }, { g: box(W - 0.02, 0.18, 0.22, 0, 0.1, L / 2 - 0.1), c: Y },
    { g: box(W + 0.004, 0.025, L - 0.2, 0, 0.27, -0.1), c: BLACK },
    { g: box(W + 0.01, 0.035, 0.02, 0, 0.09, L / 2), c: BLACK }, { g: box(W + 0.01, 0.035, 0.02, 0, 0.09, -L / 2), c: BLACK },
    { g: box(W - 0.04, 0.09, 0.005, 0, 0.38, L / 2 - 0.2), c: GLASS },
    { g: box(0.05, 0.03, 0.01, 0.15, 0.17, L / 2 + 0.003), c: LAMP }, { g: box(0.05, 0.03, 0.01, -0.15, 0.17, L / 2 + 0.003), c: LAMP },
  ];
  for (let i = 0; i < 7; i++) for (const s of [-1, 1]) p.push({ g: box(0.006, 0.075, 0.17, s * (W / 2 + 0.002), 0.36, -0.75 + i * 0.22 + 0.5), c: GLASS });
  for (const z of [0.68, -0.62]) for (const s of [-1, 1]) p.push({ g: wheel(0.075, 0.07, s * (W / 2 - 0.03), z), c: BLACK });
  return p;
}

function semi(): Piece[] {
  const W = 0.4;
  const p: Piece[] = [
    { g: box(W - 0.02, 0.3, 0.45, 0, 0.12, 1.2), c: WHITE }, { g: box(W - 0.06, 0.12, 0.26, 0, 0.42, 1.14), c: WHITE },
    { g: box(W - 0.04, 0.08, 0.005, 0, 0.44, 1.27), c: GLASS },
    { g: box(0.03, 0.4, 0.03, 0.13, 0.12, 1.0), c: CHROME },
    { g: box(0.3, 0.06, 2.5, 0, 0.1, 0), c: BLACK },
    { g: box(W, 0.52, 1.9, 0, 0.16, -0.35), c: 0xd8d6cc },
    { g: box(W + 0.01, 0.025, 1.9, 0, 0.38, -0.35), c: 0x4d6b8a },
    { g: box(0.05, 0.03, 0.01, 0.13, 0.2, 1.435), c: LAMP }, { g: box(0.05, 0.03, 0.01, -0.13, 0.2, 1.435), c: LAMP },
  ];
  for (const z of [1.15, 0.0, -0.18, -1.0, -1.18]) for (const s of [-1, 1]) p.push({ g: wheel(0.075, 0.07, s * (W / 2 - 0.03), z), c: BLACK });
  return p;
}

function military(): Piece[] {
  const W = 0.36, OL = 0x56603f;
  const p: Piece[] = [
    { g: box(0.28, 0.06, 1.3, 0, 0.1, 0), c: BLACK }, { g: box(W - 0.02, 0.22, 0.3, 0, 0.14, 0.5), c: OL }, { g: box(W - 0.04, 0.1, 0.18, 0, 0.36, 0.46), c: OL },
    { g: box(W - 0.06, 0.07, 0.005, 0, 0.375, 0.552), c: GLASS },
    { g: box(W - 0.04, 0.34, 0.8, 0, 0.17, -0.22), c: 0x7a7760 }, { g: box(W - 0.02, 0.04, 0.8, 0, 0.5, -0.22), c: 0x6a6a52 },
    { g: box(0.05, 0.03, 0.01, 0.12, 0.2, 0.655), c: LAMP }, { g: box(0.05, 0.03, 0.01, -0.12, 0.2, 0.655), c: LAMP },
  ];
  for (const z of [0.45, -0.05, -0.38]) for (const s of [-1, 1]) p.push({ g: wheel(0.075, 0.07, s * (W / 2 - 0.03), z), c: BLACK });
  return p;
}

function rv(): Piece[] {
  const W = 0.36, L = 1.4;
  const p: Piece[] = [
    { g: box(W, 0.36, L - 0.4, 0, 0.1, -0.2), c: 0xece8dc }, { g: box(W - 0.04, 0.2, 0.34, 0, 0.1, L / 2 - 0.2), c: 0xece8dc }, { g: box(W - 0.06, 0.08, 0.1, 0, 0.3, L / 2 - 0.12), c: GLASS },
    { g: box(W + 0.004, 0.025, L - 0.4, 0, 0.3, -0.2), c: 0x3f6a8c },
    { g: box(0.05, 0.03, 0.01, 0.12, 0.17, L / 2 + 0.003), c: LAMP }, { g: box(0.05, 0.03, 0.01, -0.12, 0.17, L / 2 + 0.003), c: LAMP },
  ];
  for (const z of [0.45, -0.4]) for (const s of [-1, 1]) p.push({ g: wheel(0.075, 0.06, s * (W / 2 - 0.03), z), c: BLACK });
  return p;
}

/** A bar from one point to another in the machine's middle plane (or off it by x): frame tubes, forks, spokes. */
const bar = (y0: number, z0: number, y1: number, z1: number, w: number, x = 0): G => new THREE.BoxGeometry(w, w, Math.hypot(y1 - y0, z1 - z0)).rotateX(-Math.atan2(y1 - y0, z1 - z0)).translate(x, (y0 + y1) / 2, (z0 + z1) / 2);
/** A spoked wheel: the tire a ring one can see through. */
const spoked = (r: number, tire: number, z: number): Piece[] => [
  { g: new THREE.TorusGeometry(r - tire, tire, 5, 14).rotateY(Math.PI / 2).translate(0, r, z), c: BLACK },
  { g: bar(0.012, z, 2 * r - 0.012, z, 0.004), c: CHROME }, { g: bar(r, z - r + 0.012, r, z + r - 0.012, 0.004), c: CHROME },
];

/** A standard motorcycle, 7 ft long. The rider is a figure: his seat is 0.15 up at z -0.035, his hands at 0.175 and z 0.07, his feet on the pegs. */
function motorcycle(): Piece[] {
  return [
    ...spoked(0.055, 0.011, 0.13), ...spoked(0.055, 0.013, -0.12),
    { g: box(0.045, 0.05, 0.075, 0, 0.045, 0.005), c: 0x4a4c50 }, { g: box(0.06, 0.02, 0.03, 0, 0.07, 0.012), c: CHROME },          // the engine
    { g: bar(0.06, -0.12, 0.13, -0.02, 0.012), c: BLACK }, { g: bar(0.05, 0.04, 0.155, 0.075, 0.012), c: BLACK },                    // the frame
    { g: box(0.042, 0.035, 0.085, 0, 0.12, 0.028), c: WHITE }, { g: box(0.036, 0.02, 0.12, 0, 0.122, -0.07), c: BLACK },              // the tank and the seat
    { g: box(0.026, 0.01, 0.075, 0, 0.115, 0.13), c: WHITE }, { g: box(0.03, 0.012, 0.075, 0, 0.118, -0.135), c: WHITE },             // the fenders
    { g: bar(0.055, 0.13, 0.175, 0.078, 0.008, 0.018), c: CHROME }, { g: bar(0.055, 0.13, 0.175, 0.078, 0.008, -0.018), c: CHROME },  // the fork
    { g: box(0.13, 0.009, 0.009, 0, 0.172, 0.072), c: CHROME }, { g: box(0.032, 0.03, 0.022, 0, 0.137, 0.105), c: LAMP },
    { g: bar(0.04, 0.0, 0.05, -0.15, 0.013, 0.032), c: CHROME },                                                                    // the exhaust
  ];
}

/** A bicycle: a diamond frame, 26 inch wheels, a rack behind the saddle. */
function bicycle(): Piece[] {
  return [
    ...spoked(0.055, 0.006, 0.09), ...spoked(0.055, 0.006, -0.095),
    { g: bar(0.05, -0.02, 0.125, -0.045, 0.008), c: WHITE }, { g: bar(0.12, -0.04, 0.135, 0.055, 0.008), c: WHITE }, { g: bar(0.05, -0.02, 0.125, 0.057, 0.008), c: WHITE },
    { g: bar(0.055, -0.095, 0.05, -0.02, 0.006), c: WHITE }, { g: bar(0.055, -0.095, 0.12, -0.042, 0.006), c: WHITE },
    { g: bar(0.055, 0.09, 0.17, 0.052, 0.007), c: CHROME }, { g: box(0.1, 0.008, 0.008, 0, 0.17, 0.055), c: CHROME },
    { g: box(0.03, 0.012, 0.05, 0, 0.13, -0.045), c: BLACK }, { g: box(0.03, 0.005, 0.075, 0, 0.118, -0.105), c: CHROME },
  ];
}

/** The raiders' truck: an old pickup with a bull bar, plates on the bed sides, roof lamps and a whip antenna with a rag on it. */
function raider(): Piece[] {
  const base = fromGroup(buildVehicle('old_pickup', WHITE));
  const RUST = 0x6a3d2a, STEEL = 0x4a4c4e;
  return [
    ...base,
    { g: box(0.34, 0.12, 0.03, 0, 0.04, 0.48), c: STEEL }, { g: box(0.03, 0.14, 0.03, 0.12, 0.04, 0.5), c: STEEL }, { g: box(0.03, 0.14, 0.03, -0.12, 0.04, 0.5), c: STEEL },
    { g: box(0.015, 0.08, 0.3, 0.17, 0.12, -0.25), c: RUST }, { g: box(0.015, 0.08, 0.3, -0.17, 0.12, -0.25), c: RUST },
    { g: box(0.2, 0.025, 0.04, 0, 0.36, 0.06), c: STEEL }, { g: box(0.03, 0.025, 0.02, 0.06, 0.385, 0.06), c: LAMP }, { g: box(0.03, 0.025, 0.02, -0.06, 0.385, 0.06), c: LAMP },
    { g: box(0.006, 0.34, 0.006, 0.15, 0.2, -0.43), c: BLACK }, { g: box(0.002, 0.05, 0.08, 0.15, 0.5, -0.47), c: 0x9a2a22 },
  ];
}

/** A handcart: a box bed with a tarp over the load, two wheels, a pull handle. */
function cart(): Piece[] {
  return [
    { g: box(0.2, 0.04, 0.3, 0, 0.07, 0), c: 0x6a5238 }, { g: box(0.2, 0.05, 0.012, 0, 0.11, 0.15), c: 0x5a452f }, { g: box(0.2, 0.05, 0.012, 0, 0.11, -0.15), c: 0x5a452f },
    { g: box(0.012, 0.05, 0.3, 0.1, 0.11, 0), c: 0x5a452f }, { g: box(0.012, 0.05, 0.3, -0.1, 0.11, 0), c: 0x5a452f },
    { g: box(0.17, 0.07, 0.24, 0, 0.11, 0), c: 0x7b8068 },
    { g: wheel(0.06, 0.02, 0.115, 0), c: BLACK }, { g: wheel(0.06, 0.02, -0.115, 0), c: BLACK },
    { g: box(0.16, 0.012, 0.012, 0, 0.085, 0.3), c: 0x5a452f }, { g: box(0.012, 0.012, 0.16, 0.08, 0.085, 0.22), c: 0x5a452f }, { g: box(0.012, 0.012, 0.16, -0.08, 0.085, 0.22), c: 0x5a452f },
  ];
}

const BUILD: Record<VehicleKind, () => Piece[]> = {
  sedan, van, bus, semi, military, rv, motorcycle, bicycle, raider, cart,
  pickup: () => fromGroup(buildVehicle('pickup', WHITE)),
  suv: () => fromGroup(buildVehicle('suv', WHITE)),
  tractor: () => fromGroup(buildVehicle('tractor', WHITE)),
  flatbed: () => fromGroup(buildTruck(WHITE)),
};

/** Kinds whose instance color tints the whole thing (paint / clothes); the rest are drawn as baked. */
export const TINTED: ReadonlySet<MemberKind> = new Set<MemberKind>(['sedan', 'pickup', 'suv', 'van', 'tractor', 'motorcycle', 'bicycle', 'flatbed', 'raider', 'rv']);

export const PAINT = [0xc84a3a, 0x5b8fc4, 0xdedbd0, 0x9a9ea4, 0x86a85c, 0x2f3a4a, 0xd8c070, 0x6b3a3a, 0xb8b0a0];
export const RAIDER_PAINT = [0x6a4a3a, 0x4a4a46, 0x5e3a2a, 0x3e4038];

/** What is drawn as a thing on the road. The people (walkers, riders) are figures of the household's layer (people/roadFolk.ts). */
export type VehicleKind = Exclude<MemberKind, 'walker'>;
/** Baked geometry for each kind. */
export function buildTrafficGeometries(): Record<VehicleKind, G> {
  const out = {} as Record<VehicleKind, G>;
  for (const k of Object.keys(BUILD) as VehicleKind[]) out[k] = bake(BUILD[k]());
  return out;
}
