/**
 * Site dressing for a building under construction (docs/buildkit/construction-stages.md): a stack of lumber that shrinks as the work goes,
 * a ladder against the wall while it is framed, roofed and sided, and up to four workers at it when people are on the job.
 * Look-only: nothing here touches the sim. `siteDressPlan` is pure (tested); `buildSiteDress` merges the plan into at most
 * `SITE_MESH_CAP` meshes (wood, workers, a work lamp that glows), so a site costs three draw calls however many boards and people it shows.
 * The crew mesh is animated on the GPU (no extra draw calls, no per-frame CPU work): a vertex patch swings the tool arm (hammer, shovel), swings the legs
 * and walks a carrier between the stack and the wall, from one shared time uniform.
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
  | { kind: 'lumber'; x: number; z: number; rot: number; courses: number; len: number; y?: number }
  | { kind: 'lamp'; x: number; z: number; h: number }
  | { kind: 'ladder'; x: number; z: number; rot: number; h: number }
  | { kind: 'worker'; x: number; z: number; y: number; rot: number; pose: 'hammer' | 'carry' | 'dig'; shirt: number; /** Walks this far (x, z in the site frame) and back, again and again. */ walk?: { dx: number; dz: number; /** Ground rise over the whole path (the walker's feet follow the slope). */ dy?: number }; /** 0 to 1: where in its work cycle it starts, so a crew does not move in step. */ phase: number }
  /** A heap of cut stone (vertex-colored, in the crew mesh). */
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
    items.push({ kind: 'worker', x: t * sp.hx, z: sp.hz + 0.14 + r() * 0.06, y: 0, rot: Math.PI, pose: pose(i), shirt, phase });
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

/** Animation modes of a vertex in the crew mesh (the `aAnim.x` attribute the vertex patch reads). */
const MODE_STATIC = 0, MODE_ARM = 1, MODE_LEG_L = 2, MODE_LEG_R = 3;
/** Seconds one lap of the carrier's walk takes (there, a pause, back, a pause). */
const WALK_PERIOD = 9;

interface Anim { mode: number; phase: number; amp: number; rate: number }

/**
 * A non-indexed geometry as crew-mesh vertices: its color, and the attributes the animation patch reads. `aLoc` is the position in the worker's own frame (the
 * patch turns it and moves it), `aRoot` where the worker stands (xyz) and its yaw (w); `position` is the rest pose, so the mesh also reads right unpatched.
 * The normal stays in the worker's frame (the patch turns it).
 */
function crewVerts(g0: THREE.BufferGeometry, color: number, root: THREE.Vector4, an: Anim, path: { dx: number; dz: number; dy?: number } | null): THREE.BufferGeometry {
  const g = g0.index ? g0.toNonIndexed() : g0;
  const pos = g.getAttribute('position') as THREE.BufferAttribute, n = pos.count, col = new THREE.Color(color);
  const c = new Float32Array(n * 3), loc = new Float32Array(n * 3), rt = new Float32Array(n * 4), am = new Float32Array(n * 4), pa = new Float32Array(n * 4);
  const cs = Math.cos(root.w), sn = Math.sin(root.w);
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b;
    loc[i * 3] = x; loc[i * 3 + 1] = y; loc[i * 3 + 2] = z;
    rt[i * 4] = root.x; rt[i * 4 + 1] = root.y; rt[i * 4 + 2] = root.z; rt[i * 4 + 3] = root.w;
    am[i * 4] = an.mode; am[i * 4 + 1] = an.phase; am[i * 4 + 2] = an.amp; am[i * 4 + 3] = an.rate;
    if (path) { pa[i * 4] = path.dx; pa[i * 4 + 1] = path.dz; pa[i * 4 + 2] = 1 / WALK_PERIOD; pa[i * 4 + 3] = path.dy ?? 0; }
    pos.setXYZ(i, root.x + x * cs + z * sn, root.y + y, root.z - x * sn + z * cs);   // (three's rotateY)
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.setAttribute('aLoc', new THREE.BufferAttribute(loc, 3));
  g.setAttribute('aRoot', new THREE.BufferAttribute(rt, 4));
  g.setAttribute('aAnim', new THREE.BufferAttribute(am, 4));
  g.setAttribute('aPath', new THREE.BufferAttribute(pa, 4));
  g.deleteAttribute('uv');
  return g;
}

