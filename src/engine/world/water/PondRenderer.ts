/**
 * PondRenderer: one small still pond at its own level (a farm pond, a stock tank): a disc cut to the pond's own outline
 * with the shared water look, cattails along part of the margin and lily pads. Three draw calls; nothing casts a shadow.
 */
import * as THREE from 'three';
import { patchWaterMaterial, WATER_LOOKS } from './waterShading';
import { WaterEdgeRenderer } from './WaterEdgeRenderer';
import type { Quality } from '../WorldScene';

export interface PondOptions {
  x: number; z: number; r: number; y: number;
  /** Signed distance outside the shore line. */
  off(x: number, z: number): number;
  ground(x: number, z: number): number;
  quality: Quality;
  season: string;
}

const RINGS = 5, SPOKES = 40;

export class PondRenderer {
  private readonly _scene: THREE.Scene;
  private readonly _edges: WaterEdgeRenderer;
  private _mesh: THREE.Mesh | null = null;
  constructor(scene: THREE.Scene) { this._scene = scene; this._edges = new WaterEdgeRenderer(scene); }

  build(o: PondOptions): void {
    this.clear();
    // the outline, spoke by spoke, carried a hand past the shore line so the ground cuts the edge
    const pos: number[] = [0, 0, 0], dep: number[] = [Math.max(0, o.y - o.ground(o.x, o.z))], idx: number[] = [];
    for (let i = 0; i < SPOKES; i++) {
      const a = i / SPOKES * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const R = o.r - o.off(o.x + c * o.r, o.z + s * o.r) + 0.22;
      for (let k = 1; k <= RINGS; k++) { const q = R * Math.sqrt(k / RINGS); pos.push(c * q, 0, s * q); dep.push(Math.max(-0.1, o.y - o.ground(o.x + c * q, o.z + s * q))); }
    }
    const at = (i: number, k: number) => (k === 0 ? 0 : 1 + (i % SPOKES) * RINGS + k - 1);
    for (let i = 0; i < SPOKES; i++) for (let k = 0; k < RINGS; k++) { if (k > 0) idx.push(at(i, k), at(i + 1, k), at(i, k + 1)); idx.push(at(i + 1, k), at(i + 1, k + 1), at(i, k + 1)); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('aPondD', new THREE.BufferAttribute(new Float32Array(dep), 1));
    g.setIndex(idx);
    g.translate(o.x, o.y, o.z);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff });
    patchWaterMaterial(mat, {
      key: 'farm_pond', look: WATER_LOOKS.stock, attributes: { aPondD: 'float' }, lite: o.quality === 'low', rippleScale: 0.5,
      depthGLSL: /* glsl */`
        float pdD = v_aPondD;
        wDepth = smoothstep(0.0, 0.5, pdD);
        wEdge = 0.25 * (1.0 - smoothstep(0.0, 0.03, pdD));`,
    });
    const m = new THREE.Mesh(g, mat);
    m.name = 'farm_pond'; m.userData = { type: 'farm_pond', noSSAO: true };
    this._scene.add(m);
    this._mesh = m;
    this._edges.buildPond({ x: o.x, z: o.z, r: o.r, y: o.y, off: o.off, quality: o.quality, season: o.season });
  }

  setSeason(season: string): void { this._edges.setSeason(season); }
  clear(): void { if (this._mesh) { this._scene.remove(this._mesh); this._mesh.geometry.dispose(); (this._mesh.material as THREE.Material).dispose(); this._mesh = null; } this._edges.clear(); }
  dispose(): void { this.clear(); this._edges.dispose(); }
}
