/**
 * The fleet's vehicles (sim/vehicles.ts), procedural, at real scale
 * (SCALE v2: 1 unit ≈ 6 m): a car is 0.75 long and 0.31 wide, a bus 2.0 long.
 * Local frame: front toward +z, wheels on y = 0, centered on the middle of the
 * wheelbase. One mesh per material (body paint, black trim and tires, glass,
 * chrome, and a few accents), so a fleet is a handful of draw calls.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { kitMaterial } from '../buildkit/materials';
import type { VehicleKind } from '../../sim/vehicles';

/** Length, width, height (world units) of each kind: the scale test reads these. */
export const VEHICLE_SIZE: Record<VehicleKind, { l: number; w: number; h: number }> = {
  pickup: { l: 0.92, w: 0.34, h: 0.33 },
  suv: { l: 0.8, w: 0.335, h: 0.335 },
  old_pickup: { l: 0.89, w: 0.355, h: 0.33 },
  motorhome: { l: 1.56, w: 0.44, h: 0.62 },
  tractor: { l: 0.8, w: 0.305, h: 0.46 },
  atv: { l: 0.34, w: 0.18, h: 0.2 },
  trailer: { l: 0.76, w: 0.365, h: 0.14 },
};

type G = THREE.BufferGeometry;
const box = (w: number, h: number, d: number, x: number, y: number, z: number): G => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);
const wheelAt = (r: number, w: number, x: number, z: number): G => new THREE.CylinderGeometry(r, r, w, 14).rotateZ(Math.PI / 2).translate(x, r, z);
const hub = (r: number, w: number, x: number, z: number): G => new THREE.CylinderGeometry(r, r, w, 10).rotateZ(Math.PI / 2).translate(x, r, z);
interface Parts { body: G[]; trim: G[]; glass: G[]; chrome: G[]; accent: G[]; light: G[] }
const parts = (): Parts => ({ body: [], trim: [], glass: [], chrome: [], accent: [], light: [] });

const PAINT: Record<VehicleKind, number[]> = {
  pickup: [0xc84a3a, 0x5b8fc4, 0xb8b3a1, 0x9a9ea4, 0x86a85c],
  suv: [0x6f9a68, 0x5278b8, 0xe6e3da, 0x9ba0a6, 0xb85a4c],
  old_pickup: [0xdcc58a, 0x8fb39a, 0xc9603e, 0xece6cf],
  motorhome: [0xece8dc, 0xe0d7b6],
  tractor: [0x4fa040, 0xd44a32, 0x4a86c8],
  atv: [0x5a8a4a, 0xc84a3a, 0x8a8a94],
  trailer: [0x7a7e84],
};