/** A worker 0.28 tall: boots and trousers, a shirt, arms in the pose, a head and a hard hat; vertex-colored, its tool arm and legs tagged for the animation. */
function workerGeo(it: Extract<SiteItem, { kind: 'worker' }>): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const root = new THREE.Vector4(it.x, it.y, it.z, it.rot), walk = it.walk ?? null;
  const rate = 5 + it.phase * 2.5;
  const put = (g: THREE.BufferGeometry, c: number, mode = MODE_STATIC, amp = 0) => parts.push(crewVerts(g, c, root, { mode, phase: it.phase, amp, rate }, walk));
  const leg = walk ? [MODE_LEG_L, MODE_LEG_R] : [MODE_STATIC, MODE_STATIC];
  put(box(0.032, 0.115, 0.04, -0.02, 0.0575, 0), 0x3a4256, leg[0]); put(box(0.032, 0.115, 0.04, 0.02, 0.0575, 0), 0x3a4256, leg[1]);
  put(box(0.034, 0.014, 0.05, -0.02, 0.007, 0.004), 0x4a3a2c, leg[0]); put(box(0.034, 0.014, 0.05, 0.02, 0.007, 0.004), 0x4a3a2c, leg[1]);
  put(box(0.085, 0.1, 0.05, 0, 0.165, 0), SHIRTS[it.shirt]);
  put(box(0.048, 0.05, 0.048, 0, 0.24, 0), 0xc99a78);
  put(box(0.058, 0.02, 0.058, 0, 0.272, 0), 0xf2b92a); put(box(0.06, 0.008, 0.07, 0, 0.262, 0.006), 0xf2b92a);
  const arm = (sx: number, up: number, mode = MODE_STATIC, amp = 0) => {
    // the arm hangs from the shoulder; `up` raises it toward the front (radians about x)
    put(box(0.022, 0.09, 0.024, 0, -0.045, 0).rotateX(-up).translate(sx * 0.054, 0.205, 0), SHIRTS[it.shirt], mode, amp);
  };
  if (it.pose === 'hammer') { arm(-1, 0.1); arm(1, 2.3, MODE_ARM, 0.85); put(box(0.012, 0.012, 0.07, 0.054, 0.3, 0.07), 0x6b6f75, MODE_ARM, 0.85); put(box(0.008, 0.07, 0.008, 0.054, 0.27, 0.07), 0x8a6a44, MODE_ARM, 0.85); }
  else if (it.pose === 'carry') { arm(-1, 1.1); arm(1, 1.1); put(box(0.025, 0.012, 0.3, 0, 0.215, 0.07), 0xd8b98a); }
  else { arm(-1, 0.7, MODE_ARM, 0.55); arm(1, 0.7, MODE_ARM, 0.55); put(box(0.008, 0.12, 0.008, 0.02, 0.1, 0.09), 0x8a6a44, MODE_ARM, 0.55); put(box(0.04, 0.03, 0.01, 0.02, 0.035, 0.09), 0x9aa0a4, MODE_ARM, 0.55); }
  return mergeGeometries(parts, false)!;
}

/** A heap of cut stone: courses of rough blocks in grays and browns, vertex-colored. */
function stonesGeo(it: Extract<SiteItem, { kind: 'stones' }>): THREE.BufferGeometry {
  const r = rng(Math.floor(it.x * 977 + it.z * 331) ^ 0x57a3), parts: THREE.BufferGeometry[] = [];
  const root = new THREE.Vector4(it.x, it.y ?? 0, it.z, it.rot), cols = [0x8a8780, 0x77736b, 0x9a9488, 0x6c6860, 0x8c7f70];
  for (let c = 0; c < it.courses; c++) {
    const across = Math.max(2, 4 - Math.floor(c / 2)), cell = it.len / across;
    for (let k = 0; k < across; k++) {
      const w = cell * (0.8 + r() * 0.18), h = 0.036 + r() * 0.014, d = 0.07 + r() * 0.03;
      parts.push(crewVerts(box(w, h, d, -it.len / 2 + cell * (k + 0.5) + (r() - 0.5) * 0.012, c * 0.042 + h / 2, (r() - 0.5) * 0.02), cols[Math.floor(r() * cols.length)], root, { mode: MODE_STATIC, phase: 0, amp: 0, rate: 0 }, null));
    }
  }
  return mergeGeometries(parts, false)!;
}

/** A work lamp: three tripod legs and a lamp box (the box is the glowing mesh). Returns [legs, lamp]. */
function lampGeo(it: Extract<SiteItem, { kind: 'lamp' }>): [THREE.BufferGeometry[], THREE.BufferGeometry] {
  const legs: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 3; k++) { const a = k * 2.094; legs.push(box(0.008, it.h, 0.008, 0, it.h / 2, 0).rotateZ(0.22).rotateY(a).translate(it.x, 0, it.z)); }
  return [legs, box(0.05, 0.035, 0.03, it.x, it.h + 0.012, it.z)];
}

let _lampMat: THREE.MeshStandardMaterial | null = null;
const lampMaterial = (): THREE.MeshStandardMaterial => (_lampMat ??= new THREE.MeshStandardMaterial({ color: 0xfff1c8, emissive: new THREE.Color(1, 0.86, 0.5), emissiveIntensity: 1.6, roughness: 0.5, name: 'kit_site_lamp' }));

