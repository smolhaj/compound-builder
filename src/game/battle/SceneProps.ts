/**
 * The small props a cutscene's new beats need (sim/battleTypes.ts: house_door, loot, arson): the house door's leaf (shut, kicked, shot, swung open),
 * the loot carried off on people's backs, and fires set on purpose. Built when first used, fixed caps (one door leaf, 12 packs in ONE instanced
 * mesh, 4 fires), and `end` takes every mesh, geometry and material away so repeated raids leave nothing behind (the leak test counts them).
 * Scale: 1 unit = 6 m; a door is 0.17 wide and 0.37 tall.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ladderGone, newLadder, stepLadder, tipOf, type LadderLife } from './ladderLife';
import { bodySeg, ladderFall, LADDER_R, BODY_R, segGap, type P2, type Seg, type Solid } from './lieClear';
import type { BattleEvent } from '../../sim/battleTypes';
import { AftermathProps } from './AftermathProps';
import { AnimalBatches } from '../livestock/animalBatches';
import { easeLean } from '../livestock/standLean';
import { wildModelOf } from '../wildlife/wildModels';

export interface PropHooks {
  ground: (x: number, z: number) => number;
  /** What people stand on: the ground, or the boards of a house (absent: the ground). */
  floor?: (x: number, z: number) => number;
  puff: (p: THREE.Vector3, r0: number, r1: number, life: number, rise: number, color: number, o0: number, glow?: boolean) => void;
  flash: (p: THREE.Vector3, k: number, color: number) => void;
  /** A steady light that stays where it is put (one per fire, a fixed few made with the renderer so the shaders never change): index, place, intensity, color. */
  glow?: (i: number, p: THREE.Vector3, k: number, color: number) => void;
  shake: (v: number) => void;
}
export interface UnitAt { x: number; y: number; z: number; rot: number; dead: boolean; gone: boolean; down?: boolean }

const MAX_PACKS = 12, MAX_FIRES = 4, MAX_LADDERS = 10, MAX_FLARES = 2;
const FLAMES = 22, EMBERS = 10;
const DOOR_W = 0.17, DOOR_H = 0.37;
/** What a pack looks like by item (colors only: one box shape). */
const ITEM_COLOR: Record<string, number> = { food: 0x8a6a3a, canned: 0x7a5a2c, fuel: 0xa8321e, meds: 0xd9d9d0, ammo: 0x3d4a2a, tools: 0x555a60, guns: 0x222426, radio: 0x2c3a44, bedding: 0x6a5a7a, default: 0x6a5238 };
/** The pack color for what the sim says was taken ("3 cans of fuel", "canned food", ...). */
export const lootKind = (what: string): string => /fuel|gas|diesel/i.test(what) ? 'fuel' : /med|first aid|ifak/i.test(what) ? 'meds' : /ammo|round/i.test(what) ? 'ammo' : /gun|rifle|weapon/i.test(what) ? 'guns' : /tool/i.test(what) ? 'tools' : /radio/i.test(what) ? 'radio' : /food|can|flour|rice|meat|egg|bean|stap/i.test(what) ? 'food' : 'default';
export const itemColor = (item: string): number => ITEM_COLOR[item] ?? ITEM_COLOR.default;

interface Door { pivot: THREE.Group; leaf: THREE.Mesh; nx: number; nz: number; open: number; target: number; speed: number; shudder: number }
interface Fire { x: number; z: number; big: boolean; age: number; acc: number; spread?: boolean; smoke?: number; light?: number }

export class SceneProps {
  private _door: Door | null = null;
  private _packs: THREE.InstancedMesh | null = null;
  private _packOf: Array<{ unit: string; color: number }> = [];
  private _fires: Fire[] = [];
  private _flagOf: string[] = [];
  private _dog: { draw: AnimalBatches; id: string; breed: number; x: number; z: number; age: number; lean: [number, number] } | null = null;
  private _flagMesh: THREE.InstancedMesh | null = null;
  private _flares: Array<{ x: number; z: number; age: number; secs: number; acc: number }> = [];
  private _ladders: { x: number; z: number; h: number; fx: number; fz: number; life: LadderLife; /** Where it is laid (null: no room, it is taken away). */ lie?: { foot: P2; dir: P2 } | null }[] = [];
  private _ladderMesh: THREE.InstancedMesh | null = null;
  private _tFlag = 0;
  /** How high the roof of the building at (x, z) stands above the ground (set by the cutscene player from the obstacle boxes; 0 = open ground). Flames and smoke start there. */
  roofAt: (x: number, z: number) => number = () => 0;
  /** The building box (footprint and roof height) at a point, if any: set by the cutscene player. Flames run along its ridge and out of its walls. */
  boxAt: (x: number, z: number) => { x0: number; x1: number; z0: number; z1: number; h: number } | null = () => null;
  private _tex: THREE.Texture[] = [];
  private _flameMesh: THREE.InstancedMesh | null = null;
  private _flagU = { value: 0 };
  private readonly _m = new THREE.Matrix4();
  private readonly _q = new THREE.Quaternion();
  private readonly _e = new THREE.Euler();
  private readonly _c = new THREE.Color();
  private readonly _v = new THREE.Vector3();
  private readonly _s = new THREE.Vector3();
  private _geo: THREE.BufferGeometry[] = [];
  private _mat: THREE.Material[] = [];
  private readonly _group: THREE.Group;
  private readonly _h: PropHooks;
  private readonly _after: AftermathProps;
  constructor(group: THREE.Group, hooks: PropHooks) { this._group = group; this._h = hooks; this._after = new AftermathProps(group, { ground: hooks.ground, puff: hooks.puff, glow: hooks.glow }); }

