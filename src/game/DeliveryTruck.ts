/**
 * The delivery truck: when an order is delivered the lumber-yard flatbed
 * drives up the county road, turns in at the gate, unloads at the yard (the
 * load then shows in the stockpile) and drives off north. Visual only; runs
 * in real time (a little faster at fast-forward). One truck at a time,
 * further loads queue.
 */
import { yieldSpeed } from './wildlife/roadCrossing';
import * as THREE from 'three';
import { buildTruck } from './props/truckGeometry';
import { buildStockpile } from './props/stockpileGeometry';
import { emptyStock, type Stock } from '../sim/materials';
import type { OrderLine } from '../sim/state';
import { lineLength, type Pt } from './region/access';
import { inCorridorAt, sampleRoute } from './paths/deckWalk';
import { fitVehiclePose } from './props/vehiclePose';
import type { Wp } from './paths/linkRoute';
import { drivablePrefix } from './paths/groundMovers';

type Phase = 'in' | 'unload' | 'out';

/** Truck body in its own frame (front +z): half width and the rear and front reach, with a small margin (props/truckGeometry). */
const T_HW = 0.24, T_BACK = -0.55, T_FRONT = 0.7;
/** The furthest the stop is pulled back from the end of the drive to clear a building, a porch or a deck (world units). */
const PARK_BACK_MAX = 6;

/** Does a truck standing at the end of `route`, facing along its last leg, overlap anything `solid` calls solid (nose, tail, and the corners between)? */
export function truckHits(route: readonly Wp[], solid: (x: number, z: number) => boolean): boolean {
  const n = route.length;
  if (n < 2) return false;
  const [x, z] = route[n - 1], dx0 = x - route[n - 2][0], dz0 = z - route[n - 2][1], l = Math.hypot(dx0, dz0) || 1, fx = dx0 / l, fz = dz0 / l;
  for (let a = T_BACK; a <= T_FRONT + 1e-6; a += 0.15) for (const side of [-T_HW, 0, T_HW]) if (solid(x + fx * a - fz * side, z + fz * a + fx * side)) return true;
  return false;
}

/** The route with its last `back` units cut off (the last point moves back along the way). */
export function pullBack(route: readonly Wp[], back: number): Wp[] {
  const out = route.map(p => [...p] as unknown as Wp);
  let left = back;
  while (out.length > 2) {
    const a = out[out.length - 1], b = out[out.length - 2], seg = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (seg > left) { const k = left / seg; out[out.length - 1] = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, ...(a.length > 2 ? [a[2]] : [])] as unknown as Wp; return out; }
    left -= seg; out.pop();
  }
  return out;
}

/** Park the truck clear: pull the stop back along the drive until its body touches nothing solid (it stays at the end when nothing helps within `PARK_BACK_MAX`). */
export function parkClear(route: readonly Wp[], solid: (x: number, z: number) => boolean): Wp[] {
  if (!truckHits(route, solid)) return route.slice();
  for (let b = 0.3; b <= PARK_BACK_MAX; b += 0.3) { const r = pullBack(route, b); if (!truckHits(r, solid)) return r; }
  return route.slice();
}

/** Wheel contact points of the truck (props/truckGeometry): half the track and half the axle spread, front axle to the rear tandem. */
const TRUCK_WHEEL_HX = 0.165, TRUCK_WHEEL_HZ = 0.445;

