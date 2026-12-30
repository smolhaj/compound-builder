/**
 * LivestockRenderer — the farm animals (goats, sheep, cows, steers, pigs, rabbits, hens) as small procedural quadrupeds and birds, three instanced
 * draws for all of them (body, head, legs), no shadows, no SSAO. They walk between the paddock and their barn, coop or barnyard on the same ground rules
 * as the wildlife and the people: round walls, cliffs and buildings by the route search (game/paths/groundMovers), never over them; slower on a slope;
 * hurrying to the innermost shelter when the place is raided (livestockPlan). SCALE v2: a person is 0.28, a cow 0.23 at the withers.
 */
import * as THREE from 'three';
import { ContactShadows } from '../../engine/world/fx/ContactShadows';
import type { Pt } from '../../sim/pathRoute';
import { animalGoal, doorOf, drawnHerd, entryOf, isYoung, restSlots, restWant, sleepOut, spareHead, strandedInBuilding, type AnimalGoal, type Home, type HerdCtx, type StockKind } from './livestockPlan';
import { slopePace } from '../paths/walkRoute';
import { climbLimit, gradeBetween } from '../paths/groundMovers';
import { LODS, type Lod } from './animalKit';
import { animalMaterial } from './animalMaterial';
import { modelFor, modelOf, type ModelId } from './animalModels';
import type { AnimalModel } from './animalParts';
import { STAND_PITCH, STAND_ROLL, easeLean, leanTo } from './standLean';
import type { PlacedResident } from './residents';

const CAP = 64;
/** Lying amount per second going down and getting up. */
const LIE_DOWN = 0.5, LIE_UP = 0.65;
/** The most a lying body leans to the slope (rad, about 26 degrees: a body held level on a steep hill reads as lying sideways). */
const LIE_TILT = 0.3;
/** The most a lying body pitches along its own length (rad, about 8 degrees: the head never goes down a bank). */
const LIE_PITCH = 0.14;
/** The steepest ground (rise over run) an animal lies down on by itself. */
const LIE_MAX_SLOPE = 0.42;
/** SCALE v2: the models are built in metres; 1 world unit is 6 m. */
export const UNIT = 1 / 6;

interface Look { len: number; speed: number }
/** Spacing (body length in world units) and pace (units per second at 1x) of each kind. */
export const LOOK: Record<StockKind, Look> = {
  cow: { len: 0.4, speed: 0.17 },
  steer: { len: 0.38, speed: 0.17 },
  goat: { len: 0.2, speed: 0.22 },
  sheep: { len: 0.2, speed: 0.2 },
  pig: { len: 0.24, speed: 0.2 },
  rabbit: { len: 0.08, speed: 0.28 },
  hen: { len: 0.09, speed: 0.2 },
};

export type Quality = 'high' | 'medium' | 'low';
/** Level of detail by distance: the three meshes a quality tier draws (near, mid, far) and the distances (world units) they switch at. */
export function lodTier(q: Quality): { lods: [Lod, Lod, Lod]; at: [number, number] } {
  return q === 'high' ? { lods: [LODS[0], LODS[2], LODS[3]], at: [9, 24] } : q === 'medium' ? { lods: [LODS[1], LODS[2], LODS[3]], at: [7, 18] } : { lods: [LODS[2], LODS[3], LODS[3]], at: [5, 12] };
}

interface Agent {
  id: string; kind: StockKind;
  x: number; z: number; rot: number; phase: number; tone: number;
  via: Pt[]; viaFor: string; wait: number;
  /** Settled at its rest spot inside its shelter (drawn there: a barn's open door shows the herd). */
  inside: boolean; v: number;
  /** The home it is walking in or out of, from the staging spot outside the doorway to the rest spot, and how far along the doorway points it is. */
  shelter: string | null; leg: number; out: boolean;
  /** Seconds it has stood still short of its doorway (a crowd or a snag in the route): past a few it is stepped up to the doorway. */
  stall: number;
  /** Height it is drawn at (eased: the barn floor is a step above the yard). */
  y: number | null;
  /** Size variation (1 +- 5 %). */
  size: number;
  /** Heading into its shelter (the ones queueing at a door do not shove each other). */
  goingIn: boolean;
  /** Animation state: gait amplitude 0..1 and the grazing amount 0..1, both eased. */
  gait: number; graze: number;
  /** Lying out for the night (livestockPlan `sleepOut`). */
  rough?: boolean;
  /** Lying down 0..1 (eased): cows, sheep, goats and pigs chew the cud lying down in the warm hours. */
  lie: number;
  /** Homes this animal found no way to (across the creek, behind a wall): the plan picks another. */
  noWay: Set<string>; homeId: string | null;
  /** The ground's lean under it (eased), so it stands with all four feet on a slope. */
  lean?: [number, number];
}

