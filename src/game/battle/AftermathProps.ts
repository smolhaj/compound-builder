/**
 * The props of the quiet after a fight that has a death in it (sim/raidDrama.ts): the tools in people's hands (a shovel, a rake, a hammer), the grave (pit,
 * mound, a plank marker), and the planks nailed across a breach. Everything drawn here is something a caption says is happening: a grave that is dug when
 * "they dig", a mound when "they fill it in". Instanced where there are several, fixed small caps, all of it taken away in `end()` (the leak test counts).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BattleEvent } from '../../sim/battleTypes';

type ToolKind = 'shovel' | 'rake' | 'hammer' | 'sledge' | 'saw' | 'torch';
const MAX_TOOLS = 3;
interface Hooks { ground: (x: number, z: number) => number; glow?: (i: number, p: THREE.Vector3, k: number, color: number) => void; puff: (p: THREE.Vector3, r0: number, r1: number, life: number, rise: number, color: number, o0: number, glow?: boolean) => void }
/** How far off the grave's middle a digger stands (units). */
export const GRAVE_STATION = 0.27;
/** The phase (radians) a digger's spade stroke is offset by: the two diggers' strokes alternate, never in step. */
export function strokePhase(unit: string, diggers: readonly string[]): number { return (Math.max(0, diggers.indexOf(unit)) % 2) * Math.PI; }
interface Grave { x: number; z: number; dig: { t0: number; secs: number } | null; fill: { t0: number; secs: number } | null; lowered: boolean; yaw: number }
interface Repair { x: number; z: number; w: number; heading: number; t0: number; secs: number }
interface Held { unit: string; what: ToolKind; t0: number; secs: number }

