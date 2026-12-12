/**
 * NightBeacons: from a high night camera a lit window or lamp is a few pixels, and the walls that carry the panes face away from the
 * lens. A beacon is a soft warm halo of a fixed size on the screen, one additive Points object (one draw call, no light, no shadow), put
 * where a lamp or a lit room is. It fades in with the camera's night lift (nightAerial.ts `heightLift`), so at eye level and by day
 * it draws nothing and the real panes and lamps do the work.
 */
import * as THREE from 'three';

/** Most beacons one world draws (a compound has tens of lit rooms and lamps). */
export const MAX_BEACONS = 96;

/** Halo diameter on screen at full strength (CSS pixels at the base pixel ratio) and the warm lamp colour. */
export const BEACON_PX = 22;

/** 0-1 beacon strength from the camera's far-night factor (WorldScene.farLift): none below 0.03, full at 0.4 and up. Pure. */
export function beaconStrength(lift: number): number {
  const t = Math.min(1, Math.max(0, (lift - 0.03) / 0.37));
  return t * t * (3 - 2 * t);
}

function haloTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,236,190,1)');
    r.addColorStop(0.18, 'rgba(255,196,110,0.85)');
    r.addColorStop(0.5, 'rgba(255,150,60,0.22)');
    r.addColorStop(1, 'rgba(255,120,40,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class NightBeacons {
  readonly points: THREE.Points;
  private readonly _pos: Float32Array;
  private readonly _col: Float32Array;
  private readonly _geo: THREE.BufferGeometry;
  private readonly _mat: THREE.PointsMaterial;
  private _n = 0;

  constructor() {
    this._pos = new Float32Array(MAX_BEACONS * 3);
    this._geo = new THREE.BufferGeometry();
    this._col = new Float32Array(MAX_BEACONS * 3).fill(1);
    this._geo.setAttribute('position', new THREE.BufferAttribute(this._pos, 3));
    this._geo.setAttribute('color', new THREE.BufferAttribute(this._col, 3));
    this._geo.setDrawRange(0, 0);
    this._mat = new THREE.PointsMaterial({
      map: typeof document !== 'undefined' ? haloTexture() : null, size: BEACON_PX, sizeAttenuation: false,
      vertexColors: true, transparent: true, opacity: 0, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
    });
    this.points = new THREE.Points(this._geo, this._mat);
    this.points.name = 'night_beacons';
    this.points.frustumCulled = false;
    this.points.renderOrder = 20;
    this.points.visible = false;
    this.points.userData.noSSAO = true;
  }

  /** Set the lit spots (world x, y, z; extra entries past MAX_BEACONS are dropped) and how strongly they show. `k` (0-1, default 1) dims one spot: a standby lamp. */
  set(spots: ReadonlyArray<{ x: number; y: number; z: number; k?: number }>, lift: number): void {
    const s = beaconStrength(lift);
    const n = s > 0.01 ? Math.min(MAX_BEACONS, spots.length) : 0;
    for (let i = 0; i < n; i++) { this._pos[i * 3] = spots[i].x; this._pos[i * 3 + 1] = spots[i].y; this._pos[i * 3 + 2] = spots[i].z; const k = spots[i].k ?? 1; this._col[i * 3] = this._col[i * 3 + 1] = this._col[i * 3 + 2] = k; }
    if (n !== this._n || n > 0) { this._geo.attributes.position.needsUpdate = true; this._geo.attributes.color.needsUpdate = true; this._geo.setDrawRange(0, n); }
    this._n = n;
    this._mat.opacity = s;
    this.points.visible = n > 0;
  }

  get count(): number { return this._n; }

  dispose(): void { this._geo.dispose(); this._mat.map?.dispose(); this._mat.dispose(); }
}
