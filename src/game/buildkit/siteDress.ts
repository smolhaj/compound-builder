/**
 * Site dressing for a building under construction (docs/buildkit/construction-stages.md): a stack of lumber that shrinks as the work goes,
 * a ladder against the wall while it is framed, roofed and sided, and places for up to four hired hands.
 * Look-only: nothing here touches the sim. `siteDressPlan` is pure (tested); `buildSiteDress` merges the plan into at most
 * `SITE_MESH_CAP` meshes (wood, stone, a work lamp that glows), so a site costs three draw calls however many boards it shows.
 * The hands themselves are figures of the household's own layer (people/siteCrew.ts reads their places here): no mesh and no draw call of their own.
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
/** The ladder leans this far (radians) from the vertical, top toward the wall. */
const LADDER_LEAN = 0.2;

export interface SiteSpec {
  /** Half the footprint across (x) and along (z), world units. */
  hx: number; hz: number;
  /** How far the porch deck stands out from the front wall (the hands at the front work clear of it). */
  porch?: number;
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
  | { kind: 'lumber'; x: number; z: number; rot: number; courses: number; len: number; y?: number }
  | { kind: 'lamp'; x: number; z: number; h: number }
  | { kind: 'ladder'; x: number; z: number; rot: number; h: number }
  | { kind: 'worker'; x: number; z: number; y: number; rot: number; pose: 'hammer' | 'carry' | 'dig'; shirt: number; /** Walks this far (x, z in the site frame) and back, again and again. */ walk?: { dx: number; dz: number; /** Ground rise over the whole path (the walker's feet follow the slope). */ dy?: number }; /** 0 to 1: where in its work cycle it starts, so a crew does not move in step. */ phase: number }
  /** A heap of cut stone (vertex-colored). */
  | { kind: 'stones'; x: number; z: number; rot: number; len: number; courses: number; y?: number };

const SHIRTS = [0xc0552f, 0x3d6a8f, 0x6e8a4a, 0xd9b44a, 0x7a5d8c, 0xb9b4a6];

/** Whether the ladder stands: from the frame going up until the siding is nearly done. */
export const ladderUp = (stage: number, f: number): boolean => stage >= 2 && stage <= 4 && !(stage === 4 && f > 0.9);

/** What stands on the site at this point of the job. Pure: the same spec gives the same items. */
export function siteDressPlan(sp: SiteSpec): SiteItem[] {
  if (sp.stage >= 5) return [];
  const r = rng(sp.seed ^ 0x51ed), items: SiteItem[] = [];
  // lumber: delivered with the stage's goods; a few courses always while work remains, none in the last strokes of the finish
  // (it lies along the right wall, clear of it: its bundles run with the wall, so no board ends in the siding)
  const lastStrokes = sp.stage === 4 && sp.f > 0.93;
  let lum: Extract<SiteItem, { kind: 'lumber' }> | null = null;
  if ((sp.supplied || sp.stage > 0) && !lastStrokes) {
    const courses = Math.max(1, Math.min(6, Math.ceil(sp.left * 6)));
    const len = 0.46 + r() * 0.12;
    lum = { kind: 'lumber', x: sp.hx + 0.17, z: -sp.hz * (0.2 + r() * 0.4), rot: Math.PI / 2 + (r() - 0.5) * 0.16, courses, len };
    items.push(lum);
    // a work lamp on a tripod by the lumber (the sites are worked in daylight, but it glows when the light goes)
    items.push({ kind: 'lamp', x: lum.x + 0.17, z: lum.z + 0.18, h: 0.16 });
  }
  let ladder: { x: number; z: number; h: number } | null = null;
  if (ladderUp(sp.stage, sp.f)) {
    const h = Math.max(0.2, sp.eave * 0.92);
    ladder = { x: -(sp.hx + h * Math.sin(LADDER_LEAN) + 0.01), z: sp.hz * (0.15 + r() * 0.35), h };
    items.push({ kind: 'ladder', x: ladder.x, z: ladder.z, rot: Math.PI / 2, h });
  }
  const n = Math.max(0, Math.min(SITE_WORKERS_MAX, Math.floor(sp.hands)));
  // the carrier walks along the right wall from the end of the stack toward the front and back; if there is no room it stands and works
  const stackEnd = lum ? lum.z + lum.len / 2 + 0.09 : -Infinity, walkTo = sp.hz * 0.85;
  const canWalk = !!lum && walkTo - stackEnd > 0.16;
  const front: number[] = [];
  for (let i = 0; i < n; i++) {
    const shirt = Math.floor(r() * SHIRTS.length), phase = r();
    const pose = (k: number): 'hammer' | 'carry' | 'dig' => (sp.stage <= 1 ? 'dig' : k % 2 ? 'carry' : 'hammer');
    // the first hand goes up the ladder once the roof is going on
    if (i === 0 && ladder && sp.stage >= 3) {
      items.push({ kind: 'worker', x: ladder.x + ladder.h * 0.72 * Math.sin(LADDER_LEAN) - 0.045, z: ladder.z, y: ladder.h * 0.72 * Math.cos(LADDER_LEAN), rot: Math.PI / 2, pose: 'hammer', shirt, phase });
      continue;
    }
    if (i === 1 && canWalk) {
      const x = sp.hx + 0.15;
      items.push({ kind: 'worker', x, z: stackEnd, y: 0, rot: 0, pose: 'carry', shirt, phase, walk: { dx: 0, dz: walkTo - stackEnd } });
      continue;
    }
    if (i === 2 || (i === 1 && !canWalk)) {            // the back wall
      const t = (r() - 0.5) * 1.2;
      items.push({ kind: 'worker', x: t * sp.hx, z: -sp.hz - 0.14 - r() * 0.06, y: 0, rot: 0, pose: pose(i === 1 ? 0 : 2), shirt, phase });
      continue;
    }
    // the front wall (a second hand takes the other half of it)
    const t = front.length ? -Math.sign(front[0]) * (0.25 + r() * 0.35) : (r() - 0.5) * 1.2;
    front.push(t);
    items.push({ kind: 'worker', x: t * sp.hx, z: sp.hz + (sp.porch ?? 0) + 0.14 + r() * 0.06, y: 0, rot: Math.PI, pose: pose(i), shirt, phase });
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
  return g.map(q => q.rotateY(it.rot).translate(it.x, it.y ?? 0, it.z));
}

/** A ladder leaned on the wall: its foot at x, its top reaching toward +x (the wall), rails and rungs. */
function ladderGeo(it: Extract<SiteItem, { kind: 'ladder' }>): THREE.BufferGeometry[] {
  const h = it.h, w = 0.075, g: THREE.BufferGeometry[] = [];
  for (const z of [-w / 2, w / 2]) g.push(box(0.02, h, 0.014, 0, h / 2, z));
  const n = Math.max(3, Math.round(h / 0.07));
  for (let i = 1; i < n; i++) g.push(box(0.014, 0.012, w, 0, (h * i) / n, 0));
  return g.map(q => q.rotateZ(-LADDER_LEAN).translate(it.x, 0, it.z));
}

/** A geometry in one vertex color, without uvs or an index. */
function tinted(g0: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
  const g = g0.index ? g0.toNonIndexed() : g0, n = g.getAttribute('position').count, col = new THREE.Color(color), c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv');
  return g;
}

/** A heap of cut stone: courses of rough blocks in grays and browns, vertex-colored. */
function stonesGeo(it: Extract<SiteItem, { kind: 'stones' }>): THREE.BufferGeometry {
  const r = rng(Math.floor(it.x * 977 + it.z * 331) ^ 0x57a3), parts: THREE.BufferGeometry[] = [];
  const cols = [0x8a8780, 0x77736b, 0x9a9488, 0x6c6860, 0x8c7f70];
  for (let c = 0; c < it.courses; c++) {
    const across = Math.max(2, 4 - Math.floor(c / 2)), cell = it.len / across;
    for (let k = 0; k < across; k++) {
      const w = cell * (0.8 + r() * 0.18), h = 0.036 + r() * 0.014, d = 0.07 + r() * 0.03;
      parts.push(tinted(box(w, h, d, -it.len / 2 + cell * (k + 0.5) + (r() - 0.5) * 0.012, c * 0.042 + h / 2, (r() - 0.5) * 0.02), cols[Math.floor(r() * cols.length)]));
    }
  }
  return mergeGeometries(parts, false)!.rotateY(it.rot).translate(it.x, it.y ?? 0, it.z);
}

/** A work lamp: three tripod legs and a lamp box (the box is the glowing mesh). Returns [legs, lamp]. */
function lampGeo(it: Extract<SiteItem, { kind: 'lamp' }>): [THREE.BufferGeometry[], THREE.BufferGeometry] {
  const legs: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 3; k++) { const a = k * 2.094; legs.push(box(0.008, it.h, 0.008, 0, -it.h / 2, 0).rotateZ(0.22).rotateY(a).translate(it.x, it.h * Math.cos(0.22), it.z)); }
  return [legs, box(0.05, 0.035, 0.03, it.x, it.h + 0.012, it.z)];
}

let _lampMat: THREE.MeshStandardMaterial | null = null;
/** The lamp is a pale box by day and glows when the light goes (0 day, 1 night). */
export function setSiteLamps(night: number): void { lampMaterial().emissiveIntensity = 0.12 + 1.48 * Math.min(1, Math.max(0, night)); }
const lampMaterial = (): THREE.MeshStandardMaterial => (_lampMat ??= new THREE.MeshStandardMaterial({ color: 0xfff1c8, emissive: new THREE.Color(1, 0.86, 0.5), emissiveIntensity: 1.6, roughness: 0.5, name: 'kit_site_lamp' }));

let _stoneMat: THREE.MeshStandardMaterial | null = null;
const stoneMaterial = (): THREE.MeshStandardMaterial => (_stoneMat ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, name: 'kit_site_stone' }));

