/**
 * A fire pit (reusable prop): a ring of fieldstone around a bed of ash and
 * coals, a few split logs burning, round-log seats about it, a warm light
 * that flickers and a thread of wood smoke. One merged mesh per material
 * (stone and wood share the kit's), one flame draw, one point light (High /
 * Medium only), one smoke draw. Local frame: origin at the center of the
 * ring on the ground. Scale: 1 unit ≈ 6 m, ring ≈ 1.1 m across.
 *
 * Used for the camp's cookfire and, once a house stands, evenings sat out
 * around it (atmosphere/nightLife.firePitLit). `seats` are where people sit
 * (local x, z and the point they face) for whoever places the figures.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { kitMaterial, nightFilled } from '../buildkit/materials';
import { SmokePlume } from '../../engine/world/fx/SmokePlume';
import { flameSprite } from '../../engine/world/fx/fxSprites';
import type { Quality } from '../../engine/world/WorldScene';

/** Ring radius (to the stones' centers). */
export const FIRE_PIT_R = 0.09;

let _flame: THREE.MeshBasicMaterial | null = null;
let _coals: THREE.MeshBasicMaterial | null = null;
let _ash: THREE.MeshStandardMaterial | null = null;
/** The flame: crossed tongue-shaped cards (the flame sprite), each licking and leaning on its own clock in the vertex shader; the shader's `uHeat` is the fire's lit / flicker. */
const flameTime = { value: 0 }, flameHeat = { value: 1 };
const flameMat = () => _flame ??= (() => {
  const m = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, map: flameSprite() });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFlameT = flameTime; sh.uniforms.uHeat = flameHeat;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      uniform float uFlameT; attribute float aSeed; varying float vH;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      float tip = uv.y * uv.y;
      transformed.x += (sin(uFlameT * 9.0 + aSeed * 40.0) * 0.5 + sin(uFlameT * 5.3 + aSeed * 17.0) * 0.5) * 0.012 * tip;
      transformed.z += cos(uFlameT * 7.1 + aSeed * 23.0) * 0.008 * tip;
      transformed.y *= 0.88 + 0.22 * sin(uFlameT * 11.0 + aSeed * 31.0);
      vH = uv.y;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uHeat; varying float vH;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      float fa = sampledDiffuseColor.a;
      vec3 hot = mix(vec3(1.0, 0.24, 0.03), vec3(1.0, 0.66, 0.2), smoothstep(0.0, 0.7, fa) * (1.0 - vH * 0.6));
      diffuseColor.rgb = mix(hot, vec3(1.0, 0.95, 0.75), smoothstep(0.7, 1.0, fa) * (1.0 - vH)) * (2.1 * uHeat);
      diffuseColor.a = fa * 1.0;`);
  };
  m.customProgramCacheKey = () => 'fire-pit-flame-v2';
  return m;
})();
const coalMat = () => _coals ??= new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 0.35, 0.06) });
let _glowTex: THREE.CanvasTexture | null = null;
/** A soft orange radial falloff, drawn once (procedural; no image files). */
export function glowTexture(): THREE.CanvasTexture {
  if (_glowTex) return _glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  if (x) {
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,200,110,1)'); g.addColorStop(0.25, 'rgba(255,140,50,0.55)'); g.addColorStop(1, 'rgba(255,90,20,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  }
  _glowTex = new THREE.CanvasTexture(c);
  return _glowTex;
}
/** Beyond this camera distance (world units) the glow takes over from the 0.12-tall flame so a lit fire reads from the air. */
const GLOW_FROM = 0.9, GLOW_FULL = 2.6;
let _poolTex: THREE.CanvasTexture | null = null;
/** The ground pool of firelight: a small hot core, then a long orange-to-red falloff (kept warm so the night grade does not wash it to lavender). */
export function poolTexture(): THREE.CanvasTexture {
  if (_poolTex) return _poolTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  if (x) {
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,190,90,1)'); g.addColorStop(0.12, 'rgba(255,150,50,0.8)'); g.addColorStop(0.35, 'rgba(235,100,25,0.32)'); g.addColorStop(0.7, 'rgba(170,55,10,0.08)'); g.addColorStop(1, 'rgba(120,35,5,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  }
  return (_poolTex = new THREE.CanvasTexture(c));
}
let _cutTop: THREE.MeshStandardMaterial | null = null;
const cutTopMat = () => _cutTop ??= nightFilled(new THREE.MeshStandardMaterial({ color: 0xc9a577, roughness: 0.85 }), 2.5);
const ashMat = () => _ash ??= new THREE.MeshStandardMaterial({ color: 0x3a3532, roughness: 1 });

function merged(list: THREE.BufferGeometry[], keepUv = false): THREE.BufferGeometry | null {
  const g = mergeGeometries(list.map(x => (x.index ? x.toNonIndexed() : x)).map(x => { if (!keepUv) x.deleteAttribute('uv'); return x; }));
  list.forEach(x => x.dispose());
  if (!keepUv) g?.computeVertexNormals();
  return g;
}

export class FirePit {
  readonly group = new THREE.Group();
  /** Where people sit around it (local x, z, face x, z). */
  readonly seats: ReadonlyArray<readonly [number, number, number, number]>;
  private readonly _flames: THREE.Mesh;
  private readonly _light: THREE.PointLight;
  private readonly _smoke: SmokePlume;
  private readonly _glow: THREE.Sprite;
  private readonly _glowPos = new THREE.Vector3();
  private _pool!: THREE.Mesh;
  private _lit = 0;
  private _glowGain = 1;
  private _q: Quality = 'high';

  /** `withSeats`: round-log seats (the camp has its own table and benches). */
  constructor(withSeats = true, seed = 1) {
    const stone: THREE.BufferGeometry[] = [], wood: THREE.BufferGeometry[] = [], cutTop: THREE.BufferGeometry[] = [], flame: THREE.BufferGeometry[] = [];
    let s = seed >>> 0;
    const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + rnd() * 0.2, r = FIRE_PIT_R + (rnd() - 0.5) * 0.01;
      stone.push(new THREE.DodecahedronGeometry(0.024 + rnd() * 0.008, 0).scale(1.2, 0.7, 1).rotateY(rnd() * 3).translate(Math.cos(a) * r, 0.012, Math.sin(a) * r));
    }
    // split logs leaning into a cone over the coals
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + 0.4;
      wood.push(new THREE.CylinderGeometry(0.008, 0.011, 0.11, 5).rotateZ(0.9).translate(0.035, 0.028, 0).rotateY(a));
    }
    const seats: Array<readonly [number, number, number, number]> = [];
    if (withSeats) {
      // round-log stools (seat ≈ 45 cm, the UE bench height) at ≈ 1.4 m from the fire
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.3, r = 0.24;
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        wood.push(new THREE.CylinderGeometry(0.03, 0.033, 0.075, 9).translate(x, 0.0375, z));
        cutTop.push(new THREE.CircleGeometry(0.029, 9).rotateX(-Math.PI / 2).translate(x, 0.0756, z));   // (nightfill70: a pale sawn top so a log seat reads as a stump, not a gray box, in moonlight)
        seats.push([x, z, 0, 0]);
      }
    }
    this.seats = seats;
    // flame cards: a tall middle tongue and two smaller, each a crossed pair (so it reads from every side)
    for (const [fx, fz, w, h, a0, sd] of [[0, 0, 0.1, 0.16, 0.2, 0.1], [0.026, 0.012, 0.068, 0.11, 1.1, 0.4], [-0.024, -0.014, 0.064, 0.1, 2.2, 0.7], [0.004, -0.03, 0.055, 0.085, 0.7, 0.9], [-0.03, 0.02, 0.05, 0.07, 1.6, 0.55]] as const) {
      for (let k = 0; k < 2; k++) {
        const q = new THREE.PlaneGeometry(w, h).translate(0, h / 2 + 0.012, 0).rotateY(a0 + k * Math.PI / 2).translate(fx, 0, fz);
        q.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(q.attributes.position.count).fill(sd + k * 0.13), 1));
        flame.push(q);
      }
    }
    const add = (g: THREE.BufferGeometry | null, m: THREE.Material, shadow: boolean, name: string) => {
      if (!g) return null;
      const mesh = new THREE.Mesh(g, m);
      mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.name = name;
      this.group.add(mesh);
      return mesh;
    };
    add(merged(stone), kitMaterial('fieldstone'), true, 'firepit_stone');
    add(merged(wood), kitMaterial('log_end'), true, 'firepit_wood');
    if (cutTop.length) add(merged(cutTop), cutTopMat(), false, 'firepit_seat_tops');
    add(new THREE.CircleGeometry(FIRE_PIT_R - 0.012, 14).rotateX(-Math.PI / 2).translate(0, 0.004, 0), ashMat(), false, 'firepit_ash');
    add(new THREE.CircleGeometry(0.035, 10).rotateX(-Math.PI / 2).translate(0, 0.007, 0), coalMat(), false, 'firepit_coals');
    { // a warm pool of firelight on the ground around the ring (additive, only by night, scaled with the fire)
      const pool = new THREE.Mesh(new THREE.CircleGeometry(0.42, 24).rotateX(-Math.PI / 2).translate(0, 0.009, 0), new THREE.MeshBasicMaterial({ map: poolTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: false }));
      pool.name = 'firepit_pool'; pool.userData.noSSAO = true; pool.renderOrder = 2; pool.visible = false;
      this.group.add(pool); this._pool = pool;
    }
    this._flames = add(merged(flame, true), flameMat(), false, 'firepit_flame')!;
    this._flames.userData.noSSAO = true;
    // a warm, low light: reaches ≈ 8 m, falls off fast; never casts shadows
    this._light = new THREE.PointLight(0xff7a22, 0, 1.9, 2);
    this._light.position.set(0, 0.1, 0);
    this._light.castShadow = false;
    this.group.add(this._light);
    // a screen-readable glow: grows with the camera distance (≈ 2.2 % of it), fades out up close where the flame itself shows
    this._glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0 }));
    this._glow.position.set(0, 0.08, 0); this._glow.name = 'firepit_glow'; this._glow.userData.noSSAO = true; this._glow.visible = false;
    this._glow.onBeforeRender = (_r, _s, cam) => {
      this._glow.getWorldPosition(this._glowPos);
      const d = cam.position.distanceTo(this._glowPos), sc = Math.max(0.2, d * 0.022);
      const near = THREE.MathUtils.smoothstep(d, GLOW_FROM, GLOW_FULL);
      (this._glow.material as THREE.SpriteMaterial).opacity = this._lit * this._glowGain * (0.1 + 0.55 * near);
      this._glow.scale.set(sc, sc, 1); this._glow.updateMatrixWorld(true);
    };
    this.group.add(this._glow);
    this._smoke = new SmokePlume(new THREE.Vector3(0, 0.12, 0), { rise: 1.2, size: 0.32 });
    this.group.add(this._smoke.points);
    this._smoke.points.position.set(0, 0.12, 0);
    this.group.userData = { type: 'fire_pit' };
  }

  /** The flicker light only on High / Medium (Low: flames and coals only). */
  setQuality(q: Quality): void { this._q = q; }

  /** `lit` 0–1; `time` seconds; wind in world units/s; `daylight` 0–1; `viewportH` px. */
  update(time: number, lit: number, windX: number, windZ: number, daylight: number, viewportH: number): void {
    // the fire takes a minute to catch and dies to coals
    this._lit += (lit - this._lit) * 0.05;
    const k = this._lit;
    const f = 0.75 + 0.25 * Math.sin(time * 13) * Math.sin(time * 7.3 + 1);
    flameMat();
    flameTime.value = time; flameHeat.value = f * k;
    this._flames.visible = k > 0.05;
    { const pm = this._pool.material as THREE.MeshBasicMaterial; pm.opacity = k * (0.05 + 0.4 * (1 - daylight)) * (0.8 + 0.3 * f); this._pool.visible = pm.opacity > 0.01; }
    this._glow.visible = k > 0.05;
    this._glowGain = f * (0.6 + 0.4 * (1 - daylight));   // (dimmer by day, when the glare would wash out)
    this._flames.scale.set(1, 0.85 + 0.3 * f * k, 1);
    coalMat().color.setRGB(1.4 * (0.25 + 0.75 * k) * (0.9 + 0.1 * f), 0.35 * k, 0.06 * k);
    const night = 1 - daylight;
    this._light.intensity = this._q === 'low' ? 0 : k * (0.3 + 2.0 * night) * (0.8 + 0.35 * f);
    this._smoke.update(time, k * 0.7, windX, windZ, daylight, viewportH);
  }

  get lit(): number { return this._lit; }

  dispose(): void {
    this._smoke.dispose();
    (this._glow.material as THREE.SpriteMaterial).dispose();
    (this._pool.material as THREE.Material).dispose();
    this.group.traverse(o => { const g = (o as THREE.Mesh).geometry; if (g) g.dispose(); });
  }
}