function pickup(p: Parts, old: boolean): void {
  const W = old ? 0.31 : 0.33, wr = old ? 0.068 : 0.072, L = old ? 0.82 : 0.88;
  p.trim.push(box(W - 0.06, 0.05, L - 0.1, 0, wr * 0.9, 0));                           // frame
  const cabZ = L * 0.12;
  // cab
  p.body.push(box(W, old ? 0.15 : 0.13, 0.3, 0, 0.12, cabZ));                             // lower cab
  p.body.push(box(W - 0.02, 0.095, old ? 0.22 : 0.19, 0, 0.23, cabZ - 0.03));               // cab greenhouse
  p.glass.push(box(W - 0.01, 0.065, old ? 0.215 : 0.185, 0, 0.235, cabZ - 0.03));
  p.body.push(box(W - 0.005, 0.1, old ? 0.28 : 0.26, 0, 0.12, L * 0.38));                 // hood
  p.body.push(box(W, 0.07, 0.4, 0, 0.1, -L * 0.28));                                       // bed floor/sides base
  for (const s of [-1, 1]) p.body.push(box(0.022, 0.085, 0.4, s * (W / 2 - 0.011), 0.14, -L * 0.28));   // bed sides
  p.body.push(box(W - 0.02, 0.085, 0.022, 0, 0.14, -L * 0.28 - 0.2));                      // tailgate
  p.body.push(box(W - 0.02, 0.085, 0.022, 0, 0.14, -L * 0.28 + 0.2));                      // headboard
  p.chrome.push(box(W + 0.01, 0.03, 0.02, 0, 0.065, L / 2 - 0.01));                        // front bumper
  p.chrome.push(box(W + 0.01, 0.03, 0.02, 0, 0.065, -L / 2 + 0.01));
  p.chrome.push(box(0.12, 0.05, 0.01, 0, 0.12, L / 2 - 0.004));                            // grille
  for (const s of [-1, 1]) { p.light.push(box(0.04, 0.025, 0.01, s * (W / 2 - 0.04), 0.14, L / 2 - 0.003)); }
  for (const z of [L * 0.32, -L * 0.3]) for (const s of [-1, 1]) {
    p.trim.push(wheelAt(wr, 0.045, s * (W / 2 - 0.02), z)); p.chrome.push(hub(wr * 0.5, 0.05, s * (W / 2 - 0.02), z));
    if (old) p.body.push(box(0.04, 0.03, 0.17, s * (W / 2 + 0.003), wr * 1.7, z));            // round-ish fender cap
  }
  // detail: door seams and handles, wing mirrors, bed rail caps, a tow hitch and a cab-roof visor (small merged boxes: no new draw call)
  for (const s of [-1, 1]) {
    const x = s * (W / 2 + 0.002);
    p.trim.push(box(0.004, 0.115, 0.004, x, 0.125, cabZ + 0.04));                         // door seam, front
    p.trim.push(box(0.004, 0.115, 0.004, x, 0.125, cabZ - 0.1));                          // door seam, rear
    p.chrome.push(box(0.008, 0.006, 0.03, s * (W / 2 + 0.004), 0.18, cabZ - 0.07));       // door handle
    p.trim.push(box(0.03, 0.03, 0.012, s * (W / 2 + 0.018), 0.215, cabZ + 0.075));       // wing mirror head
    p.trim.push(box(0.012, 0.006, 0.006, s * (W / 2 + 0.006), 0.222, cabZ + 0.075));      // its arm
    p.trim.push(box(0.012, 0.012, 0.4, s * (W / 2 - 0.011), 0.225, -L * 0.28));           // bed rail cap
  }
  p.trim.push(box(W - 0.04, 0.008, 0.05, 0, 0.3, cabZ + 0.08));                            // roof visor
  p.trim.push(box(0.03, 0.02, 0.04, 0, 0.05, -L / 2 - 0.03));                              // tow hitch
  p.chrome.push(box(0.03, 0.012, 0.006, 0, 0.19, -L * 0.28 - 0.213));                      // tailgate handle
  if (old) p.accent.push(box(W + 0.002, 0.03, 0.3, 0, 0.11, cabZ));                         // two-tone stripe
}

function suv(p: Parts): void {
  const W = 0.32, wr = 0.075, L = 0.78;
  p.trim.push(box(W - 0.06, 0.05, L - 0.1, 0, wr * 0.9, 0));
  p.body.push(box(W, 0.13, L, 0, 0.1, 0));                                                // lower body
  p.body.push(box(W - 0.02, 0.095, L * 0.62, 0, 0.23, -L * 0.07));                         // cabin, tall wagon roof
  p.glass.push(box(W - 0.005, 0.065, L * 0.6, 0, 0.235, -L * 0.07));
  p.body.push(box(W - 0.005, 0.03, L * 0.26, 0, 0.225, L * 0.36 - 0.0));                    // hood slope
  p.accent.push(box(W - 0.06, 0.012, L * 0.5, 0, 0.329, -L * 0.07));                        // roof rack
  p.accent.push(box(0.02, 0.025, L * 0.5, -0.09, 0.322, -L * 0.07)); p.accent.push(box(0.02, 0.025, L * 0.5, 0.09, 0.322, -L * 0.07));
  p.chrome.push(box(W + 0.01, 0.03, 0.02, 0, 0.065, L / 2)); p.chrome.push(box(W + 0.01, 0.03, 0.02, 0, 0.065, -L / 2));
  p.trim.push(box(0.04, 0.12, 0.012, 0, 0.14, -L / 2 - 0.004));                            // spare wheel on the back door
  for (const s of [-1, 1]) { p.light.push(box(0.045, 0.025, 0.01, s * (W / 2 - 0.04), 0.14, L / 2 + 0.002)); }
  for (const z of [L * 0.3, -L * 0.28]) for (const s of [-1, 1]) {
    p.trim.push(wheelAt(wr, 0.05, s * (W / 2 - 0.02), z)); p.chrome.push(hub(wr * 0.5, 0.055, s * (W / 2 - 0.02), z));
  }
}

