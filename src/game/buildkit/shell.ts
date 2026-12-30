/**
 * Building shells — the shared construction kit every building uses:
 * build-order layers (stakes → foundation → deck → frame → rafters → roof →
 * walls → openings → chimney → interior), and a parametric gabled building
 * (foundation, framing, walls with real openings, gable roof over an
 * optional front porch, chimney or stovepipe, ceiling, scaffold) that each
 * building describes with a spec and furnishes with a callback.
 *
 * Local frame: origin at the footprint center on the pad (y = 0), ridge
 * along z, the main door / porch on the +z gable. One merged mesh per
 * layer × material; faces carry world-scaled UVs (1 UV = 1 unit) so kit
 * textures keep their real size. Scale: 1 unit ≈ 6 m; door ≈ 0.36 (2.15 m).
 */
import type { HardenId } from '../../sim/hardening';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { addBaseAndPorch, addRoofTrim, chimneyDetail, doorDetail, pipeDetail, windowDetail } from './detailTrim';
import { roomCell, SNOW_MESH, WINTER } from './buildingDetail';
import { kitMaterial, type KitMaterialId } from './materials';
import { piece, wallRun, type Collider, type Opening, type Place, type Sink } from './interior';
import { rng } from './clutter';
import { addAgeDecals, addRoofDecals, addStepDirt } from './ageDecals';
import type { Finish } from '../../sim/finishes';
import { WALL_MAT, ROOF_MAT } from './finishMaterials';
import type { FurnishSet } from '../../sim/furnishSetDefs';
import { doorClearance, dressSets } from './furnishDress';
import { dressRibbons } from './ribbonDress';
import type { KitLook } from './variants';
import { addCupola, addDoorHood, addDormers, addEaveStyle, addGableVent, buildChimney, muntinBars, pipeCapGeo, porchPost, windowLook } from './variantGeo';
import { CLIP, boxFill, fitObb, fitRound, roundOf, type RoundSource, type Solid } from './clip';
import { compactGeometry, sameGeometry } from '../../engine/world/geometry/compactGeometry';

/** Build-order layers: each is drawn (and grown) separately as construction proceeds. */
export type BuildLayer = 'stakes' | 'foundation' | 'deck' | 'frame' | 'rafters' | 'roof' | 'walls' | 'openings' | 'chimney' | 'scaffold'
  | 'interior' | 'decor' | 'loft' | 'cutwalls';
export const BUILD_LAYERS: readonly BuildLayer[] = ['stakes', 'foundation', 'deck', 'frame', 'rafters', 'roof', 'walls', 'openings', 'chimney', 'scaffold', 'interior', 'decor', 'loft', 'cutwalls'];

/** Layers hidden in the cutaway view (upper floor, roof, full-height walls). */
/** (`decor` is what hangs on the walls above the cut: pictures, lamps, curtains, signs.) */
/** (the chimney stack goes with the roof: left standing it is a bare column over the cut walls) */
export const CUTAWAY_HIDE: readonly BuildLayer[] = ['roof', 'walls', 'openings', 'loft', 'rafters', 'decor', 'chimney'];
/** Layers drawn see-through in the x-ray view. */
export const XRAY_LAYERS: readonly BuildLayer[] = ['roof', 'walls', 'openings', 'chimney', 'rafters'];
/** Waist-high cut for the cutaway view (above the floor). */
export const CUT_H = 0.2;

/** Standard openings (world units). */
export const DOOR = { w: 0.16, h: 0.36 } as const;
export const WIN = { w: 0.17, h: 0.2, sill: 0.17 } as const;

// ─────────────────────────────────────────────────────────────────────────
// Parts: geometry collected by layer × material, merged at the end
// ─────────────────────────────────────────────────────────────────────────

/** Remove zero-area triangles (the pole fans of capsules and spheres): they draw nothing and only cost vertices. Non-indexed geometry only. */
export function dropDegenerate(geo: THREE.BufferGeometry): void {
  const pos = geo.getAttribute('position');
  const keep: number[] = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let t = 0; t + 2 < pos.count; t += 3) {
    a.fromBufferAttribute(pos, t); b.fromBufferAttribute(pos, t + 1); c.fromBufferAttribute(pos, t + 2);
    if (b.sub(a).cross(c.sub(a)).lengthSq() > 1e-20) keep.push(t);
  }
  if (keep.length * 3 === pos.count) return;
  const out = new Float32Array(keep.length * 9);
  keep.forEach((t, i) => { for (let k = 0; k < 3; k++) { out[i * 9 + k * 3] = pos.getX(t + k); out[i * 9 + k * 3 + 1] = pos.getY(t + k); out[i * 9 + k * 3 + 2] = pos.getZ(t + k); } });
  geo.setAttribute('position', new THREE.BufferAttribute(out, 3));
  geo.deleteAttribute('normal'); geo.deleteAttribute('uv');
}

