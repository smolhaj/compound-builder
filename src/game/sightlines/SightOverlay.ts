/**
 * Sightline overlay: a translucent heatmap draped over the parcel showing
 * how exposed each spot is (red = in plain view, blue-green = hidden) —
 * from the county road, from the ridge, at night through lit windows — or a
 * viewshed from one eye (a tower, the gate). Computed a few rows per frame
 * so the game never stalls.
 */
import * as THREE from 'three';
import { exposure, Sight, type Observer, type SightWorld } from './visibility';

export type SightMode = 'off' | 'road' | 'ridge' | 'night' | 'viewshed';

const CELL = 1.25;

/**
 * The RGBA of one cell. `v` is the exposure (0 hidden to 1 in plain view; at night, how plainly a lit window shows from the road) and `hid`
 * the lamplight that stays hidden (night only).
 * Day modes (road, ridge): hidden ground is a light green wash (so the mode reads as on, and the compound is not flooded), then green, yellow, orange, red as
 * the spot is seen more, with the opacity rising with it. Viewshed: clear where unseen, lime to gold where seen.
 * Night: the whole parcel is dimmed with a deep indigo veil (so the mode is visible on the dark ground), lit-window pools that show from the
 * road glow orange-white, and pools that stay hidden glow cyan.
 */
export function sightColor(mode: SightMode, v: number, hid: number): [number, number, number, number] {
  v = Math.max(0, Math.min(1, v)); hid = Math.max(0, Math.min(1, hid));
  if (mode === 'night') {
    const h = hid * (1 - v);
    // veil (indigo, 0.30) -> cyan where lamplight hides -> orange-white where it shows
    const w = Math.min(1, v * 1.2), c = Math.min(1, h * 1.1);
    const r = 0.10 + 0.90 * w + 0.05 * c, g = 0.10 + 0.62 * w + 0.48 * c, bl = 0.35 + 0.10 * w + 0.38 * c;
    // (the hidden pool is a lighter wash than the exposed one: a compound full of lamps would otherwise paint one solid cyan sheet and hide the walls and ground detail)
    return [Math.min(1, r), Math.min(1, g), Math.min(1, bl), Math.max(0.3, 0.3 + 0.55 * w, 0.3 + 0.2 * c)];
  }
  if (mode === 'viewshed') {
    if (v < 0.04) return [0.2, 0.5, 0.45, 0.04];
    return [0.35 + 0.65 * v, 0.85 * v + 0.15, 0.25, 0.15 + 0.4 * v];
  }
  // road / ridge: v is already scaled up by 1.6 in `update`; the ramp is green (0.05) -> yellow (0.4) -> red (1)
  // hidden ground: a soft green wash, enough that the mode reads as on (a bare 5 percent left the aerial frame looking switched off), too light to hide the walls
  if (v < 0.04) return [0.2, 0.72, 0.4, 0.13];
  const t = v;
  const r = Math.min(1, 0.2 + t * 1.6), g = t < 0.45 ? 0.75 : Math.max(0.1, 0.75 - (t - 0.45) * 1.1), bl = Math.max(0, 0.35 - t * 0.6);
  return [r, g, bl, 0.14 + 0.5 * Math.pow(t, 0.7)];
}

export interface OverlaySource {
  /** Current sight world (trees, walls, buildings) and the area to map. */
  sightWorld(): SightWorld;
  bounds: { x0: number; z0: number; x1: number; z1: number };
  observers(mode: 'road' | 'ridge'): Observer[];
  /** Lit buildings at night: positions and how bright. */
  lights(): Array<{ x: number; z: number; h: number; k: number }>;
}

export class SightOverlay {
  private readonly _mesh: THREE.Mesh;
  private _colors = new Float32Array(16);
  private readonly _nx: number;
  private readonly _nz: number;
  private _mode: SightMode = 'off';
  private _eye: Observer | null = null;
  private _row = 0;
  private _sight: Sight | null = null;
  private _world: SightWorld | null = null;
  private _obs: Observer[] = [];
  private _lights: Array<{ x: number; z: number; h: number; k: number; vis: number }> = [];
  private readonly _src: OverlaySource;
  /** Done computing the current map (QA). */
  ready = true;