/** The animation clock (seconds): the wall clock, or a fixed value for a test or a repeatable frame (`setSiteClock(null)` puts the wall clock back). */
let clockOverride: number | null = null;
export const setSiteClock = (t: number | null): void => { clockOverride = t; };
const siteTime = { value: 0 };
const tickSiteTime = (): void => { siteTime.value = clockOverride ?? (typeof performance !== 'undefined' ? performance.now() / 1000 : 0); };

const ANIM_ATTRS = 'attribute vec3 aLoc; attribute vec4 aRoot; attribute vec4 aAnim; attribute vec4 aPath; uniform float uSiteT;';
/** Where a crew vertex's worker stands now (a carrier walks its path: there, a pause, back, a pause, turning to face the way it goes), its yaw and whether it is moving. */
const ANIM_FRAME = `
void siteFrame(out vec3 root, out float yaw, out float moving) {
  root = aRoot.xyz; yaw = aRoot.w; moving = 0.0;
  if (length(aPath.xy) > 0.001) {
    float ph = fract(uSiteT * aPath.z + aAnim.y);
    float u = 0.0;
    if (ph < 0.42) { u = ph / 0.42; moving = 1.0; }
    else if (ph < 0.5) { u = 1.0; }
    else if (ph < 0.92) { u = 1.0 - (ph - 0.5) / 0.42; moving = 1.0; }
    root.x += aPath.x * u; root.z += aPath.y * u; root.y += aPath.w * u;
    yaw = atan(aPath.x, aPath.y) + (ph >= 0.5 ? 3.14159265 : 0.0);
  }
}
vec3 siteTurn(vec3 v, float yaw) { float c = cos(yaw), s = sin(yaw); return vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c); }
vec3 siteRock(vec3 p, float pivotY, float th) { float c = cos(th), s = sin(th); float dy = p.y - pivotY; return vec3(p.x, pivotY + dy * c - p.z * s, dy * s + p.z * c); }
`;
const ANIM_VERTEX = `
vec3 siteRoot; float siteYaw; float siteMove;
siteFrame(siteRoot, siteYaw, siteMove);
vec3 sitePos = aLoc;
if (aAnim.x > 0.5 && aAnim.x < 1.5) sitePos = siteRock(sitePos, 0.205, aAnim.z * (0.5 + 0.5 * sin(uSiteT * aAnim.w + aAnim.y * 6.2832)));
else if (aAnim.x > 1.5) sitePos = siteRock(sitePos, 0.115, (aAnim.x < 2.5 ? 1.0 : -1.0) * 0.6 * siteMove * sin(uSiteT * 9.0 + aAnim.y * 6.2832));
sitePos.y += siteMove * 0.006 * abs(sin(uSiteT * 9.0));
vec3 transformed = siteRoot + siteTurn(sitePos, siteYaw);
`;
const patchCrew = (shader: { vertexShader: string; uniforms: Record<string, { value: unknown }> }, normals: boolean): void => {
  shader.uniforms.uSiteT = siteTime;
  let v = shader.vertexShader.replace('#include <common>', '#include <common>\n' + ANIM_ATTRS + ANIM_FRAME).replace('#include <begin_vertex>', ANIM_VERTEX);
  if (normals) v = v.replace('#include <beginnormal_vertex>', 'vec3 siteRoot0; float siteYaw0; float siteMove0; siteFrame(siteRoot0, siteYaw0, siteMove0);\nvec3 objectNormal = siteTurn(vec3(normal), siteYaw0);\n#ifdef USE_TANGENT\nvec3 objectTangent = vec3(tangent.xyz);\n#endif');
  shader.vertexShader = v;
};

let _crewMat: THREE.MeshStandardMaterial | null = null;
const crewMaterial = (): THREE.MeshStandardMaterial => {
  if (_crewMat) return _crewMat;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, name: 'kit_site_crew' });
  m.onBeforeCompile = sh => patchCrew(sh, true);
  m.customProgramCacheKey = () => 'site_crew_anim';
  return (_crewMat = m);
};
let _crewDepth: THREE.MeshDepthMaterial | null = null;
/** The shadow of the crew moves with it. */
const crewDepth = (): THREE.MeshDepthMaterial => {
  if (_crewDepth) return _crewDepth;
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = sh => patchCrew(sh, false);
  m.customProgramCacheKey = () => 'site_crew_depth';
  return (_crewDepth = m);
};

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
    else if (it.kind === 'stones') crew.push(stonesGeo(it));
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
    // the animation moves the workers off their rest pose: culled by the group's own box instead, and drawn with a clock-driven shader
    m.frustumCulled = false; m.customDepthMaterial = crewDepth(); m.onBeforeRender = tickSiteTime;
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