const part = (g: THREE.BufferGeometry, color: number): THREE.BufferGeometry => {
  const n = g.getAttribute('position').count, c = new Float32Array(n * 3), k = new THREE.Color(color);
  for (let i = 0; i < n; i++) { c[i * 3] = k.r; c[i * 3 + 1] = k.g; c[i * 3 + 2] = k.b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
};
const ROPE = 0x8a7448, ROPE_DK = 0x57462a, WOOD = 0x6e5233, IRON = 0x8a8d90, PIT = 0x1c130b, PLANK = 0xa98a58;

export class AftermathProps {
  private _held: Held[] = [];
  private _meshes = new Map<ToolKind, THREE.InstancedMesh>();
  private _grave: { g: Grave; group: THREE.Group; pit: THREE.Mesh; mound: THREE.Group; spoil: THREE.Group; marker: THREE.Group } | null = null;
  private _repair: { r: Repair; group: THREE.Group; planks: THREE.Mesh[] } | null = null;
  private _lantern: { group: THREE.Group; x: number; z: number; age: number; harsh: boolean } | null = null;
  private _rope: THREE.Group | null = null;
  private _geo: THREE.BufferGeometry[] = [];
  private _mat: THREE.Material[] = [];
  private _t = 0;
  private _puffAt = 0;
  private readonly _m = new THREE.Matrix4();
  private readonly _q = new THREE.Quaternion();
  private readonly _e = new THREE.Euler();
  private readonly _p = new THREE.Vector3();
  private readonly _up = new THREE.Vector3();
  private readonly _ax = new THREE.Vector3();
  private readonly _s = new THREE.Vector3(1, 1, 1);
  private readonly _group: THREE.Group;
  private readonly _h: Hooks;
  constructor(group: THREE.Group, hooks: Hooks) { this._group = group; this._h = hooks; }

  /** Units holding a spade at the grave, in a stable order (two diggers take opposite sides). */
  diggerIds(): string[] { return this._grave ? [...new Set(this._held.filter(h => h.what === 'shovel').map(h => h.unit))].sort() : []; }

  /** Where a digger stands: `side` 1 or -1 is the mound's long side, `GRAVE_STATION` off its middle (the pit is 0.26 long and 0.14 wide, the mound's lumps reach about 0.17 out, so the boots stay clear of them). */
  graveStation(side: 1 | -1): { x: number; z: number } | null {
    const g = this._grave?.g; if (!g) return null;
    return { x: g.x + Math.sin(g.yaw) * GRAVE_STATION * side, z: g.z + Math.cos(g.yaw) * GRAVE_STATION * side };
  }

  get live(): { tools: number; grave: boolean; repair: boolean; lantern: boolean; rope: boolean } { return { tools: this._held.length, grave: !!this._grave, repair: !!this._repair, lantern: !!this._lantern, rope: !!this._rope }; }

  private _mesh(what: ToolKind): THREE.InstancedMesh {
    let m = this._meshes.get(what);
    if (m) return m;
    // a tool is a handle and a head, 0.2 to 0.26 long (a person is 0.28 tall): vertex colours, one shared material
    const parts: THREE.BufferGeometry[] = what === 'shovel'
      ? [part(new THREE.BoxGeometry(0.012, 0.21, 0.012).translate(0, 0.105, 0), WOOD), part(new THREE.BoxGeometry(0.05, 0.06, 0.008).translate(0, -0.025, 0), IRON)]
      : what === 'rake'
        ? [part(new THREE.BoxGeometry(0.012, 0.21, 0.012).translate(0, 0.105, 0), WOOD), part(new THREE.BoxGeometry(0.11, 0.012, 0.012).translate(0, -0.004, 0), IRON), part(new THREE.BoxGeometry(0.11, 0.02, 0.004).translate(0, -0.018, 0), IRON)]
        : what === 'sledge'
          ? [part(new THREE.BoxGeometry(0.014, 0.19, 0.014).translate(0, 0.095, 0), WOOD), part(new THREE.BoxGeometry(0.07, 0.04, 0.04).translate(0, 0.2, 0), IRON)]
          : what === 'saw'
            ? [part(new THREE.BoxGeometry(0.012, 0.03, 0.03).translate(0, 0.015, 0), WOOD), part(new THREE.BoxGeometry(0.006, 0.02, 0.15).translate(0, 0.03, 0.09), IRON)]
            : what === 'torch'
              ? [part(new THREE.BoxGeometry(0.014, 0.014, 0.12).translate(0, 0.03, 0.04), 0x3a3d40), part(new THREE.BoxGeometry(0.01, 0.01, 0.03).translate(0, 0.03, 0.115), 0xffb347)]
              : [part(new THREE.BoxGeometry(0.012, 0.1, 0.012).translate(0, 0.05, 0), WOOD), part(new THREE.BoxGeometry(0.045, 0.022, 0.022).translate(0, 0.105, 0), IRON)];
    const geo = mergeGeometries(parts)!;
    for (const p of parts) p.dispose();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    this._geo.push(geo); this._mat.push(mat);
    m = new THREE.InstancedMesh(geo, mat, MAX_TOOLS);
    m.count = 0; m.frustumCulled = false; m.userData = { noSSAO: true };
    this._group.add(m); this._meshes.set(what, m);
    return m;
  }

  /** Turned earth: a heap of low, flat-shaded lumps in three browns (not a smooth slab). */
  private _lumps(): THREE.Group {
    const g = new THREE.Group();
    const geo = new THREE.IcosahedronGeometry(1, 0);
    this._geo.push(geo);
    const spots: Array<[number, number, number, number, number, number]> = [[-0.09, 0, 0.01, 0.09, 0.05, 0.07], [0.0, 0, 0.035, 0.1, 0.06, 0.06], [0.08, 0, -0.01, 0.09, 0.045, 0.07], [-0.03, 0, -0.045, 0.08, 0.04, 0.05], [0.11, 0, 0.045, 0.06, 0.035, 0.045], [-0.12, 0, -0.03, 0.05, 0.03, 0.04], [0.02, 0.025, 0, 0.07, 0.04, 0.05]];
    [0x57391f, 0x452c17, 0x654625].forEach(c => { const m = new THREE.MeshStandardMaterial({ color: c, roughness: 1, flatShading: true }); this._mat.push(m); (g.userData.mats ??= []).push(m); });
    spots.forEach(([x, y, z, sx, sy, sz], i) => { const m = new THREE.Mesh(geo, (g.userData.mats as THREE.Material[])[i % 3]); m.position.set(x, y + sy * 0.4, z); m.scale.set(sx, sy, sz); m.rotation.y = i * 0.9; g.add(m); });
    return g;
  }

  private _box(w: number, h: number, d: number, color: number): THREE.Mesh {
    const geo = new THREE.BoxGeometry(w, h, d), mat = new THREE.MeshStandardMaterial({ color, roughness: 0.95 });
    this._geo.push(geo); this._mat.push(mat);
    return new THREE.Mesh(geo, mat);
  }

  onEvent(e: BattleEvent): void {
    if (e.kind === 'tool') {
      this._held = this._held.filter(x => x.unit !== e.unit);
      if (this._held.length < MAX_TOOLS * 3) this._held.push({ unit: e.unit, what: e.what, t0: this._t, secs: e.secs });
    } else if (e.kind === 'grave') {
      if (!this._grave) {
        const group = new THREE.Group(), y = this._h.ground(e.x, e.z);
        const pit = this._box(0.26, 0.012, 0.14, PIT), mound = this._lumps(), spoil = this._lumps(), marker = new THREE.Group();
        const post = this._box(0.012, 0.09, 0.012, PLANK), bar = this._box(0.06, 0.012, 0.012, PLANK);
        post.position.y = 0.045; bar.position.y = 0.07; marker.add(post, bar);
        const yaw = 0.5 + ((e.x * 12.9898 + e.z * 78.233) % 1) * 0.4;
        group.position.set(e.x, y, e.z); group.rotation.y = yaw;
        pit.position.y = 0.004; mound.position.y = 0; marker.position.set(-0.17, 0, 0);
        // (the earth thrown up beside the pit while it is dug: what makes a dark patch read as a hole)
        spoil.position.set(0.2, 0, 0.02); spoil.scale.setScalar(0.01);
        pit.visible = mound.visible = marker.visible = spoil.visible = false;
        group.add(pit, mound, spoil, marker);
        this._group.add(group);
        this._grave = { g: { x: e.x, z: e.z, dig: null, fill: null, lowered: false, yaw }, group, pit, mound, spoil, marker };
      }
      const G = this._grave.g;
      if (e.stage === 'dig') G.dig = { t0: this._t, secs: Math.max(1, e.secs) };
      else if (e.stage === 'lower') G.lowered = true;
      else G.fill = { t0: this._t, secs: Math.max(1, e.secs) };
    } else if (e.kind === 'lantern') {
      // a hand lantern set on the ground (the questioning at night): a dark frame, a lit glass, a handle; ONE light, from the renderer's own fixed few (no shadow, no new shader)
      if (this._lantern) return;
      const group = new THREE.Group();
      const glass = new THREE.MeshBasicMaterial({ color: 0xffc46a, toneMapped: false });
      const base = this._box(0.034, 0.008, 0.034, 0x2b2a28), top = this._box(0.034, 0.008, 0.034, 0x2b2a28), core = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.04, 0.026), glass);
      this._geo.push(core.geometry); this._mat.push(glass);
      base.position.y = 0.004; core.position.y = 0.028; top.position.y = 0.052;
      const handle = this._box(0.03, 0.004, 0.004, 0x2b2a28); handle.position.y = 0.064;
      group.add(base, core, top, handle);
      for (const m of group.children) { m.castShadow = false; m.receiveShadow = false; m.userData.noSSAO = true; }
      group.position.set(e.x, this._h.ground(e.x, e.z), e.z);
      this._group.add(group);
      this._lantern = { group, x: e.x, z: e.z, age: 0, harsh: !!e.harsh };
    } else if (e.kind === 'rope') {
      // the cord around a bound man's wrists: one wrap, a knot and two loose ends, a single merged mesh (no shadow, one material)
      if (this._rope) return;
      const wrap = part(new THREE.BoxGeometry(0.044, 0.007, 0.012), ROPE), knot = part(new THREE.BoxGeometry(0.008, 0.008, 0.008), ROPE_DK), tail = part(new THREE.BoxGeometry(0.003, 0.02, 0.003), ROPE), tail2 = part(new THREE.BoxGeometry(0.003, 0.014, 0.003), ROPE_DK);
      knot.translate(0.008, 0, 0.007); tail.translate(0.011, -0.012, 0.009); tail2.translate(0.004, -0.009, 0.01);
      const geo = mergeGeometries([wrap, knot, tail, tail2]);
      wrap.dispose(); knot.dispose(); tail.dispose(); tail2.dispose();
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
      this._geo.push(geo); this._mat.push(mat);
      const m = new THREE.Mesh(geo, mat); m.castShadow = false; m.receiveShadow = false; m.userData.noSSAO = true;
      // (his hands, kneeling: a little in front of his belly, about 0.1 above the ground; the figure's own forward is +z of his heading)
      const group = new THREE.Group();
      group.position.set(e.x + Math.sin(e.face) * 0.045, this._h.ground(e.x, e.z) + 0.085, e.z + Math.cos(e.face) * 0.045); group.rotation.y = e.face;
      group.add(m); this._group.add(group); this._rope = group;
    } else if (e.kind === 'repair') {
      if (this._repair) return;
      const group = new THREE.Group(), planks: THREE.Mesh[] = [];
      for (let i = 0; i < 3; i++) { const p = this._box(Math.max(0.25, e.w * 0.95), 0.045, 0.018, PLANK); p.position.y = 0.09 + i * 0.12; p.rotation.z = (i - 1) * 0.035; p.visible = false; group.add(p); planks.push(p); }
      group.position.set(e.x, this._h.ground(e.x, e.z), e.z); group.rotation.y = e.heading - Math.PI / 2;
      this._group.add(group);
      this._repair = { r: { x: e.x, z: e.z, w: e.w, heading: e.heading, t0: this._t, secs: Math.max(1, e.secs) }, group, planks };
    }
  }

  update(dt: number, at: (id: string) => { x: number; y: number; z: number; rot: number; dead: boolean; gone: boolean } | null): void {
    this._t += dt;
    // tools in hand: held forward at the hip and swung (dig and rake: a stroke every 0.8 s; hammer: quick taps)
    const per = new Map<ToolKind, number>();
    for (const m of this._meshes.values()) m.count = 0;
    this._held = this._held.filter(x => this._t - x.t0 < x.secs + 0.2);
    const diggerSet = this.diggerIds();
    for (const h of this._held) {
      const u = at(h.unit); if (!u || u.dead || u.gone) continue;
      const mesh = this._mesh(h.what), n = per.get(h.what) ?? 0; if (n >= MAX_TOOLS) continue;
      per.set(h.what, n + 1);
      const age = this._t - h.t0, k = h.what === 'hammer' ? 7 : h.what === 'sledge' ? 3 : h.what === 'saw' ? 9 : h.what === 'torch' ? 1.5 : 4.2, swing = Math.sin(age * k + (h.what === 'shovel' ? strokePhase(h.unit, diggerSet) : 0)) * 0.5 + 0.5;
      // in the hand ahead of the body, the head down by the ground at the bottom of the stroke
      const fx = Math.sin(u.rot), fz = Math.cos(u.rot);
      const reach = 0.085 + swing * 0.03;
      const raised = h.what === 'hammer' || h.what === 'sledge', level = h.what === 'saw' || h.what === 'torch';
      this._p.set(u.x + fx * reach + fz * 0.03, this._h.ground(u.x, u.z) + u.y + (raised ? 0.12 : level ? 0.13 : 0.1) + (level ? 0 : (1 - swing) * 0.03), u.z + fz * reach - fx * 0.03);
      this._e.set(h.what === 'sledge' ? -1.3 + swing * 1.9 : raised ? -0.9 + swing * 1.5 : level ? 0.1 : 0.35 + swing * 0.55, u.rot, 0, 'YXZ');
      this._q.setFromEuler(this._e);
      // a spade at the grave is driven into the mound's edge from the digger's own side, leaning back toward his hands (never across the pit: two diggers' spades do not cross)
      const gv = this._grave?.g;
      if (h.what === 'shovel' && gv) {
        const dx = u.x - gv.x, dz = u.z - gv.z, dl = Math.hypot(dx, dz);
        if (dl > 0.03 && dl < 0.6) {
          const ox = dx / dl, oz = dz / dl, edge = 0.075 + (1 - swing) * 0.03, gy = this._h.ground(gv.x, gv.z) + 0.012 + swing * 0.02;
          // the shaft runs from the blade in the mound's edge to the digger's own hand, so two diggers on one side keep their spades side by side (a fixed lean crossed them)
          const hx = u.x + fx * 0.05, hy = this._h.ground(u.x, u.z) + u.y + 0.1, hz = u.z + fz * 0.05, cx = gv.x + ox * edge, cz = gv.z + oz * edge;
          let ax = hx - cx, ay = hy - gy, az = hz - cz; const al = Math.hypot(ax, ay, az) || 1; ax /= al; ay /= al; az /= al;
          if (ay < 0.35) { const k = Math.hypot(ax, az) || 1; ax = ax / k * 0.94; az = az / k * 0.94; ay = 0.35; }   // (never flatter than about 70 degrees off upright)
          // (the spade's origin is the neck; its blade runs 0.055 down the handle's line)
          this._p.set(cx + ax * 0.055, gy + ay * 0.055, cz + az * 0.055);
          this._q.setFromUnitVectors(this._up.set(0, 1, 0), this._ax.set(ax, ay, az));
        }
      }
      this._m.compose(this._p, this._q, this._s);
      mesh.setMatrixAt(n, this._m); mesh.count = n + 1; mesh.instanceMatrix.needsUpdate = true;
    }
    // the grave: the pit opens as they dig, the fallen lies in it, the mound rises as they fill it in, and a plank marks the head
    const gr = this._grave;
    if (gr) {
      const { g } = gr;
      const dug = g.dig ? Math.min(1, (this._t - g.dig.t0) / g.dig.secs) : 0;
      gr.pit.visible = dug > 0; gr.pit.scale.set(0.25 + 0.75 * dug, 1, 0.25 + 0.75 * dug);
      const filled = g.fill ? Math.min(1, (this._t - g.fill.t0) / g.fill.secs) : 0;
      gr.mound.visible = filled > 0.02; gr.mound.scale.set(0.6 + 0.4 * filled, Math.max(0.2, Math.sqrt(filled)), 0.6 + 0.4 * filled);
      if (filled > 0.5) gr.pit.visible = false;   // (the earth has covered it)
      const heap = dug * (1 - filled);
      gr.spoil.visible = heap > 0.05; gr.spoil.scale.setScalar(0.25 + 0.55 * heap);
      gr.marker.visible = filled >= 1;
      // earth flying: a brown puff off the spade every third of a second while they dig or fill
      if (((g.dig && dug < 1) || (g.fill && filled < 1)) && this._t - this._puffAt > 0.33) {
        this._puffAt = this._t;
        this._h.puff(new THREE.Vector3(g.x + Math.cos(this._t * 3) * 0.05, this._h.ground(g.x, g.z) + 0.04, g.z + Math.sin(this._t * 3) * 0.05), 0.012, 0.045, 0.55, 0.03, 0x6b5232, 0.7);
      }
    }
    // the lantern's light: steady with a slow breath (it is a flame behind glass), warm, reaching about two person-heights
    const ln = this._lantern;
    if (ln) {
      // kind: a warm lantern, a little higher and fuller; harsh: low and dim, so the light comes up at the faces from below
      ln.age += dt;
      this._h.glow?.(0, this._p.set(ln.x, this._h.ground(ln.x, ln.z) + (ln.harsh ? 0.02 : 0.08), ln.z), (ln.harsh ? 0.6 : 0.9) + 0.06 * Math.sin(ln.age * 2.3) + 0.03 * Math.sin(ln.age * 5.1), ln.harsh ? 0xff9a3c : 0xffbb70);
    }
    // the planks across the breach, one after another
    const rp = this._repair;
    if (rp) { const f = Math.min(1, (this._t - rp.r.t0) / rp.r.secs); rp.planks.forEach((p, i) => { p.visible = f > (i + 0.3) / 3.2; }); }
  }

  end(): void {
    for (const m of this._meshes.values()) this._group.remove(m);
    this._meshes.clear(); this._held = [];
    if (this._grave) this._group.remove(this._grave.group);
    if (this._repair) this._group.remove(this._repair.group);
    if (this._lantern) { this._group.remove(this._lantern.group); this._h.glow?.(0, this._p.set(0, -50, 0), 0, 0xffa648); }
    if (this._rope) this._group.remove(this._rope);
    this._grave = null; this._repair = null; this._lantern = null; this._rope = null;
    for (const g of this._geo) g.dispose();
    for (const m of this._mat) m.dispose();
    this._geo = []; this._mat = []; this._t = 0; this._puffAt = 0;
  }
}