/** World-scaled UVs from position by dominant normal axis (walls: u along the face, v up). */
export function worldUV(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  // pictures, photos, posters: their own 0–1 UVs (one image per face)
  if (g.userData.keepUV) { if (!geo.getAttribute('normal')) geo.computeVertexNormals(); return geo; }
  dropDegenerate(geo);
  if (!(g.userData.smooth && geo.getAttribute('normal'))) geo.computeVertexNormals();   // (smooth: the caller's own welded normals, a rounded earthwork)
  const p = geo.getAttribute('position'), n = geo.getAttribute('normal');
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u: number, v: number;
    if (ay >= ax && ay >= az) { u = p.getX(i); v = p.getZ(i); }
    else if (ax >= az) { u = p.getZ(i); v = p.getY(i); }
    else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = u; uv[i * 2 + 1] = v;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

/** Services fitted to a building. */
export interface BuildOpts {
  /** Stairs and ramps (terraceProps.ts): the height of the +z end over the -z end (u, signed): the ground they stand on climbs this much along their length. */
  rise?: number;
  /** A house set up on piles (stilted_house): yard dressing that stands on the ground (woodpile, a potted plant) is left out instead of hanging in the air with the house. */
  lifted?: boolean;
  plumbed?: boolean; wired?: boolean; septic?: boolean;
  /** True south in the piece's own frame, quarter turns from +z toward +x (buildkit/sunSide.ts): solar racks and roof panels face it, moss keeps off it. Absent (a ghost in a test, a preview): the piece's plain look. */
  south?: number;
  /** A vehicle yard: length of its gravel spur from the gate to the drive's edge (buildkit/yardSite `yardSpur`). */
  spur?: number;
  /** ... and the ground's height over the yard's pad at a point of the yard's own frame (x across, z toward the road): the spur is laid draped on it. */
  spurH?: (lx: number, lz: number) => number;
  /** A dome: the angle (radians from +z toward +x, in the dome's own frame) of its vehicle sally port (sim/dome/vehiclePort.ts); absent: none is cut. */
  port?: number;
  /** While a raid plays: the dome's gate leaves go here as pivots instead of into the merged mesh (game/fx/gateRig.ts). */
  rig?: import('../fx/gateRig').LeafSink;
  /** A dome (cover level, no pad): the natural ground's height over the group's origin at a point of its own frame, so its stem wall and berm meet the hill. */
  ground?: (lx: number, lz: number) => number;
  /** The ground's height against the floor at a point of the building's own frame (x across, z along): a building that stands over ground falling away from its floor gets a stem-wall footing down to it (buildkit/footing.ts). Absent: none. */
  footing?: (lx: number, lz: number) => number;
  /** Underground pieces: doorways by local side (position along that wall) and the ground's height above the floor. */
  doors?: Partial<Record<'front' | 'back' | 'left' | 'right', number>>;
  depth?: number;
  /** Doorways that take a blast door, barred from the room side (where an escape tunnel leaves). */
  blast?: Array<'front' | 'back' | 'left' | 'right'>;
  /** Bunker hardening fitted (sim/hardening): what shows inside the room. */
  harden?: Partial<Record<HardenId, 1 | 2 | 3>>;
  /** Bunker rooms: the bunker's plant room is built (ducts run, the air handler's lamp is green). */
  air?: boolean;
  /** Bunker rooms: the power is on (the control room's lamps). */
  power?: boolean;
  /** A house with a floor hatch in it (bunker_floorhatch): the openings in its floor, in the building's frame. The floor, the foundation under it and the furniture leave them clear. */
  hatches?: Array<{ x0: number; z0: number; x1: number; z1: number }>;
  /** Bunkroom: what the family owns for the long evenings (sim stock: games, an instrument, paperbacks); the room shows them. */
  morale?: { games: boolean; music: boolean; books: boolean };
  /** A place people sleep (set by buildLayers): its lit windows throw light on the porch and the yard. */
  home?: boolean;
  /** The look of the walls and roof (sim/finishes.ts): the shell swaps its cladding and roof for the shared kit materials. */
  finish?: Finish;
  /** The place's region (sim/regions): the kit variants' palettes follow it (buildkit/variants.ts). Absent: the Mountain West. */
  region?: import('../../sim/regions').RegionId;
  /** Furnishing sets in this home (sim/furnishSets.ts): packed against free walls after the house's own furniture (buildkit/furnishDress.ts). */
  furnish?: readonly FurnishSet[];
  /** Age tier of the building (sim/buildingAge.ts): 1 lived-in (trim just beginning to sag), 2 worn (sagging fascia and porch beam, a few patched roof sheets). Absent: new. */
  age?: 1 | 2;
  /** How lived-in the home is (buildkit/cozy.ts): from how long the family has been there and what they own. Absent = the plain furnishing. */
  cozy?: import('./cozy').Cozy;
  /** The evenings' goods on and by the family's table (sim/evenings.ts `houseGoods`): 1 in good shape, 2 worn thin. Only the main home gets them. */
  goods?: Partial<Record<'games' | 'guitar' | 'player' | 'books' | 'toys' | 'kidbooks', 1 | 2>>;
  /** The fair ribbons on the wall, best first (sim/countyFair.ts `ribbonWall`; buildkit/ribbonDress.ts). Only the main home gets them. */
  ribbons?: ReadonlyArray<import('./ribbonDress').RibbonLook>;
}

/** Collects geometry per layer × material. */
/**
 * A food slot as the building holds it: `o` the middle of the board's top
 * (or the pallet's), `u` / `f` unit vectors along it and toward its front,
 * its length, depth and clear height (world units), floor or shelf.
 */
export interface FoodSlot { o: [number, number, number]; u: [number, number, number]; f: [number, number, number]; len: number; dep: number; clear: number; floor: boolean; freezer: boolean }

/** Decode the marker geometry interior.ts `foodSlot` makes (middle, end, front, top, and a point just below the middle whose drop says floor or shelf), after it was moved into place. */
function readFoodSlot(g: THREE.BufferGeometry, ox: number, oz: number): FoodSlot {
  const p = g.getAttribute('position');
  const v = (i: number) => new THREE.Vector3(p.getX(i) + ox, p.getY(i), p.getZ(i) + oz);
  const o = v(0), a = v(1).sub(o), f = v(2).sub(o), h = v(3).y - o.y;
  const len = a.length() * 2, dep = f.length() * 2;
  a.normalize(); f.normalize();
  return { o: [o.x, o.y, o.z], u: [a.x, a.y, a.z], f: [f.x, f.y, f.z], len, dep, clear: h, floor: o.y - v(4).y < 0.0015, freezer: o.y - v(4).y > 0.0025 };
}

/**
 * A bed the sick are put in, as the building holds it (building frame, world units): `o` the middle of the mattress top,
 * `foot` the unit vector from the head toward the foot, `side` a unit vector across the bed.
 */
export interface SickSlot { o: [number, number, number]; foot: [number, number, number]; side: [number, number, number] }
function readSickSlot(g: THREE.BufferGeometry, ox: number, oz: number): SickSlot {
  const p = g.getAttribute('position');
  const v = (i: number) => new THREE.Vector3(p.getX(i) + ox, p.getY(i), p.getZ(i) + oz);
  const o = v(0), f = v(1).sub(o).normalize(), s = v(2).sub(o).normalize();
  return { o: [o.x, o.y, o.z], foot: [f.x, f.y, f.z], side: [s.x, s.y, s.z] };
}

/** Where a pet of the house curls up, as the building holds it (building frame): the top of the cushion and the way it is turned. */
export interface PetSlot { who: 'dog' | 'cat'; x: number; y: number; z: number; rot: number }
function readPetSlot(g: THREE.BufferGeometry, ox: number, oz: number): PetSlot {
  const p = g.getAttribute('position');
  return { who: p.getY(2) - p.getY(0) > 0.006 ? 'cat' : 'dog', x: p.getX(0) + ox, y: p.getY(0), z: p.getZ(0) + oz, rot: Math.atan2(p.getX(1) - p.getX(0), p.getZ(1) - p.getZ(0)) };
}

/**
 * Clip audit: a box added straight to the parts (not through `piece()`: shelves, rails, vigas, floor patches, a builder's own furniture) is recorded
 * as a solid too. Consecutive raw boxes between two pieces are one group (a rail's posts and its top board overlap by design).
 */
/** Structure a builder draws itself (a tower's or dome's own walls, door leaves and chimneys (the studs inside a wall are not recorded)): recorded as wall-like solids that furniture and raw interior boxes must not stand in. */
const STRUCT_LAYERS: ReadonlySet<string> = new Set(['walls', 'chimney', 'openings']);

/** Roof sheets, ceilings, rafters and ridge: recorded while the audit runs (`CLIP.audit`), never in the game. */
const ROOF_LAYERS: ReadonlySet<string> = new Set(['roof', 'rafters']);
/** An open shell wider than this (u), or one that is not a plain tube, may have things standing in it (a silo ring, a dome): not recorded. A thinner tube is a pipe. */
const SHELL_R = 0.03;

function recordRaw(m: KitMaterialId, g: THREE.BufferGeometry, layer: BuildLayer): void {
  const structure = STRUCT_LAYERS.has(layer), roof = CLIP.audit && ROOF_LAYERS.has(layer);
  if (layer !== 'interior' && layer !== 'loft' && !structure && !roof) return;
  if (m === 'food_slot' || m === 'sick_slot' || m === 'pet_slot' || m === 'glass' || m === 'glow' || m.endsWith('_glow')) return;
  g.computeBoundingBox();
  const b = g.boundingBox!;
  if (!(b.max.y - b.min.y > 0.004 || b.max.x - b.min.x > 0.004)) return;
  const pos = g.getAttribute('position').array, idx = g.index?.array ?? null;
  const ob = fitObb(pos, idx), boxy = boxFill(pos, idx, ob) >= 0.9;
  // only a solid box-like part is recorded (a slab with a stair hole, a merged set of parts or a curved shell would fill its box poorly, and its box would claim space it does not take); the audit also takes round parts, as cylinders
  if (!boxy && !CLIP.audit) return;
  const s: Solid = { kind: roof ? 'roof' : structure ? 'wall' : 'item', owner: CLIP.owner, item: roof ? -4 : structure ? -3 : 1_000_000 + CLIP.item, tag: `raw:${layer}:${m}`, cx: (b.min.x + b.max.x) / 2, cz: (b.min.z + b.max.z) / 2, hx: (b.max.x - b.min.x) / 2, hz: (b.max.z - b.min.z) / 2, rot: 0, y0: b.min.y, y1: b.max.y, solid: true, layer, soft: true };
  if (!boxy) {
    const p = pos.slice(), src = { type: g.type, parameters: (g as unknown as RoundSource).parameters };   // (a copy: the geometry is moved on after this)
    s.fit = () => { const f = fitRound(p, idx, src); return f && !(f.hollow && (f.cyl.length > 1 || f.cyl[0].r > SHELL_R)) ? roundOf(f.cyl, s) : null; };
    s.gap = true;
  } else { if (ob) s.obb = ob; if (roof) s.gap = true; }
  CLIP.solids.push(s);
}

export class Parts {
  layer: BuildLayer = 'stakes';
  /** The age tier of the building being drawn (0 new, 1 lived-in, 2 worn): detailTrim sags its trim by it. */
  age: 0 | 1 | 2 = ACTIVE.age;
  /** The kit variant of the building being drawn (variants.ts), or null. */
  look: KitLook | null = ACTIVE.look;
  /** Clear width beside the window being drawn (shutters fit only where there is room). */
  winRoom = { l: 0, r: 0 };
  /** Shift applied to everything added (and to colliders): a shell set off-center in its footprint. */
  ox = 0; oz = 0;
  /** The shell's floor height and porch depth, and the z of its front wall (set by buildGabled): where a lit window's light falls. */
  deckY = 0; porchD = 0; frontZ = Infinity;
  /** Window sills inside a home (where a candle, a jar or a pot can stand): the middle of the board's top, the turn that faces into the room, the width. */
  readonly sills: Array<{ x: number; z: number; y: number; rot: number; w: number }> = [];
  /** Seeded random for this building (clutter varies house to house). */
  readonly rnd: () => number;
  /** Services the building has (interiors change: faucets, lights, fridge, flush toilet). */
  readonly opts: BuildOpts;
  constructor(seed = 1, opts: BuildOpts = {}) { this.rnd = rng(seed); this.opts = opts; }
  /** A kit variant's material swaps (shell.ts buildGabled): the cladding, roof, trim and door colors reach every piece of the building in their layers, so a variant never splits a mesh. */
  swapMat?: (layer: BuildLayer, m: KitMaterialId) => KitMaterialId;
  /** Optional re-keying of every piece's (layer, material) before it is collected: a dome folds pieces that share a material into one mesh (fewer draw calls). */
  remap?: (layer: BuildLayer, m: KitMaterialId) => [BuildLayer, KitMaterialId];
  readonly map = new Map<string, THREE.BufferGeometry[]>();
  readonly colliders: Collider[] = [];
  /** The solid ground-floor pieces placed so far (building frame, before the offset): decor that stands on a sill checks them. */
  readonly furniture: Collider[] = [];
  /** The interior partitions' lines (ax, az, bx, bz), so furnishing sets keep clear of them and their doorways. */
  readonly partLines: Array<[number, number, number, number]> = [];
  /** Absolute height partitions stop at (the underside of an upper floor slab, so they never stand in it); Infinity = full height. */
  partTop = Infinity;
  /** Shelf boards and pallets where stored food goes (game/props/FoodShelfRenderer), in the building's frame. */
  readonly foodSlots: FoodSlot[] = [];
  /** The family's table (goodsDress.ts): the room where the ribbons should be seen. */
  tableAt?: { x: number; z: number };
  /** Where the fair ribbons hang (buildkit/ribbonDress.ts), in the building's frame, for QA cameras and tests. */
  ribbonAt?: { x: number; y: number; z: number; rot: number };
  /** Beds the sick are put in (game/people/sickbayPlan), in the building's frame. */
  readonly sickSlots: SickSlot[] = [];
  /** Where the house dog and the cat curl up, in the building's frame. */
  readonly petSlots: PetSlot[] = [];
  add(m: KitMaterialId, g: THREE.BufferGeometry, layer: BuildLayer = this.layer): void {
    if (m === 'food_slot') { this.foodSlots.push(readFoodSlot(g, this.ox, this.oz)); g.dispose(); return; }
    if (m === 'pet_slot') { this.petSlots.push(readPetSlot(g, this.ox, this.oz)); g.dispose(); return; }
    if (m === 'sick_slot') { this.sickSlots.push(readSickSlot(g, this.ox, this.oz)); g.dispose(); return; }
    if (CLIP.on && !CLIP.cur && !CLIP.skip) recordRaw(m, g, layer);
    if (this.swapMat) m = this.swapMat(layer, m);
    if (this.remap) [layer, m] = this.remap(layer, m);
    const k = `${layer}|${m}`;
    let l = this.map.get(k);
    if (!l) this.map.set(k, l = []);
    if (this.ox || this.oz) g.translate(this.ox, 0, this.oz);
    l.push(worldUV(g));
  }
  /** Add colliders given in the current (offset) frame. */
  collide(...cs: Collider[]): void {
    for (const c of cs) this.colliders.push({ x0: c.x0 + this.ox, z0: c.z0 + this.oz, x1: c.x1 + this.ox, z1: c.z1 + this.oz });
  }
  /** A sink for the interior kit. */
  readonly sink: Sink = (layer, m, g) => this.add(m, g, layer as BuildLayer);

  /**
   * Ground-contact points the piece declares (a stair's foot, a ramp's end, a post or a leg): `y` is where the part's lowest edge stands, in the building's frame (0 is the pad).
   * The ground-contact audit (src/game/audit/groundContact.test.ts) checks each against the drawn ground under it, so a part that is meant to stand on the ground cannot hover.
   */
  readonly feet: Array<{ x: number; z: number; y: number; what: string }> = [];
  foot(what: string, x: number, z: number, y: number): void { this.feet.push({ what, x: x + this.ox, z: z + this.oz, y }); }
  /** Inside window sill boards waiting for the furniture (frame before the offset, with the offset they were added under). */
  readonly sillBoards: Array<{ alongX: boolean; bw: number; y: number; x: number; z: number; ox: number; oz: number }> = [];
  /** Draw the sill boards, each cut short where a recorded solid piece stands in its depth and height (a board never runs into the back of a cabinet or an armchair). */
  flushSills(): void {
    const list = this.sillBoards.splice(0), D = 0.034, H = 0.008;
    const items = CLIP.on ? CLIP.solids.filter(q => (q.kind === 'item' && q.solid) || (q.kind === 'wall' && q.tag !== 'outer')) : [];
    const ox = this.ox, oz = this.oz;
    for (const b of list) {
      const lo = (b.alongX ? b.x : b.z) - b.bw / 2, hi = (b.alongX ? b.x : b.z) + b.bw / 2, c = b.alongX ? b.z : b.x;
      const cuts: Array<[number, number]> = [];
      for (const q of items) {
        if (!(q.y0 < b.y - 0.001 && q.y1 > b.y - H + 0.001)) continue;
        const cs = Math.abs(Math.cos(q.rot)), sn = Math.abs(Math.sin(q.rot)), ex = cs * q.hx + sn * q.hz, ez = sn * q.hx + cs * q.hz;
        const [a0, a1, c0, c1] = b.alongX ? [q.cx - ex, q.cx + ex, q.cz - ez, q.cz + ez] : [q.cz - ez, q.cz + ez, q.cx - ex, q.cx + ex];
        if (Math.min(c1, c + D / 2) - Math.max(c0, c - D / 2) > 0.004 && a1 > lo && a0 < hi) cuts.push([a0, a1]);
      }
      cuts.sort((m, n) => m[0] - n[0]);
      let at = lo;
      const spans: Array<[number, number]> = [];
      for (const [a0, a1] of cuts) { if (a0 > at) spans.push([at, a0]); at = Math.max(at, a1); }
      if (hi > at) spans.push([at, hi]);
      this.ox = b.ox; this.oz = b.oz;
      for (const [a0, a1] of spans) {
        if (a1 - a0 < 0.02) continue;
        const m = (a0 + a1) / 2;
        this.add('trim', b.alongX ? new THREE.BoxGeometry(a1 - a0, H, D).translate(m, b.y - H / 2, c) : new THREE.BoxGeometry(D, H, a1 - a0).translate(c, b.y - H / 2, m), 'interior');
      }
    }
    this.ox = ox; this.oz = oz;
  }
  /** One mesh per layer × material, tagged userData.layer; colliders on the group. */
  finish(): THREE.Group {
    this.flushSills();
    const group = new THREE.Group();
    const seenByLayer = new Map<string, Map<number, THREE.BufferGeometry[]>>();
    for (const [k, list] of this.map) {
      const [layer, m] = k.split('|') as [BuildLayer, KitMaterialId];
      const g = mergeGeometries(list);
      list.forEach(x => x.dispose());
      if (!g) continue;
      g.computeBoundingSphere();
      const mat = kitMaterial(m);
      compactGeometry(g, mat);
      const mesh = new THREE.Mesh(shareable(mat) ? sameGeometry(g, seenFor(seenByLayer, layer)) : g, mat);
      mesh.castShadow = m !== 'glass' && m !== 'polycarb' && m !== 'arcology' && m !== 'dome_glass' && m !== 'dome_polycarb' && m !== 'snow' && m !== 'glow' && !m.endsWith('_glow') && m !== 'string' && m !== 'wire_mesh' && m !== 'oil_stain' && m !== 'age_wear' && !(layer === 'foundation' && m === 'earth');
      mesh.receiveShadow = true;
      mesh.name = `bldg_${layer}_${m}`;
      mesh.userData = { layer, mat: m, vertexCount: g.getAttribute('position').count };
      group.add(mesh);
    }
    group.userData.colliders = this.colliders;
    if (this.feet.length) group.userData.feet = this.feet;
    group.userData.foodSlots = this.foodSlots;
    group.userData.sickSlots = this.sickSlots;
    group.userData.petSlots = this.petSlots;
    return group;
  }
}

function seenFor(by: Map<string, Map<number, THREE.BufferGeometry[]>>, layer: string): Map<number, THREE.BufferGeometry[]> {
  let s = by.get(layer);
  if (!s) by.set(layer, s = new Map());
  return s;
}

/** Meshes whose geometry is written per mesh later (the weathering `aWear` vec4, the fish and crayfish draw range) never share it. */
function shareable(mat: THREE.Material): boolean {
  return !(mat as THREE.MeshStandardMaterial).defines?.WEAR && mat.name !== 'kit_fish' && mat.name !== 'kit_crayfish';
}

/** A rectangle (x0..x1, z0..z1) minus rectangular holes, as a list of rectangles (a floor with a stair hatch cut in it). */
/** The hole a floor slab needs round a placed stair (its whole footprint: an open stairwell). */
export function stairHole(c: { x0: number; z0: number; x1: number; z1: number } | undefined, pad = 0.004): Array<{ x0: number; z0: number; x1: number; z1: number }> {
  return c ? [{ x0: c.x0 - pad, x1: c.x1 + pad, z0: c.z0 - pad, z1: c.z1 + pad }] : [];
}
/** The hole a floor slab needs round a fireplace's chimney breast (1.9 x 0.7 ft-units of the piece, back at the collider's back edge; the low hearth slab is under the floor). */
export function breastHole(c: { x0: number; z0: number; x1: number; z1: number } | undefined, pad = 0.004): Array<{ x0: number; z0: number; x1: number; z1: number }> {
  if (!c) return [];
  const cx = (c.x0 + c.x1) / 2;
  return [{ x0: cx - 0.95 / 6 - pad, x1: cx + 0.95 / 6 + pad, z0: c.z0 - pad, z1: c.z0 + 0.7 / 6 + pad }];
}
/** A loft beam along x at depth `z`, under the slab: it stops 0.03 short of the walls and breaks at every partition that reaches the slab. */
export function addBeam(parts: Parts, left: number, right: number, z: number, y: number, h = 0.04, d = 0.045): void {
  let segs: Array<[number, number]> = [[left + 0.03, right - 0.03]];
  for (const [ax, az, bx, bz] of parts.partLines) {
    const cut: [number, number] | null = ax === bx ? (z >= Math.min(az, bz) - 0.03 && z <= Math.max(az, bz) + 0.03 ? [ax - 0.03, ax + 0.03] : null)
      : az === bz ? (Math.abs(az - z) < 0.05 ? [Math.min(ax, bx) - 0.03, Math.max(ax, bx) + 0.03] : null) : null;
    if (cut) segs = segs.flatMap(([a, b]): Array<[number, number]> => (cut[1] <= a || cut[0] >= b) ? [[a, b]] : [[a, Math.min(b, cut[0])], [Math.max(a, cut[1]), b]]);
  }
  for (const [a, b] of segs) if (b - a > 0.04) parts.add('wood_dark', box(b - a, h, d, (a + b) / 2, y, z), 'loft');
}
/** The slab rectangles of a floor over `base` with `holes` cut out, added to the loft layer. */
export function addSlab(parts: Parts, base: { x0: number; z0: number; x1: number; z1: number }, yTop: number, t: number, holes: Array<{ x0: number; z0: number; x1: number; z1: number }>): void {
  for (const r of minusHoles(base, holes)) parts.add('deck', box(r.x1 - r.x0, t, r.z1 - r.z0, (r.x0 + r.x1) / 2, yTop - t, (r.z0 + r.z1) / 2), 'loft');
}
export function minusHoles(base: { x0: number; z0: number; x1: number; z1: number }, holes: ReadonlyArray<{ x0: number; z0: number; x1: number; z1: number }>): Array<{ x0: number; z0: number; x1: number; z1: number }> {
  let rects = [base];
  for (const h of holes) {
    const next: typeof rects = [];
    for (const r of rects) {
      if (h.x0 >= r.x1 || h.x1 <= r.x0 || h.z0 >= r.z1 || h.z1 <= r.z0) { next.push(r); continue; }
      if (h.z0 > r.z0) next.push({ x0: r.x0, x1: r.x1, z0: r.z0, z1: h.z0 });
      if (h.z1 < r.z1) next.push({ x0: r.x0, x1: r.x1, z0: h.z1, z1: r.z1 });
      const z0 = Math.max(r.z0, h.z0), z1 = Math.min(r.z1, h.z1);
      if (h.x0 > r.x0) next.push({ x0: r.x0, x1: h.x0, z0, z1 });
      if (h.x1 < r.x1) next.push({ x0: h.x1, x1: r.x1, z0, z1 });
    }
    rects = next;
  }
  return rects;
}

export const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
  new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);