  /** Counts for the leak test. */
  /** The grave's spade-holders and the two sides of the mound they stand on (AftermathProps). */
  diggerIds(): string[] { return this._after.diggerIds(); }
  graveStation(side: 1 | -1): { x: number; z: number } | null { return this._after.graveStation(side); }

  get live(): { door: boolean; packs: number; fires: number; ladders: number; /** Ladders still leaning on a wall (not tipped or picked up). */ standing: number } { return { door: !!this._door, packs: this._packOf.length, fires: this._fires.length, ladders: this._ladders.length, standing: this._ladders.filter(l => l.life.fell === null).length }; }

  /** Does he carry something off (a `loot` event of his)? */
  loaded(unit: string): boolean { return this._packOf.some(p => p.unit === unit); }

  end(): void {
    this._after.end();
    if (this._door) this._group.remove(this._door.pivot);
    if (this._packs) this._group.remove(this._packs);
    if (this._ladderMesh) this._group.remove(this._ladderMesh);
    this._ladderMesh = null; this._ladders = [];
    this._door = null; this._packs = null; this._packOf = []; this._fires = []; this._flares = []; this._flagOf = []; this._dog?.draw.dispose(); this._dog = null; if (this._flagMesh) this._group.remove(this._flagMesh); this._flagMesh = null;
    if (this._flameMesh) this._group.remove(this._flameMesh); this._flameMesh = null;
    for (const g of this._geo) g.dispose();
    for (const m of this._mat) m.dispose();
    for (const t of this._tex) t.dispose();
    this._geo = []; this._mat = []; this._tex = [];
  }

  onEvent(e: BattleEvent): void {
    if (e.kind === 'house_door') this._doorEvent(e);
    else if (e.kind === 'ladder') this._addLadder(e);
    else if (e.kind === 'flag') this._addFlag(e.unit);
    else if (e.kind === 'tool' || e.kind === 'grave' || e.kind === 'repair' || e.kind === 'lantern' || e.kind === 'rope') this._after.onEvent(e);
    else if (e.kind === 'alarm') this._addDog();
    else if (e.kind === 'flare') { if (this._flares.length < MAX_FLARES) this._flares.push({ x: e.x, z: e.z, age: 0, secs: e.secs, acc: 0 }); }
    else if (e.kind === 'loot') {
      if (this._packOf.length < MAX_PACKS && !this._packOf.some(p => p.unit === e.by)) this._packOf.push({ unit: e.by, color: itemColor(lootKind(e.what)) });
      this._ensurePacks();
    } else if (e.kind === 'fire') {
      // arson burns IN a building: the point is snapped into the nearest building box (the wall is often a hair outside it); with no building near, no free-standing flame is lit
      const bx = this.boxAt(e.x, e.z), cl = (v: number, lo: number, hi: number) => Math.min(hi - 0.05, Math.max(lo + 0.05, v));
      if (bx && this._fires.length < MAX_FIRES) this._fires.push({ x: cl(e.x, bx.x0, bx.x1), z: cl(e.z, bx.z0, bx.z1), big: true, age: 0, acc: 0 });
    }
  }

  /** A small fire on open ground, lit when the scene opens (a night of fires: `Battle.burn`). */
  burnAt(x: number, z: number): void { if (this._fires.length < MAX_FIRES) this._fires.push({ x, z, big: false, age: 2, acc: 0 }); }