function motorhome(p: Parts): void {
  const W = 0.42, wr = 0.1, L = 1.5;
  p.trim.push(box(W - 0.1, 0.08, L - 0.15, 0, wr * 0.9, 0));                              // ladder frame, high
  // cab (truck cab, nose forward)
  p.body.push(box(W - 0.02, 0.2, 0.36, 0, 0.2, L / 2 - 0.2));
  p.body.push(box(W - 0.06, 0.12, 0.25, 0, 0.4, L / 2 - 0.23));
  p.glass.push(box(W - 0.05, 0.085, 0.262, 0, 0.405, L / 2 - 0.225));                      // windshield and cab windows (proud of the cab on every side)
  p.body.push(box(W - 0.02, 0.14, 0.14, 0, 0.2, L / 2 - 0.02));                            // hood
  // box camper: a pale upper body over a dark-blue lower band that closes the gap down to the frame (two-tone, not a pale box on a chassis)
  p.body.push(box(W, 0.4, L - 0.44, 0, 0.2, -0.22));
  p.accent.push(box(W + 0.012, 0.11, L - 0.44, 0, 0.12, -0.22));                           // lower body band, camper
  p.accent.push(box(W - 0.016, 0.1, 0.36, 0, 0.12, L / 2 - 0.2));                          // lower body band, cab
  p.accent.push(box(W + 0.012, 0.025, L - 0.44, 0, 0.34, -0.22));                          // stripe
  p.body.push(box(W, 0.08, 0.37, 0, 0.52, L / 2 - 0.255));                                  // cab-over bunk
  for (const s of [-1, 1]) {
    p.glass.push(box(0.006, 0.09, 0.28, s * (W / 2 + 0.002), 0.43, -0.12));
    p.glass.push(box(0.006, 0.09, 0.2, s * (W / 2 + 0.002), 0.43, -0.5));
    p.accent.push(box(0.006, 0.2, 0.1, s * (W / 2 + 0.003), 0.28, -0.7));                  // locker door
    p.trim.push(box(0.004, 0.06, 0.2, s * (W / 2 + 0.001), 0.2, L * 0.32 - 0.02));                  // wheel arch lip over the front tire
    p.trim.push(box(0.004, 0.06, 0.44, s * (W / 2 + 0.001), 0.2, -0.34));                          // and over the rear tandem
  }
  p.accent.push(box(0.2, 0.025, 0.32, 0, 0.6, -0.2));                                      // roof vent / solar
  p.accent.push(box(0.3, 0.02, 0.5, 0, 0.605, -0.45));
  // the patio awning rolled out on the door side: canvas sloping out and down from the wall (y 0.53) to its rail (0.49), on two stout poles that reach the rail
  // (the poles were 0.014 thick and ended 0.03 short of the canvas, so the awning seemed to hang with a notch above each one)
  p.accent.push(new THREE.BoxGeometry(0.1, 0.01, 0.5).rotateZ(-0.4).translate(W / 2 + 0.045, 0.51, -0.2));
  p.trim.push(box(0.016, 0.016, 0.52, W / 2 + 0.088, 0.472, -0.2));                          // front rail
  for (const z of [-0.42, 0.02]) p.trim.push(box(0.02, 0.476, 0.02, W / 2 + 0.088, 0, z));
  for (const sx of [-1, 1]) p.trim.push(box(0.012, 0.36, 0.012, W / 2 - 0.03 + sx * 0.035, 0.22, -L / 2 - 0.006));   // rear ladder rails
  for (let i = 0; i < 6; i++) p.trim.push(box(0.082, 0.008, 0.008, W / 2 - 0.03, 0.26 + i * 0.06, -L / 2 - 0.006));  // and rungs
  p.trim.push(box(0.02, 0.4, 0.02, -0.12, 0.2, L / 2 + 0.0));                              // snorkel pipe
  p.chrome.push(box(W, 0.04, 0.025, 0, 0.1, L / 2)); p.chrome.push(box(W, 0.04, 0.025, 0, 0.1, -L / 2));
  p.light.push(box(0.05, 0.03, 0.01, W / 2 - 0.05, 0.22, L / 2 + 0.012)); p.light.push(box(0.05, 0.03, 0.01, -W / 2 + 0.05, 0.22, L / 2 + 0.012));
  for (const z of [L * 0.32, -L * 0.28, -L * 0.4]) for (const s of [-1, 1]) {
    p.trim.push(wheelAt(wr, 0.075, s * (W / 2 - 0.03), z)); p.chrome.push(hub(wr * 0.5, 0.08, s * (W / 2 - 0.03), z));
  }
}