/** A gable-end triangle, thickness t, in the x/y plane at z, with an optional window hole. */
export function gable(halfW: number, rise: number, t: number, y0: number, z: number, hole?: ReadonlyArray<[number, number]>): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-halfW, 0); s.lineTo(halfW, 0); s.lineTo(0, rise); s.closePath();
  if (hole) {
    // holes wind the other way round
    const p = new THREE.Path();
    const rev = [...hole].reverse();
    p.moveTo(rev[0][0], rev[0][1]);
    for (const [x, y] of rev.slice(1)) p.lineTo(x, y);
    p.closePath();
    s.holes.push(p);
  }
  return new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false }).translate(0, y0, z - t / 2);
}

/**
 * The light a lit window throws outside: a soft pool on the porch deck (sized to the porch) or on the yard by the wall. It is part of the
 * 'spill_glow' mesh Atmosphere lights only when the building's lamp is on (invisible by day).
 */
export function windowSpill(parts: Parts, cx: number, cz: number, nx: number, nz: number, w: number): void {
  const onPorch = nz > 0 && parts.porchD > 0.05 && Math.abs(cz - parts.frontZ) < 0.05;
  const depth = onPorch ? parts.porchD * 1.05 : 0.34, y = onPorch ? parts.deckY + 0.004 : 0.004;
  const wide = Math.max(w * 2.4, 0.3);
  const g = new THREE.PlaneGeometry(wide, depth).rotateX(-Math.PI / 2);
  g.userData.keepUV = true;
  const off = depth * 0.5 - 0.01;
  if (nx !== 0) { g.rotateY(Math.PI / 2); g.translate(cx + nx * off, y, cz); } else g.translate(cx, y, cz + nz * off);
  parts.add('spill_glow', g, 'interior');
}

