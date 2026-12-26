/**
 * Gate leaves that can be shut in the raid cutscene (sim/lockdown.ts). In the normal game a gate leaf is merged into the wall's or the dome's one mesh, standing open;
 * while a raid plays, the builders hand their leaves to a `LeafSink` instead and `buildLeaves` makes each one its own small pivot group, so the cutscene can swing or slide
 * it shut along its real track and drop the latch. Procedural, a few draw calls per gate, built only while a raid plays and disposed with it (`GateRig.dispose`).
 *
 *  swing  a leaf hinged on a post: its yaw about the hinge goes from `open` to `closed`
 *  slide  a gate that rolls on a track (a dome port's blast gate, a latch bolt): its offset along the frame's x goes from `open` to `closed`
 *  arm    a boom arm: its rotation about the frame's z (up from the post) goes from `open` to `closed`
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { kitMaterial, type KitMaterialId } from '../buildkit/materials';
import { trimUv } from '../../engine/world/geometry/compactGeometry';

export type LeafKind = 'swing' | 'slide' | 'arm';

export interface LeafSpec {
  /** Which gate it belongs to (a dome's port, a wall's gate). */
  gate: string;
  kind: LeafKind;
  /** The frame the leaf rides in: a yaw about +Y, then the pivot's place in it (parent coordinates when the frame yaw is 0). */
  yaw: number;
  at: readonly [number, number, number];
  /** The pose when the gate stands open and when it is shut (radians for swing and arm, units along the frame's x for slide). */
  open: number;
  closed: number;
  /** The share of the closing (0-1) in which this leaf moves: the outer leaf first, the bolt last. */
  from?: number;
  to?: number;
  /** The leaf's geometry in its own frame (hinge or center at the origin). Owned by the spec: merged and disposed with the group. */
  pieces: Array<[KitMaterialId, THREE.BufferGeometry]>;
  /** A swing leaf whose free end lies along -x of its own frame (hinged on the far post). */
  mirror?: boolean;
  /** Casts a shadow (a thin bolt does not). */
  shadow?: boolean;
  /** A slide along the frame's up axis instead of x (a cane bolt dropping into its keeper). */
  axis?: 'x' | 'y';
  /** Rides on another leaf (a latch pin on its gate leaf): `at` and `yaw` are then in that leaf's frame. The parent must have been added first. */
  parent?: LeafSpec;
}

/** What the builders add leaves to while a raid plays. */
export class LeafSink {
  readonly leaves: LeafSpec[] = [];
  add(l: LeafSpec): void { this.leaves.push(l); }
}

const ease = (x: number): number => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };

/** The pivots of a sink: one group per leaf (children: one mesh per material), posed open. Null when the sink is empty. */
export function buildLeaves(sink: LeafSink): THREE.Group | null {
  if (!sink.leaves.length) return null;
  const root = new THREE.Group();
  root.name = 'gate_leaves';
  const frames = new Map<LeafSpec, THREE.Group>();
  for (const l0 of sink.leaves) {
    let l = l0;
    const frame = new THREE.Group();
    // (a swing takes the short way round: the two poses can sit either side of the +-pi seam)
    if (l.kind === 'swing') { const d = Math.atan2(Math.sin(l.closed - l.open), Math.cos(l.closed - l.open)); l = { ...l, closed: l.open + d }; }
    frame.rotation.y = l.yaw; frame.position.set(l.at[0], l.at[1], l.at[2]);
    frame.userData.leaf = { gate: l.gate, kind: l.kind, open: l.open, closed: l.closed, from: l.from ?? 0, to: l.to ?? 1, yaw: l.yaw, at: [...l.at], axis: l.axis ?? 'x', mirror: !!l.mirror };
    const by = new Map<KitMaterialId, THREE.BufferGeometry[]>();
    for (const [m, g] of l.pieces) { let a = by.get(m); if (!a) by.set(m, a = []); a.push(g); }
    for (const [m, list] of by) {
      const geo = mergeGeometries(list); list.forEach(g => g.dispose());
      if (!geo) continue;
      const mesh = new THREE.Mesh(trimUv(geo, kitMaterial(m)), kitMaterial(m));
      mesh.castShadow = l.shadow !== false && m !== 'glass'; mesh.receiveShadow = true;
      mesh.userData = { layer: 'openings', mat: m };
      frame.add(mesh);
    }
    frames.set(l0, frame);
    (l.parent ? frames.get(l.parent) ?? root : root).add(frame);
    poseLeaf(frame, 0);
  }
  return root;
}