const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(), tmpV = new THREE.Vector3(), tmpS = new THREE.Vector3(), tmpN = new THREE.Vector3();
/** How far (u) a building's own animals are drawn, by tier, and those behind its walls. */
const RESIDENT_RANGE: Record<Quality, number> = { low: 16, medium: 40, high: 60 }, INDOOR_RANGE = 10;
const hash = (s: string, k: number): number => { let h = 2166136261 ^ k; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return ((h >>> 0) % 10000) / 10000; };

/**
 * Keep the animals apart: the spots they are sent to (a hash in front of the barn) are pushed apart until no two bodies touch, and kept out of the
 * strip in front of the door where the building stands. Only the ones out in the field (not going in, not on the alarm) are moved. Pure (tested).
 */
export function spreadGoals(herd: ReadonlyArray<{ id: string; kind: StockKind }>, goals: AnimalGoal[], homes: readonly Home[], free?: (x: number, z: number) => boolean): void {
  // (a body is only pushed onto ground it may stand on: a herd crowding a shore is not pushed into the water)
  const to = (g: AnimalGoal, x: number, z: number): void => { if (!free || free(x, z)) { g.x = x; g.z = z; } };
  const idx: number[] = [];
  for (let i = 0; i < goals.length; i++) if (!goals[i].inside && !goals[i].panic) idx.push(i);
  const rad = (i: number): number => LOOK[herd[i].kind].len * 0.5 + 0.09;
  const byId = new Map(homes.map(h => [h.id, h]));
  for (let it = 0; it < 40; it++) {
    for (let p = 0; p < idx.length; p++) for (let q = p + 1; q < idx.length; q++) {
      const A = goals[idx[p]], B = goals[idx[q]];
      let dx = B.x - A.x, dz = B.z - A.z, d = Math.hypot(dx, dz);
      const need = rad(idx[p]) + rad(idx[q]);
      if (d >= need) continue;
      if (d < 1e-4) { const t = (p * 7 + q * 3) * 0.9; dx = Math.cos(t); dz = Math.sin(t); d = 1; }
      const push = (need - d) / 2 + 0.002;
      to(A, A.x - dx / d * push, A.z - dz / d * push); to(B, B.x + dx / d * push, B.z + dz / d * push);
    }
    for (const i of idx) {
      const g = goals[i], home = g.home ? byId.get(g.home) : undefined;
      if (!home) continue;
      const door = doorOf(home), out = (g.x - door.x) * door.ux + (g.z - door.z) * door.uz, min = 0.3 + LOOK[herd[i].kind].len * 0.5;
      if (out < min) to(g, g.x + door.ux * (min - out), g.z + door.uz * (min - out));
    }
  }
}

export interface LivestockCtx {
  ground: (x: number, z: number) => number;
  /** The way from a to b for this kind: [] = straight, null = none (game/paths/groundMovers animalRoute over the walk world). */
  via: (kind: StockKind, a: Pt, b: Pt) => Pt[] | null;
  /** Height of what it stands on, floors inside a shelter included (omitted: the ground). */
  floor?: (x: number, z: number) => number;
  /** Ground an animal can stand on in the paddock (not inside a building, in the creek or on the road); omitted: anywhere. */
  free?: (x: number, z: number) => boolean;
  /** Is this point inside a building's footprint (no padding)? An animal found standing still in one is set down at its goal (livestockPlan `strandedInBuilding`). */
  inBuilding?: (x: number, z: number) => boolean;
  /** Where a body of radius `r` standing at (x, z) is eased to when it overlaps a tree trunk (null: clear). Animals do not route round trunks, they slide off them. */
  push?: (x: number, z: number, r: number) => [number, number] | null;
}

/** One thing to draw in a QA preview (scripts/animalviewer.js): an animal of a kind and breed standing, walking, grazing. */
export interface PreviewAnimal { kind: StockKind; breed?: number; rooster?: boolean; x: number; z: number; rot: number; gait?: number; phase?: number; graze?: number; lie?: number; seed?: number; scale?: number }

interface Batch { mesh: THREE.InstancedMesh; anim: Float32Array; coat: Float32Array; extra: Float32Array | null; n: number }