/** Every dressed site there is: the world asks each frame who is at work on the ones that stand in its scene (people/siteCrew.ts). */
const SITES = new Set<THREE.Group>();
export type SiteWorker = Extract<SiteItem, { kind: 'worker' }>;
/** What a dressed site says about its crew: the id of the building or run (the hired hands on it are counted by it), a seed for their looks, and their places. */
export interface SiteCrew { id: string; seed: number; workers: SiteWorker[] }
/** The dressed sites with a crew's places that stand in `scene` and are in view. A site whose building was taken down since is forgotten. */
export function sitesIn(scene: THREE.Object3D): Array<{ group: THREE.Group; crew: SiteCrew }> {
  const out: Array<{ group: THREE.Group; crew: SiteCrew }> = [];
  for (const g of SITES) {
    let o: THREE.Object3D = g, seen = g.visible;
    while (o.parent) { o = o.parent; seen = seen && o.visible; }
    if (o === scene) { g.userData.placed = true; if (seen) out.push({ group: g, crew: g.userData.crew as SiteCrew }); }
    else if (g.userData.placed && !(o as THREE.Scene).isScene) SITES.delete(g);
  }
  return out;
}

/** The plan as a group of at most SITE_MESH_CAP meshes (null when it is empty). Dispose its geometries with `disposeSiteDress`. */
export function buildSiteDress(items: readonly SiteItem[], id = '', seed = 0): THREE.Group | null {
  if (!items.length) return null;
  const group = new THREE.Group();
  group.name = 'siteDress';
  const wood: THREE.BufferGeometry[] = [], stones: THREE.BufferGeometry[] = [], lamps: THREE.BufferGeometry[] = [];
  for (const it of items) {
    if (it.kind === 'lumber') wood.push(...lumberGeo(it));
    else if (it.kind === 'ladder') wood.push(...ladderGeo(it));
    else if (it.kind === 'lamp') { const [legs, bulb] = lampGeo(it); wood.push(...legs); lamps.push(bulb); }
    else if (it.kind === 'stones') stones.push(stonesGeo(it));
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
  if (stones.length) {
    const m = new THREE.Mesh(mergeGeometries(stones, false)!, stoneMaterial());
    m.name = 'site_stones'; m.castShadow = true;
    group.add(m); for (const g of stones) g.dispose();
  }
  const workers = items.filter((it): it is SiteWorker => it.kind === 'worker');
  if (workers.length) { group.userData.crew = { id, seed, workers } satisfies SiteCrew; SITES.add(group); }
  return group;
}

export function disposeSiteDress(g: THREE.Object3D | null | undefined): void {
  if (g) SITES.delete(g as THREE.Group);
  g?.traverse(o => (o as THREE.Mesh).geometry?.dispose());
  g?.removeFromParent();
}


export interface RunSiteSpec {
  /** What the run is made of: a stone stack, a timber stack, or diggers only. */
  kind: 'stone' | 'timber' | 'dig';
  /** Share of the run's work still to do (0 to 1): the stack shrinks with it. */
  left: number;
  hands: number;
  seed: number;
  /** Ground height at a point of the site frame, relative to its origin (the stack and the crew stand on the slope). */
  heightAt?: (lx: number, lz: number) => number;
}

/**
 * The dressing of a wall or fence run being built (docs/buildkit/construction-stages.md). The site frame: origin at the working end of the built part,
 * x along the run (the way it is being laid), z across; the caller turns and places the group. A stack lies behind the end beside the line, a mason works at the
 * end facing the wall, a carrier walks the flank between the stack and the end. Pure: the same spec gives the same items (tested).
 */
export function runSitePlan(sp: RunSiteSpec): SiteItem[] {
  const r = rng(sp.seed ^ 0x7ac1), h = sp.heightAt ?? (() => 0), items: SiteItem[] = [];
  const courses = Math.max(1, Math.min(6, Math.ceil(sp.left * 6)));
  if (sp.kind !== 'dig') {
    const len = 0.46 + r() * 0.1, x = -0.78, z = 0.36, rot = (r() - 0.5) * 0.12;
    const y = Math.min(h(x - len / 2, z), h(x + len / 2, z), h(x, z));
    items.push(sp.kind === 'stone' ? { kind: 'stones', x, z, rot, len, courses: Math.min(courses, 4), y } : { kind: 'lumber', x, z, rot, len, courses, y });
  }
  const n = Math.max(0, Math.min(2, Math.floor(sp.hands)));
  const shirt = (): number => Math.floor(r() * SHIRTS.length);
  if (n > 0) items.push({ kind: 'worker', x: 0.2, z: 0, y: h(0.2, 0), rot: -Math.PI / 2, pose: sp.kind === 'dig' ? 'dig' : 'hammer', shirt: shirt(), phase: r() });
  if (n > 1) {
    if (sp.kind === 'dig') items.push({ kind: 'worker', x: 0.1, z: 0.3, y: h(0.1, 0.3), rot: -Math.PI / 2, pose: 'dig', shirt: shirt(), phase: r() });
    else {
      const x0 = -0.42, x1 = 0.06, y = h(x0, 0.15);   // (the feet follow the ground along the walk: the shader steps the root up the slope by dy)
      items.push({ kind: 'worker', x: x0, z: 0.15, y, rot: Math.PI / 2, pose: 'carry', shirt: shirt(), phase: r(), walk: { dx: x1 - x0, dz: 0, dy: h(x1, 0.15) - y } });
    }
  }
  return items;
}