function tractor(p: Parts): void {
  const W = 0.3, L = 0.56;
  p.trim.push(box(0.14, 0.05, L - 0.08, 0, 0.09, 0));
  p.body.push(box(0.15, 0.13, 0.3, 0, 0.12, 0.12));                                         // hood
  p.body.push(box(0.2, 0.2, 0.2, 0, 0.1, -0.1));                                            // transmission / body
  p.trim.push(box(0.1, 0.02, 0.12, 0, 0.3, -0.12));                                         // seat
  for (const s of [-1, 1]) p.accent.push(box(0.014, 0.17, 0.014, s * 0.085, 0.3, -0.06));  // ROPS arch posts
  p.accent.push(box(0.185, 0.014, 0.014, 0, 0.47 - 0.14, -0.06));
  p.chrome.push(box(0.02, 0.1, 0.02, 0.05, 0.27, 0.2));                                     // exhaust
  const rr = 0.12, fr = 0.07;
  for (const s of [-1, 1]) {
    p.trim.push(wheelAt(rr, 0.09, s * (W / 2 - 0.045), -0.13)); p.accent.push(hub(rr * 0.5, 0.095, s * (W / 2 - 0.045), -0.13));
    p.trim.push(wheelAt(fr, 0.05, s * 0.1, 0.2)); p.accent.push(hub(fr * 0.5, 0.055, s * 0.1, 0.2));
  }
  // front loader: two arms and a bucket
  for (const s of [-1, 1]) p.accent.push(box(0.014, 0.014, 0.28, s * 0.115, 0.2, 0.33));
  p.accent.push(box(0.26, 0.05, 0.04, 0, 0.1, 0.5));
  p.accent.push(box(0.26, 0.012, 0.07, 0, 0.1, 0.52));
}

function atv(p: Parts): void {
  const W = 0.17, L = 0.3, r = 0.04;
  p.body.push(box(W - 0.06, 0.05, L - 0.06, 0, 0.07, 0));
  p.body.push(box(W - 0.06, 0.04, 0.1, 0, 0.1, 0.08));                                      // tank cover
  p.trim.push(box(W - 0.08, 0.025, 0.11, 0, 0.14, -0.04));                                  // seat
  p.trim.push(box(W - 0.02, 0.012, 0.012, 0, 0.19, 0.08));                                  // handlebars
  p.trim.push(box(0.012, 0.06, 0.012, 0, 0.14, 0.08));
  p.trim.push(box(W - 0.05, 0.012, 0.09, 0, 0.115, 0.12));                                  // front rack
  p.trim.push(box(W - 0.05, 0.012, 0.09, 0, 0.115, -0.13));                                 // rear rack
  for (const z of [0.1, -0.1]) for (const s of [-1, 1]) p.trim.push(wheelAt(r, 0.05, s * (W / 2 - 0.02), z));
}

function trailer(p: Parts): void {
  const W = 0.3, L = 0.52, r = 0.055;
  p.body.push(box(W, 0.012, L, 0, 0.1, -0.02));                                              // deck
  for (const s of [-1, 1]) p.trim.push(box(0.012, 0.04, L, s * (W / 2 - 0.006), 0.1, -0.02));  // side rails
  p.trim.push(box(W, 0.04, 0.012, 0, 0.1, -0.02 - L / 2)); p.trim.push(box(W, 0.04, 0.012, 0, 0.1, -0.02 + L / 2));
  p.trim.push(box(0.03, 0.03, 0.15, 0, 0.09, 0.5 - 0.1));                                    // tongue (A-frame)
  p.chrome.push(box(0.03, 0.03, 0.03, 0, 0.09, 0.32));
  for (const s of [-1, 1]) { p.trim.push(wheelAt(r, 0.04, s * (W / 2 + 0.01), -0.08)); p.chrome.push(hub(r * 0.5, 0.045, s * (W / 2 + 0.01), -0.08)); }
}

const matCache = new Map<number, THREE.MeshStandardMaterial>();
/**
 * Weathering on the paint (one shader patch shared by every paint color): road grime and mud splash up the lower body, rain streaks and a sun-faded
 * roof, and a speckle of chips and rust at the sills, all from the vehicle's own model-space position (so it is stable and costs no texture).
 */