export class LivestockRenderer {
  private readonly _batches = new Map<string, Batch>();
  private readonly _mats = new Map<ModelId, { model: AnimalModel; material: THREE.MeshStandardMaterial; uniforms: Record<string, { value: unknown }> }>();
  private readonly _geos = new Map<string, THREE.BufferGeometry>();
  private readonly _agents = new Map<string, Agent>();
  private readonly _scene: THREE.Scene;
  private _budget = 0;
  private _age = 0;
  /** QA only: pin every free animal's lying amount (0..1) so a screenshot script can shoot the lying pose on demand; null in the game. */
  forceLie: number | null = null;
  private _dt = 0.016;
  private _c: HerdCtx | null = null;
  private _time = 0;
  private _quality: Quality = 'medium';
  /** Kinds that found no way to a shelter since the last `takeNoWay` (the world writes one log line for them). */
  private readonly _noWay = new Set<StockKind>();
  takeNoWay(): StockKind[] { const o = [...this._noWay]; this._noWay.clear(); return o; }

  /** The soft contact shadow under every animal: the world's shared decal layer (`engine/world/fx/ContactShadows`), or its own when drawn alone (viewer, tests). */
  private _contact: ContactShadows;
  private readonly _ownContact: boolean;

  constructor(scene: THREE.Scene, shared?: ContactShadows) {
    this._scene = scene;
    this._ownContact = !shared;
    this._contact = shared ?? new ContactShadows(scene);
  }

  /** The draw detail tier (rebuilds the meshes lazily at the next draw when it changes). */
  setQuality(q: Quality): void {
    if (q === this._quality) return;
    this._quality = q;
    for (const b of this._batches.values()) { this._scene.remove(b.mesh); b.mesh.dispose(); }
    this._batches.clear();
    for (const g of this._geos.values()) g.dispose();
    this._geos.clear();
  }

  private _model(id: ModelId): { model: AnimalModel; material: THREE.MeshStandardMaterial; uniforms: Record<string, { value: unknown }> } {
    let m = this._mats.get(id);
    if (!m) { const model = modelOf(id); m = { model, ...animalMaterial(model.spec) }; this._mats.set(id, m); }
    return m;
  }