/** A window on a wall face: frame, glass, muntins, sill. (cx, cz) on the face, `nx/nz` the outward normal. */
export function windowAt(parts: Parts, cx: number, cz: number, y: number, nx: number, nz: number, wallT: number, w: number = WIN.w, h: number = WIN.h, trim: KitMaterialId = 'trim'): void {
  const t = 0.012, out = wallT / 2 + 0.004;
  const alongX = nx === 0;
  const bx = (a: number, hh: number, depth: number, oa: number, oy: number, oo: number) =>
    alongX ? box(a, hh, depth, cx + oa, oy, cz + nz * oo) : box(depth, hh, a, cx + nx * oo, oy, cz + oa);
  // the face point is the wall's outer surface; pull the frame back to the wall center line
  const c = -wallT / 2;
  parts.add('glass', bx(w, h, 0.006, 0, y, c + out - 0.006));
  // lamplight seen from outside: a one-sided glow just outside the glass (from inside you look out into the night)
  const glow = new THREE.PlaneGeometry(w, h).rotateY(alongX ? (nz > 0 ? 0 : Math.PI) : (nx > 0 ? Math.PI / 2 : -Math.PI / 2));
  // which of four lit rooms (curtain, a figure, a lamp, plain) shows behind this window: its UVs address one cell of the glow atlas
  {
    const cell = roomCell(cx, y, cz), uv = glow.getAttribute('uv'), u0 = (cell & 1) * 0.5, v0 = (cell >> 1) * 0.5;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * 0.5, v0 + uv.getY(i) * 0.5);
    glow.userData.keepUV = true;
  }
  const o = c + out - 0.002;
  parts.add('glow', glow.translate(cx + nx * o, y + h / 2, cz + nz * o));
  if (parts.opts.home && y - parts.deckY < 0.35) windowSpill(parts, cx, cz, nx, nz, w);
  if (parts.opts.home && y - parts.deckY < 0.5 && w >= 0.1) {
    // an inside sill board under the glass, a shelf for a candle, jars or a pot (buildkit/cozyDress.ts)
    const inX = -wallT - 0.015, bw = w - 0.02;
    // (the board is drawn at finish, once the furniture is down, and stops where a piece stands under the window: flushSills)
    parts.sillBoards.push({ alongX, bw, y, x: alongX ? cx : cx + nx * inX, z: alongX ? cz + nz * inX : cz, ox: parts.ox, oz: parts.oz });
    parts.sills.push({ x: cx + nx * (-wallT - 0.017), z: cz + nz * (-wallT - 0.017), y, rot: Math.atan2(-nx, -nz), w: bw });
  }
  parts.add(trim, bx(w + 2 * t, t, 0.016, 0, y + h, c + out));
  parts.add(trim, bx(w + 2 * t, t, 0.016, 0, y - t, c + out));
  // (the casings stand 0.001 off the reveal, not flush with it: flush faces of two meshes z-fight)
  parts.add(trim, bx(t, h, 0.016, -w / 2 - t / 2 - 0.001, y, c + out));
  parts.add(trim, bx(t, h, 0.016, w / 2 + t / 2 + 0.001, y, c + out));
  const look = parts.look;
  if (look && w < 0.3) {
    for (const g of muntinBars(bx, look, w, h, y, c, out)) parts.add(trim, g);
  } else if (w < 0.3) {
    parts.add(trim, bx(0.006, h, 0.01, 0, y, c + out));
    parts.add(trim, bx(w, 0.006, 0.01, 0, y + h / 2, c + out));
  } else {
    for (let k = 1; k < Math.round(w / 0.1); k++) parts.add(trim, bx(0.008, h, 0.012, -w / 2 + k * w / Math.round(w / 0.1), y, c + out));
  }
  parts.add(trim, bx(w + 0.05, 0.012, 0.035, 0, y - t - 0.012, c + out + 0.01));
  windowDetail((_m, g) => parts.add(trim, g), bx, w, h, y, c, out, t);
  if (look) windowLook((m, g) => parts.add(m, g), bx, trim, look, w, h, y, c, out, t, parts.winRoom);
}

/** Clearance kept between any opening and a roof rake, corner or another opening (world units ≈ 30 cm). */
export const OPENING_MARGIN = 0.05;

/**
 * The outline of a gable window (gable-local x, y above the eave) that
 * always stays inside the gable triangle by OPENING_MARGIN: a rake window
 * follows both roof slopes to a point under the ridge; a plain one is cut
 * down in height until its top corners clear the rakes.
 */
export function gableWindowPoly(hw: number, rise: number, T: number, gw: { w: number; h: number; y: number; rake?: boolean }): Array<[number, number]> {
  const m = OPENING_MARGIN, inner = hw - T;
  /** Height of the inside of the roof line above the eave at |x|, less the margin. */
  const roofY = (x: number) => rise * (1 - (Math.abs(x) + m) / inner) - m;
  const w = Math.min(gw.w, 2 * (inner - m) * 0.95);
  const y0 = gw.y;
  if (gw.rake) return [[-w / 2, y0], [w / 2, y0], [w / 2, Math.max(y0 + 0.02, roofY(w / 2))], [0, roofY(0)], [-w / 2, Math.max(y0 + 0.02, roofY(w / 2))]];
  const top = Math.min(y0 + gw.h, roofY(w / 2));
  return [[-w / 2, y0], [w / 2, y0], [w / 2, top], [-w / 2, top]];
}

/** Glass, frame and muntins for a gable window outline, on the gable at z (outward normal nz). */
function gablePane(parts: Parts, poly: ReadonlyArray<[number, number]>, z: number, nz: number, yE: number, T: number, trim: KitMaterialId): void {
  const sh = new THREE.Shape();
  sh.moveTo(poly[0][0], poly[0][1]);
  for (const [x, y] of poly.slice(1)) sh.lineTo(x, y);
  sh.closePath();
  const out = nz * 0.004;
  const glass = new THREE.ShapeGeometry(sh).translate(0, yE, z + out - nz * 0.002);
  if (nz < 0) glass.rotateY(Math.PI).translate(0, 0, 2 * z);
  parts.add('glass', glass);
  {
    // the room behind the glass: the plain cell of the glow atlas stretched over the pane (a lamp-lit ceiling, falling off toward the sill)
    const gl = glass.clone().translate(0, 0, nz * 0.003), pp = gl.getAttribute('position'), uv = gl.getAttribute('uv');
    gl.computeBoundingBox();
    const bb = gl.boundingBox!;
    for (let i = 0; i < pp.count; i++) uv.setXY(i, 0.5 * (pp.getX(i) - bb.min.x) / Math.max(1e-4, bb.max.x - bb.min.x), 0.5 * (pp.getY(i) - bb.min.y) / Math.max(1e-4, bb.max.y - bb.min.y));
    gl.userData.keepUV = true;
    parts.add('glow', gl);
  }
  // frame along every edge
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length];
    const l = Math.hypot(bx - ax, by - ay);
    const g = new THREE.BoxGeometry(l + 0.012, 0.012, 0.016).rotateZ(Math.atan2(by - ay, bx - ax)).translate((ax + bx) / 2, yE + (ay + by) / 2, z + out);
    parts.add(trim, g);
  }
  // muntins: verticals every ≈ 60 cm up to the outline, one transom
  const xs = poly.map(p => p[0]), x0 = Math.min(...xs), x1 = Math.max(...xs), ys = poly.map(p => p[1]), yB = Math.min(...ys);
  const topAt = (x: number) => { let best = yB; for (let i = 0; i < poly.length; i++) { const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length]; if ((x - ax) * (x - bx) <= 0 && ax !== bx) best = Math.max(best, ay + (by - ay) * (x - ax) / (bx - ax)); } return best; };
  const n = Math.max(1, Math.round((x1 - x0) / 0.1));
  for (let k = 1; k < n; k++) { const x = x0 + (x1 - x0) * k / n, t = topAt(x) - yB; if (t > 0.02) parts.add(trim, box(0.008, t, 0.012, x, yE + yB, z + out)); }
  const midY = yB + Math.min(0.2, (topAt(0) - yB) * 0.45);
  parts.add(trim, box(x1 - x0, 0.008, 0.012, (x0 + x1) / 2, yE + midY, z + out));
  void T;
}

/** Geometry rules a gabled spec must keep (docs: no window corners through the roof). Returns the problems, empty if sound. */
export function validateSpec(s: GabledSpec): string[] {
  const out: string[] = [];
  const hw = s.W / 2, hd = s.D / 2, m = OPENING_MARGIN * 0.6;
  const walls: Array<[string, WallOpening[] | undefined, number]> = [['front', s.front, hw], ['back', s.back, hw], ['left', s.left, hd], ['right', s.right, hd]];
  for (const [name, list, half] of walls) {
    const ops = (list ?? []).map(o => {
      const w = o.w ?? (o.kind === 'window' ? WIN.w : o.kind === 'bay' ? 0.5 : DOOR.w);
      const h = o.h ?? (o.kind === 'window' ? WIN.h : o.kind === 'bay' ? 0.38 : DOOR.h);
      const sill = o.kind === 'window' ? o.sill ?? WIN.sill : 0;
      return { o, a0: o.at - w / 2, a1: o.at + w / 2, top: sill + h };
    });
    for (const p of ops) {
      if (p.a0 < -half + s.wallT + m || p.a1 > half - s.wallT - m) out.push(`${name} ${p.o.kind} at ${p.o.at} runs into a corner`);
      if (p.top > s.wallH - 0.02) out.push(`${name} ${p.o.kind} at ${p.o.at} is taller than the wall (${p.top.toFixed(2)} > ${s.wallH})`);
    }
    for (let i = 0; i < ops.length; i++) for (let j = i + 1; j < ops.length; j++) if (ops[i].a0 < ops[j].a1 + 0.02 && ops[j].a0 < ops[i].a1 + 0.02) out.push(`${name} openings at ${ops[i].o.at} and ${ops[j].o.at} overlap`);
  }
  if (s.gableWindow) {
    const poly = gableWindowPoly(hw, s.rise, s.wallT, s.gableWindow), inner = hw - s.wallT;
    for (const [x, y] of poly) if (y > s.rise * (1 - Math.abs(x) / inner) - OPENING_MARGIN * 0.5 + 1e-6) out.push(`gable window corner (${x.toFixed(2)}, ${y.toFixed(2)}) breaks the roof line`);
    const ys = poly.map(p => p[1]);
    if (Math.max(...ys) - Math.min(...ys) < 0.05) out.push('gable window too small to fit under the roof');
  }
  return out;
}

/** Problems found while building shells (tests fail if any). */
export const SPEC_PROBLEMS: string[] = [];

