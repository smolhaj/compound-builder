/**
 * The marks under the people of a fight: a thin ring per person that lies on the ground as the ground is (each point takes its own height), one draw for all.
 * The old mark was one flat disc of a ring: on a bank half of it was under the grass and the other half in the air, and it was a wide band from close by.
 *
 *   who      the household's ring is whole; a raider's is broken into dashes, so the two are told apart by shape and not only by color
 *   width    about three pixels at any distance (`ringWidth`), with a dark hairline on both sides so it reads on snow, grass and dark ground
 *   edges    a point past a drop (a bridge deck over the man, a bank wall) takes no height from the far side of it: the ring stays by his own feet
 *   cost     heights are sampled again only for a person who has moved or whose ring has changed size; someone standing costs nothing
 */
import * as THREE from 'three';

export const RING_SEG = 40;
/** Radius at a scale of 1 (world units, about 3 ft). */
export const RING_R = 0.17;
/** Dashes round a raider's ring, and the share of each that is drawn. */
export const DASHES = 5, DASH_ON = 0.7;
/** Height over the ground, and the share of the width each dark edge takes. */
const LIFT = 0.008, EDGE = 0.55;

/** Ring width at camera distance `d`: a hair (about 2 in) up close, about three pixels from afar. */
export const ringWidth = (d: number): number => Math.max(0.01, d * 0.0032);
/** Is this step of the ring drawn (a raider's has gaps)? */
export const ringOn = (broken: boolean, i: number): boolean => !broken || ((i % RING_SEG) / RING_SEG * DASHES) % 1 < DASH_ON;

/** The steepest ground a ring follows (rise over run), and the slack for a curb: past it the point is on another surface than the man. */
const STEEP = 1.1, STEP = 0.05;
/** The height of a ring's point `d` from a man whose feet are at `own`, where the ground there is at `there` and at `opposite` on his other side: the ground's own, or on a break in it the slope of his other side carried through (level if both sides break). */
export function ringY(own: number, there: number, opposite: number, d: number): number {
  const lim = d * STEEP + STEP;
  if (Math.abs(there - own) <= lim) return there;
  return Math.abs(opposite - own) <= lim ? 2 * own - opposite : own;
}

interface Cache { x: number; z: number; r: number; w: number; y: number }

export class GroundRings {
  readonly mesh: THREE.Mesh;
  private _pos!: THREE.BufferAttribute;
  private _col!: THREE.BufferAttribute;
  private _room = 0;
  private readonly _cache: Cache[] = [];
  private readonly _c = new THREE.Color();
  private readonly _y = new Float64Array(RING_SEG * 2);
  private _n = 0;

  readonly capacity: number;
  /** QA: false hides every ring. */
  show = true;
  private readonly _ground: (x: number, z: number) => number;

  constructor(capacity: number, ground: (x: number, z: number) => number) {
    this.capacity = capacity; this._ground = ground;
    // four circles of points per ring (dark edge, band, band, dark edge); a dash's ends are cut by zero alpha
    const g = new THREE.BufferGeometry();
    this._make(g, 1);   // (one ring's worth, so the boot warm-up links the program; the rest, 0.35 MB, is made when a fight first draws)
    g.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    this.mesh.visible = false; this.mesh.frustumCulled = false; this.mesh.name = 'battle-rings'; this.mesh.userData = { noSSAO: true };
  }

  private _make(g: THREE.BufferGeometry, capacity: number): void {
    const per = RING_SEG * 4, idx = new Uint16Array(capacity * RING_SEG * 18);
    this._room = capacity;
    this._pos = new THREE.BufferAttribute(new Float32Array(capacity * per * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this._col = new THREE.BufferAttribute(new Float32Array(capacity * per * 4), 4).setUsage(THREE.DynamicDrawUsage);
    let k = 0;
    for (let u = 0; u < capacity; u++) for (let i = 0; i < RING_SEG; i++) for (let j = 0; j < 3; j++) {
      const a = u * per + i * 4 + j, b = u * per + ((i + 1) % RING_SEG) * 4 + j;
      idx[k++] = a; idx[k++] = b; idx[k++] = a + 1; idx[k++] = a + 1; idx[k++] = b; idx[k++] = b + 1;
    }
    g.setAttribute('position', this._pos); g.setAttribute('color', this._col); g.setIndex(new THREE.BufferAttribute(idx, 1));
  }

  get count(): number { return this._n; }
  begin(): void { this._n = 0; }

  /** One person's ring at (x, z), `lift` above the ground (a wall walk, a roof: level there), `k` its size, `d` the distance to the camera. */
  add(x: number, z: number, lift: number, k: number, d: number, hex: number, alpha: number, broken: boolean): void {
    if (this._n >= this.capacity) return;
    if (this._room < this.capacity) { this.mesh.geometry.dispose(); this._make(this.mesh.geometry, this.capacity); }
    const u = this._n++, r = RING_R * k, w = ringWidth(d), c = (this._cache[u] ??= { x: Infinity, z: 0, r: 0, w: 0, y: 0 }), base = u * RING_SEG * 4;
    const C = this._c.setHex(hex);
    for (let i = 0; i < RING_SEG; i++) {
      const on = ringOn(broken, i) ? alpha : 0;
      for (let j = 0; j < 4; j++) { const p = base + i * 4 + j; if (j === 0 || j === 3) this._col.setXYZW(p, 0, 0, 0, 0); else this._col.setXYZW(p, C.r, C.g, C.b, on); }
    }
    if (Math.abs(c.x - x) < 0.004 && Math.abs(c.z - z) < 0.004 && Math.abs(c.y - lift) < 0.002 && Math.abs(c.r - r) < r * 0.03 && Math.abs(c.w - w) < w * 0.1) return;
    c.x = x; c.z = z; c.r = r; c.w = w; c.y = lift;
    const up = LIFT + d * 0.0004, flat = lift > 0.05 ? this._ground(x, z) + lift + up : null;
    const own = flat ?? this._ground(x, z), y = this._y;
    const at = [r - w * (0.5 + EDGE), r - w * 0.5, r + w * 0.5, r + w * (0.5 + EDGE)];
    // the inner and the outer edge of the ring, each step round it: 2 heights a step
    if (flat === null) for (let i = 0; i < RING_SEG; i++) { const a = i / RING_SEG * Math.PI * 2; for (let e = 0; e < 2; e++) y[i * 2 + e] = this._ground(x + Math.cos(a) * at[e * 3], z + Math.sin(a) * at[e * 3]); }
    for (let i = 0; i < RING_SEG; i++) {
      const a = i / RING_SEG * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), o = (i + RING_SEG / 2) % RING_SEG;
      const y0 = flat ?? ringY(own, y[i * 2], y[o * 2], at[0]) + lift + up, y1 = flat ?? ringY(own, y[i * 2 + 1], y[o * 2 + 1], at[3]) + lift + up;
      for (let j = 0; j < 4; j++) this._pos.setXYZ(base + i * 4 + j, x + ca * at[j], y0 + (y1 - y0) * (at[j] - at[0]) / (at[3] - at[0]), z + sa * at[j]);
    }
  }

  end(): void {
    this.mesh.geometry.setDrawRange(0, this._n * RING_SEG * 18); this.mesh.visible = this.show && this._n > 0;   // (out of the frame, and of the idle draw count, while there is no fight)
    this._pos.needsUpdate = true; this._col.needsUpdate = true;
  }
  /** No fight: nothing drawn, and the heights are forgotten (the ground may be graded before the next one, and people come back to the same posts). */
  clear(): void { this.begin(); this.end(); this._cache.length = 0; }
  dispose(): void { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
