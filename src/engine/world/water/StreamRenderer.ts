/**
 * StreamRenderer — a creek whose surface falls along its course (UE's water
 * bodies are flat planes; a mountain creek is not). The surface is a ribbon
 * following the center line at the water level of each station; the shoreline
 * is the smooth zero contour of a signed-depth raster (no stair-stepped
 * banks), and the UE water look does the rest: bed showing through the
 * shallows, flow-advected ripples and foam from a computed flow field,
 * riffles round mid-stream rocks, sky / sun reflection, rain rings, winter ice
 * (fast water stays open). Reeds, rushes, pebble bars and willows line it
 * (WaterEdgeRenderer.buildShore).
 */
import * as THREE from 'three';
import { computeWaterFlow, encodeFlow, flowSpeedAt, type FlowField } from './waterFlow';
import { patchWaterMaterial, WATER_LOOKS } from './waterShading';
import { WaterEdgeRenderer, type EdgeSite } from './WaterEdgeRenderer';
import type { Quality } from '../WorldScene';
import { creekDir, creekOff, creekU, creekXZ, creekY, type CreekFrame } from '../../../sim/creekLine';

export interface StreamOptions {
  /** Course from x0 to x1 (flows toward +x, or along the frame's first axis: then x is the stream coordinate). */
  x0: number;
  x1: number;
  zAt(x: number): number;
  waterY(x: number): number;
  /** The course lies turned in the world (sim/creekLine.ts); absent: along x. */
  frame?: CreekFrame | null;
  /** Half-width of the surface ribbon (covers the channel and floodplain lip). */
  band: number;
  site: EdgeSite;
  quality: Quality;
  season: string;
  seed: number;
  /** Ground where the water must not render or flow (a dome's graded pad and plant yard): the stream ends at its edge. */
  dry?(x: number, z: number): boolean;
  /**
   * Where the course gives out: from `from` to `to` (x) the water thins to nothing (its depth falls to nothing, so the zero contour closes in from both banks
   * and the reeds crowd the shallows): a creek that runs into a marsh and sinks away, not a ribbon cut off square in a field.
   */
  taper?: { from: number; to: number };
  /** The same at the upstream end (`from` down to `to`): the course begins as a trickle in the brush, not a square end of open water. */
  head?: { from: number; to: number };
}

/** The depth a tapering creek has left at `x`: the water's `d` thinned by how far into the taper it is (0 at the start, past 1 at the end). Pure, tested. */
export function taperedDepth(d: number, x: number, taper: { from: number; to: number } | undefined): number {
  // (only water thins: the dry ground beside it keeps its height above the waterline, or the whole band would read as damp bank where the course ends)
  if (!taper || x <= taper.from || d <= 0) return d;
  const u = Math.min(1, (x - taper.from) / Math.max(1e-6, taper.to - taper.from)), t = u * u * (3 - 2 * u);
  return d * (1 - t) - 0.08 * t;
}

const TEXEL: Record<Quality, number> = { high: 0.12, medium: 0.18, low: 0.3 };
/** Signed depth is stored as (d + DEPTH_OFF) / DEPTH_RANGE in 0..1. */
const DEPTH_OFF = 1, DEPTH_RANGE = 3;

export class StreamRenderer {
  private readonly _scene: THREE.Scene;
  private readonly _edges: WaterEdgeRenderer;
  private _mesh: THREE.Mesh | null = null;
  private readonly _disp: Array<{ dispose(): void }> = [];
  private _flow: FlowField | null = null;
  private _origin: [number, number] = [0, 0];
  private _depth: Float32Array | null = null;
  /** Goes up whenever the water's depth map is made anew or taken away. */
  version = 0;
  private _W = 0;
  private _H = 0;
  private _texel = 1;
  private _dtex: THREE.DataTexture | null = null;
  private readonly _rect = new THREE.Vector4(0, 0, 0, 0);

  constructor(scene: THREE.Scene) {
    this._scene = scene;
    this._edges = new WaterEdgeRenderer(scene);
  }