/** Test hook (buildkit/geometryAudit.test.ts): while `on`, every gabled shell built records its spec and the offset it was built at. */
export const AUDIT: { on: boolean; shells: Array<{ spec: GabledSpec; ox: number; oz: number }>; furniture: Array<{ kind: 'I' | 'L'; c: Collider; spec: GabledSpec; ox: number; oz: number; /** Set by `dressSets` on a built-in plan's pieces (a small home's shallow kit: it keeps the door's swing, not the whole block zone). */ builtIn?: boolean }>; decor: Array<{ name: string; box: THREE.Box3; spec: GabledSpec; ox: number; oz: number }>; partitions: Array<{ ax: number; az: number; bx: number; bz: number; h: number; spec: GabledSpec }> } = { on: false, shells: [], furniture: [], decor: [], partitions: [] };

// ─────────────────────────────────────────────────────────────────────────
// Construction stages → layer fractions
// ─────────────────────────────────────────────────────────────────────────

/**
 * How much of each layer shows at a construction stage (0 site … 4 finish,
 * 5 done) and fraction through it. Pure (tested).
 */
export function layerFractions(stage: number, f: number, supplied: boolean): Record<BuildLayer, number> {
  const k = Math.max(0, Math.min(1, supplied ? f : 0));
  const r = {} as Record<BuildLayer, number>;
  for (const l of BUILD_LAYERS) r[l] = 0;
  if (stage >= 5) {
    // cutwalls are drawn whole; the view (cutaway or not) decides whether they show
    for (const l of ['foundation', 'deck', 'roof', 'walls', 'openings', 'chimney', 'interior', 'decor', 'loft', 'cutwalls'] as BuildLayer[]) r[l] = 1;
    return r;
  }
  r.stakes = stage <= 2 ? 1 : 0;
  r.foundation = stage > 1 ? 1 : stage === 1 ? k : 0;
  r.deck = stage > 2 ? 1 : stage === 2 ? Math.min(1, k * 4) : 0;
  r.frame = stage > 2 ? 1 : stage === 2 ? k : 0;
  r.rafters = stage > 3 ? 1 : stage === 3 ? Math.min(1, k * 2) : 0;
  r.roof = stage > 3 ? 1 : stage === 3 ? Math.max(0, (k - 0.35) / 0.65) : 0;
  r.walls = stage === 4 ? Math.min(1, k / 0.7) : 0;
  r.openings = stage === 4 ? Math.max(0, (k - 0.6) / 0.4) : 0;
  r.chimney = stage === 4 ? Math.min(1, k / 0.8) : 0;
  // the tube scaffold stands while the walls and rafters go up and comes down when the roofing starts (the ladder stays: buildkit/siteDress.ts)
  r.scaffold = stage === 2 || (stage === 3 && k < 0.35) ? 1 : 0;
  // moving in: the loft floor goes down with the finish work, the furniture comes last
  r.loft = stage === 4 ? Math.max(0, (k - 0.5) / 0.5) : 0;
  r.interior = stage === 4 ? Math.max(0, (k - 0.75) / 0.25) : 0;
  r.decor = r.interior;
  return r;
}

/** Show a layered building group at a stage: each layer drawn up to its fraction (pieces in build order). */
export function showStage(group: THREE.Group, stage: number, f: number, supplied = true): void {
  const fr = layerFractions(stage, f, supplied);
  // a building that times some layers its own way (a dome's pit works: utilities, skirt, stem) says so
  const own = group.userData.layerFr as ((stage: number, f: number, supplied: boolean) => Partial<Record<BuildLayer, number>>) | undefined;
  if (own) Object.assign(fr, own(stage, f, supplied));
  // pieces whose frame is the finished thing (posts, stands, racking) keep it; stageAs times a layer like another
  const keep = (group.userData.keep ?? []) as BuildLayer[];
  const stageAs = (group.userData.stageAs ?? {}) as Partial<Record<BuildLayer, BuildLayer>>;
  for (const o of group.children) {
    const m = o as THREE.Mesh;
    if (!m.isMesh) continue;            // lights etc. are managed by the world
    const layer = m.userData.layer as BuildLayer;
    const k = stage >= 5 ? (keep.includes(layer) ? 1 : fr[layer]) : fr[stageAs[layer] ?? layer];
    // (the chimney's cap and crown go on last: drawn with the first share of the layer they floated in the air over a half-built stack)
    const crown = layer === 'chimney' && (m.material as THREE.Material).name === 'kit_chimney_cap' && stage < 5;
    // the dark roof trim (ridge cap, gutters, downspouts: the 'roof' layer's chimney-cap material) goes on with the siding and the openings; drawn with the first
    // rafters or the first sheets it was a dark ridge board standing clear of the gable and a pole hanging at the eave
    const trim = layer === 'roof' && stage < 5 && (m.material as THREE.Material).name === 'kit_chimney_cap';
    m.visible = (trim ? stage === 4 && fr.openings > 0.001 : k > (crown ? 0.999 : 0.001)) && (m.name !== SNOW_MESH || WINTER.on);
    const n = m.userData.vertexCount as number;
    // whole triangles only, so partial layers end on a finished piece edge
    m.geometry.setDrawRange(0, k >= 0.999 || trim ? Infinity : Math.floor((n * k) / 3) * 3);
  }
}

// ─────────────────────────────────────────────────────────────────────────
// Gabled building
// ─────────────────────────────────────────────────────────────────────────

/**
 * An opening in an outside wall. `at` is the local coordinate along the
 * wall (x on the front / back walls, z on the sides).
 *  door    plank door standing open inward, with casing
 *  window  four-light window (w / h / sill optional)
 *  bay     a wide vehicle opening with the roll-up door rolled up at the head
 *  arch    a plain open doorway (no door; runs, sheds)
 */
export interface WallOpening { kind: 'door' | 'window' | 'bay' | 'arch'; at: number; w?: number; h?: number; sill?: number }

export interface GabledSpec {
  /** Footprint (world units): width across the ridge, depth along it. */
  W: number; D: number;
  /** Floor above the pad, wall height (floor to eave), wall thickness. */
  floor: number; wallH: number; wallT: number;
  /** Roof rise over half the width, eave overhang, gable overhang. */
  rise: number; eave: number; gableOver: number;
  /** Front porch depth (0 = none) under the roof run-out. */
  porch: number;
  /** `none`: the building draws its own foundation (the lodge's walkout basement) in its `extras`. */
  foundation: 'fieldstone' | 'concrete' | 'piers' | 'none';
  /** No entry steps at the front door (the building builds its own stair). */
  noSteps?: boolean;
  /** Steps at the back and side doors too (default: unless `noSteps`); a house that builds its own front stair but has a plain side door says so. */
  sideSteps?: boolean;
  floorMat: KitMaterialId;
  /** Outer cladding, inner lining (null = single skin, studs show inside). */
  outer: KitMaterialId; inner: KitMaterialId | null;
  roof: KitMaterialId; trim: KitMaterialId;
  front?: WallOpening[]; back?: WallOpening[]; left?: WallOpening[]; right?: WallOpening[];
  /** Window high in a gable (loft window); `tall` = a great-room glass wall up into the front gable. */
  gableWindow?: { back?: boolean; front?: boolean; w: number; h: number; y: number; /** Glass that follows the roof pitch up into the peak (A-frame glass gable). */ rake?: boolean };
  /** Fieldstone chimney on the back gable at x, or a stovepipe through the roof at (x, z). */
  chimney?: { kind: 'stone'; x: number } | { kind: 'pipe'; x: number; z: number; /** How far the pipe reaches down under the roof line, to meet the stove's flue (`flueUp`). */ drop?: number };
  /** Pine (or other) ceiling boards under the roof. */
  ceiling?: KitMaterialId;
  /** Openings cut in the main floor deck only (a stairwell over a basement stair); furniture and the furnishing sets keep clear of them. */
  floorHoles?: Array<{ x0: number; z0: number; x1: number; z1: number }>;
  /** The right slope has no rafters or sheets from this z to the front, up to `z1`: another storey stands on the walls there. */
  roofOpen?: { z0: number; z1: number };
  /** Tie beams across at these z (above the main floor). */
  tieBeams?: number[];
  /** Corner boards (lap siding) or crossed log ends (log walls). */
  corners?: 'boards' | 'logs' | 'none';
  /** Curtains inside every window (homes), in this fabric. */
  curtains?: KitMaterialId;
}

/** What a furnishing callback gets. */
export interface FurnishCtx {
  parts: Parts;
  spec: GabledSpec;
  hw: number; hd: number;
  /** Floor and eave heights (local). */
  y0: number; yE: number;
  /** Inner wall faces. */
  left: number; right: number; front: number; back: number;
  /** Place a ground-floor piece (interior layer). */
  I(p: Place, fn: Parameters<typeof piece>[3], solid?: boolean): void;
  /** Place an upper-floor / loft piece (hidden in cutaway). `p.y` defaults to the eave height. */
  L(p: Place, fn: Parameters<typeof piece>[3], solid?: boolean): void;
  /** Seeded random (clutter choices). */
  rnd: () => number;
  /** Maybe place a clutter piece (probability p), never solid. */
  C(p: Place, fn: Parameters<typeof piece>[3], prob?: number): void;
  /** An interior partition a→b (full height in 'walls', cut copy in 'cutwalls'), with optional doorways. */
  partition(ax: number, az: number, bx: number, bz: number, openings?: Opening[], mat?: KitMaterialId, h?: number): void;
}

export interface GabledResult {
  group: THREE.Group;
  /** Smoke source (local), or null. */
  chimneyTop: THREE.Vector3 | null;
}

/** The finish and sets of the building being built right now (set by buildLayers around the builder, so a builder needs no plumbing). */
export const ACTIVE: { finish: Finish | null; furnish: readonly FurnishSet[] | null; age: 0 | 1 | 2; look: KitLook | null } = { finish: null, furnish: null, age: 0, look: null };

/** A spec with a finish put on it: the cladding and the roof swapped, the corners to suit (log ends only on logs, none on stone and render). */
export function applyFinish(s: GabledSpec, f: Finish | null): GabledSpec {
  if (!f || (!f.wall && !f.roof)) return s;
  const o: GabledSpec = { ...s };
  if (f.wall) {
    o.outer = WALL_MAT[f.wall];
    o.corners = f.wall === 'log' ? 'logs' : f.wall === 'stone' || f.wall === 'cut_stone' || f.wall === 'stucco' ? 'none' : s.corners === 'logs' ? 'boards' : s.corners;
  }
  if (f.roof) o.roof = ROOF_MAT[f.roof];
  return o;
}