function weatherPaint(m: THREE.MeshStandardMaterial): void {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vVehP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvVehP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vVehP;
      float vhash(vec3 p) { return fract(sin(dot(floor(p), vec3(127.1, 311.7, 74.7))) * 43758.5453); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        float lo = smoothstep(0.22, 0.0, vVehP.y);                                  // mud and road film up the lower body
        float cake = lo * (0.55 + 0.45 * vhash(vVehP * 70.0));
        float streak = smoothstep(0.55, 1.0, vhash(vec3(floor(vVehP.x * 90.0), 0.0, floor(vVehP.z * 40.0)))) * smoothstep(0.1, 0.3, vVehP.y) * 0.18;   // rain streaks down the sides
        float fade = smoothstep(0.24, 0.34, vVehP.y) * 0.12;                         // a sun-bleached roof and hood
        float chip = step(0.985, vhash(vVehP * 160.0)) * smoothstep(0.14, 0.04, vVehP.y);   // chips and rust at the sills
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.15, 0.1), cake * 0.75);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.8 + 0.05, streak);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85), fade * 0.35);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.35, 0.16, 0.07), chip * 0.8);
      }`);
  };
  m.customProgramCacheKey = () => 'vehicle-paint-wear-v1';
}
const paint = (c: number) => { let m = matCache.get(c); if (!m) { m = new THREE.MeshStandardMaterial({ color: new THREE.Color(c).multiplyScalar((1 - 0.5 * _vehNight.n) * (1 - 0.42 * _vehNight.a)), roughness: 0.5, metalness: 0.06, emissive: new THREE.Color(c).multiplyScalar(0.14 * (1 - 0.45 * new THREE.Color(c).getHSL({ h: 0, s: 0, l: 0 }).l)), emissiveIntensity: _vehNight.k * (1 - 0.7 * _vehNight.a) }); weatherPaint(m); matCache.set(c, m); } return m; };
const _vehNight = { k: 1, n: 0, a: 0 };
/**
 * The paint's self-glow (a daytime lift so shaded flanks keep their color) fades with the dark: left constant, a pale truck read bright gray-white all night.
 * `night` 0 (day) to 1 (full dark). The pale paints also go a touch bluer and darker under moonlight (the same factor tints the material color).
 */
export function setVehicleNight(night: number, ash = 0): void {
  const n = Math.max(0, Math.min(1, night)), k = 1 - 0.92 * n, a = Math.max(0, Math.min(1, ash));
  if (Math.abs(k - _vehNight.k) < 0.01 && Math.abs(a - _vehNight.a) < 0.02) return;
  _vehNight.k = k; _vehNight.n = n; _vehNight.a = a;
  // a pale paint under the moon's cool light still read as the brightest thing in the yard: the albedo itself eases down to about half by full dark
  // (ash: smoke and fallout over the place dull the paint and cut its daytime self-glow, so a pale truck is not the one bright thing in a burned yard)
  for (const [hex, m] of matCache) { m.emissiveIntensity = k * (1 - 0.7 * a); m.color.setHex(hex).multiplyScalar((1 - 0.5 * n) * (1 - 0.42 * a)); }
  if (_solid) _solid.color.setScalar((1 - 0.5 * n) * (1 - 0.42 * a));
  _lift.value = k * (1 - 0.7 * a);
  for (const m of [_trim, _chrome]) if (m) m.color.setHex(m === _trim ? 0x34363a : 0xb8bcc0).multiplyScalar(1 - 0.35 * n);
}
let _trim: THREE.MeshStandardMaterial | null = null, _chrome: THREE.MeshStandardMaterial | null = null, _light: THREE.MeshStandardMaterial | null = null;
const trimMat = () => (_trim ??= new THREE.MeshStandardMaterial({ color: 0x34363a, roughness: 0.85 }));
const chromeMat = () => (_chrome ??= new THREE.MeshStandardMaterial({ color: 0xb8bcc0, roughness: 0.28, metalness: 0.9 }));
const lightMat = () => (_light ??= new THREE.MeshStandardMaterial({ color: 0xf2ecc8, emissive: 0x222010, roughness: 0.3 }));

/** The paint color for a vehicle (stable per id). */
export function paintFor(kind: VehicleKind, id: string): number {
  const list = PAINT[kind];
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return list[h % list.length];
}

/**
 * One solid material for a whole batched vehicle (paint, trim, tires, chrome, lamps in vertex colors): the painted parts get the same weathering and
 * daytime lift as `paint()`, the rest stays plain. `setVehicleNight` dims it with the paints.
 */
const _lift = { value: 1 };
let _solid: THREE.MeshStandardMaterial | null = null;
const solidMat = (): THREE.MeshStandardMaterial => {
  if (_solid) return _solid;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLift = _lift;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aPaint;\nvarying float vPaint;\nvarying vec3 vVehP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaint = aPaint; vVehP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uLift;
      varying float vPaint;
      varying vec3 vVehP;
      float vhash(vec3 p) { return fract(sin(dot(floor(p), vec3(127.1, 311.7, 74.7))) * 43758.5453); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        if (vPaint > 0.5 && vPaint < 1.5) {                                          // (weathering is for the painted parts only: tires, hubs and trim stay clean)
          float lo = smoothstep(0.22, 0.0, vVehP.y);                                // mud and road film up the lower body
          float cake = lo * (0.55 + 0.45 * vhash(vVehP * 70.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.15, 0.1), cake * 0.75);
          float streak = smoothstep(0.55, 1.0, vhash(vec3(floor(vVehP.x * 90.0), 0.0, floor(vVehP.z * 40.0)))) * smoothstep(0.1, 0.3, vVehP.y) * 0.18;
          float fade = smoothstep(0.24, 0.34, vVehP.y) * 0.12;
          float chip = step(0.985, vhash(vVehP * 160.0)) * smoothstep(0.14, 0.04, vVehP.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.8 + 0.05, streak);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85), fade * 0.35);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.35, 0.16, 0.07), chip * 0.8);
        }
      }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      if (vPaint > 0.5 && vPaint < 1.5) totalEmissiveRadiance += diffuseColor.rgb * 0.14 * (1.0 - 0.45 * dot(diffuseColor.rgb, vec3(0.333))) * uLift;
      if (vPaint > 1.5) totalEmissiveRadiance += vec3(0.13, 0.125, 0.06);`);
  };
  m.customProgramCacheKey = () => 'vehicle-solid-v2';
  m.color.setScalar((1 - 0.5 * _vehNight.n) * (1 - 0.42 * _vehNight.a)); _lift.value = _vehNight.k * (1 - 0.7 * _vehNight.a);
  return (_solid = m);
};

