/**
 * Site dressing for a building under construction (docs/buildkit/construction-stages.md): a stack of lumber that shrinks as the work goes,
 * a ladder against the wall while it is framed, roofed and sided, and up to four workers at it when people are on the job.
 * Look-only: nothing here touches the sim. `siteDressPlan` is pure (tested); `buildSiteDress` merges the plan into at most
 * `SITE_MESH_CAP` meshes (wood, workers, a work lamp that glows), so a site costs three draw calls however many boards and people it shows.
 * Local frame: the building's own (origin at the footprint center on the pad, y up); the caller turns and places the group.
 * Scale: 1 unit about 20 ft; a worker is 0.28 tall, a stud-length board 0.5.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng } from './clutter';
import { kitMaterial } from './materials';

export const SITE_MESH_CAP = 3;
/** Upper bounds a test holds the dressing to (boxes in the lumber and ladder mesh; people drawn). */
export const SITE_BOX_CAP = 60;
export const SITE_WORKERS_MAX = 4;
const WORKER_H = 0.28;
/** The ladder leans this far (radians) from the vertical, top toward the wall. */
const LADDER_LEAN = 0.2;

export interface SiteSpec {
  /** Half the footprint across (x) and along (z), world units. */
  hx: number; hz: number;
  /** Height of the building's eave (the ladder reaches it). */
  eave: number;
  stage: number; f: number; supplied: boolean;
  /** Share of the whole job's person-hours still to do (0 to 1): the lumber stack shrinks with it. */
  left: number;
  /** People at work on it now. */
  hands: number;
  seed: number;
}

export type SiteItem =
  | { kind: 'lumber'; x: number; z: number; rot: number; courses: number; len: number }
  | { kind: 'lamp'; x: number; z: number; h: number }
  | { kind: 'ladder'; x: number; z: number; rot: number; h: number }
  | { kind: 'worker'; x: number; z: number; y: number; rot: number; pose: 'hammer' | 'carry' | 'dig'; shirt: number };

const SHIRTS = [0xc0552f, 0x3d6a8f, 0x6e8a4a, 0xd9b44a, 0x7a5d8c, 0xb9b4a6];

/** Whether the ladder stands: from the frame going up until the siding is nearly done. */
export const ladderUp = (stage: number, f: number): boolean => stage >= 2 && stage <= 4 && !(stage === 4 && f > 0.9);