const TRIM_LAYERS: ReadonlySet<string> = new Set(['walls', 'cutwalls', 'openings', 'roof', 'deck']);
const WALL_LAYERS: ReadonlySet<string> = new Set(['walls', 'cutwalls', 'openings']);
/** The swaps a variant makes in the layers the outside is made of (anything the builder adds by hand follows). */
function variantSwap(was: GabledSpec, now: GabledSpec, l: KitLook): ((layer: BuildLayer, m: KitMaterialId) => KitMaterialId) | undefined {
  const rules: Array<[KitMaterialId, KitMaterialId, ReadonlySet<string>]> = [];
  if (now.trim !== was.trim) rules.push([was.trim, now.trim, TRIM_LAYERS]);
  if (now.outer !== was.outer) rules.push([was.outer, now.outer, WALL_LAYERS]);
  if (now.roof !== was.roof) rules.push([was.roof, now.roof, new Set(['roof'])]);
  if (l.door !== 'door') rules.push(['door', l.door, new Set(['openings'])]);
  if (l.chimneyMat !== 'fieldstone') rules.push(['fieldstone', l.chimneyMat, new Set(['chimney'])]);
  return rules.length ? (layer, m) => { for (const [a, b, ls] of rules) if (m === a && ls.has(layer)) return b; return m; } : undefined;
}

/** A spec with a kit variant put on it (variants.ts): pitch, overhangs, cladding, roof and trim, kept only if the shell still validates. */
export function applyLook(s: GabledSpec, l: KitLook | null): GabledSpec {
  if (!l) return s;
  const o: GabledSpec = { ...s, rise: s.rise * l.pitch, eave: s.eave * l.eave, gableOver: s.gableOver * l.gableOver };
  if (l.wall && ['timber_lap', 'lap_white', 'board_batten', 'vinyl'].includes(s.outer)) o.outer = l.wall;
  if (l.roof && ['metal_roof', 'shingle'].includes(s.roof)) o.roof = l.roof;
  if (s.trim === 'trim') o.trim = l.trim;
  if (validateSpec(o).length > validateSpec(s).length) return { ...s, outer: o.outer, roof: o.roof, trim: o.trim };
  return o;
}

/**
 * Build a gabled building from a spec, then furnish it. The group carries
 * userData.colliders (walls between doorways, partitions, furniture) and
 * userData.chimneyTop.
 */