/** Pose one leaf frame at `p` (0 open, 1 shut) inside its own window of the closing. */
export function poseLeaf(frame: THREE.Object3D, p: number): void {
  const d = frame.userData.leaf as { kind: LeafKind; open: number; closed: number; from: number; to: number; yaw: number; at: [number, number, number]; axis: 'x' | 'y' } | undefined;
  if (!d) return;
  const v = d.open + (d.closed - d.open) * ease((p - d.from) / Math.max(1e-6, d.to - d.from));
  if (d.kind === 'swing') frame.rotation.y = d.yaw + v;
  else if (d.kind === 'slide') { if (d.axis === 'y') frame.position.set(d.at[0], d.at[1] + v, d.at[2]); else frame.position.set(d.at[0] + Math.cos(d.yaw) * v, d.at[1], d.at[2] - Math.sin(d.yaw) * v); }
  else frame.rotation.z = v;
  if (d.kind === 'swing') frame.rotation.z = 0;
  frame.updateMatrix();
}

/** A gate a truck went through: where, which way it was going (unit), how far from there a hinge still belongs to it, and how far the leaves have been thrown (0-1). */
export interface Knock { x: number; z: number; hx: number; hz: number; r: number; k: number }

/** The yaw of a swing leaf lying along the way a truck went, its free end inward. */
export const knockedYaw = (mirror: boolean, hx: number, hz: number): number => (mirror ? -Math.atan2(-hz, -hx) : -Math.atan2(hz, hx));

/** Throw a shut leaf in: from where it stands to flat along the truck's way, hanging a little off its top hinge. */
export function knockLeaf(frame: THREE.Object3D, q: Knock): void {
  const d = frame.userData.leaf as { kind: LeafKind; yaw: number; mirror: boolean } | undefined;
  if (!d || d.kind !== 'swing') return;
  const from = frame.rotation.y, to = knockedYaw(d.mirror, q.hx, q.hz) - d.yaw, turn = Math.atan2(Math.sin(to - from), Math.cos(to - from)), k = ease(q.k);
  frame.rotation.y = from + turn * k; frame.rotation.z = (d.mirror ? 1 : -1) * 0.05 * k;
  frame.updateMatrix();
}

/**
 * The world's handle on every leaf of every gate: `attach` the groups the builders returned (they carry `userData.leafRoot`), `set` the closing (0 open, 1 shut) and
 * `dispose` when the raid is over (the world rebuilds the plain gates).
 */
export class GateRig {
  private _frames: THREE.Object3D[] = [];
  private _p = 0;
  private _knock: Knock | null = null;
  get count(): number { return this._frames.length; }
  get progress(): number { return this._p; }
  /** Collect every leaf frame under `root` (a run group, a dome group). */
  attach(root: THREE.Object3D): void {
    root.traverse(o => { if (o.userData.leaf && !this._frames.includes(o)) this._frames.push(o); });
    this._pose();
  }
  private _pose(): void {
    const q = this._knock;
    for (const f of this._frames) {
      poseLeaf(f, this._p);
      const at = f.userData.leaf?.at as [number, number, number] | undefined;
      if (q && at && f.userData.leaf.kind === 'swing' && Math.hypot(at[0] - q.x, at[2] - q.z) <= q.r) knockLeaf(f, q);
    }
  }
  /** A truck goes through a gate: throw its leaves in (`k` 0 to 1; 0 puts them back). They stay thrown whatever the gates are set to, and through a rebuild of the wall. */
  knock(q: Knock): void { this._knock = q.k > 0 ? q : null; this._prune(); this._pose(); }
  /** Drop the leaves whose group has left the scene (a dome or a run that was rebuilt). */
  private _prune(): void {
    const inScene = (o: THREE.Object3D): boolean => { let t: THREE.Object3D = o; while (t.parent) t = t.parent; return (t as THREE.Scene).isScene === true; };
    this._frames = this._frames.filter(inScene);
  }
  set(p: number): void {
    this._prune();
    this._p = Math.max(0, Math.min(1, p));
    this._pose();
  }
  clear(): void { this._frames = []; this._p = 0; this._knock = null; }
  /** The leaf frames, for audits. */
  frames(): readonly THREE.Object3D[] { return this._frames; }
}