/**
 * A vehicle of this kind, front toward +z, wheels on y = 0. `fried`: dull and dead.
 * `batched` (the fleet's parked and driving vehicles): one solid mesh (vertex colors) plus the glass, two draw calls instead of five or six; the
 * default keeps one mesh and one material per part, which other code reads the colors of (traffic geometry, battle props).
 */
export function buildVehicle(kind: VehicleKind, color = PAINT[kind][0], batched = false): THREE.Group {
  const p = parts();
  switch (kind) {
    case 'pickup': pickup(p, false); break;
    case 'old_pickup': pickup(p, true); break;
    case 'suv': suv(p); break;
    case 'motorhome': motorhome(p); break;
    case 'tractor': tractor(p); break;
    case 'atv': atv(p); break;
    case 'trailer': trailer(p); break;
  }
  const g = new THREE.Group();
  const add = (list: G[], mat: THREE.Material) => {
    if (!list.length) return;
    const geo = mergeGeometries(list.map(x => x.toNonIndexed()));
    if (!geo) return;
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true; m.receiveShadow = true;
    g.add(m);
  };
  const accentColor = kind === 'tractor' || kind === 'atv' ? 0xd8d4c8 : kind === 'motorhome' ? 0x3f6a8c : kind === 'old_pickup' ? 0xf0ead2 : 0x303236;
  if (batched) {
    const solid: G[] = [];
    const tint = (list: G[], hex: number, flag: number) => {
      const c = new THREE.Color(hex);
      for (const x of list) {
        const ng = x.toNonIndexed(), n = ng.attributes.position.count, col = new Float32Array(n * 3), fl = new Float32Array(n).fill(flag);
        for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
        ng.deleteAttribute('uv');
        ng.setAttribute('color', new THREE.BufferAttribute(col, 3)); ng.setAttribute('aPaint', new THREE.BufferAttribute(fl, 1));
        solid.push(ng);
      }
    };
    tint(p.body, color, 1); tint(p.accent, accentColor, 1); tint(p.trim, 0x34363a, 0); tint(p.chrome, 0x5a5e62, 0)   // (the chrome material is metal and reads dark; a plain vertex color has to be dark itself); tint(p.light, 0xf2ecc8, 2);
    const geo = mergeGeometries(solid);
    if (geo) { const m = new THREE.Mesh(geo, solidMat()); m.castShadow = true; m.receiveShadow = true; g.add(m); }
    add(p.glass, kitMaterial('glass'));
  } else {
    add(p.body, paint(color));
    add(p.trim, trimMat());
    add(p.glass, kitMaterial('glass'));
    add(p.chrome, chromeMat());
    add(p.accent, paint(accentColor));
    add(p.light, lightMat());
  }
  g.userData = { type: 'vehicle', kind };
  return g;
}