export function buildGabled(s0: GabledSpec, furnish?: (c: FurnishCtx) => void, parts = new Parts(), extras?: (p: Parts) => void): GabledResult {
  const look = ACTIVE.look;
  const sFin = applyFinish(s0, ACTIVE.finish);
  const s = applyLook(sFin, look);
  if (look) parts.swapMat = variantSwap(sFin, s, look);
  for (const p of validateSpec(s)) if (!SPEC_PROBLEMS.includes(p)) SPEC_PROBLEMS.push(p);
  if (AUDIT.on) AUDIT.shells.push({ spec: s, ox: parts.ox, oz: parts.oz });
  const { W, D } = s;
  const hw = W / 2, hd = D / 2;
  const y0 = s.floor, yE = s.floor + s.wallH;
  parts.deckY = s.floor; parts.porchD = s.porch; parts.frontZ = hd;
  const pitch = Math.atan2(s.rise, hw);
  const z0 = -hd - s.gableOver, z1 = hd + (s.porch > 0 ? s.porch + 0.03 : s.gableOver);
  const pz1 = hd + s.porch;
  const T = s.wallT;

  // ── Stakes and string lines (site layout) ──
  parts.layer = 'stakes';
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.add('trim', box(0.012, 0.09, 0.012, sx * (hw + 0.04), -0.02, sz * (hd + 0.04)));
  for (const sz of [-1, 1]) parts.add('string', box(W + 0.08, 0.003, 0.003, 0, 0.055, sz * (hd + 0.04)));
  for (const sx of [-1, 1]) parts.add('string', box(0.003, 0.003, D + 0.08, sx * (hw + 0.04), 0.055, 0));

  // ── Foundation ──
  parts.layer = 'foundation';
  const holes = parts.opts.hatches ?? [];
  /** A slab W' × D' at y with the hatch openings cut out. */
  const slab = (m: KitMaterialId, w: number, d: number, y: number, h: number): void => {
    if (!holes.length) { parts.add(m, box(w, h, d, 0, y, 0)); return; }
    for (const r of minusHoles({ x0: -w / 2, x1: w / 2, z0: -d / 2, z1: d / 2 }, holes)) parts.add(m, box(r.x1 - r.x0, h, r.z1 - r.z0, (r.x0 + r.x1) / 2, y, (r.z0 + r.z1) / 2));
  };
  if (s.foundation === 'fieldstone') {
    const courses = 4, ch = (y0 + 0.03) / courses;
    for (let i = 0; i < courses; i++) slab('fieldstone', W + 0.03, D + 0.03, -0.03 + i * ch, ch);
    if (s.porch > 0) parts.add('fieldstone', box(W, y0 - 0.025 + 0.03, 0.04, 0, -0.03, pz1 - 0.02));
  } else if (s.foundation === 'concrete') {
    slab('concrete', W + 0.02, D + 0.02, -0.03, y0 + 0.03);
    if (s.porch > 0) parts.add('concrete', box(W + 0.02, y0 + 0.02, s.porch, 0, -0.03, hd + s.porch / 2));
  } else if (s.foundation === 'piers') {
    // piers (posts on footing blocks)
    for (let x = -hw + 0.03; x <= hw - 0.03 + 1e-6; x += (W - 0.06) / Math.max(1, Math.round(W / 0.3))) {
      for (let z = -hd + 0.03; z <= hd - 0.03 + 1e-6; z += (D - 0.06) / Math.max(1, Math.round(D / 0.3))) {
        parts.add('concrete', box(0.05, 0.03, 0.05, x, -0.02, z));
        parts.add('frame', box(0.025, y0 - 0.01, 0.025, x, 0.01, z));
      }
    }
  }

  // ── Floor deck + porch deck + steps ──
  parts.layer = 'deck';
  const deckHoles = [...holes, ...(s.floorHoles ?? [])];
  const deck = (w: number, d: number, y: number, h: number): void => {
    if (!deckHoles.length) { parts.add(s.floorMat, box(w, h, d, 0, y, 0)); return; }
    for (const r of minusHoles({ x0: -w / 2, x1: w / 2, z0: -d / 2, z1: d / 2 }, deckHoles)) parts.add(s.floorMat, box(r.x1 - r.x0, h, r.z1 - r.z0, (r.x0 + r.x1) / 2, y, (r.z0 + r.z1) / 2));
  };
  if (s.foundation !== 'concrete') deck(W - 0.01, D - 0.01, y0 - 0.004, 0.012);
  else deck(W - 0.01, D - 0.01, y0 - 0.002, 0.004);
  const frontDoor = (s.front ?? []).find(o => o.kind === 'door' || o.kind === 'arch');
  if (s.porch > 0) {
    // (starts just past the foundation's edge: its top is at the same height, and the strip where they overlapped flickered)
    parts.add('deck', box(W + 0.016, 0.025, s.porch - 0.02, 0, y0 - 0.025, (hd + 0.016 + pz1 - 0.004) / 2));
  }
  if (frontDoor && y0 > 0.04 && !s.noSteps) {
    const sz = hd + Math.max(0, s.porch);
    parts.add('deck', box(0.32, 0.03, 0.06, frontDoor.at, y0 * 0.5 - 0.03, sz + 0.03));
    parts.add('deck', box(0.32, 0.03, 0.06, frontDoor.at, -0.03, sz + 0.09));
  }
  // a back or side door on a raised floor opens onto steps too (not a drop); a building with its own steps says `noSteps`
  if (y0 > 0.04 && (s.sideSteps ?? !s.noSteps)) {
    for (const [side, list] of [['back', s.back], ['left', s.left], ['right', s.right]] as const) for (const o of list ?? []) {
      if (o.kind !== 'door' && o.kind !== 'arch') continue;
      const n = Math.max(2, Math.ceil(y0 / 0.055)), rise = y0 / n;
      for (let i = 1; i < n; i++) {
        const out = 0.03 + (i - 1) * 0.06, top = y0 - i * rise;
        parts.add('deck', side === 'back' ? box(0.32, 0.03, 0.06, o.at, top - 0.03, -hd - out) : box(0.06, 0.03, 0.32, (side === 'left' ? -1 : 1) * (hw + out), top - 0.03, o.at));
      }
    }
  }

  // ── Wall framing: plates, studs ~40 cm apart, gable studs, porch posts ──
  parts.layer = 'frame';
  const sw = 0.012, sd = 0.022, sp = 0.068;
  for (const sz of [-1, 1]) {
    const z = sz * (hd - sd / 2);
    parts.add('frame', box(W, 0.01, sd, 0, y0, z));
    for (let x = -hw + sw / 2; x <= hw - sw / 2 + 1e-6; x += sp) parts.add('frame', box(sw, s.wallH - 0.02, sd, x, y0 + 0.01, z));
    parts.add('frame', box(W, 0.01, sd, 0, yE - 0.01, z));
    for (let x = -hw + sp; x < hw - 0.02; x += sp) {
      const hh = s.rise * (1 - Math.abs(x) / hw);
      if (hh > 0.02) parts.add('frame', box(sw, hh, sd, x, yE, z));
    }
  }
  for (const sx of [-1, 1]) {
    const x = sx * (hw - sd / 2);
    parts.add('frame', box(sd, 0.01, D, x, y0, 0));
    for (let z = -hd + sp; z < hd - 0.02; z += sp) parts.add('frame', box(sd, s.wallH - 0.02, sw, x, y0 + 0.01, z));
    parts.add('frame', box(sd, 0.01, D, x, yE - 0.01, 0));
  }
  if (s.porch > 0) {
    for (const sx of [-1, 1]) parts.add('frame', box(0.03, yE - 0.01 - y0, 0.03, sx * (hw - 0.03), y0, pz1 - 0.03));
    // (an old porch beam has sagged a little between its posts)
    if (parts.age > 0) {
      const n = 8, amp = parts.age >= 2 ? 0.008 : 0.003;
      for (let k = 0; k < n; k++) {
        const u = (k + 0.5) / n * 2 - 1, u1 = (k + 1) / n * 2 - 1, u0 = k / n * 2 - 1;
        const g = new THREE.BoxGeometry(W / n + 0.002, 0.035, 0.03).rotateZ(Math.atan2(-amp * ((1 - u1 * u1) - (1 - u0 * u0)), W / n)).translate(u * W / 2, yE - 0.03 + 0.0175 - amp * (1 - u * u), pz1 - 0.03);
        parts.add('frame', g);
      }
    } else parts.add('frame', box(W, 0.035, 0.03, 0, yE - 0.03, pz1 - 0.03));
  }

  // ── Rafters + ridge beam ──
  parts.layer = 'rafters';
  const rLen = Math.hypot(hw + s.eave, s.rise + s.eave * s.rise / hw);
  /** The lengths of the ridge under a full roof, and those with the left slope only (`roofOpen`): [from, to, open]. */
  const ro = s.roofOpen, ridge: Array<[number, number, boolean]> = ro ? ([[z0, Math.max(z0, ro.z0), false], [Math.max(z0, ro.z0), Math.min(z1, ro.z1), true], [Math.min(z1, ro.z1), z1, false]] as Array<[number, number, boolean]>).filter(q => q[1] - q[0] > 1e-4) : [[z0, z1, false]];
  /** A box along the ridge, `w` wide: its left half only where the right slope is open. */
  const ridgeBox = (m: KitMaterialId, w: number, h: number, y: number): void => { for (const [a, b, open] of ridge) parts.add(m, box(open ? w / 2 : w, h, b - a, open ? -w / 4 : 0, y, (a + b) / 2)); };
  ridgeBox('frame', 0.02, 0.03, yE + s.rise - 0.02);
  for (let z = z0 + 0.02; z <= z1 - 0.02; z += 0.11) {
    for (const s2 of [-1, 1]) {
      if (s2 > 0 && ro && z > ro.z0 - 0.006 && z < ro.z1 + 0.006) continue;
      const g = new THREE.BoxGeometry(rLen, 0.018, 0.012);
      g.translate(s2 * rLen / 2, -0.009, 0);
      g.rotateZ(s2 * -pitch);
      g.translate(0, yE + s.rise, z);
      parts.add('frame', g);
    }
  }

  // ── Roof: two slabs in strips (sheet by sheet), ridge cap; ceiling under it ──
  parts.layer = 'roof';
  const slopeLen = Math.hypot(hw + s.eave, (s.eave * s.rise) / hw + s.rise);
  const roofT = 0.022;
  const strips = Math.max(3, Math.round((z1 - z0) / 0.3)), sl = (z1 - z0) / strips;
  for (let i = 0; i < strips; i++) {
    for (const s2 of [-1, 1]) {
      const a = z0 + sl * i, b = a + sl;
      for (const [c, d] of s2 > 0 && ro ? [[a, Math.min(b, ro.z0)], [Math.max(a, ro.z1), b]] : [[a, b]]) {
        if (d - c < 1e-4) continue;
        const g = new THREE.BoxGeometry(slopeLen, roofT, d - c + 0.001);
        g.translate(s2 * slopeLen / 2, roofT / 2, 0);
        g.rotateZ(s2 * -pitch);
        g.translate(0, yE + s.rise + 0.012, (c + d) / 2);
        parts.add(s.roof, g);
      }
    }
  }
  if (parts.age >= 2) addRoofDecals(parts, s, { yE, pitch, slopeLen, z0, z1, roofT });
  ridgeBox('chimney_cap', 0.035, 0.02, yE + s.rise + 0.012);
  if (s.ceiling) {
    const cLen = Math.hypot(hw - T, s.rise * (hw - T) / hw);
    for (const s2 of [-1, 1]) {
      const g = new THREE.BoxGeometry(cLen, 0.008, D - 2 * T);
      g.translate(s2 * cLen / 2, 0, 0);
      g.rotateZ(s2 * -pitch);
      g.translate(0, yE + s.rise - 0.03, 0);
      parts.add(s.ceiling, g);
    }
  }
  for (const z of s.tieBeams ?? []) parts.add('wood_dark', box(W - 2 * T, 0.03, 0.025, 0, yE - 0.03, z));
  const sf = { hw, hd, y0, yE, z0, z1, pz1, pitch, roofT, slopeLen };
  addRoofTrim(parts, s, sf);
  if (look) { addDormers(parts, s, sf, look); if (look.cupola) addCupola(parts, s, sf); addEaveStyle(parts, s, sf, look); addGableVent(parts, s, sf, look); addDoorHood(parts, s, sf); }

  // ── Walls: outer cladding, inner lining, openings through both ──
  const asOpening = (o: WallOpening): Opening => {
    if (o.kind === 'window') return { at: o.at, w: o.w ?? WIN.w, sill: o.sill ?? WIN.sill, h: o.h ?? WIN.h };
    if (o.kind === 'bay') return { at: o.at, w: o.w ?? 0.5, sill: 0, h: o.h ?? 0.38 };
    return { at: o.at, w: o.w ?? DOOR.w, sill: 0, h: o.h ?? DOOR.h };
  };
  const shell = (layer: BuildLayer, cut?: number): Collider[] => {
    const out: Collider[] = [];
    const tO = s.inner ? Math.min(0.022, T * 0.63) : T, tI = T - tO;
    const leaves: Array<[number, number, KitMaterialId]> = [[tO / 2, tO, s.outer]];
    if (s.inner) leaves.push([tO + tI / 2, tI, s.inner]);
    const za = -hd + T, zb = hd - T;
    for (const [inset, t, m] of leaves) {
      out.push(...wallRun(parts.sink, layer, m, { ax: -hw, az: hd - inset, bx: hw, bz: hd - inset, y0, h: s.wallH, t, cut,
        openings: (s.front ?? []).map(o => { const p = asOpening(o); return { ...p, at: p.at + hw }; }) }));
      out.push(...wallRun(parts.sink, layer, m, { ax: -hw, az: -hd + inset, bx: hw, bz: -hd + inset, y0, h: s.wallH, t, cut,
        openings: (s.back ?? []).map(o => { const p = asOpening(o); return { ...p, at: p.at + hw }; }) }));
      for (const [sx, list] of [[-1, s.left], [1, s.right]] as const) {
        out.push(...wallRun(parts.sink, layer, m, { ax: sx * (hw - inset), az: za, bx: sx * (hw - inset), bz: zb, y0, h: s.wallH, t, cut,
          openings: (list ?? []).map(o => { const p = asOpening(o); return { ...p, at: p.at - za }; }) }));
      }
    }
    return out;
  };
  parts.layer = 'walls';
  parts.collide(...shell('walls'));
  shell('cutwalls', CUT_H);
  if (parts.age > 0) { addAgeDecals(parts, s, { hw, hd, y0, yE }, parts.age as 1 | 2); addStepDirt(parts, s, { hd }, parts.age as 1 | 2); }
  const gw = s.gableWindow;
  const gpoly = gw ? gableWindowPoly(hw, s.rise, T, gw) : null;
  const hole = (on?: boolean) => (gpoly && on ? gpoly : undefined);
  const tO = s.inner ? Math.min(0.022, T * 0.63) : T;
  for (const sz of [1, -1]) {
    const h = hole(sz > 0 ? gw?.front : gw?.back);
    parts.add(s.outer, gable(hw, s.rise, tO, yE, sz * (hd - tO / 2), h));
    if (s.inner) parts.add(s.inner, gable(hw - T, s.rise * (hw - T) / hw, T - tO, yE, sz * (hd - tO - (T - tO) / 2), h));
  }
  // the porch roof's open end: the same gable wall, set over the porch beam, so the roof does not end in a black triangle (the front gable's window shows through its hole)
  if (s.porch > 0) parts.add(s.outer, gable(hw, s.rise, 0.01, yE - 0.005, pz1 - 0.03, hole(gw?.front)));
  if (s.corners === 'boards' || s.corners === undefined) {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.add(s.trim, box(0.028, s.wallH, 0.028, sx * (hw + 0.002), y0, sz * (hd + 0.002)));
  } else if (s.corners === 'logs') {
    // crossed log ends sticking out at each corner, alternating courses
    const n = Math.round(s.wallH / 0.045);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let i = 0; i < n; i++) {
      const y = y0 + (i + 0.5) * s.wallH / n;
      const along = i % 2 === 0;
      const g = new THREE.CylinderGeometry(0.022, 0.022, 0.07, 8);
      if (along) g.rotateZ(Math.PI / 2).translate(sx * (hw + 0.012), y, sz * (hd - 0.01));
      else g.rotateX(Math.PI / 2).translate(sx * (hw - 0.01), y, sz * (hd + 0.012));
      parts.add('log_end', g);
    }
  }

  // ── Openings: doors, windows, bays, porch posts painted ──
  parts.layer = 'openings';
  const wallOps: Array<[WallOpening[] | undefined, 'front' | 'back' | 'left' | 'right']> = [[s.front, 'front'], [s.back, 'back'], [s.left, 'left'], [s.right, 'right']];
  for (const [list, side] of wallOps) for (const o of list ?? []) {
    const nx = side === 'left' ? -1 : side === 'right' ? 1 : 0, nz = side === 'front' ? 1 : side === 'back' ? -1 : 0;
    const fx = nx !== 0 ? nx * hw : o.at, fz = nz !== 0 ? nz * hd : o.at;
    if (o.kind === 'window') {
      if (look) {
        const half = nx !== 0 ? hd : hw, list2 = [...(list ?? [])].sort((a, b) => a.at - b.at), ix = list2.indexOf(o);
        const ext = (q: WallOpening): [number, number] => { const p = asOpening(q); return [q.at - p.w / 2, q.at + p.w / 2]; };
        const [a0, a1] = ext(o);
        const lo = ix > 0 ? (a0 - ext(list2[ix - 1])[1]) / 2 : a0 + half - T - 0.012;
        const hi = ix < list2.length - 1 ? (ext(list2[ix + 1])[0] - a1) / 2 : half - T - 0.012 - a1;
        // (along a wall, `at` runs left to right seen from outside: the front and the right wall run the other way round in x / z)
        parts.winRoom = { l: Math.max(0, lo - 0.02), r: Math.max(0, hi - 0.02) };
      }
      windowAt(parts, fx, fz, y0 + (o.sill ?? WIN.sill), nx, nz, T, o.w ?? WIN.w, o.h ?? WIN.h, s.trim);
      if (s.curtains && (o.h ?? WIN.h) > 0.09) {
        // gathered panels each side and a rod, on the inside face (they come with the furniture)
        const w = o.w ?? WIN.w, h = o.h ?? WIN.h, sill = o.sill ?? WIN.sill;
        const rot = nx !== 0 ? (nx > 0 ? Math.PI / 2 : -Math.PI / 2) : (nz > 0 ? 0 : Math.PI);
        const inner = (g: THREE.BufferGeometry) => g.rotateY(rot).translate(fx, 0, fz);
        const pw = Math.min(0.06, w * 0.3);
        for (const e of [-1, 1]) parts.add(s.curtains, inner(box(pw, h + 0.045, 0.012, e * (w / 2 + pw / 2 - 0.012), y0 + sill - 0.03, -T - 0.012)), 'decor');
        parts.add('iron', inner(new THREE.CylinderGeometry(0.003, 0.003, w + 2 * pw + 0.02, 6).rotateZ(Math.PI / 2).translate(0, y0 + sill + h + 0.02, -T - 0.016)), 'decor');
      }
      continue;
    }
    const p = asOpening(o);
    const rot = nx !== 0 ? (nx > 0 ? Math.PI / 2 : -Math.PI / 2) : (nz > 0 ? 0 : Math.PI);
    // casing in the wall's own frame (a = along the wall, outward = +z), then turned onto the wall
    const onWall = (g: THREE.BufferGeometry) => g.rotateY(rot).translate(fx, 0, fz);
    const ow = 0.004;
    parts.add(s.trim, onWall(box(p.w + 0.04, 0.02, 0.018, 0, y0 + p.h + 0.001, ow)));
    for (const e of [-1, 1]) parts.add(s.trim, onWall(box(0.02, p.h, 0.018, e * (p.w / 2 + 0.011), y0, ow)));
    if (o.kind === 'door') {
      doorDetail(parts, s.trim, onWall, p.w, p.h, y0);
      // plank door standing open into the room, hinged on its left jamb
      const g = box(p.w, p.h, 0.012, p.w / 2, 0, -0.006).rotateY(1.35).translate(-p.w / 2 + 0.006, y0, -T);
      parts.add('door', onWall(g));
    } else if (o.kind === 'bay') {
      // roll-up door rolled at the head, a track down each side
      parts.add('metal_siding', onWall(new THREE.CylinderGeometry(0.03, 0.03, p.w, 10).rotateZ(Math.PI / 2).translate(0, y0 + p.h - 0.03, -T - 0.03)));
      for (const e of [-1, 1]) parts.add('iron', onWall(box(0.012, p.h, 0.02, e * (p.w / 2 - 0.006), y0, -T - 0.01)));
    }
  }
  if (gpoly && gw?.back) gablePane(parts, gpoly, -hd, -1, yE, T, s.trim);
  if (gpoly && gw?.front) gablePane(parts, gpoly, hd, 1, yE, T, s.trim);
  if (s.porch > 0) {
    for (const sx of [-1, 1]) {
      const pp = look ? porchPost(look, s.trim, sx * (hw - 0.03), pz1 - 0.03, y0, yE - 0.01 - y0) : null;
      if (pp) for (const g of pp.parts) parts.add(pp.mat, g);
      else parts.add(s.trim, box(0.032, yE - 0.01 - y0, 0.032, sx * (hw - 0.03), y0, pz1 - 0.03));
    }
    parts.add(s.trim, box(W + 0.004, 0.037, 0.032, 0, yE - 0.031, pz1 - 0.03));
  }
  addBaseAndPorch(parts, s, sf);

  // ── Chimney (fieldstone, built in courses) or stovepipe through the roof ──
  parts.layer = 'chimney';
  let chimneyTop: THREE.Vector3 | null = null;
  if (s.chimney?.kind === 'stone') {
    const cx = s.chimney.x, chW = 0.14;
    if (look) {
      const top = buildChimney(parts, s, look, cx, hd, yE);
      chimneyTop = new THREE.Vector3(cx, top, -hd - 0.06);
    } else {
    const chTop = yE + s.rise + 0.16;
    const cc = 8;
    for (let i = 0; i < cc; i++) parts.add('fieldstone', box(chW, (chTop + 0.03) / cc, chW, cx, -0.03 + i * (chTop + 0.03) / cc, -hd - chW / 2 + 0.01));
    parts.add('chimney_cap', box(chW + 0.02, 0.02, chW + 0.02, cx, chTop - 0.03, -hd - chW / 2 + 0.01));
    chimneyDetail(parts, cx, -hd - chW / 2 + 0.01, chW, chTop);
    chimneyTop = new THREE.Vector3(cx, chTop, -hd - 0.06);
    }
  } else if (s.chimney?.kind === 'pipe') {
    const { x, z, drop = 0 } = s.chimney;
    const roofY = yE + s.rise * (1 - Math.abs(x) / hw);
    parts.add('iron', new THREE.CylinderGeometry(0.014, 0.014, 0.14 + drop, 10).translate(x, roofY + 0.06 - drop / 2, z));
    if (!(look && pipeCapGeo(parts, look, x, z, roofY))) parts.add('iron', new THREE.ConeGeometry(0.03, 0.025, 10).translate(x, roofY + 0.14, z));
    pipeDetail(parts, x, z, roofY, x === 0 ? 0 : (x > 0 ? -pitch : pitch));
    chimneyTop = new THREE.Vector3(x, roofY + 0.15, z);
  }

  // ── Scaffold: tube frame and plank walks around the walls ──
  parts.layer = 'scaffold';
  const off = 0.07, tube = 0.008;
  const ring: Array<[number, number, number, number]> = [[-hw - off, -hd - off, hw + off, -hd - off], [hw + off, -hd - off, hw + off, hd + off], [-hw - off, -hd - off, -hw - off, hd + off]];
  for (const [ax, az, bx, bz] of ring) {
    const len = Math.hypot(bx - ax, bz - az), n = Math.max(2, Math.round(len / 0.28));
    for (let i = 0; i <= n; i++) {
      const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n;
      parts.add('scaffold', box(tube, yE + 0.05, tube, x, -0.03, z));
    }
    for (const yy of [y0 + 0.2, yE - 0.02]) {
      const g = box(len, tube, tube, 0, yy, 0);
      g.rotateY(-Math.atan2(bz - az, bx - ax));
      g.translate((ax + bx) / 2, 0, (az + bz) / 2);
      parts.add('scaffold', g);
      const pl = box(len, 0.008, 0.05, 0, yy + tube, 0);
      pl.rotateY(-Math.atan2(bz - az, bx - ax));
      pl.translate((ax + bx) / 2 + (bz - az === 0 ? 0 : Math.sign(ax) * 0.02), 0, (az + bz) / 2 + (bz - az === 0 ? Math.sign(az) * 0.02 : 0));
      parts.add('deck', pl);
    }
  }

  // ── Interior ──
  // furniture keeps a hand clear of the floor hatch's opening and its swing
  const clear = [...holes, ...(s.floorHoles ?? [])].map(h => ({ x0: h.x0 - 0.05, x1: h.x1 + 0.05, z0: h.z0 - 0.05, z1: h.z1 + 0.05 }));
  if (furnish) {
    const ctx: FurnishCtx = {
      parts, spec: s, hw, hd, y0, yE,
      left: -hw + T, right: hw - T, front: hd - T, back: -hd + T,
      rnd: parts.rnd,
      C: (p, fn, prob = 0.75) => { if (parts.rnd() < prob) { CLIP.skip = true; try { piece(parts.sink, (p.y ?? y0) > y0 + CUT_H ? 'decor' : 'interior', { ...p, y: p.y ?? y0 + 0.004 }, fn, false, clear); } finally { CLIP.skip = false; } } },
      I: (p, fn, solid = true) => { const c = piece(parts.sink, 'interior', { ...p, y: p.y ?? y0 + 0.004 }, fn, solid, clear); if (c) { parts.collide(c); parts.furniture.push(c); if (AUDIT.on) AUDIT.furniture.push({ kind: 'I', c, spec: s, ox: parts.ox, oz: parts.oz }); } },
      L: (p, fn, solid = false) => { const c = piece(parts.sink, 'loft', { ...p, y: p.y ?? yE }, fn, solid); if (c) { parts.collide(c); if (AUDIT.on) AUDIT.furniture.push({ kind: 'L', c, spec: s, ox: parts.ox, oz: parts.oz }); } },
      partition: (ax, az, bx, bz, openings = [], mat = s.inner ?? 'pine_panel', h0 = s.wallH) => {
        const h = Math.min(h0, parts.partTop - y0);
        parts.partLines.push([ax, az, bx, bz]);
        if (AUDIT.on) AUDIT.partitions.push({ ax, az, bx, bz, h, spec: s });
        parts.collide(...wallRun(parts.sink, 'walls', mat, { ax, az, bx, bz, y0, h, t: 0.02, openings }));
        wallRun(parts.sink, 'cutwalls', mat, { ax, az, bx, bz, y0, h, t: 0.02, openings, cut: CUT_H });
      },
    };
    if (CLIP.on) {
      CLIP.rooms.push({ owner: CLIP.owner, left: ctx.left, right: ctx.right, back: ctx.back, front: ctx.front, y0, y1: yE });
      for (const [cx, cz, hx, hz] of [[0, -hd + T / 2, hw, T / 2], [0, hd - T / 2, hw, T / 2], [-hw + T / 2, 0, T / 2, hd], [hw - T / 2, 0, T / 2, hd]] as const) CLIP.solids.push({ kind: 'wall', owner: CLIP.owner, item: -1, tag: 'outer', cx, cz, hx, hz, rot: 0, y0, y1: yE, solid: true, layer: 'walls' });
      for (const z of doorClearance(ctx)) CLIP.solids.push({ kind: 'clear', owner: CLIP.owner, item: -2, tag: 'door', cx: (z.x0 + z.x1) / 2, cz: (z.z0 + z.z1) / 2, hx: (z.x1 - z.x0) / 2, hz: (z.z1 - z.z0) / 2, rot: 0, y0, y1: y0 + 0.3, solid: false, layer: 'interior' });
    }
    furnish(ctx);
    if (ACTIVE.furnish?.length) dressSets(ctx, ACTIVE.furnish, parts.partLines);
    if (parts.opts.ribbons?.length) dressRibbons(ctx, parts.opts.ribbons);
  }
  if (chimneyTop) chimneyTop.add(new THREE.Vector3(parts.ox, 0, parts.oz));
  // anything else on the lot (runs, fences, earth berms), in the footprint frame
  parts.ox = 0; parts.oz = 0;
  extras?.(parts);
  const group = parts.finish();
  group.userData.chimneyTop = chimneyTop;
  if (parts.ribbonAt) group.userData.ribbonAt = parts.ribbonAt;
  return { group, chimneyTop };
}