export class DeliveryTruck {
  private readonly _truck: THREE.Group;
  private readonly _scene: THREE.Scene;
  private _load: THREE.Group | null = null;
  private readonly _queue: OrderLine[][] = [];
  private _cur: { lines: OrderLine[]; phase: Phase; d: number; t: number; wait?: number; waited?: boolean } | null = null;
  /** A dome's vehicle port on the way: the truck waits `s` seconds at its outer gate while the lock cycles (sim/dome/vehiclePort `portCycleSeconds`), each way. */
  private _lock: { x: number; z: number; s: number } | null = null;
  private _lockIn = Infinity;
  private _lockOut = Infinity;
  setLock(l: { x: number; z: number; s: number } | null): void {
    if (this._cur || this._held) return;
    this._lock = l; this._lay();
  }
  private _lockAt(path: readonly Wp[]): number {
    if (!this._lock) return Infinity;
    let best = Infinity, at = Infinity, d = 0;
    for (let i = 0; i < path.length; i++) {
      if (i > 0) d += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
      const e = Math.hypot(path[i][0] - this._lock.x, path[i][1] - this._lock.z);
      if (e < best) { best = e; at = d; }
    }
    return best < 0.6 ? at : Infinity;
  }
  private _solid: ((x: number, z: number) => boolean) | null = null;
  /** What the parked truck must stay clear of (buildings with their porches and decks): the stop is pulled back along the drive. Re-laid between deliveries. */
  setSolid(f: ((x: number, z: number) => boolean) | null): void {
    this._solid = f;
    if (!this._cur && !this._held) this._lay();
  }
  private _in: Wp[] = [];
  private _out: Wp[] = [];
  private _south: Pt[] = [];
  private _north: Pt[] = [];
  private _driveWay: Pt[] = [];
  /** The way on from the end of the drive to the yard when the yard lies beyond a tunnel (game/paths/linkRoute); empty when it does not. */
  private _tail: Wp[] = [];
  private _inLen = 0;
  private _outLen = 0;
  private _held = false;
  private _roadX: (z: number) => number;
  /** Animals on the county road now (along it): the truck stops short of them on the road (game/wildlife/roadCrossing). */
  private _crossers: ReadonlyArray<{ z: number }> = [];
  setCrossers(list: ReadonlyArray<{ z: number }>): void { this._crossers = list; }

  /** Lays the way along the county road again, round a closed far lane (game/felt/markPlacement `RoadWork`); between deliveries. */
  private readonly _road: (works: ReadonlyArray<{ z: number; half: number }>) => void;
  private _works: ReadonlyArray<{ z: number; half: number }> = [];
  private _worksKey = '';
  /** It comes by a corner lot's side road, where nothing of the kind stands. */
  private readonly _ownRoad: boolean;
  setWorks(list: ReadonlyArray<{ z: number; half: number }>): void {
    const key = list.map(o => `${o.z.toFixed(1)},${o.half.toFixed(1)}`).join('|');
    if (this._ownRoad || key === this._worksKey || this._cur || this._held) return;
    this._worksKey = key; this._works = list;
    this._road(this._works); this._lay();
  }

  private readonly _ground: (x: number, z: number) => number;
  /** The road as it was graded, for judging whether a loaded truck can take it (the drawn facets differ by quality tier). */
  private readonly _graded: (x: number, z: number) => number;

  constructor(scene: THREE.Scene, drive: readonly Pt[], ground: (x: number, z: number) => number, roadX: (z: number) => number, roadY: (x: number, z: number) => number | null = () => null, way: { at?: (z: number) => Pt; /** The road's planned height (null off it). */ graded?: (x: number, z: number) => number | null; /** Where along `at` the drive leaves the road (absent: the drive's own z). */ from?: number; /** The side the road is a dead end on: the truck comes and goes by the other. */ dead?: -1 | 1 | 0 } = {}) {
    this._scene = scene;
    this._roadX = roadX;
    this._graded = (x, z) => way.graded?.(x, z) ?? roadY(x, z) ?? ground(x, z);
    this._ground = (x, z) => roadY(x, z) ?? ground(x, z);   // (over a bridge deck the truck rides the deck, not the creek bed)
    this._truck = buildTruck();
    this._truck.visible = false;
    scene.add(this._truck);
    // in: up the county road from the south, then the driveway (and on through a tunnel when the yard is beyond one); out: back to the road and on north
    const gz = way.from ?? drive[0][1];
    this._ownRoad = way.from !== undefined;
    // (`at` follows the way round a T junction where the road ends at one; the lane is taken square to it; it keeps right both ways: -x of the center line heading +z)
    const at = way.at ?? ((z: number): Pt => [roadX(z), z]);
    const lane = (z: number, o: number): Pt => { const [x, zz] = at(z); if (!way.at) return [x + o, zz]; const [ax, az] = at(z - 0.5), [bx, bz] = at(z + 0.5), n = Math.hypot(bx - ax, bz - az) || 1; return [x + o * (bz - az) / n, zz - o * (bx - ax) / n]; };
    this._road = works => {
      const south: Pt[] = [], north: Pt[] = [], step = works.length ? 0.75 : 3;
      // (only a truck in the far lane, on a dead-end road, has anything to go round)
      const put = (z: number, o: number): Pt => { let f = 0; if (o > 0) for (const q of works) { const d = Math.max(0, Math.abs(z - q.z) - q.half - 0.7) / 2.2; if (d < 1) f = Math.max(f, 1 - d * d * (3 - 2 * d)); } return lane(z, o + (-0.21 - o) * f); };
      if (way.dead === -1) for (let z = gz + 150; z > gz; z -= step) south.push(put(z, 0.25));
      else for (let z = gz - 150; z < gz; z += step) south.push(put(z, -0.25));
      if (way.dead === 1) for (let z = gz - 1; z > gz - 150; z -= step) north.push(put(z, 0.25));
      else for (let z = gz + 1; z < gz + 150; z += step) north.push(put(z, -0.25));
      this._south = south; this._north = north;
    };
    this._road([]); this._driveWay = [...drive];
    this.driveLength = lineLength(drive);
    this._lay();
  }