  build(o: StreamOptions): void {
    this.clear();
    const texel = TEXEL[o.quality];
    // Raster over the course's bounding box
    const turned = !!o.frame;
    let zMin = Infinity, zMax = -Infinity, xMin = o.x0, xMax = o.x1;
    if (turned) { xMin = Infinity; xMax = -Infinity; }
    for (let x = o.x0; x <= o.x1; x += 0.5) {
      const [wx, wz] = creekXZ(o, x, o.zAt(x));
      zMin = Math.min(zMin, wz); zMax = Math.max(zMax, wz);
      if (turned) { xMin = Math.min(xMin, wx); xMax = Math.max(xMax, wx); }
    }
    if (turned) { xMin -= o.band + 1; xMax += o.band + 1; }
    const ox = xMin, oz = zMin - o.band - 1;
    const W = Math.ceil((xMax - xMin) / texel), H = Math.ceil((zMax - zMin + 2 * o.band + 2) / texel);
    const head = o.head ? { from: -o.head.from, to: -o.head.to } : undefined, headed = (d: number, u: number): number => taperedDepth(d, -u, head);
    const depth = new Float32Array(W * H);
    const wet = new Uint8Array(W * H);
    const data = new Uint8Array(W * H * 4);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const x = ox + (i + 0.5) * texel, z = oz + (j + 0.5) * texel;
      const k = j * W + i;
      const u = turned ? creekU(o, x, z) : x;
      const d = Math.abs(creekOff(o, x, z)) > o.band || (turned && (u < o.x0 || u > o.x1)) || o.dry?.(x, z) ? -1 : headed(taperedDepth(o.waterY(u) - o.site.ground(x, z), u, o.taper), u);
      depth[k] = d;
      if (d > 0) wet[k] = 1;
      data[k * 4] = Math.round(Math.min(1, Math.max(0, (d + DEPTH_OFF) / DEPTH_RANGE)) * 255);
      data[k * 4 + 3] = 255;
    }
    this.version++;
    this._depth = depth; this._W = W; this._H = H; this._texel = texel; this._origin = [ox, oz];
    const dtex = new THREE.DataTexture(data, W, H);
    dtex.magFilter = dtex.minFilter = THREE.LinearFilter;
    dtex.needsUpdate = true;
    const flow = computeWaterFlow({
      W, H, wet, texel, downstream: creekDir(o),
      maxRiverHalfWidth: 3, baseSpeed: 0.45, refHalfWidth: 0.7,
      rockDensity: o.quality === 'low' ? 0 : 0.6, seed: o.seed,
    });
    this._flow = flow;
    const fdata = new Uint8Array(W * H * 4);
    const fscale = encodeFlow(flow, fdata);
    const ftex = new THREE.DataTexture(fdata, W, H);
    ftex.magFilter = ftex.minFilter = THREE.LinearFilter;
    ftex.needsUpdate = true;
    const rect = new THREE.Vector4(ox, oz, 1 / (W * texel), 1 / (H * texel));
    this._dtex = dtex; this._rect.copy(rect);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff });
    patchWaterMaterial(mat, {
      key: 'stream',
      look: WATER_LOOKS.river,
      pars: 'uniform sampler2D uDepthTex;',
      uniforms: { uDepthTex: { value: dtex } },
      depthGLSL: /* glsl */`
        vec2 sUv = (vWPos.xz - uFlowRect.xy) * uFlowRect.zw;
        float sd = texture2D(uDepthTex, clamp(sUv, 0.0, 1.0)).r * ${DEPTH_RANGE.toFixed(1)} - ${DEPTH_OFF.toFixed(1)};
        if (sd < 0.0) discard;
        wDepth = smoothstep(0.0, 0.45, sd);
        wEdge = 1.0 - smoothstep(0.0, 0.05, sd);`,
      flow: { tex: { value: ftex }, rect: { value: rect }, scale: { value: fscale } },
      rippleScale: 0.45,
      lite: o.quality === 'low',
      detailFade: [40, 260],
    });
    // Ribbon: stations along x, a strip across the course at each station's water level
    const step = o.quality === 'low' ? 0.5 : 0.25;
    const across = 8;
    const nx = Math.ceil((o.x1 - o.x0) / step) + 1;
    const pos = new Float32Array(nx * (across + 1) * 3);
    for (let i = 0; i < nx; i++) {
      const x = Math.min(o.x1, o.x0 + i * step);
      const zc = o.zAt(x), y = o.waterY(x) + 0.004;
      for (let k = 0; k <= across; k++) {
        const q = (i * (across + 1) + k) * 3;
        const v = zc - o.band + (2 * o.band * k) / across, [wx, wz] = creekXZ(o, x, v);
        pos[q] = wx; pos[q + 1] = y; pos[q + 2] = wz;
      }
    }
    const idx: number[] = [];
    for (let i = 0; i < nx - 1; i++) for (let k = 0; k < across; k++) {
      const a = i * (across + 1) + k, b = a + 1, c = a + across + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    // normals straight up (the water shader perturbs them); the slope is a few per cent
    const nrm = geo.getAttribute('normal') as THREE.BufferAttribute;
    for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, 0, 1, 0);
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'stream';
    mesh.userData = { type: 'stream' };
    mesh.receiveShadow = true;
    this._scene.add(mesh);
    this._mesh = mesh;
    this._disp.push(geo, mat, dtex, ftex);

    // Shore planting (shore 0.5 = waterline; > 0.5 water)
    this._edges.buildShore({
      bounds: { x0: xMin + 1, z0: oz, x1: xMax - 1, z1: oz + H * texel },
      shore: (x, z) => Math.min(1, Math.max(0, 0.5 + this.depthAt(x, z) / 0.6)),
      depth: (x, z) => Math.min(1, Math.max(0, this.depthAt(x, z) / 0.4)),
      speed: (x, z) => this.speedAt(x, z),
      rocks: flow.rocks.map(r => ({ x: ox + r.x * texel, z: oz + r.y * texel, r: Math.max(0.06, r.r * texel) })),
      site: o.site,
      waterY: (x, z) => creekY(o, x, z),
      quality: o.quality,
      season: o.season,
      seed: o.seed,
    });
  }

  /**
   * Drought: lower the water surface by `k` (0 = as it runs, 1 = dry). The ribbon sits under the banks, so the terrain hides it where the bed
   * rises above it; at 1 the surface is gone (the felt layer draws the cracked bed). The depth raster is left alone (reeds, the damp bank).
   */
  setDrop(k: number): void {
    const m = this._mesh;
    if (!m) return;
    const c = Math.max(0, Math.min(1, k));
    m.position.y = -0.7 * c;
    m.visible = c < 0.97;
  }

  /** The signed-depth raster and its world rect (x0, z0, 1/w, 1/h) for the terrain's damp bank band; null when there is no creek. */
  get wetBank(): { tex: THREE.Texture; rect: THREE.Vector4 } | null { return this._dtex ? { tex: this._dtex, rect: this._rect } : null; }

  /** Signed water depth at (x, z) (bilinear in the raster; −1 outside). */
  depthAt(x: number, z: number): number {
    const D = this._depth;
    if (!D) return -1;
    const fx = (x - this._origin[0]) / this._texel - 0.5, fz = (z - this._origin[1]) / this._texel - 0.5;
    const i = Math.floor(fx), j = Math.floor(fz);
    if (i < 0 || j < 0 || i >= this._W - 1 || j >= this._H - 1) return -1;
    const u = fx - i, v = fz - j, k = j * this._W + i;
    return (D[k] * (1 - u) + D[k + 1] * u) * (1 - v) + (D[k + this._W] * (1 - u) + D[k + this._W + 1] * u) * v;
  }

  /** Surface current (world units / s). */
  speedAt(x: number, z: number): number {
    const f = this._flow;
    if (!f) return 0;
    return flowSpeedAt(f, (x - this._origin[0]) / f.texel, (z - this._origin[1]) / f.texel);
  }

  setSeason(season: string): void { this._edges.setSeason(season); }
  willowSpots(): Array<{ x: number; z: number; r: number }> { return this._edges.willowSpots(); }
  /** Shore planting on / off (underground view). */
  setEdgesVisible(v: boolean): void { this._edges.setVisible(v); }

  clear(): void {
    if (this._mesh) this._scene.remove(this._mesh);
    this._mesh = null;
    for (const d of this._disp) d.dispose();
    this._disp.length = 0;
    this._edges.clear();
    this._flow = null;
    this.version++;
    this._depth = null;
    this._dtex = null;
    this._rect.set(0, 0, 0, 0);
  }

  dispose(): void {
    this.clear();
    this._edges.dispose();
  }
}