  /**
   * Flames: ONE instanced mesh for every fire (a tapered tongue, additive, unlit), FLAMES tongues and EMBERS sparks per fire, so a fire reads from the moment
   * it is lit (the puffs alone were a dim blob for the first seconds). Each tongue flickers in height and leans; embers rise, shrink and start again.
   */
  private _updateFlames(dt: number): void {
    if (!this._fires.length) { if (this._flameMesh) this._flameMesh.count = 0; return; }
    if (!this._flameMesh) {
      // two crossed quads (so a tongue never goes edge-on) wearing a soft teardrop texture: white-yellow heart, orange body, red transparent tip, additive
      const a = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), b = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateY(Math.PI / 2);
      const geo = mergeGeometries([a, b])!; a.dispose(); b.dispose();
      const img = { data: new Uint8Array(64 * 128 * 4) };
      for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) {
        const t = y / 127, w = (x - 31.5) / 32;                       // t: 0 base .. 1 tip
        const half = Math.pow(1 - t, 0.8) * (0.6 + 0.4 * Math.min(1, t * 5)) + 0.01, d = Math.abs(w) / Math.max(0.05, half), edge = Math.max(0, 1 - d * d), fade = Math.min(1, (1 - t) * 3);
        const al = Math.pow(edge, 1.3) * fade, hot = Math.max(0, 1 - d * 1.3) * Math.max(0, 1 - t * 1.35);   // hot = near the heart and base
        const i = (y * 64 + x) * 4;
        img.data[i] = 255; img.data[i + 1] = Math.round(70 + 185 * hot + 40 * (1 - t) * (1 - d)); img.data[i + 2] = Math.round(10 + 190 * hot * hot); img.data[i + 3] = Math.round(255 * Math.min(1, al));
      }
      const tex = new THREE.DataTexture(img.data, 64, 128, THREE.RGBAFormat); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.flipY = false; tex.needsUpdate = true;
      const mat = new THREE.MeshBasicMaterial({ map: tex, color: 0xffffff, transparent: true, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide });
      this._geo.push(geo); this._mat.push(mat); this._tex.push(tex);
      this._flameMesh = new THREE.InstancedMesh(geo, mat, MAX_FIRES * (FLAMES + EMBERS));
      this._flameMesh.count = 0; this._flameMesh.frustumCulled = false; this._flameMesh.userData = { noSSAO: true };
      this._group.add(this._flameMesh);
    }
    const h = this._h, mesh = this._flameMesh;
    let n = 0;
    const cap = MAX_FIRES * (FLAMES + EMBERS);
    for (const f of this._fires) {
      const grow = Math.min(1, 0.45 + f.age / 3), box = f.big ? this.boxAt(f.x, f.z) : null, y = box ? h.ground((box.x0 + box.x1) / 2, (box.z0 + box.z1) / 2) : h.ground(f.x, f.z);
      const roof = box ? box.h : f.big ? this.roofAt(f.x, f.z) : 0;
      // the building's long axis: ridge flames run along it, window flames stand out of the long walls
      const cx = box ? (box.x0 + box.x1) / 2 : f.x, cz = box ? (box.z0 + box.z1) / 2 : f.z;
      const lx = box ? box.x1 - box.x0 : 0, lz = box ? box.z1 - box.z0 : 0, alongX = lx >= lz, half = Math.max(0.1, (alongX ? lx : lz) / 2 - 0.05), cross = Math.max(0.05, (alongX ? lz : lx) / 2);
      const place = (u: number, v: number, lift: number): [number, number, number] => alongX ? [cx + u * half, y + lift, cz + v * cross] : [cx + v * cross, y + lift, cz + u * half];
      for (let i = 0; i < FLAMES && n < cap; i++) {
        const ph = i * 2.399 + f.x * 3, fl = 0.72 + 0.28 * Math.sin(f.age * (5 + i * 1.1) + i * 2.1) + 0.12 * Math.sin(f.age * 15 + i * 3.3);
        let px: number, py: number, pz: number, ht: number, wd: number, hot: number;
        if (!f.big || !box) {
          const rr = (f.big ? 0.3 : 0.1) * ((i * 0.618) % 1); [px, py, pz] = [f.x + Math.cos(ph) * rr, y + 0.01, f.z + Math.sin(ph) * rr]; ht = (f.big ? 0.4 : 0.16) * grow * fl; wd = ht * 0.5; hot = 0.5;
        } else if (i < 10) {            // along the ridge, jittered, tall in the middle of the roof
          const u = -0.8 + 1.6 * (i / 9) + 0.1 * Math.sin(ph * 2), mid = 1 - Math.abs(u) * 0.6;
          [px, py, pz] = place(u, 0.1 * Math.sin(ph), roof - 0.02); ht = (0.11 + 0.1 * mid) * grow * fl; wd = ht * 0.5; hot = 0.35 + 0.4 * mid;
        } else if (i < 14) {           // out of the windows and the door on the long walls
          const side = i % 2 ? 1 : -1, u = -0.6 + 0.4 * (i - 10);
          [px, py, pz] = place(u, side * 1.02, roof * (0.3 + 0.12 * (i % 3))); ht = (0.15 + 0.07 * (i % 2)) * grow * fl; wd = ht * 0.6; hot = 0.55;
        } else {                       // a lower roar over the whole roof
          const u = -0.6 + 1.2 * (((i - 14) * 0.618) % 1), v = ((i * 0.377) % 1 - 0.5) * 1.2;
          [px, py, pz] = place(u, v * 0.5, roof - 0.1); ht = 0.09 * grow * fl; wd = ht * 0.55; hot = 0.4;
        }
        this._e.set(Math.sin(f.age * 3.5 + i) * 0.12, ph, Math.cos(f.age * 2.9 + i * 1.7) * 0.12 + 0.05 * Math.sin(f.age * 11 + i));
        this._q.setFromEuler(this._e);
        this._m.compose(this._v.set(px, py, pz), this._q, this._s.set(wd * 1.8, ht * 1.3, wd * 1.8));
        mesh.setMatrixAt(n, this._m);
        mesh.setColorAt(n, this._c.setRGB(1, 0.55 + 0.45 * hot, 0.25 + 0.6 * hot * hot));
        n++;
      }
      for (let i = 0; i < EMBERS && n < cap; i++) {
        const life = 1.4 + (i % 3) * 0.5, ph = ((f.age + i * 0.37) % life) / life, a = i * 2.1 + f.z * 5;
        const rise = ph * (0.45 + 0.3 * (i % 2)), sc = 0.016 * (1 - ph) * (0.6 + grow * 0.4);
        const u = -0.7 + 1.4 * ((i * 0.618) % 1), [ex, ey, ez] = box ? place(u, 0, roof) : [f.x, y + 0.2, f.z];
        this._q.identity();
        this._m.compose(this._v.set(ex + Math.cos(a) * 0.1 * ph + 0.07 * ph, ey + 0.1 + rise, ez + Math.sin(a) * 0.1 * ph), this._q, this._s.set(sc * 2, sc * 4, sc * 2));
        mesh.setMatrixAt(n, this._m);
        mesh.setColorAt(n, this._c.setHex(0xffc060));
        n++;
      }
    }
    mesh.count = n; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    void dt;
  }

  /** One instanced mesh for every ladder of the scene (two rails and six rungs, stretched to length). */
  private _addLadder(e: Extract<BattleEvent, { kind: 'ladder' }>): void {
    if (this._ladders.length >= MAX_LADDERS || this._ladders.some(l => Math.hypot(l.x - e.x, l.z - e.z) < 0.05 && Math.hypot(l.fx - e.fx, l.fz - e.fz) < 0.05)) return;
    if (!this._ladderMesh) {
      const parts: THREE.BufferGeometry[] = [];
      for (const sx of [-0.028, 0.028]) parts.push(new THREE.BoxGeometry(0.014, 1, 0.014).translate(sx, 0.5, 0));
      for (let i = 0; i < 7; i++) parts.push(new THREE.BoxGeometry(0.06, 0.012, 0.012).translate(0, 0.07 + i * 0.14, 0));
      const geo = mergeGeometries(parts)!;
      for (const p of parts) p.dispose();
      const mat = new THREE.MeshStandardMaterial({ color: 0x6b4d2c, roughness: 0.9 });
      this._geo.push(geo); this._mat.push(mat);
      this._ladderMesh = new THREE.InstancedMesh(geo, mat, MAX_LADDERS);
      this._ladderMesh.count = 0; this._ladderMesh.frustumCulled = false; this._ladderMesh.userData = { noSSAO: true };
      this._group.add(this._ladderMesh);
    }
    this._ladders.push({ x: e.x, z: e.z, h: e.h, fx: e.fx, fz: e.fz, life: newLadder(e.unit) });
    const m = this._ladderMesh;
    this._setLadder(this._ladders.length - 1, 0);
    m.count = this._ladders.length;
  }

  /** Put ladder `i` at `tip` (0 leaning on the wall .. 1 lying flat on its side on the ground); tip > 1 collapses it (picked up). */
  private _setLadder(i: number, tip: number, gone = false): void {
    const m = this._ladderMesh, l = this._ladders[i], h = this._h;
    if (!m) return;
    const top = new THREE.Vector3(l.x, h.ground(l.x, l.z) + l.h, l.z), foot = new THREE.Vector3(l.fx, h.ground(l.fx, l.fz), l.fz);
    const d = top.clone().sub(foot), L = d.length();
    const hz = new THREE.Vector3(d.x, 0, d.z).normalize(), x = new THREE.Vector3(-hz.z, 0, hz.x);
    // tipping over: the top swings from the wall to where there is room for it (`ladderFall`: along the wall, or out into the yard), the foot sliding if someone lies on it
    const side = l.lie ? new THREE.Vector3(l.lie.dir.x, 0, l.lie.dir.z) : x.clone();
    if (l.lie) { foot.x += (l.lie.foot.x - foot.x) * tip; foot.z += (l.lie.foot.z - foot.z) * tip; foot.y = h.ground(foot.x, foot.z); }
    const up = new THREE.Vector3(0, 1, 0), y0 = d.clone().normalize();
    // (lying, it follows the slope: the far end rests on the ground there and does not hang in the air)
    const slope = h.ground(foot.x + side.x * L, foot.z + side.z * L) - foot.y, flat = side.clone().multiplyScalar(L).addScaledVector(up, slope).normalize();
    const y = y0.clone().lerp(flat, tip).normalize();
    // (flat on its rails: the rungs end up level, square to the way it lies; near-opposite ends of the turn go through the same half)
    const across = new THREE.Vector3(-side.z, 0, side.x); if (across.dot(x) < 0) across.negate();
    const xw = x.clone().lerp(across, tip); if (xw.lengthSq() < 1e-4) xw.copy(across);
    xw.addScaledVector(y, -xw.dot(y)).normalize();
    const z = new THREE.Vector3().crossVectors(xw, y).normalize();
    foot.addScaledVector(up, tip * 0.012);
    if (gone) this._m.makeBasis(xw.multiplyScalar(0), y.multiplyScalar(0), z.multiplyScalar(0)).setPosition(foot);
    else this._m.makeBasis(xw, y.multiplyScalar(L), z).setPosition(foot);
    m.setMatrixAt(i, this._m);
    m.instanceMatrix.needsUpdate = true;
  }

  /** Ladders whose climber is done with them tip over where there is room, lie a while and are picked up; one that somebody goes down under or on is taken away. */
  private _stepLadders(dt: number, at: (id: string) => UnitAt | null, bodies: readonly Seg[], solid: Solid): void {
    for (let i = 0; i < this._ladders.length; i++) {
      const l = this._ladders[i];
      if (ladderGone(l.life)) continue;
      const before = tipOf(l.life), foot = { x: l.fx, z: l.fz };
      l.life = stepLadder(l.life, dt, l.life.owner ? at(l.life.owner) : null, foot);
      if (l.life.fell === null) continue;
      const len = Math.hypot(l.x - l.fx, l.z - l.fz, l.h);
      if (l.lie === undefined) { const n = Math.hypot(l.fx - l.x, l.fz - l.z) || 1; l.lie = ladderFall(foot, { x: (l.fx - l.x) / n, z: (l.fz - l.z) / n }, len, bodies, solid); }
      const lie = l.lie, seg = lie && { a: lie.foot, b: { x: lie.foot.x + lie.dir.x * len, z: lie.foot.z + lie.dir.z * len } };
      if (!seg || bodies.some(b => segGap(seg, b) < BODY_R + LADDER_R)) l.life = { ...l.life, fell: 1e6 };
      if (tipOf(l.life) !== before || ladderGone(l.life)) this._setLadder(i, tipOf(l.life), ladderGone(l.life));
    }
  }
  /** QA and the leak test: where the ladders are (standing, tipping or lying): foot, the ground point under the other end, and the tip (0 to 1). */
  ladderSegs(): Array<Seg & { tip: number }> {
    return this._ladders.filter(l => !ladderGone(l.life)).map(l => {
      const t = tipOf(l.life), len = Math.hypot(l.x - l.fx, l.z - l.fz, l.h);
      return t < 1 || !l.lie ? { a: { x: l.fx, z: l.fz }, b: { x: l.x, z: l.z }, tip: t } : { a: l.lie.foot, b: { x: l.lie.foot.x + l.lie.dir.x * len, z: l.lie.foot.z + l.lie.dir.z * len }, tip: t };
    });
  }

  /** A white cloth on a stick, held up by one man (the envoy of a parley): one instanced mesh, two at most. */
  private _addFlag(unit: string): void {
    if (this._flagOf.length >= 2 || this._flagOf.includes(unit)) return;
    if (!this._flagMesh) {
      // a tall stick and a real cloth: a subdivided sheet (0.42 x 0.28) with folds baked in and a wave weight `aw` (0 at the pole, 1 at the free edge) that the
      // material's vertex shader swings in the wind; two sheets in a V (turned 45 degrees) so one is never edge-on to the camera, at gate distance included
      const W = 0.19, Hc = 0.11, cloth = (ry: number): THREE.BufferGeometry => {
        const g = new THREE.PlaneGeometry(W, Hc, 10, 5).translate(W / 2, 0, 0);
        const pos = g.attributes.position as THREE.BufferAttribute, aw = new Float32Array(pos.count);
        for (let i = 0; i < pos.count; i++) {
          const w = pos.getX(i) / W; aw[i] = w;
          pos.setZ(i, Math.sin(w * 11 + pos.getY(i) * 9) * 0.008 * w + Math.sin(w * 5) * 0.012 * w);   // static folds, deeper toward the free edge
          pos.setY(i, pos.getY(i) - 0.03 * w * w);                                                     // the free edge sags
        }
        g.setAttribute('aw', new THREE.BufferAttribute(aw, 1)); g.computeVertexNormals(); g.translate(0.006, 0.25, 0).rotateY(ry);
        return g;
      };
      const stick = new THREE.BoxGeometry(0.008, 0.31, 0.008).translate(0, 0.155, 0);
      stick.setAttribute('aw', new THREE.BufferAttribute(new Float32Array(stick.attributes.position.count), 1));
      const parts = [stick, cloth(Math.PI / 4), cloth(-Math.PI / 4)];
      const geo = mergeGeometries(parts)!;
      for (const g of parts) g.dispose();
      const mat = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.85, emissive: 0x7c7a74, side: THREE.DoubleSide });
      const U = this._flagU;
      mat.onBeforeCompile = sh => {
        sh.uniforms.uWind = U;
        sh.vertexShader = 'attribute float aw; uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed += normal * (sin(aw * 13.0 - uWind * 7.0) * 0.016 + sin(aw * 6.0 - uWind * 4.3) * 0.012) * aw;');
      };
      this._geo.push(geo); this._mat.push(mat);
      this._flagMesh = new THREE.InstancedMesh(geo, mat, 2);
      this._flagMesh.count = 0; this._flagMesh.frustumCulled = false; this._flagMesh.userData = { noSSAO: true };
      this._group.add(this._flagMesh);
    }
    this._flagOf.push(unit);
  }

  centerOf: () => { x: number; z: number } = () => ({ x: 0, z: 0 });
  /** The household's dog: its model and coat (game/wildlife/models/dogs). None: a brown mutt. */
  dogLook: () => { id: string; breed: number } | null = () => null;
  /** The yard dog is up and barking in this scene (the household's own dog is the one drawn: people/DogRenderer hides it meanwhile). */
  get dogUp(): boolean { return this._dog !== null; }
  /** The yard dog, barking at the drive from the alarm on: the same modeled dog the family's are drawn with, made here on first use and taken away by `end`. Placed beside the house. */
  private _addDog(): void {
    if (this._dog) return;
    const c = this.centerOf(), look = this.dogLook() ?? { id: 'dog_mutt', breed: 0 }, x = c.x + 0.7, z = c.z + 0.55;
    this._dog = { draw: new AnimalBatches(this._group, 1, 'scene_dog', wildModelOf), ...look, x, z, age: 0, lean: easeLean(undefined, this._h.ground, x, z, 0.05, 1) };
    this._drawDog(0);
  }
  private _drawDog(bark: number): void {
    const d = this._dog!, c = this.centerOf();
    d.draw.begin();
    d.draw.put({ id: d.id, breed: d.breed, x: d.x, y: this._h.ground(d.x, d.z), z: d.z, rot: Math.atan2(d.x - c.x, d.z - c.z) + 0.4, phase: 0, gait: 0, graze: 0, seed: 0.37, tone: 0.4, size: 1, lie: 0, wag: 0, alert: 0.55 + 0.45 * bark, li: 0, lean: d.lean, nx: d.lean[0], nz: d.lean[1] });
    d.draw.flush(d.age);
  }

  private _ensurePacks(): void {
    if (this._packs) return;
    const geo = new THREE.BoxGeometry(0.07, 0.06, 0.05), mat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
    this._geo.push(geo); this._mat.push(mat);
    this._packs = new THREE.InstancedMesh(geo, mat, MAX_PACKS);
    this._packs.count = 0; this._packs.frustumCulled = false; this._packs.userData = { noSSAO: true };
    this._group.add(this._packs);
  }

  private _ensureDoor(e: Extract<BattleEvent, { kind: 'house_door' }>): Door {
    if (this._door) return this._door;
    const geo = new THREE.BoxGeometry(DOOR_W, DOOR_H, 0.014).translate(DOOR_W / 2, DOOR_H / 2, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0x5e4129, roughness: 0.85 });
    this._geo.push(geo); this._mat.push(mat);
    const leaf = new THREE.Mesh(geo, mat), pivot = new THREE.Group();
    pivot.add(leaf);
    // the hinge is at one side of the opening; the leaf lies across it (closed) and swings in, against the way out
    const px = -e.nz, pz = e.nx;   // along the wall
    pivot.position.set(e.x - px * DOOR_W / 2, (this._h.floor ?? this._h.ground)(e.x, e.z) + 0.01, e.z - pz * DOOR_W / 2);
    pivot.rotation.y = Math.atan2(px, pz) - Math.PI / 2;   // leaf's +x runs along the wall
    this._group.add(pivot);
    // shut state: rotation 0 relative to the base yaw; open: swung inward by `open` radians
    this._door = { pivot, leaf, nx: e.nx, nz: e.nz, open: 0, target: 0, speed: 3, shudder: 0 };
    (this._door.pivot.userData as { base: number }).base = pivot.rotation.y;
    return this._door;
  }

  private _doorEvent(e: Extract<BattleEvent, { kind: 'house_door' }>): void {
    const d = this._ensureDoor(e), h = this._h, p = new THREE.Vector3(e.x, (h.floor ?? h.ground)(e.x, e.z) + 0.18, e.z);
    if (e.action === 'open') { d.target = 1.5; d.speed = 2.6; }
    else if (e.action === 'close') { d.target = 0; d.speed = 5; h.shake(0.04); }
    else if (!e.ok) {
      // it holds: the leaf jumps in its frame, dust off the lintel
      d.shudder = 0.45; h.shake(0.12);
      for (let i = 0; i < 3; i++) h.puff(p.clone().add(new THREE.Vector3((i - 1) * 0.05, 0.12, 0)), 0.02, 0.09, 0.9, 0.03, 0x9a8c74, 0.45);
    } else {
      d.target = e.action === 'charge' ? 1.9 : 1.45; d.speed = 9; h.shake(e.action === 'charge' ? 0.3 : 0.16);
      if (e.action === 'shoot') h.flash(p, 3, 0xffc070);
      if (e.action === 'charge') h.flash(p, 14, 0xffd9a0);
      for (let i = 0; i < 6; i++) h.puff(p.clone().add(new THREE.Vector3(((i % 3) - 1) * 0.06, (i >> 1) * 0.05 - 0.05, 0)), 0.02, 0.1 + 0.02 * i, 1.1, 0.05, i % 2 ? 0x8f8068 : 0x6e5a42, 0.5);
    }
  }

  update(dt: number, at: (id: string) => UnitAt | null, lying: readonly UnitAt[] = [], solid: Solid = () => false): void {
    const h = this._h;
    this._after.update(dt, at);
    this._stepLadders(dt, at, this._ladders.length ? lying.map(u => bodySeg(u.x, u.z, u.rot)) : [], solid);
    const d = this._door;
    if (d) {
      d.open += Math.sign(d.target - d.open) * Math.min(Math.abs(d.target - d.open), d.speed * dt);
      const base = (d.pivot.userData as { base: number }).base;
      d.shudder = Math.max(0, d.shudder - dt);
      d.pivot.rotation.y = base + d.open + Math.sin(d.shudder * 70) * d.shudder * 0.18;
    }
    if (this._packs) {
      let n = 0;
      for (const p of this._packOf) {
        const u = at(p.unit);
        if (!u || u.dead || u.gone) continue;
        // on the back, a little above the shoulder
        this._e.set(0, u.rot, 0);
        this._q.setFromEuler(this._e);
        this._m.compose(new THREE.Vector3(u.x - Math.sin(u.rot) * 0.045, (u.y < 0.05 ? h.floor ?? h.ground : h.ground)(u.x, u.z) + u.y + 0.17, u.z - Math.cos(u.rot) * 0.045), this._q, new THREE.Vector3(1, 1, 1));
        this._packs.setMatrixAt(n, this._m);
        this._packs.setColorAt(n, this._c.setHex(p.color));
        n++;
      }
      this._packs.count = n;
      this._packs.instanceMatrix.needsUpdate = true;
      if (this._packs.instanceColor) this._packs.instanceColor.needsUpdate = true;
    }
    // a flare: a hard red-white light high over the yard, drifting down, for its seconds (it refreshes a light of the battle renderer's own pool: no new light, no new shader)
    for (let i = this._flares.length - 1; i >= 0; i--) {
      const f = this._flares[i];
      f.age += dt; f.acc += dt;
      if (f.age > f.secs) { this._flares.splice(i, 1); continue; }
      if (f.acc < 0.12) continue;
      f.acc = 0;
      const rise = Math.min(1, f.age / 1.2), fall = Math.max(0, (f.age - 1.2) / Math.max(1, f.secs - 1.2)), y = h.ground(f.x, f.z) + 1.5 * rise * (1 - 0.6 * fall), fade = Math.min(1, (f.secs - f.age) / 2);
      h.flash(new THREE.Vector3(f.x + Math.sin(f.age * 0.7) * 0.2, y, f.z), 9 * fade + 1, 0xff9a80);
      h.puff(new THREE.Vector3(f.x + Math.sin(f.age * 0.7) * 0.2, y, f.z), 0.03, 0.09, 0.5, 0, 0xffb090, 0.9, true);
    }
    if (this._dog) {
      // barking: the head jerks up and back three times a second, and he turns to face the drive
      const d = this._dog; d.age += dt;
      const bark = Math.max(0, Math.sin(d.age * 18)) * (Math.sin(d.age * 3) > 0 ? 1 : 0.2);
      this._drawDog(bark);
      if (d.age > 3 && Math.floor(d.age * 3) !== Math.floor((d.age - dt) * 3) && bark > 0.3) h.puff(new THREE.Vector3(d.x, h.ground(d.x, d.z) + 0.12, d.z), 0.01, 0.05, 0.4, 0.02, 0xdddddd, 0.15);
    }
    if (this._flagMesh) {
      let n = 0;
      for (const id of this._flagOf) {
        const u = at(id);
        if (!u || u.dead || u.gone) continue;
        // held up in the right hand, the cloth streaming a little in the wind
        this._e.set(0, u.rot + Math.sin(this._tFlag * 3) * 0.08, 0);
        this._q.setFromEuler(this._e);
        this._m.compose(new THREE.Vector3(u.x + Math.cos(u.rot) * 0.045, (u.y < 0.05 ? h.floor ?? h.ground : h.ground)(u.x, u.z) + u.y + 0.06, u.z - Math.sin(u.rot) * 0.045), this._q, new THREE.Vector3(1, 1, 1));
        this._flagMesh.setMatrixAt(n++, this._m);
      }
      this._flagMesh.count = n; this._flagMesh.instanceMatrix.needsUpdate = true;
      this._tFlag += dt; this._flagU.value = this._tFlag;
    }
    this._updateFlames(dt);
    for (const f of this._fires) {
      f.age += dt; f.acc += dt;
      // the fire spreads: a few seconds on, a second one takes along the wall (at most MAX_FIRES burning), and the smoke piles up thick enough to hide the yard behind it
      if (!f.spread && f.age > 7 && this._fires.length < (f.big ? MAX_FIRES : 2)) { f.spread = true; const a = f.x * 12.9898 + f.z * 78.233, bx = this.boxAt(f.x, f.z), cl = (v: number, lo: number, hi: number) => Math.min(hi - 0.05, Math.max(lo + 0.05, v)); this._fires.push({ x: bx ? cl(f.x + Math.cos(a) * 0.5, bx.x0, bx.x1) : f.x + Math.cos(a) * 0.5, z: bx ? cl(f.z + Math.sin(a) * 0.5, bx.z0, bx.z1) : f.z + Math.sin(a) * 0.5, big: f.big, age: 0, acc: 0 }); }
      // the firelight: ONE steady light per fire, brightening over the first seconds and then only breathing (two slow sines, under 10 % either way): a fire
      // lights a room evenly, it does not strobe (the old on-off flash every half second made the interior flicker between red and dark)
      { const i = this._fires.indexOf(f), grow0 = Math.min(1, 0.5 + f.age / 4), target = (4 * grow0 + 1.2) * (1 + 0.06 * Math.sin(f.age * 1.9 + i) + 0.04 * Math.sin(f.age * 3.1 + i * 2));
        f.light = (f.light ?? 0) + (target - (f.light ?? 0)) * Math.min(1, dt * 2.5);
        h.glow?.(i, new THREE.Vector3(f.x, h.ground(f.x, f.z) + 0.25, f.z), f.light, 0xff8a30); }
      f.smoke = (f.smoke ?? 0) + dt;
      if (f.smoke > 0.45) { f.smoke = 0; const yy = h.ground(f.x, f.z); h.puff(new THREE.Vector3(f.x, yy + (f.big ? Math.max(0.5, this.roofAt(f.x, f.z)) : 0.3), f.z), 0.15, 0.9 + Math.min(1, f.age / 10) * 0.6, 5, 0.25, 0x2a2826, 0.42); }
      if (f.acc < (f.big ? 0.1 : 0.16)) continue;
      f.acc = 0;
      const y = h.ground(f.x, f.z), r = f.big ? 0.45 : 0.14, grow = Math.min(1, 0.55 + f.age / 5);
      const jx = (Math.sin(f.age * 7.3) * 0.5) * r * grow, jz = (Math.cos(f.age * 5.1) * 0.5) * r * grow;
      h.puff(new THREE.Vector3(f.x + jx, y + 0.05, f.z + jz), 0.05 * (0.5 + grow), 0.18 * (0.5 + grow) * (f.big ? 2 : 1), 0.7, 0.28, 0xff7a24, 0.9, true);
      h.puff(new THREE.Vector3(f.x - jx, y + 0.2 * grow, f.z - jz), 0.1, 0.5 * (f.big ? 2 : 1), 2.6, 0.45, 0x2a2826, 0.55);
    }
  }
}