  constructor(scene: THREE.Scene, src: OverlaySource) {
    this._src = src;
    const b = src.bounds;
    this._nx = Math.round((b.x1 - b.x0) / CELL) + 1;
    this._nz = Math.round((b.z1 - b.z0) / CELL) + 1;
    const geo = new THREE.PlaneGeometry(1, 1);   // (the real grid, 0.3 MB, is laid out the first time a map is asked for: `_grid`; this one only lets the boot warm-up link the program)
    geo.setAttribute('color', new THREE.BufferAttribute(this._colors, 4));
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this._mesh = new THREE.Mesh(geo, mat);
    this._mesh.renderOrder = 4;
    this._mesh.visible = false;
    this._mesh.frustumCulled = false;
    scene.add(this._mesh);
  }

  get mode(): SightMode { return this._mode; }

  /** Show a mode (or the viewshed from `eye`); recomputes from scratch. */
  set(mode: SightMode, eye: Observer | null = null): void {
    this._mode = mode;
    this._eye = eye;
    this._mesh.visible = mode !== 'off' && !(mode === 'viewshed' && !eye);
    if (this._mesh.visible) this.refresh();
  }

  private _laid = false;
  private _grid(): void {
    if (this._laid) return;
    this._laid = true;
    const b = this._src.bounds, geo = new THREE.PlaneGeometry(b.x1 - b.x0, b.z1 - b.z0, this._nx - 1, this._nz - 1).rotateX(-Math.PI / 2).translate((b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2);
    this._colors = new Float32Array(this._nx * this._nz * 4);
    geo.setAttribute('color', new THREE.BufferAttribute(this._colors, 4));
    this._mesh.geometry.dispose(); this._mesh.geometry = geo;
  }

  /** Recompute (the compound changed). */
  refresh(): void {
    if (this._mode === 'off') return;
    this._grid();
    this._world = this._src.sightWorld();
    this._sight = new Sight(this._world);
    this._obs = this._mode === 'viewshed' ? (this._eye ? [this._eye] : []) : this._src.observers(this._mode === 'ridge' ? 'ridge' : 'road');
    // drape the grid on the ground
    const pos = this._mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) pos.setY(i, this._world.ground(pos.getX(i), pos.getZ(i)) + 0.05);
    pos.needsUpdate = true;
    this._mesh.geometry.computeBoundingSphere();
    // night: how visible each lit window is from the road
    this._lights = this._mode === 'night' ? this._src.lights().map(l => ({ ...l, vis: exposure(this._sight!, this._world!, l.x, l.z, l.h, this._src.observers('road')) })) : [];
    this._row = 0;
    this.ready = false;
    this._colors.fill(0);
  }

  /** Spend about `budgetMs` computing more rows. */
  /** Night mode: how much hidden lamplight is at the cell being painted. */
  private _hid = 0;

  update(budgetMs = 6): void {
    if (this.ready || !this._sight || !this._world || this._mode === 'off') return;
    const t0 = performance.now(), b = this._src.bounds, w = this._world;
    while (this._row < this._nz && performance.now() - t0 < budgetMs) {
      const j = this._row++;
      // PlaneGeometry rows run from -z to +z after the rotation? (rotateX(-π/2) maps +y → -z): row 0 is the far (min-z) edge
      const z = b.z0 + j * CELL;
      for (let i = 0; i < this._nx; i++) {
        const x = b.x0 + i * CELL;
        let v: number;
        if (this._mode === 'night') {
          // warm where a lit window shows from the road, a faint blue pool where it is hidden
          let seen = 0, hid = 0;
          for (const l of this._lights) { const f = l.k * Math.exp(-Math.hypot(l.x - x, l.z - z) / 3.4); seen += l.vis * f; hid += (1 - l.vis) * f; }
          this._hid = 1 - Math.exp(-hid * 0.45);   // (soft saturation: overlapping lamp pools add up without turning the whole yard one flat color)
          v = Math.min(1, seen * 1.4);
        } else v = Math.min(1, exposure(this._sight, w, x, z, 0.25, this._obs) * (this._mode === 'viewshed' ? 1 : 1.6));
        this._paint(i, j, v);
      }
    }
    (this._mesh.geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
    if (this._row >= this._nz) this.ready = true;
  }

  private _paint(i: number, j: number, v: number): void {
    const row = j, k = (row * this._nx + i) * 4;
    const [r, g, bl, a] = sightColor(this._mode, v, this._hid);
    this._colors[k] = r; this._colors[k + 1] = g; this._colors[k + 2] = bl; this._colors[k + 3] = a;
  }

  dispose(): void {
    this._mesh.removeFromParent();
    this._mesh.geometry.dispose();
    (this._mesh.material as THREE.Material).dispose();
  }
}