  private _winter = false;
  /** Snow has closed the steep roads: the limit drops from 12 % to 7 % (sim/laneWalk vehicleCan). Re-laid between deliveries. */
  setWinter(w: boolean): void {
    if (w === this._winter) return;
    this._winter = w;
    if (!this._cur && !this._held) this._lay();
  }
  /** The truck could not take the whole way (a pitch over the limit): it unloads at the foot and the goods are carried the rest. */
  get stopsShort(): boolean { return this._short; }
  private _short = false;

  private _lay(): void {
    // the grade limit is for the place's own drive: the county road is the county's to keep open, whatever its hills (judged with the drive, one steep facet of the
    // coarse ground beyond the lot stopped the truck, and unloaded it, as much as 2,500 ft short of the gate)
    const own = drivablePrefix([...this._driveWay, ...this._tail], this._graded, this._winter), dp = { ok: own.ok, route: [...this._south, ...own.route] };
    this._short = !dp.ok;
    this._in = this._solid ? parkClear(dp.route, this._solid) : dp.route;
    const onYard = dp.route.slice(this._south.length);
    this._out = [...onYard.reverse(), ...this._north];
    this._inLen = lineLength(this._in as unknown as Pt[]);
    this._outLen = lineLength(this._out as unknown as Pt[]);
    this._lockIn = this._lockAt(this._in);
    this._lockOut = this._lockAt(this._out);
  }

  /** The yard lies beyond a tunnel: the truck drives on through it (only between deliveries). Returns whether the way changed. */
  setTail(tail: readonly Wp[]): boolean {
    if (this._cur || this._held) return false;
    const same = tail.length === this._tail.length && tail.every((p, i) => p[0] === this._tail[i][0] && p[1] === this._tail[i][1] && p[2] === this._tail[i][2]);
    if (same) return true;
    this._tail = [...tail];
    this._lay();
    return true;
  }
  get tail(): readonly Wp[] { return this._tail; }

  /** The whole way in and the whole way out, and the surface the truck rides at (x, z) (audits: game/audit/roadMovers). */
  ways(): readonly [readonly Wp[], readonly Wp[]] { return [this._in, this._out]; }
  surfaceAt(x: number, z: number): number { return this._ground(x, z); }

  /** Where the truck is now (x, z), or null when it is not on the road. */
  get at(): [number, number] | null { return this._cur && this._truck.visible ? [this._truck.position.x, this._truck.position.z] : null; }

  /** The truck's footprint for its ground shadow (game/HomesteadWorld `endContact`): where it stands, its heading and half sizes; null while it is away. */
  get contactPose(): { x: number; y: number; z: number; rot: number; /** Its tilt: the plane the wheels stand on (the raw ground is not the road's crown). */ q: THREE.Quaternion; hw: number; hl: number } | null {
    const t = this._truck;
    if (!t.visible) return null;
    return { x: t.position.x, y: t.position.y, z: t.position.z, rot: t.rotation.y, q: t.quaternion, hw: 0.2, hl: 0.63 };
  }

  get busy(): boolean { return this._cur !== null; }

  /** Materials still on the truck (not yet in the stockpile). */
  onTruck(): Stock {
    const s = emptyStock();
    const add = (lines: OrderLine[]) => { for (const l of lines) s[l.material] += l.qty; };
    for (const q of this._queue) add(q);
    if (this._cur && this._cur.phase === 'in') add(this._cur.lines);
    if (this._cur && this._cur.phase === 'unload' && this._cur.t < 2.5) add(this._cur.lines);
    return s;
  }

  enqueue(lines: OrderLine[]): void { this._queue.push(lines); }