  private _batch(id: ModelId, li: number): Batch {
    const key = `${id}|${li}`;
    let b = this._batches.get(key);
    if (b) return b;
    const { model, material } = this._model(id), lod = lodTier(this._quality).lods[li];
    const gk = `${id}|${lod.seg}|${lod.sub}|${lod.detail}`;
    let g = this._geos.get(gk);
    if (!g) {
      g = model.build(lod).clone();
      this._geos.set(gk, g);
    }
    const geo = g.clone();       // (own instanced attributes per mesh)
    const anim = new Float32Array(CAP * 4), coat = new Float32Array(CAP * 4);
    geo.setAttribute('iAnim', new THREE.InstancedBufferAttribute(anim, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('iCoat', new THREE.InstancedBufferAttribute(coat, 4).setUsage(THREE.DynamicDrawUsage));
    // (the hoofed animals can lie down: x adornment, y lying, z wag, w alert; the shader reads it only where the model enables `extra`)
    const extra = model.spec.extra ? new Float32Array(CAP * 4) : null;
    if (extra) geo.setAttribute('iExtra', new THREE.InstancedBufferAttribute(extra, 4).setUsage(THREE.DynamicDrawUsage));
    const mesh = new THREE.InstancedMesh(geo, material, CAP);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0; mesh.visible = false; mesh.castShadow = false; mesh.receiveShadow = false; mesh.frustumCulled = false;
    mesh.name = `stock_${id}_${li}`; mesh.userData = { type: 'livestock', noSSAO: true };
    this._scene.add(mesh);
    b = { mesh, anim, coat, extra, n: 0 };
    this._batches.set(key, b);
    return b;
  }

  /** QA: draw exactly these animals (no simulation, no goals). */
  preview(items: readonly PreviewAnimal[], lod = 0): void {
    this._time += 0.016;
    for (const b of this._batches.values()) b.n = 0;
    if (this._ownContact) this._contact.begin();
    items.forEach((it, i) => this._put(it.kind, !!it.rooster, it.breed ?? 0, it.x, 0, it.z, it.rot, it.phase ?? 0, it.gait ?? 0, it.graze ?? 0, it.seed ?? ((i * 0.37) % 1), it.scale ?? 1, 0.5, lod, 0, 0, it.lie ?? 0));
    this._flush();
  }

  /** Where the animals are (QA / tests). */
  animals(): Array<{ id: string; kind: StockKind; x: number; z: number; y: number | null; rot: number; inside: boolean; shelter: string | null; moving: boolean; wait: number; legs: number; goal: string; lie: number; goingIn: boolean }> {
    return [...this._agents.values()].map(a => ({ id: a.id, kind: a.kind, x: a.x, z: a.z, y: a.y, rot: a.rot, inside: a.inside, shelter: a.shelter, moving: a.v > 0.01, wait: a.wait, legs: a.via.length, goal: a.viaFor, lie: a.lie, goingIn: a.goingIn }));
  }

  update(dt: number, stock: Readonly<Record<string, number>>, coops: number, homes: readonly Home[], c: HerdCtx, ctx: LivestockCtx, speedK: number, cam?: { x: number; z: number; y?: number }): void {
    const herd = drawnHerd(stock, coops, c.young).slice(0, CAP), live = new Set(herd.map(a => a.id));
    for (const k of [...this._agents.keys()]) if (!live.has(k)) this._agents.delete(k);
    this._budget = 3;
    this._age += dt;
    this._time += dt;
    if (this._age > 90) { this._age = 0; for (const a of this._agents.values()) a.noWay.clear(); }     // (the layout may have changed: look again)
    const k = Math.max(1, Math.min(3, speedK));
    const adults: Partial<Record<StockKind, number>> = {};
    for (const h of herd) if (!isYoung(h.id)) adults[h.kind] = (adults[h.kind] ?? 0) + 1;
    this._c = c;
    const goals = herd.map(h => animalGoal(h, homes, c, this._agents.get(h.id)?.noWay, ctx.free, adults[h.kind] ?? 1));
    sleepOut(herd, goals, homes, c, kind => LOOK[kind].len, ctx.free);
    spreadGoals(herd, goals, homes, ctx.free);
    restSlots(herd, goals, homes, kind => LOOK[kind].len);
    const byId = new Map(homes.map(h => [h.id, h]));
    this._dt = dt;
    for (let gi = 0; gi < herd.length; gi++) {
      const h = herd[gi], goal = goals[gi];
      let a = this._agents.get(h.id);
      if (!a) {
        // a new animal starts at its own spot (a load puts everyone where they belong)
        a = { id: h.id, kind: h.kind, x: goal.x, z: goal.z, rot: hash(h.id, 9) * 6.28, phase: hash(h.id, 8) * 6, tone: hash(h.id, 7), via: [], viaFor: '', wait: 0, inside: goal.inside, v: 0, goingIn: goal.inside, shelter: goal.inside ? goal.home : null, leg: 99, out: false, stall: 0, y: null, size: isYoung(h.id) ? 0.5 + hash(h.id, 11) * 0.08 : 0.95 + hash(h.id, 11) * 0.1, gait: 0, graze: 0, lie: 0, noWay: new Set(), homeId: goal.home };
        this._agents.set(h.id, a);
      }
      if (ctx.inBuilding && strandedInBuilding(a, goal, ctx.inBuilding)) { a.x = goal.x; a.z = goal.z; a.via = []; a.viaFor = ''; a.wait = 0; }
      a.rough = goal.out;
      this._step(a, goal, dt, k, ctx, byId);
    }
    this._separate(dt * k, ctx.free);
    if (ctx.push) for (const a of this._agents.values()) {
      if (a.inside || a.shelter) continue;
      const q = ctx.push(a.x, a.z, LOOK[a.kind].len * 0.3);
      if (q) { a.x = q[0]; a.z = q[1]; }
    }
    for (const kind of Object.keys(LOOK) as StockKind[]) this._spare[kind] = spareHead(stock, coops, kind);
    this._draw(herd, ctx, cam);
  }

  /**
   * Bodies in the field never stand inside each other: two that meet (one walked up to the other's spot) ease apart. Two passes a frame, only ones both queueing at a doorway are exempt,
   * and nobody is pushed onto ground it may not stand on.
   */
  private _separate(dt: number, free?: (x: number, z: number) => boolean): void {
    const out = [...this._agents.values()].filter(a => !a.inside && !a.shelter);
    for (let it = 0; it < 2; it++) for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
      const A = out[i], B = out[j];
      if (A.goingIn && B.goingIn) continue;
      let dx = B.x - A.x, dz = B.z - A.z, d = Math.hypot(dx, dz);
      if (d > 0.6) continue;
      if (d < 1e-4) { dx = 1; dz = 0; d = 1; }
      const ux = dx / d, uz = dz / d, need = (LOOK[A.kind].len + LOOK[B.kind].len) * 0.42;
      if (d >= need) continue;
      const m = Math.min(need - d, 1.5 * dt + 0.003) / 2;
      const ax = A.x - ux * m, az = A.z - uz * m, bx = B.x + ux * m, bz = B.z + uz * m;
      if (!free || free(ax, az)) { A.x = ax; A.z = az; }
      if (!free || free(bx, bz)) { B.x = bx; B.z = bz; }
    }
  }

  /**
   * Walk the doorway points of a shelter in order (straight lines: the doorway is the one gap in the wall, so no route search and no wall to
   * stop at). Returns true while there is still a point to go to.
   */
  private _through(a: Agent, pts: ReadonlyArray<Pt>, dt: number, v: number): boolean {
    while (a.leg < pts.length && Math.hypot(pts[a.leg][0] - a.x, pts[a.leg][1] - a.z) < 0.035) a.leg++;
    if (a.leg >= pts.length) return false;
    const [tx, tz] = pts[a.leg], dx = tx - a.x, dz = tz - a.z, d = Math.hypot(dx, dz), step = Math.min(d, v * dt);
    a.x += dx / d * step; a.z += dz / d * step; a.v = v;
    a.phase += step * Math.PI * 2 / (modelOf(modelFor(a.kind, a.id)).stride * UNIT * a.size);
    a.gait += (Math.min(1.25, v / (LOOK[a.kind].speed)) - a.gait) * Math.min(1, dt * 6);
    const want = Math.atan2(dx, dz);
    a.rot += Math.atan2(Math.sin(want - a.rot), Math.cos(want - a.rot)) * Math.min(1, dt * 8);
    return true;
  }

  private _step(a: Agent, goal0: AnimalGoal, dt: number, k: number, ctx: LivestockCtx, homes: ReadonlyMap<string, Home>): void {
    let goal = goal0;
    const look0 = LOOK[a.kind], pace = (g: AnimalGoal) => look0.speed * k * (g.panic ? 2.4 : 1);
    const home = goal.home ? homes.get(goal.home) : undefined;
    if (goal.inside && goal.entry && home) {
      // going in: by the route to the spot outside the doorway, then in through it to the rest spot
      const en = goal.entry;
      a.out = false;
      if (a.shelter !== goal.home) { a.shelter = null; if (Math.hypot(en.stage[0] - a.x, en.stage[1] - a.z) < 0.08) { a.shelter = goal.home; a.leg = 0; } }
      if (a.shelter === goal.home) {
        a.homeId = goal.home; a.goingIn = true; a.gait *= Math.max(0, 1 - dt * 5); a.v = 0; a.inside = false;
        if (!this._through(a, [en.door, en.inner, [goal.x, goal.z]], dt, pace(goal) * slopePace(0))) a.inside = true;
        return;
      }
      goal = { ...goal, x: en.stage[0], z: en.stage[1] };
      if (a.v < 0.01 && a.wait <= 0) a.stall += dt; else a.stall = 0;
      if (a.stall > 4 && Math.hypot(goal.x - a.x, goal.z - a.z) < 1.6) { a.x = goal.x; a.z = goal.z; a.shelter = goal0.home; a.leg = 0; a.stall = 0; return; }
    } else if (a.shelter) {
      // out for the day (or to another home): back through the doorway the way it came, then on by the route
      const h = homes.get(a.shelter);
      if (h) {
        a.homeId = goal.home; a.goingIn = false; a.gait *= Math.max(0, 1 - dt * 5); a.v = 0; a.inside = false;
        const en = entryOf(h, (hash(a.id, 12) - 0.5) * 0.5, look0.len);
        if (!a.out) { a.out = true; a.leg = 0; }
        if (this._through(a, [en.inner, en.door, en.stage], dt, pace(goal) * slopePace(0))) return;
      }
      a.shelter = null; a.out = false; a.leg = 0; a.via = []; a.viaFor = '';
    }
    a.homeId = goal.home;
    a.goingIn = goal.inside;
    a.gait *= Math.max(0, 1 - dt * 5);
    const look = LOOK[a.kind], key = `${goal.x.toFixed(1)},${goal.z.toFixed(1)}`;
    a.v = 0;
    const away = Math.hypot(goal.x - a.x, goal.z - a.z);
    if (away > 40) { a.x = goal0.x; a.z = goal0.z; a.via = []; a.viaFor = key; a.inside = goal0.inside; a.shelter = goal0.inside ? goal0.home : null; a.leg = 99; a.out = false; return; }       // far (a load, a long skip): simply there
    if (a.wait > 0) { a.wait -= dt; return; }
    // (lying: it gets up first, then walks)
    if (a.lie > 0.04 && (away > 0.05 || a.via.length)) { a.lie = Math.max(0, a.lie - dt * LIE_UP); return; }
    if (a.viaFor !== key) {
      if (away > 0.05 && this._budget > 0) {
        this._budget--;
        const r = ctx.via(a.kind, [a.x, a.z], [goal.x, goal.z]);
        if (r === null) {                                    // no way there (across the creek, walled in): another home next time, or it waits and looks again
          if (goal.home) { a.noWay.add(goal.home); this._noWay.add(a.kind); }
          a.wait = 0.5; return;
        }
        a.via = [...r];
        a.viaFor = key;
      } else if (away <= 0.05) { a.viaFor = key; a.via = []; } else return;
    }
    while (a.via.length && Math.hypot(a.via[0][0] - a.x, a.via[0][1] - a.z) < 0.05) a.via.shift();
    const tx = a.via.length ? a.via[0][0] : goal.x, tz = a.via.length ? a.via[0][1] : goal.z, dx = tx - a.x, dz = tz - a.z, d = Math.hypot(dx, dz);
    if (d > 0.03) {
      a.inside = false;
      const grade = gradeBetween(ctx.ground, [a.x, a.z], [tx, tz]);
      const v = look.speed * k * (goal.panic ? 2.4 : 1) * slopePace(Math.min(grade, climbLimit(a.kind)));
      const step = Math.min(d, v * dt);
      a.x += dx / d * step; a.z += dz / d * step; a.v = v;
      a.phase += step * Math.PI * 2 / (modelOf(modelFor(a.kind, a.id)).stride * UNIT * a.size);
      a.gait += (Math.min(1.25, v / (look.speed * k)) - a.gait) * Math.min(1, dt * 6);
      a.rot += Math.atan2(Math.sin(Math.atan2(dx, dz) - a.rot), Math.cos(Math.atan2(dx, dz) - a.rot)) * Math.min(1, dt * 6);
    } else if (!a.via.length) {
      a.inside = false;
      // grazing: the head goes down now and then (no motion), nothing more to do
    }
  }

  /** Put one animal into its model / LOD batch. */
  private _put(kind: StockKind, rooster: boolean, breed: number, x: number, y: number, z: number, rot: number, phase: number, gait: number, graze: number, seed: number, size: number, tone: number, li: number, nx = 0, nz = 0, lie = 0, lean: readonly [number, number] | null = null): void {
    const id = modelFor(kind, rooster ? 'rooster' : 'x'), b = this._batch(id, li), { model } = this._model(id);
    if (b.n >= CAP) return;
    const nb = model.spec.breeds.length, bi = ((breed % nb) + nb) % nb, sc = UNIT * size * (model.spec.breeds[bi].size ?? 1);
    tmpQ.setFromEuler(tmpE.set(0, rot, 0));
    // a standing body pitches with the slope, so all four feet are on the ground (standLean). A lying one follows it only a little, and unevenly: the slope is split
    // along the body (nose up or down) and across it (rolled onto a side), the nose-to-tail part is held to LIE_PITCH (a body pitched head-down on a bank reads as
    // tumbling) and the sideways part to LIE_TILT; blended by the lying amount
    { const k = Math.min(1, lie); leanTo(tmpQ, rot, lean ? lean[0] : 0, lean ? lean[1] : 0, STAND_PITCH + (Math.tan(LIE_PITCH) - STAND_PITCH) * k, STAND_ROLL + (Math.tan(LIE_TILT) - STAND_ROLL) * k); }
    tmpM.compose(tmpV.set(x, y, z), tmpQ, tmpS.set(sc, sc, sc));
    b.mesh.setMatrixAt(b.n, tmpM);
    b.anim.set([phase, gait, graze, seed], b.n * 4);
    b.coat.set([bi, seed, tone, 0], b.n * 4);
    b.extra?.set([0, lie, 0, 0], b.n * 4);
    b.n++;
    // contact shadow: an ellipse the length of the body, lying on the ground (tilted to the slope), leaning away from the sun
    const hl = model.length * sc * 0.62, hw = hl * (kind === 'hen' || kind === 'rabbit' ? 0.7 : 0.5);
    // (a lying body is wider and sits right on the ground, so its blob is grown past the body outline and made darker: otherwise the whole ellipse hides under the belly and no shadow shows)
    const rest = Math.min(1, lie);
    // (a second, tighter pass doubles the darkness at the body's rim: a lying animal reads as resting on the ground even from eye level)
    if (rest > 0.5) this._contact.blob(x, y, z, tmpN.set(nx, 1, nz).normalize(), hw * 1.5, hl * 1.15, rot, 0, 1);
    // (and a wider, softer pool pushed a little downhill: on a bank the body hides the blob from above, so this is the part that shows below the belly; the same shared decal layer, no shadow caster)
    if (rest > 0.5) { const sl = Math.min(1, Math.hypot(nx, nz) / 0.4), d = hw * 0.45 * sl, hn = Math.hypot(nx, nz) || 1; this._contact.blob(x + (nx / hn) * d, y, z + (nz / hn) * d, tmpN.set(nx, 1, nz).normalize(), hw * 2.1, hl * 1.3, rot, 0, 0.75); }
    if (rest > 0.5) this._contact.blob(x, y, z, tmpN.set(nx, 1, nz).normalize(), hw * 1.1, hl * 0.95, rot, 0, 1);   // (and a tight dark core right under the belly)
    this._contact.blob(x, y, z, tmpN.set(nx, 1, nz).normalize(), hw * (1 + 1.5 * rest), hl * (1 + 0.5 * rest), rot, hl * 0.55 * (1 - 0.6 * rest), 0.9 + 0.1 * rest);
  }

  private _flush(): void {
    if (this._ownContact) this._contact.end();
    for (const [, b] of this._batches) {
      b.mesh.count = b.n; b.mesh.visible = b.n > 0;
      b.mesh.instanceMatrix.needsUpdate = true;
      (b.mesh.geometry.attributes.iAnim as THREE.BufferAttribute).needsUpdate = true;
      (b.mesh.geometry.attributes.iCoat as THREE.BufferAttribute).needsUpdate = true;
      if (b.extra) (b.mesh.geometry.attributes.iExtra as THREE.BufferAttribute).needsUpdate = true;
    }
    for (const m of this._mats.values()) m.uniforms.uTime.value = this._time;
  }

  private _residents: readonly PlacedResident[] = [];
  /** Head of each kind that is not drawn walking about: the most residents of the kind. */
  private readonly _spare: Partial<Record<StockKind, number>> = {};
  private readonly _resState = new Map<string, { lie: number; graze: number }>();
  /** The animals that belong to the finished buildings (residents.ts). */
  setResidents(list: readonly PlacedResident[]): void {
    this._residents = list;
    const live = new Set(list.map(r => r.key));
    for (const k of [...this._resState.keys()]) if (!live.has(k)) this._resState.delete(k);
  }
  /** Residents drawn in the last frame (tests / QA). */
  residentsDrawn = 0;

  /** A building's own animals: in their places, grazing or chewing the cud; one of the herd that stands on a spot takes the place of the one drawn there. */
  private _drawResidents(cam: { x: number; z: number; y?: number }): void {
    this.residentsDrawn = 0;
    if (!this._residents.length) return;
    const { at } = lodTier(this._quality), far = RESIDENT_RANGE[this._quality], c = this._c, night = !!c && (c.hour >= 21 || c.hour < 5.5);
    const left = { ...this._spare };
    for (const r of this._residents) {
      if ((left[r.kind] ?? 0) <= 0) continue;       // (every head of the kind is already on the ground)
      left[r.kind]!--;
      const d = Math.hypot(r.wx - cam.x, r.wy - (cam.y ?? r.wy + 8), r.wz - cam.z);
      if (d > (r.indoor ? INDOOR_RANGE : far)) continue;
      const len = LOOK[r.kind].len;
      let taken = false;
      for (const a of this._agents.values()) if (Math.hypot(a.x - r.wx, a.z - r.wz) < (len + LOOK[a.kind].len) * 0.5) { taken = true; break; }
      if (taken) continue;
      let st = this._resState.get(r.key);
      const lies = c && !c.raided && r.kind !== 'hen' && ((night && hash(r.key, 3) < 0.8) || restWant({ id: r.key, kind: r.kind }, c.hour, c.clock, false)) ? 1 : 0;
      if (!st) this._resState.set(r.key, st = { lie: lies, graze: 0 });
      st.lie = lies ? Math.min(1, st.lie + this._dt * LIE_DOWN) : Math.max(0, st.lie - this._dt * LIE_UP);
      const eats = !night && !r.indoor && st.lie < 0.05 && Math.sin(this._time * 0.1 + hash(r.key, 5) * 49) > -0.1 ? 1 : 0;
      st.graze += (eats - st.graze) * 0.06;
      this._put(r.kind, !!r.rooster, r.breed, r.wx, r.wy, r.wz, r.wrot, 0, 0, st.graze, hash(r.key, 8), 0.95 + hash(r.key, 9) * 0.1, hash(r.key, 7), d < at[0] ? 0 : d < at[1] ? 1 : 2, 0, 0, st.lie);
      this.residentsDrawn++;
    }
  }

  private _draw(herd: ReadonlyArray<{ id: string; kind: StockKind }>, ctx: LivestockCtx, cam?: { x: number; z: number; y?: number }): void {
    for (const b of this._batches.values()) b.n = 0;
    if (this._ownContact) this._contact.begin();
    const { at } = lodTier(this._quality);
    for (const h of herd) {
      const a = this._agents.get(h.id);
      if (!a) continue;
      if (cam && Math.abs(a.x - cam.x) + Math.abs(a.z - cam.z) > 140) continue;
      const floor = ctx.floor ?? ctx.ground, ty = floor(a.x, a.z);
      // (eased: the barn floor is a step above the yard, and nothing pops up or floats)
      a.y = a.y === null || Math.abs(ty - a.y) > 0.25 ? ty : a.y + (ty - a.y) * Math.min(1, this._dt * 10);
      const gy = a.y;
      // grazing: now and then the head goes down (or the beak pecks); eased in and out
      const want = a.v < 0.01 && hash(a.id, 6) < 0.7 && Math.sin(this._time * 0.1 + hash(a.id, 5) * 9 + a.phase * 0.0 + (hash(a.id, 4) * 40)) > 0.1 ? 1 : 0;
      // (no animal lies down on a steep hillside: past about 23 degrees it stays on its feet, so nothing is shown lying across or down a bank)
      const sx = a.shelter ? 0 : (ctx.ground(a.x - 0.05, a.z) - ctx.ground(a.x + 0.05, a.z)) / 0.1, sz = a.shelter ? 0 : (ctx.ground(a.x, a.z - 0.05) - ctx.ground(a.x, a.z + 0.05)) / 0.1;
      const c = this._c, wantLie = c && Math.hypot(sx, sz) < LIE_MAX_SLOPE && a.v < 0.01 && !a.shelter && !a.inside && !a.goingIn && (restWant({ id: a.id, kind: a.kind }, c.hour, c.clock, c.raided, 8) || (a.rough && a.kind !== 'rabbit' && hash(a.id, 53) < 0.85)) ? 1 : 0;
      // (a steady rate, not an ease: the legs fold in order, so the sequence reads; about 2 s down, 1.5 s up)
      a.lie = this.forceLie !== null ? this.forceLie : wantLie ? Math.min(1, a.lie + this._dt * LIE_DOWN) : Math.max(0, a.lie - this._dt * LIE_UP);
      // (a lying animal turns to lie along the contour, as cattle do: facing straight down a bank, the slope lean would pitch its head down)
      const sl = Math.hypot(sx, sz);
      if (a.lie > 0.3 && sl > 0.08 && !a.shelter) {
        const y1 = Math.atan2(-sz, sx), y2 = y1 + Math.PI, dd = (t: number) => Math.atan2(Math.sin(t - a.rot), Math.cos(t - a.rot)), t = Math.abs(dd(y1)) < Math.abs(dd(y2)) ? y1 : y2;
        a.rot += dd(t) * Math.min(1, this._dt * 1.5);
      }
      a.graze += ((a.lie > 0.05 ? 0 : want) - a.graze) * 0.06;
      a.lean = a.shelter || a.inside ? [0, 0] : easeLean(a.lean, ctx.ground, a.x, a.z, Math.max(0.05, LOOK[a.kind].len * 0.3), Math.min(1, this._dt * 8));
      const d = cam ? Math.hypot(a.x - cam.x, gy - (cam.y ?? gy + 8), a.z - cam.z) : 0, li = d < at[0] ? 0 : d < at[1] ? 1 : 2;
      this._put(a.kind, a.kind === 'hen' && h.id === 'hen0', Math.floor(hash(a.id, 1) * 4), a.x, gy, a.z, a.rot, a.phase, a.gait, a.graze, hash(a.id, 8), a.size, a.tone, li,
        sx, sz, a.lie, a.lean);
    }
    if (cam) this._drawResidents(cam);
    this._flush();
  }

  dispose(): void {
    for (const b of this._batches.values()) { this._scene.remove(b.mesh); b.mesh.geometry.dispose(); }
    for (const g of this._geos.values()) g.dispose();
    for (const m of this._mats.values()) m.material.dispose();
    this._batches.clear();
    if (this._ownContact) this._contact.dispose();
  }
}