/** What stands on the site at this point of the job. Pure: the same spec gives the same items. */
export function siteDressPlan(sp: SiteSpec): SiteItem[] {
  if (sp.stage >= 5) return [];
  const r = rng(sp.seed ^ 0x51ed), items: SiteItem[] = [];
  // lumber: delivered with the stage's goods; a few courses always while work remains, none in the last strokes of the finish
  const lastStrokes = sp.stage === 4 && sp.f > 0.93;
  if ((sp.supplied || sp.stage > 0) && !lastStrokes) {
    const courses = Math.max(1, Math.min(6, Math.ceil(sp.left * 6)));
    const len = 0.46 + r() * 0.12;
    const side = r() < 0.5 ? 1 : -1;
    items.push({ kind: 'lumber', x: side * (sp.hx + 0.16 + len * 0.1), z: -sp.hz * (0.2 + r() * 0.5), rot: (r() - 0.5) * 0.5, courses, len });
  }
  // a work lamp on a tripod by the lumber (the sites are worked in daylight, but it glows when the light goes)
  { const lum = items.find(i => i.kind === 'lumber'); if (lum && lum.kind === 'lumber') items.push({ kind: 'lamp', x: lum.x + (lum.x > 0 ? 0.12 : -0.12), z: lum.z + 0.18, h: 0.16 }); }
  let ladder: { x: number; z: number; h: number } | null = null;
  if (ladderUp(sp.stage, sp.f)) {
    const h = Math.max(0.2, sp.eave * 0.92);
    ladder = { x: -(sp.hx + h * Math.sin(LADDER_LEAN) + 0.01), z: sp.hz * (0.15 + r() * 0.35), h };
    items.push({ kind: 'ladder', x: ladder.x, z: ladder.z, rot: Math.PI / 2, h });
  }
  const n = Math.max(0, Math.min(SITE_WORKERS_MAX, Math.floor(sp.hands)));
  for (let i = 0; i < n; i++) {
    const shirt = Math.floor(r() * SHIRTS.length);
    // the first hand goes up the ladder once the roof is going on; the rest stand along the working faces
    if (i === 0 && ladder && sp.stage >= 3) {
      items.push({ kind: 'worker', x: ladder.x + ladder.h * 0.72 * Math.sin(LADDER_LEAN) - 0.045, z: ladder.z, y: ladder.h * 0.72 * Math.cos(LADDER_LEAN), rot: Math.PI / 2, pose: 'hammer', shirt });
      continue;
    }
    const face = i % 3;                                    // front, back, right side
    const t = (r() - 0.5) * 1.2;
    const off = 0.14 + r() * 0.06;
    const [x, z, rot] = face === 0 ? [t * sp.hx, sp.hz + off, Math.PI] : face === 1 ? [t * sp.hx, -sp.hz - off, 0] : [sp.hx + off, t * sp.hz, -Math.PI / 2];
    items.push({ kind: 'worker', x, z, y: 0, rot, pose: sp.stage <= 1 ? 'dig' : i % 2 ? 'carry' : 'hammer', shirt });
  }
  return items;
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/** The lumber stack's boards: courses of three bundles, crossed with stickers, on two bearers. */
function lumberGeo(it: Extract<SiteItem, { kind: 'lumber' }>): THREE.BufferGeometry[] {
  const g: THREE.BufferGeometry[] = [], len = it.len, bw = 0.062, bh = 0.02;
  g.push(box(len * 0.9, 0.02, 0.016, 0, 0.01, -0.08), box(len * 0.9, 0.02, 0.016, 0, 0.01, 0.08));
  for (let c = 0; c < it.courses; c++) {
    const y = 0.02 + (bh + 0.006) * c + bh / 2;
    for (let k = -1; k <= 1; k++) g.push(box(len - (c % 2) * 0.02, bh, bw, 0, y, k * (bw + 0.014)));
  }
  return g.map(q => q.rotateY(it.rot).translate(it.x, 0, it.z));
}

/** A ladder leaned on the wall: its foot at x, its top reaching toward +x (the wall), rails and rungs. */
function ladderGeo(it: Extract<SiteItem, { kind: 'ladder' }>): THREE.BufferGeometry[] {
  const h = it.h, w = 0.075, g: THREE.BufferGeometry[] = [];
  for (const z of [-w / 2, w / 2]) g.push(box(0.02, h, 0.014, 0, h / 2, z));
  const n = Math.max(3, Math.round(h / 0.07));
  for (let i = 1; i < n; i++) g.push(box(0.014, 0.012, w, 0, (h * i) / n, 0));
  return g.map(q => q.rotateZ(-LADDER_LEAN).translate(it.x, 0, it.z));
}

/** A worker 0.28 tall: boots and trousers, a shirt, arms in the pose, a head and a hard hat; vertex-colored. */
function workerGeo(it: Extract<SiteItem, { kind: 'worker' }>): THREE.BufferGeometry {
  const parts: Array<{ g: THREE.BufferGeometry; c: number }> = [];
  const put = (g: THREE.BufferGeometry, c: number) => parts.push({ g, c });
  put(box(0.032, 0.115, 0.04, -0.02, 0.0575, 0), 0x3a4256); put(box(0.032, 0.115, 0.04, 0.02, 0.0575, 0), 0x3a4256);
  put(box(0.034, 0.014, 0.05, -0.02, 0.007, 0.004), 0x4a3a2c); put(box(0.034, 0.014, 0.05, 0.02, 0.007, 0.004), 0x4a3a2c);
  put(box(0.085, 0.1, 0.05, 0, 0.165, 0), SHIRTS[it.shirt]);
  put(box(0.048, 0.05, 0.048, 0, 0.24, 0), 0xc99a78);
  put(box(0.058, 0.02, 0.058, 0, 0.272, 0), 0xf2b92a); put(box(0.06, 0.008, 0.07, 0, 0.262, 0.006), 0xf2b92a);
  const arm = (sx: number, up: number) => {
    // the arm hangs from the shoulder; `up` raises it toward the front (radians about x)
    const a = box(0.022, 0.09, 0.024, 0, -0.045, 0).rotateX(-up).translate(sx * 0.054, 0.205, 0);
    put(a, SHIRTS[it.shirt]);
  };
  if (it.pose === 'hammer') { arm(-1, 0.1); arm(1, 2.3); put(box(0.012, 0.012, 0.07, 0.054, 0.3, 0.07), 0x6b6f75); put(box(0.008, 0.07, 0.008, 0.054, 0.27, 0.07), 0x8a6a44); }
  else if (it.pose === 'carry') { arm(-1, 1.1); arm(1, 1.1); put(box(0.025, 0.012, 0.3, 0, 0.215, 0.07), 0xd8b98a); }
  else { arm(-1, 0.7); arm(1, 0.7); put(box(0.008, 0.12, 0.008, 0.02, 0.1, 0.09), 0x8a6a44); put(box(0.04, 0.03, 0.01, 0.02, 0.035, 0.09), 0x9aa0a4); }
  const col = new THREE.Color();
  const out = parts.map(({ g, c }) => {
    const gg = g.index ? g.toNonIndexed() : g;
    col.set(c);
    const n = gg.getAttribute('position').count, arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b; }
    gg.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return gg;
  });
  const m = mergeGeometries(out, false)!;
  m.rotateY(it.rot).translate(it.x, it.y, it.z);
  return m;
}

