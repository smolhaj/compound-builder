import * as THREE from 'three';
import { buildRibbon, type Pt } from '../engine/world/roads/RoadRibbon';

type Rect = { x0: number; z0: number; x1: number; z1: number };

/**
 * The property line, drawn on the ground: a bright strip along the edge of the
 * land the family owns (the home parcel and any neighbor parcels bought), with
 * no line where two owned parcels meet. A planning aid for the perimeter.
 */
export class BoundaryOutline {
  private readonly _group = new THREE.Group();
  private readonly _mat = new THREE.MeshBasicMaterial({
    color: 0xffb41e, transparent: true, opacity: 0.9, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });

  /** The edge of a parcel just bought: bright green, over everything else, for a few seconds. */
  private readonly _flash = new THREE.Group();
  private readonly _flashMat = new THREE.MeshBasicMaterial({ color: 0x7dff5a, transparent: true, opacity: 0.95, depthWrite: false, depthTest: false });
  private _flashTimer = 0;

  private readonly _ground: (x: number, z: number) => number;

  constructor(scene: THREE.Scene, ground: (x: number, z: number) => number) {
    this._ground = ground;
    this._group.visible = false;
    this._group.renderOrder = 5;
    scene.add(this._group);
    this._flash.renderOrder = 6;
    scene.add(this._flash);
  }

  /** Outline all four sides of `r` for `secs` seconds (shown whether or not the Boundary toggle is on). */
  flash(r: Rect, secs = 6): void {
    this.clearFlash();
    const loop: Pt[] = [[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1], [r.x0, r.z0]];
    for (let k = 0; k < 4; k++) {
      const a = loop[k], b = loop[k + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(2, Math.ceil(len / 2));
      const run: Pt[] = [];
      for (let i = 0; i <= n; i++) run.push([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]);
      const m = new THREE.Mesh(buildRibbon(run, 0.6, this._ground, 0.08, 1), this._flashMat);
      m.renderOrder = 6;
      this._flash.add(m);
    }
    this._flashTimer = window.setTimeout(() => this.clearFlash(), secs * 1000);
  }

  clearFlash(): void {
    clearTimeout(this._flashTimer);
    for (const c of [...this._flash.children]) { this._flash.remove(c); (c as THREE.Mesh).geometry.dispose(); }
  }

  set visible(on: boolean) { this._group.visible = on; }

  /** Rebuild from the owned rectangles (home first). */
  build(rects: readonly Rect[]): void {
    for (const c of [...this._group.children]) { this._group.remove(c); (c as THREE.Mesh).geometry.dispose(); }
    // a point on a side is not property line when the ground just outside that side is also yours (a shared edge, or inside another parcel)
    const covered = (x: number, z: number, skip: Rect) => rects.some(r => r !== skip && x > r.x0 + 0.01 && x < r.x1 - 0.01 && z > r.z0 + 0.01 && z < r.z1 - 0.01);
    for (const r of rects) {
      const sides: Array<[Pt, Pt]> = [[[r.x0, r.z0], [r.x1, r.z0]], [[r.x1, r.z0], [r.x1, r.z1]], [[r.x1, r.z1], [r.x0, r.z1]], [[r.x0, r.z1], [r.x0, r.z0]]];
      sides.forEach(([a, b], k) => {
        const out: Pt = [[0, -1], [1, 0], [0, 1], [-1, 0]][k] as Pt;   // outward normal of this side
        const inside = (x: number, z: number, skip: Rect) => covered(x + out[0] * 0.3, z + out[1] * 0.3, skip) || covered(x, z, skip);
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(2, Math.ceil(len / 2));
        let run: Pt[] = [];
        const flush = () => { if (run.length > 1) this._group.add(new THREE.Mesh(buildRibbon(run, 0.32, this._ground, 0.05, 1), this._mat)); run = []; };
        for (let i = 0; i <= n; i++) {
          const x = a[0] + (b[0] - a[0]) * i / n, z = a[1] + (b[1] - a[1]) * i / n;
          if (inside(x, z, r)) flush(); else run.push([x, z]);
        }
        flush();
      });
    }
  }

  dispose(): void {
    this.clearFlash(); this._flash.parent?.remove(this._flash); this._flashMat.dispose();
    for (const c of this._group.children) (c as THREE.Mesh).geometry.dispose();
    this._group.parent?.remove(this._group);
    this._mat.dispose();
  }
}
