/**
 * Life on the county road: the cars, trucks, bus, tractors, cyclists, wanderers, convoys and roving crews that pass the place, the cars
 * that died on it, and the parties that stand for real encounters (sim/roadTraffic.ts decides all of it; this plays it).
 *
 * Cost: every vehicle is one instance of one BatchedMesh (a single draw call for the whole road, no shadows); the people are figures of the household's own layer (`folk`), headlights and
 * taillights one additive InstancedMesh (a second); both are hidden while nothing is on the road. Movement is in world seconds
 * (real seconds x the speed factor, capped at 4, like the delivery truck); nothing is saved: the parties are a function of the seed.
 */
import { raidRoad } from '../sim/roadSide';
import { crownLift } from '../engine/world/roads/RoadRibbon';
import { pastRoadEnd, ROAD_W, roadAt, roadStretch, type CountyRoad } from './region/countyRoad';
import * as THREE from 'three';
import { compactGeometry } from '../engine/world/geometry/compactGeometry';
import { weldExact } from '../engine/world/geometry/weldExact';
import { buildTrafficGeometries, PAINT, RAIDER_PAINT, TINTED, type VehicleKind } from './props/trafficGeometry';
import {
  APPROACH, LEAD, LENGTH, MAX_SHOWN, RAID_LIKE, SHOULDER, SLOT, VERGE, WINDOW, LANE, partyForEncounter, spawnFor, stalledCars, trafficLevel,
  type Member, type MemberKind, type RoadParty, type StalledCar, type TrafficCtx, type TrafficLevel, approachDistance,
} from '../sim/roadTraffic';
import { hourOf, type GameState } from '../sim/state';
import { REAL_CLASSES, simHandles, trafficCtx } from '../sim/roadPassers';
import { hasCutscene } from '../sim/siege';
import { fitVehiclePose, wheelBase, type VehiclePose } from './props/vehiclePose';
import { roadFigure, type Going } from './people/roadFolk';
import type { StaffFigure } from './people/DomeStaff';
import { yieldSpeed } from './wildlife/roadCrossing';

type Quality = 'high' | 'medium' | 'low';
type Kind = VehicleKind;
const pulled = new WeakMap<RoadParty, Member[]>();
/** The party as drawn: a handcart has one of its walkers at the pull bar instead of rolling along by itself. */
export function withPullers(s: RoadParty): Member[] {
  let l = pulled.get(s);
  if (!l) {
    l = [...s.members];
    const free = l.map((m, i) => (m.kind === 'walker' ? i : -1)).filter(i => i >= 0);
    for (const c of s.members) if (c.kind === 'cart' && free.length) { const i = free.shift()!; l[i] = { ...l[i], gap: c.gap - 0.31, lat: c.lat, loaded: false }; }
    pulled.set(s, l);
  }
  return l;
}
/** Somebody on foot or on two wheels, as drawn this frame. */
type Afoot = { kind: 'walker' | 'walkerPack'; x: number; y: number; z: number; yaw: number };

/** Parties on the road at once, people and vehicles drawn at the most, and how far from the camera anything is drawn. */
const CAPS: Record<Quality, { parties: number; shown: number; range: number }> = {
  low: { parties: 3, shown: 14, range: 70 },
  medium: { parties: 7, shown: 30, range: 100 },
  high: { parties: 12, shown: 52, range: 140 },
};
/** Instances reserved per kind in the batch (the most of that kind ever drawn at once). */
const POOL: Record<Kind, number> = {
  sedan: 14, pickup: 12, suv: 10, van: 6, bus: 2, semi: 3, flatbed: 3, tractor: 3, motorcycle: 4, bicycle: 5, military: 10, raider: 8, rv: 3,
  cart: 8,
};
const MAX_LIGHTS = 80;
/** Farthest a stalled car is drawn from the camera uses the same range. Taken-in groups do not leave. */
const STAYS: ReadonlySet<string> = new Set(['take_in', 'trial', 'move_keep', 'move_sell', 'move_lease', 'build_first']);

/** How far before and after a closed lane the traffic changes over (u). */
const WORK_RAMP = 2.2;
interface Live { spec: RoadParty; z: number; speed: number; t: number; fixed?: boolean; fade: number }
/** The same party going the other way, in the other lane (or on the other verge). */
const turned = (p: RoadParty): RoadParty => ({ ...p, dir: -p.dir as 1 | -1, members: p.members.map(m => ({ ...m, lat: -m.lat })) });
const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(0, 0, 0, 'YXZ'), tmpP = new THREE.Vector3(), tmpS = new THREE.Vector3(1, 1, 1), tmpC = new THREE.Color();

/** The same day's traffic, thinner: a share of every class. */
const thinned = (l: TrafficLevel, k: number): TrafficLevel => ({ ...l, motor: l.motor * k, bus: l.bus * k, farm: l.farm * k, cycle: l.cycle * k, convoy: l.convoy * k, wanderers: l.wanderers * k, raiders: l.raiders * k });