  /**
   * Seat the truck on `p`: on a deck or in a bore the route's own height and pitch; on the road and the driveway the plane through the surface under its
   * wheels (`props/vehiclePose`: pitch and roll, lifted until no wheel is below the road, so it neither hangs a wheel over a cut edge nor sinks one into the bank).
   */
  private _place(p: { x: number; y: number | null; z: number; rot: number; pitch: number }): void {
    this._truck.rotation.order = 'YXZ';
    if (p.y !== null) { this._truck.position.set(p.x, p.y, p.z); this._truck.rotation.set(-p.pitch, p.rot, 0); return; }
    const f = fitVehiclePose(this._ground, p.x, p.z, p.rot, TRUCK_WHEEL_HX, TRUCK_WHEEL_HZ);
    this._truck.position.set(p.x, f.y, p.z);
    this._truck.rotation.set(f.pitch, p.rot, f.roll);
  }

  /** QA: freeze the truck with a load, `d` units along the way in (or at the yard with d < 0). */
  qaHold(lines: OrderLine[], d: number): void {
    this._held = true;
    this._cur = { lines, phase: d < 0 ? 'unload' : 'in', d: Math.max(0, d), t: 1 };
    this._setLoad(lines);
    const p = sampleRoute(this._in, d < 0 ? this._inLen : Math.min(d, this._inLen));
    this._place(p);
    this._truck.visible = true;
  }

  /** Path length in (QA: d for "on the driveway"). */
  get inLength(): number { return this._inLen; }
  readonly driveLength: number;

  update(dt: number, speedK: number): void {
    if (this._held) return;
    if (!this._cur) {
      const next = this._queue.shift();
      if (!next) { this._truck.visible = false; return; }
      this._cur = { lines: next, phase: 'in', d: 0, t: 0 };
      this._setLoad(next);
    }
    const c = this._cur;
    const k = Math.min(4, Math.max(1, speedK));
    if (c.phase === 'in' || c.phase === 'out') {
      const path: readonly Wp[] = c.phase === 'in' ? this._in : this._out, len = c.phase === 'in' ? this._inLen : this._outLen;
      // fast on the road, slow on the driveway
      const onDrive = c.phase === 'in' ? c.d > this._inLen - lineLength(this._in.slice(-Math.ceil(this._in.length / 3)) as unknown as Pt[]) : c.d < 40;
      const inside = inCorridorAt(path, c.d);
      // an animal on the county road ahead: slow and stop short of it (whichever way the truck is heading: on a dead-end road it comes and goes by the one open end)
      let yieldK = 1;
      if (this._crossers.length && !onDrive && !inside) {
        const here = sampleRoute(path, Math.min(c.d, len));
        if (Math.abs(here.x - this._roadX(here.z)) < 0.7) for (const a of this._crossers) yieldK = Math.min(yieldK, yieldSpeed((a.z - here.z) * (Math.cos(here.rot) < 0 ? -1 : 1) - 0.4, 1));
      }
      // the vehicle port: the outer gate opens, the truck rolls into the chamber, the gate shuts behind it and the inner one opens (the lock cycle)
      const gate = c.phase === 'in' ? this._lockIn : this._lockOut;
      if (c.wait !== undefined && c.wait > 0) { c.wait -= dt * k; return; }
      if (this._lock && gate !== Infinity && !c.waited && c.d >= gate - 0.05 && c.d <= gate + 1.5) { c.wait = this._lock.s; c.waited = true; return; }
      c.d += dt * k * (inside ? 1.2 : onDrive ? 1.4 : 5) * yieldK;
      const p = sampleRoute(path, Math.min(c.d, len));
      this._place(p);
      this._truck.visible = true;
      if (c.d >= len) {
        if (c.phase === 'in') { c.phase = 'unload'; c.t = 0; }
        else { this._cur = null; this._truck.visible = false; }
      }
    } else {
      c.t += dt * k;
      if (c.t > 2.5 && this._load) this._setLoad(null);
      if (c.t > 4) { c.phase = 'out'; c.d = 0; c.waited = false; c.wait = undefined; }
    }
  }

  private _setLoad(lines: OrderLine[] | null): void {
    if (this._load) { this._truck.remove(this._load); this._load.traverse(o => (o as THREE.Mesh).geometry?.dispose()); this._load = null; }
    if (!lines) return;
    const s = emptyStock();
    for (const l of lines) s[l.material] += Math.min(l.qty, 6);
    const g = buildStockpile(s);
    g.scale.setScalar(0.45);
    g.rotation.y = Math.PI / 2;
    g.position.set(0, 0.2, -0.2);
    this._load = g;
    this._truck.add(g);
  }

  dispose(): void {
    this._setLoad(null);
    this._scene.remove(this._truck);
    this._truck.traverse(o => (o as THREE.Mesh).geometry?.dispose());
  }
}
