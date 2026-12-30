/**
 * FL2: the roadside set (docs/FELT_LAYER.md 5.2): barriers, sandbags, wire, signs, flags, tents, stakes and tape, tarps, red tags, cones and wreckage
 * (`propShapes.ts`), merged into ONE vertex-colored mesh (one draw call, no shadows) and rebuilt only when the marks' signature changes. Everything is at
 * its true size (a person is 0.28 tall, a jersey barrier 0.13): the set used to be drawn at 1.8 times that, and up to twice again with the camera away
 * from the camp, so at the roadside a barricade stood over the people beside it. Cloth waves in the material's vertex shader (`aSway`).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Prop } from './markPlacement';
import { partsOf } from './propShapes';
import { roadFigure } from '../people/roadFolk';
import type { StaffFigure } from '../people/DomeStaff';

const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpT = new THREE.Quaternion(), tmpV = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1), tmpC = new THREE.Color();

/** The other side of a cloth: the same triangles turned over, their normals with them. */
function backOf(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const b = g.clone();
  for (const a of Object.values(b.attributes) as THREE.BufferAttribute[]) for (let i = 0; i < a.count; i += 3) for (let k = 0; k < 3; k++) { const t = a.array[(i + 1) * 3 + k]; a.array[(i + 1) * 3 + k] = a.array[(i + 2) * 3 + k]; a.array[(i + 2) * 3 + k] = t; }
  const n = b.attributes.normal.array; for (let i = 0; i < n.length; i++) n[i] = -n[i];
  return b;
}

/** The color the planner gives a soldier (markPlacement: the men at a checkpoint). */
const SOLDIER = 0x4c5640;

export class RoadsideProps {
  readonly mesh: THREE.Mesh;
  /** People standing at the roadside (a line, evacuees, soldiers). */
  folk: StaffFigure[] = [];
  private _count = 0;
  private readonly _wind = { value: 0 };
  /** The plain material shares its shader with the world's other vertex-colored things; the waving one is made with the first flag (a program of its own is about half a megabyte). */
  private readonly _plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.02 });
  private _cloth: THREE.MeshStandardMaterial | null = null;
  constructor(scene: THREE.Scene) {
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this._plain);
    this.mesh.name = 'felt_props'; this.mesh.castShadow = false; this.mesh.receiveShadow = false; this.mesh.visible = false;
    this.mesh.frustumCulled = false; this.mesh.userData = { type: 'feltProps', noSSAO: true };
    scene.add(this.mesh);
  }
  get triangles(): number { return (this.mesh.geometry.attributes.position?.count ?? 0) / 3; }
  get count(): number { return this._count; }
  /** `aSway`: which way the cloth swings (across the flag), as long as the point is far from the pole; a normalized byte vector. */
  private _waving(): THREE.MeshStandardMaterial {
    if (this._cloth) return this._cloth;
    const mat = this._cloth = this._plain.clone();
    mat.onBeforeCompile = sh => {
      sh.uniforms.uWind = this._wind;
      sh.vertexShader = 'attribute vec3 aSway; uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n float swK = length(aSway); transformed += aSway * (sin(swK * 9.0 - uWind * 5.0) * 0.02 + sin(swK * 4.0 - uWind * 3.1) * 0.014);');
    };
    mat.customProgramCacheKey = () => 'feltProps';
    return mat;
  }
  /** The wind in the flags. */
  frame(dt: number): void { if (this.mesh.visible) this._wind.value = (this._wind.value + dt) % 628.318; }
  set(props: readonly Prop[]): void {
    this.mesh.geometry.dispose();
    this._count = props.length;
    // the people are figures of the household's layer
    this.folk = props.filter(p => p.type === 'figure').map((p, i) => roadFigure(`${p.markId}:${i}`, p.color === SOLDIER ? 'militia' : 'neighbor', 'stand', i % 3 === 0, p.x, p.y, p.z, p.rot, 0, Math.min(1, p.scale / 0.85)));
    const geos: THREE.BufferGeometry[] = [], waves = props.some(p => p.type === 'flag');
    for (const p of props) {
      // the prop's frame: turned about y, then leaned with the ground it lies on (a tent on a slope), then set down
      tmpQ.setFromAxisAngle(UP, p.rot);
      if (p.lean) tmpQ.premultiply(tmpT.setFromUnitVectors(UP, tmpV.set(-p.lean[0], 1, -p.lean[1]).normalize()));
      tmpM.compose(tmpV.set(p.x, p.y, p.z), tmpQ, ONE);
      for (const part of partsOf(p)) {
        const g = part.geo.index ? part.geo.toNonIndexed() : part.geo;
        if (g !== part.geo) part.geo.dispose();
        g.deleteAttribute('uv');
        const pos = g.attributes.position, n = pos.count, col = new Uint8Array(n * 3), sway = waves ? new Int8Array(n * 3) : null;
        tmpC.setHex(part.color);   // (linear, in bytes)
        for (let i = 0; i < n; i++) {
          // what stands on the ground is darker toward its foot (the set casts no shadow)
          const k = part.plain ? 1 : 0.62 + 0.38 * Math.min(1, Math.max(0, pos.getY(i)) / 0.09);
          col[i * 3] = Math.min(255, tmpC.r * k * 255); col[i * 3 + 1] = Math.min(255, tmpC.g * k * 255); col[i * 3 + 2] = Math.min(255, tmpC.b * k * 255);
        }
        if (part.sway && sway) {
          tmpV.set(0, 0, 1).applyQuaternion(tmpQ);
          for (let i = 0; i < n; i++) { const w = part.sway[i] * 127; sway[i * 3] = tmpV.x * w; sway[i * 3 + 1] = tmpV.y * w; sway[i * 3 + 2] = tmpV.z * w; }
        }
        g.applyMatrix4(tmpM);
        g.setAttribute('color', new THREE.BufferAttribute(col, 3, true));
        if (sway) g.setAttribute('aSway', new THREE.BufferAttribute(sway, 3, true));
        geos.push(g);
        if (part.thin) geos.push(backOf(g));
      }
    }
    const merged = geos.length ? mergeGeometries(geos, false) : null;
    for (const g of geos) g.dispose();
    this.mesh.geometry = merged ?? new THREE.BufferGeometry();
    this.mesh.material = waves ? this._waving() : this._plain;
    this.mesh.visible = !!merged;
  }
  dispose(): void { this.mesh.geometry.dispose(); this._plain.dispose(); this._cloth?.dispose(); this.mesh.removeFromParent(); }
}