function beamTexture(): THREE.CanvasTexture {
  const w = 48, h = 96, c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!, img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = y / (h - 1), u = Math.abs(x / (w - 1) - 0.5) * 2;
    const half = 0.18 + 0.82 * v;
    const a = Math.max(0, 1 - u / half) * Math.pow(1 - v, 1.5) * (0.35 + 0.65 * Math.exp(-v * 9));
    const i = (y * w + x) * 4;
    img.data[i] = 255; img.data[i + 1] = 245; img.data[i + 2] = 215; img.data[i + 3] = Math.round(255 * Math.min(1, a));
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class RoadTraffic {
  private readonly _scene: THREE.Scene;
  private readonly _county: Pick<CountyRoad, 'x' | 'end' | 'side'>;
  private readonly _roadY: (x: number, z: number) => number;
  private readonly _batch: THREE.BatchedMesh;
  private readonly _ids = new Map<Kind, number[]>();
  private readonly _lights: THREE.InstancedMesh;
  private readonly _beamTex: THREE.CanvasTexture;
  private _gateZ = 0;
  private _quality: Quality = 'medium';
  private _seed = -1;
  private _acc = 0;
  private _slot = 0;
  private readonly _slot0: number;
  private _time = 0;
  private readonly _live: Live[] = [];
  private _level: TrafficLevel | null = null;
  private _levelAt = -9;
  private _levelT = -9;
  private _levelPhase = '';
  private _stalledKey = '';
  private _stalled: StalledCar[] = [];
  private _incoming: Live | null = null;
  private _incomingId = '';
  private _tableau: Live | null = null;
  /** The day's real passers-by (sim/roadPassers.ts) and a party stopped at the line for a swap. */
  private readonly _passes = new Map<string, Live>();
  private _hail: Live | null = null;
  /** The roadblock or checkpoint across the county road at the drive (sim/roadPassers.ts `RoadBlock`). */
  private _block: THREE.Group | null = null;
  private _blockKey = '';
  private _tableauId = '';
  /** Animals on the road now (along it): the traffic stops for them (game/wildlife/roadCrossing). */
  private _crossers: ReadonlyArray<{ z: number }> = [];
  private _qaFreeze = false;
  /** This line's frame when it is a corner lot's side road (region/crossroads.ts), how much of the usual traffic it carries, and where its seeded slots start. */
  private readonly _line: { world: (u: number, v: number) => [number, number]; turn: number; share: number; slots: number } | null;
  /** The other line of the crossroads: they keep off each other where they share the road. */
  private _other: RoadTraffic | null = null;
  meet(o: RoadTraffic | null): void { this._other = o; }
  /** Stretches where the far lane (+x) is closed: a roadblock, a checkpoint (game/felt/markPlacement `RoadWork`). */
  private _works: ReadonlyArray<{ z: number; half: number }> = [];
  setWorks(list: ReadonlyArray<{ z: number; half: number }>): void { this._works = list; }
  /** Real visitors stop at this line's gate (a second gate may be the nearer one). */
  private _visitors = true;
  setVisitors(on: boolean): void { this._visitors = on; }
  /** QA / tests: draw this much darkness (0-1) instead of the world's. */
  qaDark: number | null = null;
  /** The people on the road this frame, as figures for the household's layer (people/roadFolk.ts). */
  folk: StaffFigure[] = [];
  private _afoot: Afoot[] = [];
  /** Counts for tests and the census (parties on the road, instances drawn this frame). */
  stats = { parties: 0, drawn: 0, lit: 0, stalled: 0 };

  constructor(scene: THREE.Scene, county: Pick<CountyRoad, 'x' | 'end' | 'side'>, roadY: (x: number, z: number) => number, line: { world: (u: number, v: number) => [number, number]; turn: number; share: number; slots: number } | null = null) {
    this._line = line; this._slot0 = line?.slots ?? 0;
    this._scene = scene; this._county = county; this._roadY = roadY;
    const geos = buildTrafficGeometries();
    const kinds = Object.keys(POOL) as Kind[];
    let verts = 0;
    let tris = 0;
    // (welded, and the paint as 16-bit: a quarter of the memory gone and no color a step off)
    for (const k of kinds) {
      const g = weldExact(compactGeometry(geos[k], undefined, { keepColor: true })), c = g.getAttribute('color') as THREE.BufferAttribute;
      if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));   // (a batch wants all of them indexed or none)
      g.setAttribute('color', new THREE.BufferAttribute(Uint16Array.from(c.array, v => Math.round(Math.min(1, Math.max(0, v)) * 65535)), c.itemSize, true));
      verts += g.attributes.position.count; tris += g.index!.count;
    }
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.12 });
    const total = kinds.reduce((a, k) => a + POOL[k], 0);
    this._batch = new THREE.BatchedMesh(total, verts + 64, tris, mat);
    this._batch.frustumCulled = false; this._batch.perObjectFrustumCulled = false; this._batch.sortObjects = false;
    this._batch.castShadow = false; this._batch.receiveShadow = false;
    this._batch.name = 'road_life'; this._batch.userData = { type: 'roadLife', noSSAO: true };
    tmpM.makeScale(0, 0, 0);
    for (const k of kinds) {
      const gid = this._batch.addGeometry(geos[k]);
      const list: number[] = [];
      for (let i = 0; i < POOL[k]; i++) { const id = this._batch.addInstance(gid); this._batch.setMatrixAt(id, tmpM); this._batch.setColorAt(id, tmpC.set(0xffffff)); this._batch.setVisibleAt(id, false); list.push(id); }
      this._ids.set(k, list);
      geos[k].dispose();
    }
    this._batch.visible = false;
    scene.add(this._batch);
    this._beamTex = beamTexture();
    const lg = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
    const lm = new THREE.MeshBasicMaterial({ map: this._beamTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9, side: THREE.DoubleSide, fog: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this._lights = new THREE.InstancedMesh(lg, lm, MAX_LIGHTS);
    this._lights.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this._lights.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_LIGHTS * 3), 3);
    this._lights.count = 0; this._lights.frustumCulled = false; this._lights.castShadow = false; this._lights.receiveShadow = false; this._lights.renderOrder = 4;
    this._lights.visible = false; this._lights.name = 'road_life_lights'; this._lights.userData = { type: 'roadLife', noSSAO: true };
    scene.add(this._lights);
  }

  /** The animals on the carriageway or its shoulder (WildlifeRenderer.roadCrossers): cars and trucks slow and stop short of them. */
  setCrossers(list: ReadonlyArray<{ z: number }>): void { this._crossers = list; }
  /** Stats for tests and the census: vehicles held for an animal this frame. */
  held = 0;
  setQuality(q: Quality): void { this._quality = q; }
  /** The z of the gate: parties are played this far either side of it, and the tableau of a real arrival stands here. */
  setGate(z: number): void { this._gateZ = z; }
  /** QA: a car moving along the road from z in direction dir (it obeys the other traffic and the animals on the road). */
  qaDrive(kind: MemberKind, z: number, dir: 1 | -1, speed = 1.6): void {
    const member: Member = { kind, gap: 0, lat: -dir * LANE, tint: 0.3, riders: 0, loaded: false };
    this._live.push({ spec: { id: `qa:${this._live.length}`, cls: 'traffic', dir, speed, members: [member], lights: false, heads: 1 }, z, speed, t: 0, fade: 1 });
  }
  /** QA: stop spawning and moving (the parties already on the road stay where they are). */
  freeze(on: boolean): void { this._qaFreeze = on; }
  /** QA: clear the road and put these parties on it, `z` is the lead's position. */
  qaSet(list: Array<{ spec: RoadParty; z: number }>): void {
    this._live.length = 0;
    for (const p of list) this._live.push({ spec: p.spec, z: p.z, speed: 0, t: 0, fixed: true, fade: 1 });
    this._qaFreeze = true;
  }

  private _ctx(game: GameState, hour: number): TrafficCtx { return trafficCtx(game, hour); }

  private _at(z: number, lat: number): { x: number; z: number; y: number; yaw: number; pitch: number } {
    // (the way round a T junction is a turn of the same line: region/countyRoad `roadAt`)
    const [ax, az] = roadAt(this._county, z - 0.5), [bx, bz] = roadAt(this._county, z + 0.5), [mx, mz] = roadAt(this._county, z), len = Math.hypot(bx - ax, bz - az) || 1, tx = (bx - ax) / len, tz = (bz - az) / len;
    const x = mx + lat * tz, zz = mz - lat * tx;
    if (this._line) {
      // (planned in the turned frame of the side road, drawn in the world)
      const w = this._line.world, [px, pz] = w(x, zz), [ax2, az2] = w(mx + 0.3 * tx, mz + 0.3 * tz), [bx2, bz2] = w(mx - 0.3 * tx, mz - 0.3 * tz);
      return { x: px, z: pz, y: this._roadY(px, pz), yaw: Math.atan2(tx, tz) + this._line.turn, pitch: -Math.atan2(this._roadY(ax2, az2) - this._roadY(bx2, bz2), 0.6) };
    }
    return { x, z: zz, y: this._roadY(x, zz), yaw: Math.atan2(tx, tz), pitch: -Math.atan2(this._roadY(mx + 0.3 * tx, mz + 0.3 * tz) - this._roadY(mx - 0.3 * tx, mz - 0.3 * tz), 0.6) };
  }

  private _pose(kind: MemberKind, x: number, z: number, yaw: number): VehiclePose { const b = wheelBase(0.31, LENGTH[kind]); return fitVehiclePose(this._roadY, x, z, yaw, b.hx, b.hz, 0.5); }

  update(dt: number, game: GameState, speedK: number, cam: { x: number; z: number }, dark: number): void {
    if (game.seed !== this._seed) { this._seed = game.seed; this._live.length = 0; this._slot = 0; this._acc = 0; this._incoming = this._tableau = this._hail = null; this._passes.clear(); this._incomingId = this._tableauId = ''; }
    const k = Math.min(4, Math.max(0, speedK));
    const w = dt * k;
    this._time += dt;
    const hour = hourOf(game.clock.t);
    const cap = CAPS[this._quality];
    const night = this.qaDark ?? dark;
    if (!this._level || this._time - this._levelAt > 0.5 || Math.abs(game.clock.t - this._levelT) > 0.02 || game.disaster.phase !== this._levelPhase) { this._level = trafficLevel(this._ctx(game, hour)); this._levelAt = this._time; this._levelT = game.clock.t; this._levelPhase = game.disaster.phase; }
    const level = this._level;
    // (a dead-end road: whoever lives down there starts out from its end, and goes in there)
    const end = this._county.end, deadZ = end?.kind === 'dead' ? end.z : null, zLo = deadZ !== null && end!.dir < 0 ? deadZ + 4 : this._gateZ - WINDOW, zHi = deadZ !== null && end!.dir > 0 ? deadZ - 4 : this._gateZ + WINDOW;
    // spawn
    if (!this._qaFreeze) {
      this._acc += w;
      let guard = 0;
      while (this._acc >= SLOT && guard++ < 8) {
        this._acc -= SLOT; this._slot++;
        if (this._live.filter(l => !l.fixed || !l.spec.encounter).length >= cap.parties) continue;
        const ctx = this._ctx(game, hour);
        const spec = spawnFor(ctx, this._slot0 + this._slot, this._line ? thinned(level, this._line.share) : level);
        // once the world has ended the busy classes are real events, scheduled by the sim (they come through `_encounters`)
        if (spec && simHandles(ctx) && REAL_CLASSES.has(spec.cls)) continue;
        if (spec) this._live.push({ spec, z: spec.dir > 0 ? zLo - 4 : zHi + 4, speed: spec.speed, t: 0, fade: 1 });
      }
      this._follow(w);
    }
    // the real encounters
    this._encounters(game, w, night);
    // stalled
    const stalledN = this._line ? 0 : Math.min(level.stalled, this._quality === 'low' ? 3 : 7);
    const sk = `${game.seed}|${stalledN}|${Math.round(this._gateZ)}|${this._works.map(o => o.z.toFixed(1)).join()}`;
    if (sk !== this._stalledKey) { this._stalledKey = sk; this._stalled = stalledCars(game.seed, stalledN, zLo, zHi, this._gateZ).filter(c => !this._works.some(o => Math.abs(c.z - o.z) < o.half + LENGTH[c.kind] + WORK_RAMP)); }
    this._draw(cap, cam, night, level.lightsOk);
  }

  /** Build or remove the barrier / checkpoint across the road at the gate. Primitives only, merged per material (a handful of draw calls). */
  private _syncBlock(b: { kind: string } | null): void {
    const key = b ? `${b.kind}|${Math.round(this._gateZ)}` : '';
    if (key === this._blockKey) return;
    this._blockKey = key;
    if (this._block) { this._scene.remove(this._block); this._block.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); }); this._block = null; }
    if (!b) return;
    const g = new THREE.Group(); g.name = 'road_block'; g.userData = { type: 'roadBlock', noSSAO: true };
    const mat = (c: number) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, metalness: 0.05 });
    const orange = mat(0xe8742a), white = mat(0xeeeeee), red = mat(0xb3281f), wood = mat(0x8a6a44), dark = mat(0x3b3f3a), glass = mat(0x9db8c4);
    const box = (m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = false; g.add(o); return o; };
    // the road here: centre line, +x across it (the lanes lie either side); everything sized to the 0.65 lane, person 0.28, rail height 0.17
    const half = 0.62;
    if (b.kind === 'barrier') {
      // two sawhorses with striped rails, a chain between, a stop sign on a post
      for (const x of [-0.32, 0.32]) {
        box(orange, 0.5, 0.03, 0.025, x, 0.15, 0); box(white, 0.5, 0.03, 0.025, x, 0.115, 0);
        for (const s of [-0.22, 0.22]) box(wood, 0.025, 0.17, 0.025, x + s, 0.085, 0);
      }
      box(dark, 0.24, 0.006, 0.006, 0, 0.13, 0);
      box(wood, 0.02, 0.34, 0.02, half - 0.06, 0.17, 0.06); box(red, 0.12, 0.12, 0.012, half - 0.06, 0.32, 0.06);
    } else {
      // a boom gate across the road, a guard booth at the verge with a window and roof, a stop sign, cones
      box(dark, 0.06, 0.2, 0.06, -half, 0.1, 0);
      for (let i = 0; i < 6; i++) box(i % 2 ? white : red, (2 * half - 0.06) / 6, 0.03, 0.03, -half + 0.03 + (i + 0.5) * (2 * half - 0.06) / 6, 0.2, 0);
      box(dark, 0.04, 0.17, 0.04, half, 0.085, 0);
      box(white, 0.26, 0.2, 0.26, half + 0.28, 0.1, -0.05); box(dark, 0.3, 0.025, 0.3, half + 0.28, 0.215, -0.05); box(glass, 0.18, 0.07, 0.01, half + 0.28, 0.13, -0.18);
      box(wood, 0.02, 0.36, 0.02, -half - 0.1, 0.18, 0.1); box(red, 0.13, 0.13, 0.012, -half - 0.1, 0.34, 0.1);
      for (const x of [-0.3, 0.3]) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.09, 8), orange); c.position.set(x, 0.045, 0.14); g.add(c); }
    }
    this._block = g;
    this._scene.add(g);
    this._placeBlock();
  }

  private _placeBlock(): void {
    if (!this._block) return;
    const a = this._at(this._gateZ, 0);
    this._block.position.set(a.x, a.y, a.z);
    this._block.rotation.set(0, a.yaw, 0);
  }

  /** Cars keep a gap behind the one ahead in their lane; everything else just goes. */
  private _follow(w: number): void {
    this.held = 0;
    const lanes = this._live.filter(l => !l.fixed && Math.abs(l.spec.members[0].lat) < 0.3);
    const rivals = this._other ? this._other._bodies() : [];
    for (const a of this._live) {
      if (a.fixed) continue;
      let v = a.spec.speed;
      if (Math.abs(a.spec.members[0].lat) < 0.3) {
        for (const b of lanes) {
          if (b === a || b.spec.dir !== a.spec.dir) continue;
          const ahead = (b.z - a.z) * a.spec.dir;
          if (ahead <= 0) continue;
          // (room to the tail ahead; a fast-forward step never carries a car through the tractor it has caught up with)
          const rear = ahead - this._extent(b.spec) - LENGTH[a.spec.members[0].kind] / 2;
          v = Math.min(v, b.speed * (rear < 0.3 ? 0.3 : 0.95) + Math.max(0, rear - 0.6) / Math.max(w, 1e-3));
        }
      }
      // the corner of a T: a rig 40 or 60 ft long swings across both lanes, so whoever meets it there waits short of the corner until it is round
      const T = this._county.end;
      if (T?.kind === 'tee') for (const b of lanes) {
        if (b.spec.dir === a.spec.dir) continue;
        const la = this._extent(a.spec), lb = this._extent(b.spec), nose = (l: Live) => (T.z - l.z) * l.spec.dir;   // (to the corner; negative past it)
        // (where each waits: farther back the longer it is, so its front bumper and not its middle is clear of the one coming round, and more so when both are long)
        const line = (l: Live) => 3 + Math.max(0, LENGTH[l.spec.members[0].kind] / 2 - 0.5) + (Math.min(la, lb) >= 1.8 ? 1 : 0), A = line(a), B = line(b);
        if (Math.max(la, lb) < 1.8 || nose(a) < A || nose(a) > A + 0.6 + a.spec.speed * w) continue;
        // (each way round has its own right of way: the one already in the corner, else the one leaving the county road)
        if ((nose(b) < B && nose(b) > -3 - lb) || (nose(b) >= B && nose(b) < B + 0.6 + b.spec.speed * w && b.spec.dir === T.dir)) v = 0;
      }
      // an animal on the road ahead: slow, and stop short of it until it is across
      if (this._crossers.length && Math.abs(a.spec.members[0].lat) < 0.9) {
        const nose = LENGTH[a.spec.members[0].kind] / 2;
        for (const c of this._crossers) {
          const ahead = (c.z - a.z) * a.spec.dir - nose;
          const y = yieldSpeed(ahead, a.spec.speed);
          if (y < v) { v = y; if (y === 0) this.held++; }
        }
      }
      if (rivals.length && Math.abs(a.spec.members[0].lat) < 0.3) v = this._yield(a, v, w, rivals);
      if (this._works.length && Math.abs(a.spec.members[0].lat) < 0.3 && this._holdAtWorks(a, w)) v = 0;
      a.speed = v;
      a.z += a.spec.dir * v * w / roadStretch(this._county, a.z);   // (along the road: on a bend that is less along z)
      a.t += w;
    }
    for (let i = this._live.length - 1; i >= 0; i--) {
      const l = this._live[i];
      if (l.fixed) continue;
      const out = (l.z - this._gateZ) * l.spec.dir;
      if (out > WINDOW + 8 + this._extent(l.spec) || (l.spec.dir === this._deadEnd.end?.dir && pastRoadEnd(this._deadEnd, l.z - l.spec.dir * this._extent(l.spec)))) this._live.splice(i, 1);
    }
  }

  /** A crew is on the road it will come in by (sim/roadSide.ts `raidRoad`, the draw the fight uses); a visitor takes the gate nearer the house. */
  private _comesHere(game: GameState, e: { id: string; kind: string }): boolean {
    if (!RAID_LIKE.has(e.kind)) return this._visitors;
    if (this._drawn.id !== e.id) this._drawn = { id: e.id, side: raidRoad(game, e.id).id === 'side' };   // (asked every frame: read once a crew)
    return this._drawn.side === !!this._line;
  }
  private _drawn = { id: '', side: false };
  /** A crew on the side road comes from its country end, not round the crossroads. */
  private _fromCountry(p: RoadParty, kind: string): RoadParty { const e = this._line && RAID_LIKE.has(kind) ? this._county.end : null; return e && p.dir === -e.dir ? turned(p) : this._openWay(p); }

  /** The vehicles of this line that move in a lane, in the world: where each is, which way it heads, half its length, how fast it goes (the other line keeps off them). */
  private _bodies(): Array<{ x: number; z: number; hx: number; hz: number; half: number; speed: number }> {
    const out: Array<{ x: number; z: number; hx: number; hz: number; half: number; speed: number }> = [];
    for (const l of this._live) if (!l.fixed) for (const m of l.spec.members) {
      if (Math.abs(m.lat) > 0.3) continue;
      const a = this._at(l.z - l.spec.dir * m.gap / roadStretch(this._county, l.z), m.lat), k = l.spec.dir;
      out.push({ x: a.x, z: a.z, hx: Math.sin(a.yaw) * k, hz: Math.cos(a.yaw) * k, half: LENGTH[m.kind] / 2, speed: l.speed });
    }
    return out;
  }
  /**
   * The crossroads with the other line, for a party whose nose is about to go on at speed `v`: behind another line's vehicle in the same lane it keeps its
   * distance; the county road gives way only to a vehicle already in the corner, and the side road waits short of it until nothing on the county road is near.
   */
  private _yield(a: Live, v: number, w: number, rivals: ReturnType<RoadTraffic['_bodies']>): number {
    const m = a.spec.members[0], p = this._at(a.z, m.lat), k = a.spec.dir, hx = Math.sin(p.yaw) * k, hz = Math.cos(p.yaw) * k, half = LENGTH[m.kind] / 2;
    const side = this._line ? this : this._other!, T = side._county.end!, C = side._line!.world(side._county.x(T.z), T.z);
    for (const o of rivals) {
      const dx = o.x - p.x, dz = o.z - p.z, ahead = dx * hx + dz * hz, off = Math.abs(dx * hz - dz * hx);
      if (ahead > 0 && off < 0.3 && o.hx * hx + o.hz * hz > 0.6) { const rear = ahead - o.half - half; v = Math.min(v, o.speed * (rear < 0.3 ? 0.3 : 0.95) + Math.max(0, rear - 0.6) / Math.max(w, 1e-3)); }
    }
    if (this._line) {
      const nose = (T.z - a.z) * k, line = 3 + Math.max(0, half - 0.5);   // (to the corner; negative past it)
      if (nose >= line && nose <= line + 0.6 + a.spec.speed * w && rivals.some(o => { const cx = C[0] - o.x, cz = C[1] - o.z, d = Math.hypot(cx, cz), to = cx * o.hx + cz * o.hz; return d < 4 + o.half || (to > 0 && to < 4 + o.half + o.speed * 3.5); })) return 0;
    } else {
      const cx = C[0] - p.x, cz = C[1] - p.z, to = cx * hx + cz * hz;
      // (only for one that crosses its way: one going the same way is followed, above)
      if (to - half > 1.6 && to - half < 2.4 + a.spec.speed * w && rivals.some(o => Math.hypot(C[0] - o.x, C[1] - o.z) < 1.8 + o.half && Math.abs(o.hx * hx + o.hz * hz) < 0.95)) return 0;
    }
    return v;
  }

  /** QA and tests: every vehicle, walker and rider drawn this frame, where it stands and which way it points (0 = +z, clockwise as `rotation.y`). */
  drawnNow(): Array<{ kind: MemberKind | 'walkerPack'; x: number; y: number; z: number; yaw: number }> {
    const out: Array<{ kind: Kind | 'walker' | 'walkerPack'; x: number; y: number; z: number; yaw: number }> = [...this._afoot];
    for (const [kind, n] of this._lastUsed) for (let i = 0; i < n; i++) {
      const e = this._batch.getMatrixAt(this._ids.get(kind)![i], tmpM).elements;
      out.push({ kind, x: e[12], y: e[13], z: e[14], yaw: Math.atan2(e[8], e[10]) });
    }
    return out;
  }

  /** QA: where the dead cars stand (world x, z). */
  stalledAt(): Array<{ x: number; z: number }> { return this._stalled.map(c => { const a = this._at(c.z, c.lat); return { x: a.x, z: a.z }; }); }

  /** The county road's end where it is a dead end (nothing stands or drives past it). */
  private get _deadEnd(): Pick<CountyRoad, 'end'> { const e = this._county.end; return { end: e?.kind === 'dead' ? e : null }; }
  /** A party with business here comes in by the open end of a dead-end road. */
  private _openWay(p: RoadParty): RoadParty { const e = this._deadEnd.end; return e && p.dir === -e.dir ? turned(p) : p; }

  private _extent(p: RoadParty): number { return p.members.reduce((a, m) => Math.max(a, m.gap + LENGTH[m.kind]), 0); }

  private _encounters(game: GameState, w: number, night: number): void {
    void night;
    const t = game.clock.t, g = game.gate;
    // a raid on its way: the crew is on the road, nearer the gate as its hour comes
    const inc = g.incoming;
    if (inc && !g.pending && this._comesHere(game, inc.e)) {
      if (this._incomingId !== inc.e.id || !this._incoming) { this._incomingId = inc.e.id; this._incoming = { spec: this._fromCountry(partyForEncounter(inc.e, game.seed), inc.e.kind), z: 0, speed: 0, t: 0, fixed: true, fade: 0 }; }
      const d = approachDistance(t, inc.from ?? inc.e.day - 0.25, inc.at);
      const s = this._incoming.spec;
      this._incoming.z = this._gateZ - s.dir * Math.min(d, APPROACH);
      this._incoming.fade = Number.isFinite(d) ? 1 : 0;
      this._incoming.t += w;
    } else { this._incoming = null; this._incomingId = ''; }
    // the day's real passers-by: each crosses the stretch of road the world shows around the hour it is abreast of the gate
    const road = game.road;
    if (road) {
      const seen = new Set<string>();
      for (const p of road.passes) {
        if (!!p.side !== !!this._line) continue;
        const away = (t - p.at) / LEAD;
        // one that turned up the drive or stopped for a swap is not drawn going on past
        const back = p.fate === 'turned' || p.fate === 'blocked';
        if (Math.abs(away) > 1 || (p.fate === 'stopped' && away >= 0)) continue;
        seen.add(p.id);
        let l = this._passes.get(p.id);
        const want = back && away >= 0 ? -p.party.dir as 1 | -1 : p.party.dir;
        if (!l || l.spec.dir !== want) { l = { spec: want === p.party.dir ? p.party : turned(p.party), z: 0, speed: 0, t: l?.t ?? 0, fixed: true, fade: 1 }; this._passes.set(p.id, l); }
        // a party turned back at the block drives or walks back the way it came
        l.z = back && away >= 0 ? this._gateZ - p.party.dir * away * APPROACH : this._gateZ + p.party.dir * away * APPROACH;
        l.t += w;
      }
      for (const id of [...this._passes.keys()]) if (!seen.has(id)) this._passes.delete(id);
      const h = road.hail;
      if (h && h.pass.endsWith('s') === !!this._line) { if (!this._hail || this._hail.spec.id !== h.party.id) this._hail = { spec: h.party, z: this._gateZ, speed: 0, t: 0, fixed: true, fade: 1 }; this._hail.t += w; }
      else this._hail = null;
    } else { this._passes.clear(); this._hail = null; }
    this._syncBlock(this._line ? null : game.road?.block ?? null);
    // someone at the gate now (anything but a raid, which the cutscene plays): the party stands on the road outside it
    const pe = g.pending;
    if (pe && !hasCutscene(pe) && !RAID_LIKE.has(pe.kind) && this._visitors) {
      if (this._tableauId !== pe.id || !this._tableau) { this._tableauId = pe.id; this._tableau = { spec: this._openWay(partyForEncounter(pe, game.seed)), z: this._gateZ, speed: 0, t: 0, fixed: true, fade: 1 }; }
      this._tableau.t += w;
    } else if (this._tableau) {
      // they are gone from the gate: unless the family took them in, they go on their way
      const last = g.history[g.history.length - 1];
      const stays = !!last && STAYS.has(last.stance);
      // (on a dead-end road they came by the open end, and there is only the one way back)
      if (!stays && !this._qaFreeze) { const sp = this._deadEnd.end ? turned(this._tableau.spec) : this._tableau.spec; this._live.push({ spec: { ...sp, id: sp.id + ':leave', encounter: undefined }, z: this._gateZ, speed: sp.speed, t: 0, fade: 1 }); }
      this._tableau = null; this._tableauId = '';
    }
  }

  private _draw(cap: { parties: number; shown: number; range: number }, cam: { x: number; z: number }, night: number, lightsOk: boolean): void {
    const used = new Map<Kind, number>();
    let shown = 0, nLights = 0;
    const lit = night > 0.25;
    const pools = this._ids;
    this.folk = []; this._afoot = [];
    const person = (id: string, s: RoadParty, how: Going, pack: boolean, x: number, y: number, z: number, yaw: number, along: number, scale = 1): boolean => {
      if (shown >= cap.shown) return false;
      shown++;
      this.folk.push(roadFigure(id, s.cls === 'raiders' ? 'scavenger' : s.cls === 'convoy' ? 'militia' : 'neighbor', how, pack, x, y, z, yaw, along, scale));
      return true;
    };
    const put = (kind: Kind, x: number, y: number, z: number, yaw: number, pitch: number, col: number, roll = 0, scale = 1): boolean => {
      const n = used.get(kind) ?? 0;
      const ids = pools.get(kind)!;
      if (n >= ids.length || shown >= cap.shown) return false;
      used.set(kind, n + 1); shown++;
      tmpE.set(pitch, yaw, roll);
      tmpQ.setFromEuler(tmpE);
      tmpP.set(x, y, z); tmpS.setScalar(scale);
      tmpM.compose(tmpP, tmpQ, tmpS);
      this._batch.setMatrixAt(ids[n], tmpM);
      this._batch.setColorAt(ids[n], tmpC.set(col));
      this._batch.setVisibleAt(ids[n], true);
      return true;
    };
    const lamp = (x: number, y: number, z: number, yaw: number, front: boolean, scale: number): void => {
      if (nLights >= MAX_LIGHTS) return;
      tmpE.set(0, yaw + (front ? 0 : Math.PI), 0); tmpQ.setFromEuler(tmpE);
      tmpP.set(x, y + 0.03, z);
      tmpS.set(front ? 0.62 * scale : 0.22, 1, front ? 2.2 * scale : 0.34);
      tmpM.compose(tmpP, tmpQ, tmpS);
      this._lights.setMatrixAt(nLights, tmpM);
      this._lights.setColorAt(nLights, front ? tmpC.set(0xfff0c8) : tmpC.set(0xff2a1a));
      nLights++;
    };
    const near = (x: number, z: number) => Math.hypot(x - cam.x, z - cam.z) < cap.range;
    const drawParty = (l: Live, parked: boolean, shy: boolean): void => {
      const s = l.spec, dir = s.dir;
      const lightsOn = s.lights && lit && (lightsOk || !!s.encounter);
      withPullers(s).forEach((m: Member, i) => {
        const gap = parked ? 1.5 + m.gap : m.gap;
        const z = l.z - dir * gap / roadStretch(this._county, l.z);
        if (pastRoadEnd(this._deadEnd, z)) return;   // (each by itself: the tail of a convoy starting out from a dead end is not yet on the road)
        const kind = m.kind;
        let lat = m.lat;
        if (parked) lat = kind === 'walker' || kind === 'cart' ? -VERGE + (m.lat > 0 ? 0 : 0.02) * 0 + ((i % 3) - 1) * 0.07 : -SHOULDER;   // (a car pulls right off the lane: nearer in the passing traffic went through its side)
        else lat += this._swerve(z, lat, kind);
        const a = this._at(z, lat), lift = crownLift(lat, ROAD_W);
        a.y += lift;
        if (!near(a.x, a.z)) return;
        const walking = kind === 'walker' || kind === 'cart';
        const yaw = a.yaw + (dir < 0 ? Math.PI : 0) + (parked && walking ? (i % 2 ? 1.2 : -1.3) : 0);
        const pitch = dir < 0 ? -a.pitch : a.pitch;
        const fade = shy ? l.fade : 1;
        if (fade <= 0.01) return;
                const who = `${s.id}:${i}`, went = z * dir + 500;
        if (kind === 'walker') {
          if (person(who, s, parked ? 'stand' : 'walk', !!m.loaded, a.x, a.y, a.z, yaw, went, fade < 1 ? fade : 1)) this._afoot.push({ kind: m.loaded ? 'walkerPack' : 'walker', x: a.x, y: a.y, z: a.z, yaw });
          return;
        }
        const col = this._color(kind, s, m);
        // (four wheels on the road as it is drawn: a rig 60 ft long pitched by the slope at its middle stood with its tail in the air)
        const four = !walking && kind !== 'bicycle' && kind !== 'motorcycle' ? this._pose(kind, a.x, a.z, yaw) : null;
        if (four) a.y = four.y + lift;
        if (!put(kind, a.x, a.y, a.z, yaw, four ? four.pitch : pitch, col, four ? four.roll : 0, fade < 1 ? fade : 1)) return;
        if (kind === 'bicycle' || kind === 'motorcycle') person(who, s, 'ride', !!m.loaded, a.x, a.y, a.z, yaw, kind === 'motorcycle' ? 0 : went, fade < 1 ? fade : 1);
        // people riding in the bed
        if (m.riders > 0 && kind !== 'military' && kind !== 'bus') {
          for (let r = 0; r < m.riders; r++) {
// (the first two with their backs to the cab, the rest between them against the tailgate)
            const back = r < 2, bz = back ? -0.17 : -0.35, bx = back ? (r ? 0.085 : -0.085) : 0, cy = Math.cos(yaw), sy = Math.sin(yaw), bed = kind === 'flatbed' ? 0.2 : 0.17;
            const px = a.x + bx * cy + bz * sy, pz = a.z - bx * sy + bz * cy, py = a.y + bed, face = back ? yaw + Math.PI : yaw;
            if (r < 3 && person(`${who}:${r}`, s, 'sit', false, px, py, pz, face, 0)) this._afoot.push({ kind: 'walkerPack', x: px, y: py, z: pz, yaw: face });
          }
        }
        if (lightsOn && !walking && kind !== 'bicycle' && kind !== 'tractor' || (lightsOn && kind === 'tractor')) {
          const half = LENGTH[kind] / 2;
          const fx = a.x + Math.sin(yaw) * half, fz = a.z + Math.cos(yaw) * half;
          lamp(fx, a.y, fz, yaw, true, kind === 'semi' || kind === 'bus' ? 1.2 : kind === 'motorcycle' ? 0.55 : 1);
          if (kind !== 'motorcycle') lamp(a.x - Math.sin(yaw) * half, a.y, a.z - Math.cos(yaw) * half, yaw, false, 1);
        }
      });
    };
    // reset the pools
    const prev = this._lastUsed;
    for (const [kind, n] of prev) { const ids = pools.get(kind)!; for (let i = 0; i < n; i++) this._batch.setVisibleAt(ids[i], false); }
    for (const l of this._live) drawParty(l, false, false);
    for (const l of this._passes.values()) drawParty(l, false, false);
    if (this._hail) drawParty(this._hail, true, false);
    if (this._incoming) drawParty(this._incoming, false, true);
    if (this._tableau) drawParty(this._tableau, true, false);
    // the dead cars
    for (const c of this._stalled) {
      const a = this._at(c.z, c.lat);
      if (c.kind === 'walker' || !near(a.x, a.z)) continue;
      const kind = c.kind, f = this._pose(kind, a.x, a.z, a.yaw + c.yaw);
      put(kind, a.x, f.y + crownLift(c.lat, ROAD_W), a.z, a.yaw + c.yaw, f.pitch, TINTED.has(c.kind) ? (c.kind === 'semi' ? 0xffffff : PAINT[Math.floor(c.tint * PAINT.length) % PAINT.length]) : 0xffffff, f.roll);
    }
    this._lastUsed = used;
    this._batch.visible = used.size > 0;
    this._lights.count = nLights;
    this._lights.visible = nLights > 0;
    if (nLights) { this._lights.instanceMatrix.needsUpdate = true; if (this._lights.instanceColor) this._lights.instanceColor.needsUpdate = true; (this._lights.material as THREE.MeshBasicMaterial).opacity = Math.min(0.95, 0.35 + night); }
    this.stats = { parties: this._live.length + this._passes.size + (this._hail ? 1 : 0) + (this._incoming ? 1 : 0) + (this._tableau ? 1 : 0), drawn: shown, lit: nLights, stalled: this._stalled.length };
  }
  private _lastUsed = new Map<Kind, number>();

  /**
   * One lane past a roadblock: whoever is in it goes on; whoever comes the other way waits short of it. With nobody in it the open lane has the way, and the
   * closed one goes when it can be through before the next car gets there. Parties that keep a time (a raid's crew, the day's passers-by) wait for nobody and are waited for.
   */
  private _holdAtWorks(a: Live, w: number): boolean {
    const span = (l: Live): { nose: number; tail: number } => { const k = roadStretch(this._county, l.z); return { nose: l.z + l.spec.dir * LENGTH[l.spec.members[0].kind] / 2 / k, tail: l.z - l.spec.dir * this._extent(l.spec) / k }; };
    const dir = a.spec.dir, me = span(a), k = roadStretch(this._county, a.z);
    for (const o of this._works) {
      const R = o.half + WORK_RAMP + 0.4, d = ((o.z - dir * R) - me.nose) * dir;   // (to the line it waits at)
      if (d < 0 || d > 0.6 + a.spec.speed * w / k) continue;
      for (const b of [...this._live, ...this._passes.values(), ...(this._incoming ? [this._incoming] : [])]) {
        if (b === a || b.spec.dir === dir || !b.spec.members.some(m => Math.abs(m.lat) < 0.3)) continue;
        const q = span(b), to = ((o.z + dir * R) - q.nose) * -dir, past = ((o.z - dir * R) - q.tail) * -dir;   // (how far it has to its own line; whether its tail is still to come out this side)
        if (past <= 0) continue;
        if (to < 0) return true;
        const speed = b.fixed ? 8 : b.spec.speed;
        // (the closed lane is the +x one: whoever heads toward -z has it)
        if ((dir < 0 || b.fixed) && to < speed * ((2 * R + this._extent(a.spec)) / Math.max(0.3, a.spec.speed) + 0.8)) return true;
      }
    }
    return false;
  }

  /** What moves goes around a dead car standing in its way: a car into the other lane, somebody on the verge into the lane beside it. */
  private _swerve(z: number, lat: number, kind: MemberKind): number {
    const verge = Math.abs(lat) > 0.3;
    // past a roadblock everything on wheels takes the open lane, a little in from its edge; whoever walks the closed verge crosses to that edge
    let f = 0;
    for (const o of this._works) { const d = Math.max(0, Math.abs(z - o.z) - o.half - LENGTH[kind] / 2) / WORK_RAMP; if (d < 1) f = Math.max(f, 1 - d * d * (3 - 2 * d)); }
    const wheels = Math.abs(lat) < 0.3, around = f * (wheels ? -0.19 - lat : lat > 0 ? -0.5 - lat : 0);
    if (f > 0) return around;
    let best = 0;
    for (const c of this._stalled) {
      if (Math.sign(c.lat) !== Math.sign(lat) || Math.abs(c.lat) > 0.3 !== verge) continue;
      const clear = (LENGTH[c.kind] + LENGTH[kind]) / 2 + 0.15, d = Math.max(0, Math.abs(z - c.z) - clear) / 1.8;
      if (d < 1) best = Math.max(best, 1 - d * d * (3 - 2 * d));
    }
    return -Math.sign(lat) * 0.48 * best;
  }

  private _color(kind: MemberKind, s: RoadParty, m: Member): number {
    if (kind === 'raider') return RAIDER_PAINT[Math.floor(m.tint * RAIDER_PAINT.length) % RAIDER_PAINT.length];
    if (s.cls === 'hazmat' && TINTED.has(kind)) return 0xe8e6dc;
    if (TINTED.has(kind)) return PAINT[Math.floor(m.tint * PAINT.length) % PAINT.length];
    return 0xffffff;
  }

  /** Test hook: the cap on shown people never exceeds what the encounter says. */
  static readonly MAX_SHOWN = MAX_SHOWN;

  dispose(): void {
    this._syncBlock(null);
    this._scene.remove(this._batch); this._scene.remove(this._lights);
    this._batch.dispose(); this._lights.geometry.dispose(); (this._lights.material as THREE.Material).dispose(); this._beamTex.dispose();
    (this._batch.material as THREE.Material).dispose();
  }
}