/** A work lamp: three tripod legs and a lamp box (the box is the glowing mesh). Returns [legs, lamp]. */
function lampGeo(it: Extract<SiteItem, { kind: 'lamp' }>): [THREE.BufferGeometry[], THREE.BufferGeometry] {
  const legs: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 3; k++) { const a = k * 2.094; legs.push(box(0.008, it.h, 0.008, 0, it.h / 2, 0).rotateZ(0.22).rotateY(a).translate(it.x, 0, it.z)); }
  return [legs, box(0.05, 0.035, 0.03, it.x, it.h + 0.012, it.z)];
}

let _lampMat: THREE.MeshStandardMaterial | null = null;
const lampMaterial = (): THREE.MeshStandardMaterial => (_lampMat ??= new THREE.MeshStandardMaterial({ color: 0xfff1c8, emissive: new THREE.Color(1, 0.86, 0.5), emissiveIntensity: 1.6, roughness: 0.5, name: 'kit_site_lamp' }));

let _crewMat: THREE.MeshStandardMaterial | null = null;
const crewMaterial = (): THREE.MeshStandardMaterial => (_crewMat ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, name: 'kit_site_crew' }));

/** The plan as a group of at most SITE_MESH_CAP meshes (null when it is empty). Dispose its geometries with `disposeSiteDress`. */
export function buildSiteDress(items: readonly SiteItem[]): THREE.Group | null {
  if (!items.length) return null;
  const group = new THREE.Group();
  group.name = 'siteDress';
  const wood: THREE.BufferGeometry[] = [], crew: THREE.BufferGeometry[] = [], lamps: THREE.BufferGeometry[] = [];
  for (const it of items) {
    if (it.kind === 'lumber') wood.push(...lumberGeo(it));
    else if (it.kind === 'ladder') wood.push(...ladderGeo(it));
    else if (it.kind === 'lamp') { const [legs, bulb] = lampGeo(it); wood.push(...legs); lamps.push(bulb); }
    else crew.push(workerGeo(it));
  }
  if (wood.length) {
    // (the vertex-colored crew mesh needs a color attribute; the wood mesh takes none)
    const m = new THREE.Mesh(mergeGeometries(wood, false)!, kitMaterial('frame'));
    m.name = 'site_wood'; m.castShadow = true; m.receiveShadow = true;
    group.add(m); for (const g of wood) g.dispose();
  }
  if (lamps.length) {
    const m = new THREE.Mesh(mergeGeometries(lamps, false)!, lampMaterial());
    m.name = 'site_lamp';
    group.add(m); for (const g of lamps) g.dispose();
  }
  if (crew.length) {
    const m = new THREE.Mesh(mergeGeometries(crew, false)!, crewMaterial());
    m.name = 'site_crew'; m.castShadow = true;
    group.add(m); for (const g of crew) g.dispose();
  }
  return group;
}

export function disposeSiteDress(g: THREE.Object3D | null | undefined): void {
  g?.traverse(o => (o as THREE.Mesh).geometry?.dispose());
  g?.removeFromParent();
}

/** Worker height (u), for tests. */
export const SITE_WORKER_HEIGHT = WORKER_H;
