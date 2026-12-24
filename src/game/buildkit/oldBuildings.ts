/**
 * What comes with improved land (sim/improvements.ts): an old two-storey
 * farmhouse in peeling white clapboard under asphalt shingles, a
 * manufactured home on piers with vinyl skirting, and a board-and-batten
 * barn with a hay loft (the barn is also in the build menu). Built with the
 * shared gabled shell.
 *
 * Scale (SCALE v2): 1 unit ≈ 6 m; a storey ≈ 0.5.
 */
import * as THREE from 'three';
import { CELL, type KitPieceDef } from './kit';
import { Furniture, M, sickSlot } from './interior';
import { Clutter } from './clutter';
import { dressEvenings } from './goodsDress';
import { dressCozy } from './cozyDress';
import { addSlab, box, buildGabled, Parts, stairHole, type BuildOpts, type FurnishCtx } from './shell';
import { detailGeometryOn } from './buildingDetail';

/** 9 × 12 m two-storey farmhouse (1920s–70s): front porch, kitchen and parlor down, bedrooms up. */
function farmhouse(def: KitPieceDef, seed = 1, opts: BuildOpts = {}): THREE.Group {
  const W = def.cellsX * CELL, D = def.cellsZ * CELL;
  const up = 0.5;   // the upstairs floor above the main floor
  const { group } = buildGabled({
    W, D, floor: 0.12, wallH: 1.0, wallT: 0.035, rise: 0.5, eave: 0.06, gableOver: 0.05, porch: 0.4,
    foundation: 'concrete', floorMat: 'deck', outer: 'lap_white', inner: 'whitewash', roof: 'shingle', trim: 'trim',
    front: [{ kind: 'door', at: 0 }, { kind: 'window', at: -0.45 }, { kind: 'window', at: 0.45 }, { kind: 'window', at: -0.22, sill: 0.64 }, { kind: 'window', at: 0.22, sill: 0.64 }],
    back: [{ kind: 'door', at: 0.3 }, { kind: 'window', at: -0.35 }, { kind: 'window', at: 0.05, sill: 0.64 }, { kind: 'window', at: -0.6, w: 0.12, sill: 0.64 }],
    left: [{ kind: 'window', at: -0.6 }, { kind: 'window', at: 0.3 }, { kind: 'window', at: -0.2, sill: 0.64 }, { kind: 'window', at: 0.7, sill: 0.64 }],
    right: [{ kind: 'window', at: -0.6 }, { kind: 'window', at: 0.3 }, { kind: 'window', at: -0.2, sill: 0.64 }, { kind: 'window', at: 0.7, sill: 0.64 }],
    gableWindow: { front: true, back: true, w: 0.12, h: 0.14, y: 0.12 },
    chimney: { kind: 'stone', x: 0.35 },
    corners: 'boards', curtains: 'curtain',
  }, (c: FurnishCtx) => {
    const { I, L, left, right, back, front, y0, parts } = c;
    const yU = y0 + up;
    // the upstairs floor (hidden in cutaway, like a loft)
    parts.partTop = yU - 0.03;   // ground-floor partitions stop under the slab
    // parlor (front): a sofa, a chair, a rug, a bookcase
    I({ x: -0.25, z: 0.55 }, a => Furniture.rug(a, 2.4, 1.8), false);
    I({ x: -0.25, z: 0.3 }, a => Furniture.sofa(a, 'quilt_red'));
    // the sickbay corner: an iron cot under the front window, head to the wall, a stand with the basin, the bottles and a roll of bandage
    I({ x: 0.53, z: 0.66, rot: -Math.PI / 2 }, a => { Furniture.single(a, 'linen'); sickSlot(a); });
    I({ x: 0.675, z: 0.53 }, a => Furniture.table(a, 0.5, 0.42));
    I({ x: 0.675, z: 0.53, y: c.y0 + 0.004 + 0.76 * M }, a => Clutter.sickTray(a), false);
    I({ x: left + 0.04, z: 0.75, rot: Math.PI / 2 }, a => Furniture.shelfUnit(a, 1.2, 1.9, 'books'));
    // kitchen (back): counter, range, table, the fridge if it's wired
    const o = c.parts.opts;
    I({ x: left + 0.05, z: -0.5, rot: Math.PI / 2 }, a => Furniture.counter(a, 3.0, 0.4, !!o.plumbed));
    I({ x: left + 0.06, z: -0.05, rot: Math.PI / 2 }, a => Furniture.cookstove(a));
    // two armchairs by the range for the evening (game/people/ritualGoals: the fireside seats)
    I({ x: left + 0.27, z: -0.11, rot: -Math.PI / 2 }, a => Furniture.armchair(a, 'quilt_red'));
    I({ x: left + 0.27, z: 0.03, rot: -Math.PI / 2 }, a => Furniture.armchair(a, 'quilt_blue'));
    if (o.wired) I({ x: left + 0.065, z: back + 0.12, rot: Math.PI / 2 }, a => Furniture.fridge(a));
    I({ x: 0.0, z: -0.55 }, a => Furniture.diningTable(a));
    dressEvenings(c, { x: 0.0, z: -0.55 });
    // the stair up along the right wall
    const nSt = parts.furniture.length;
    I({ x: right - 0.1, z: 0.05 }, a => Furniture.stairs(a, up / M, 3.6, 0.85));
    addSlab(parts, { x0: left, x1: right, z0: back, z1: front }, yU, 0.03, stairHole(parts.furniture[nSt]));
    // the bathroom, a 1950s addition off the kitchen (back right): a tub along the right wall, a toilet and a washstand
    c.partition(0.46, back, 0.46, -0.5, [], 'whitewash');
    c.partition(0.46, -0.5, right, -0.5, [{ at: 0.0, w: 0.13, sill: 0, h: 0.36 }], 'whitewash');
    if (o.plumbed) I({ x: right - 0.07, z: back + 0.3, rot: Math.PI / 2 }, a => Furniture.tub(a));
    I({ x: 0.6, z: back + 0.04 }, a => (o.plumbed && o.septic ? Furniture.flushToilet(a) : Furniture.toilet(a)));
    I({ x: 0.5, z: -0.62, rot: Math.PI / 2 }, a => Furniture.washstand(a));
    // upstairs: two bedrooms
    L({ x: -0.35, z: back + 0.2, y: yU }, a => Furniture.bed(a, true, 'quilt_red'));
    L({ x: 0.25, z: back + 0.2, y: yU }, a => Furniture.bed(a, false, 'quilt_blue'));
    L({ x: -0.35, z: 0.45, y: yU }, a => Furniture.bunk(a, 'quilt_red', 'quilt_blue'));
    L({ x: left + 0.05, z: -0.2, y: yU, rot: Math.PI / 2 }, a => Furniture.dresser(a, 1.2));
    // lived in: boots, a calendar, an old dog bed, the porch swing seat
    c.C({ x: 0.12, z: front - 0.06, rot: 0.3 }, a => Clutter.boots(a), 0.9);
    c.C({ x: 0.5, z: c.hd + 0.22, y: y0, rot: 0.2 }, a => Clutter.rocker(a), 0.9);
    c.C({ x: -0.45, z: 0.0 }, a => Clutter.dogBed(a, c.rnd() < 0.5), 0.6);
    c.C({ x: -c.hw - 0.12, z: -0.4, y: 0.004, rot: Math.PI / 2 }, a => Clutter.woodpile(a, 5.0, 1.3), 1);   // (turned along the wall: unturned it lay across the wall and into the kitchen)
    c.C({ x: c.hw + 0.12, z: -0.9, y: 0.004 }, a => Clutter.washtub(a), 0.6);
    // the pantry on the back wall (the shelves are drawn from what the family has stored), supper dishes, bread and a cutting board on the counter
    I({ x: 0.2, z: back + 0.035 }, a => Furniture.shelfUnit(a, 1.2, 1.9, 'food'));
    const counterY = y0 + 0.004 + 0.9 * M;
    c.C({ x: left + 0.05, z: -0.62, y: counterY - 0.006 }, a => Clutter.dishes(a), 0.9);
    c.C({ x: left + 0.05, z: -0.4, y: counterY, rot: Math.PI / 2 + 0.2 }, a => Clutter.cuttingBoard(a), 0.85);
    c.C({ x: left + 0.05, z: -0.3, y: counterY, rot: Math.PI / 2 }, a => Clutter.bread(a), 0.8);
    // upstairs: the beds slept in, slippers and the laundry basket
    c.C({ x: -0.35, z: back + 0.2, y: yU + 0.004 + 0.55 * M }, a => Clutter.rumple(a, 'quilt_red'), 0.7);
    c.C({ x: -0.15, z: 0.4, y: yU, rot: -0.4 }, a => Clutter.slippers(a), 0.7);
    c.C({ x: 0.45, z: 0.45, y: yU }, a => Clutter.laundryBasket(a), 0.8);
    dressCozy(c, {
      seats: [{ x: -0.25, z: 0.3, kind: 'sofa' }],
      hearth: { x: left + 0.06, z: -0.05, rot: Math.PI / 2, fwd: 0.1, w: 0.24, d: 0.3 },
      kettle: { x: left + 0.06, z: -0.05 - 0.07, rot: Math.PI / 2, topM: 0.87 },
      lamps: [{ x: 0.0, z: -0.55, r: 0.32 }],
      herbs: { x: left + 0.004, z: -0.28, rot: Math.PI / 2, yM: 1.9, lenM: 0.6 },
      rug2: { x: -0.25, z: 0.55, rot: 0.3, w: 1.5, d: 1.0 },
    });
  }, new Parts(seed, opts));
  return group;
}

/** A 1990s manufactured home on piers (≈ 6 × 18 m): vinyl siding, skirting, wooden steps to the side door. */
function trailer(def: KitPieceDef, seed = 1, opts: BuildOpts = {}): THREE.Group {
  const W = def.cellsX * CELL, D = def.cellsZ * CELL;
  const { group } = buildGabled({
    W, D, floor: 0.13, wallH: 0.4, wallT: 0.02, rise: 0.1, eave: 0.03, gableOver: 0.03, porch: 0,
    foundation: 'piers', noSteps: true, floorMat: 'deck', outer: 'vinyl', inner: 'pine_panel', roof: 'shingle', trim: 'trim',
    front: [{ kind: 'window', at: -0.2, w: 0.2, h: 0.18, sill: 0.15 }, { kind: 'window', at: 0.2, w: 0.2, h: 0.18, sill: 0.15 }],
    back: [{ kind: 'window', at: 0, w: 0.15, h: 0.15, sill: 0.17 }],
    right: [{ kind: 'door', at: 0.35 }, { kind: 'window', at: -0.2 }, { kind: 'window', at: -0.9 }, { kind: 'window', at: 0.9 }, { kind: 'window', at: -1.3 }, { kind: 'door', at: -0.6 }],
    left: [{ kind: 'window', at: -1.25 }, { kind: 'window', at: -0.4 }, { kind: 'window', at: 0.3 }, { kind: 'window', at: 1.0 }],
    corners: 'none', curtains: 'curtain_red',
  }, (c: FurnishCtx) => {
    const { I, left, right, back, front, y0 } = c;
    const o = c.parts.opts;
    I({ x: left + 0.05, z: 0.1, rot: Math.PI / 2 }, a => Furniture.counter(a, 3.4, 0.4, !!o.plumbed));
    if (o.wired) I({ x: left + 0.065, z: -0.25, rot: Math.PI / 2 }, a => Furniture.fridge(a));
    I({ x: 0.1, z: 0.45 }, a => Furniture.table(a, 1.1, 0.8));
    dressEvenings(c, { x: 0.1, z: 0.45 });
    I({ x: 0, z: front - 0.25, rot: Math.PI }, a => Furniture.sofa(a, 'quilt_blue'));
    I({ x: 0, z: back + 0.2 }, a => Furniture.bed(a, true, 'quilt_red'));
    I({ x: 0.15, z: -0.75 }, a => { Furniture.single(a, 'quilt_blue'); sickSlot(a); });
    c.partition(left, -0.5, right, -0.5, [{ at: 0.25, w: 0.14, sill: 0, h: 0.36 }], 'pine_panel');
    c.partition(left, -1.05, right, -1.05, [{ at: -0.25, w: 0.14, sill: 0, h: 0.36 }], 'pine_panel');
    // the bath: the left half of the middle room, a toilet and a washstand against the back wall, a shower by the front one
    c.partition(-0.1, -1.05, -0.1, -0.5, [{ at: 0.15, w: 0.14, sill: 0, h: 0.36 }], 'pine_panel');
    I({ x: -0.38, z: -1.03 }, a => (o.plumbed && o.septic ? Furniture.flushToilet(a) : Furniture.toilet(a)));
    I({ x: -0.22, z: -1.03 }, a => Furniture.washstand(a));
    if (o.plumbed) I({ x: -0.4, z: -0.58, rot: Math.PI }, a => Furniture.shower(a));
    c.C({ x: right + 0.18, z: -1.0, y: 0.004 }, a => Clutter.bike(a), 0.5);
    c.C({ x: left - 0.15, z: 0.6, y: 0.004 }, a => Clutter.choppingBlock(a), 0.5);
    void y0;
  }, new Parts(seed, opts), p => {
    // vinyl skirting around the piers, and wooden steps up to each side door
    p.layer = 'foundation';
    const hw = W / 2, hd = D / 2;
    for (const sx of [-1, 1]) p.add('vinyl', box(0.008, 0.12, D, sx * (hw - 0.01), -0.01, 0));
    for (const sz of [-1, 1]) p.add('vinyl', box(W, 0.12, 0.008, 0, -0.01, sz * (hd - 0.01)));
    p.layer = 'deck';
    for (const z of [0.35, -0.6]) {
      // solid blocks (they were thin planks hanging in the air one above the other)
      p.add('deck', box(0.22, 0.122, 0.3, hw + 0.11, 0, z));
      p.add('deck', box(0.1, 0.062, 0.3, hw + 0.27, 0, z));
      p.add('wood_dark', box(0.012, 0.2, 0.012, hw + 0.21, 0.122, z + 0.15));
    }
  });
  return group;
}

/**
 * The barn's big doors at both ends: a track rail over the bay and one Z-braced board leaf rolled open across the wall beside it
 * (the bay itself stays open, so the stalls and the alley can be seen through). Trim-only, on Medium and High.
 */
function barnDoors(parts: Parts, hd: number, y0: number): void {
  if (!detailGeometryOn()) return;
  const bayW = 0.62, bayH = 0.58, leafW = 0.34, t = 0.014;
  parts.layer = 'openings';
  for (const [sz, flip] of [[1, 1], [-1, -1]] as const) {
    const z = sz * (hd + 0.012 + t / 2), zt = sz * (hd + 0.012 + t + 0.004), side = flip;   // front leaf slides to +x, the back one to -x (as seen from outside)
    const x0 = side * (bayW / 2 + 0.03 + leafW / 2);   // rolled fully clear of the opening (the geometry audit casts rays through it)
    parts.add('board_batten', new THREE.BoxGeometry(leafW, bayH + 0.012, t).translate(x0, y0 + (bayH + 0.012) / 2, z), 'walls');
    const bar = (len: number, rot: number, dx: number, dy: number) => parts.add('trim', new THREE.BoxGeometry(len, 0.016, 0.006).rotateZ(rot).translate(x0 + dx, y0 + bayH / 2 + dy, zt));
    bar(leafW, 0, 0, bayH / 2 - 0.012); bar(leafW, 0, 0, -bayH / 2 + 0.02); bar(leafW, 0, 0, 0);                                    // top, bottom and middle rails
    bar(Math.hypot(leafW, bayH - 0.05), Math.atan2(bayH - 0.05, leafW) * -side, 0, 0);                                                 // the diagonal brace
    for (const dx of [-leafW / 2 + 0.008, leafW / 2 - 0.008]) parts.add('trim', new THREE.BoxGeometry(0.016, bayH + 0.012, 0.006).translate(x0 + dx, y0 + (bayH + 0.012) / 2, zt));
    parts.add('iron', new THREE.BoxGeometry(bayW + 0.5, 0.014, 0.016).translate(side * 0.16, y0 + bayH + 0.034, sz * (hd + 0.03)));   // the track
    for (const dx of [-0.09, 0.09]) parts.add('iron', new THREE.BoxGeometry(0.014, 0.034, 0.012).translate(x0 + dx, y0 + bayH + 0.012, sz * (hd + 0.028)));   // two hangers
  }
}

/** 12 × 18 m board-and-batten barn: a steep roof over the hay loft, big doors at both ends, stalls and hay. */
function barn(def: KitPieceDef, seed = 1, opts: BuildOpts = {}): THREE.Group {
  const W = def.cellsX * CELL, D = def.cellsZ * CELL;
  const loftY = 0.45;
  const { group } = buildGabled({
    W, D, floor: 0.03, wallH: 0.75, wallT: 0.025, rise: 0.75, eave: 0.08, gableOver: 0.08, porch: 0,
    foundation: 'fieldstone', floorMat: 'packed_earth', outer: 'board_batten', inner: null, roof: 'metal_roof', trim: 'trim',
    front: [{ kind: 'bay', at: 0, w: 0.62, h: 0.58 }],
    back: [{ kind: 'bay', at: 0, w: 0.62, h: 0.58 }],
    left: [{ kind: 'window', at: -1.0, w: 0.12, h: 0.12, sill: 0.25 }, { kind: 'window', at: 0, w: 0.12, h: 0.12, sill: 0.25 }, { kind: 'window', at: 1.0, w: 0.12, h: 0.12, sill: 0.25 }, { kind: 'arch', at: 0.5, w: 0.18 }],
    right: [{ kind: 'window', at: -1.0, w: 0.12, h: 0.12, sill: 0.25 }, { kind: 'window', at: 0, w: 0.12, h: 0.12, sill: 0.25 }, { kind: 'window', at: 1.0, w: 0.12, h: 0.12, sill: 0.25 }],
    gableWindow: { front: true, back: true, w: 0.3, h: 0.26, y: 0.08 },
    tieBeams: [-1.2, -0.4, 0.4, 1.2], corners: 'boards',
  }, (c: FurnishCtx) => {
    const { I, L, left, right, y0, parts, hd } = c;
    const FW = right - left;
    barnDoors(parts, hd, y0);
    // the hay loft over the back half
    parts.add('deck', box(FW, 0.025, 1.2, 0, y0 + loftY, -0.85), 'loft');
    // stalls down each side of the alley, a feed bunk, hay below and stacked in the loft
    for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) {
      const z = 0.75 - k * 0.55;
      parts.add('wood_mid', box(0.38, 0.22, 0.02, sx * (FW / 2 - 0.19), y0, z - 0.27), 'interior');
      parts.add('wood_mid', box(0.02, 0.22, 0.52, sx * (FW / 2 - 0.38), y0, z), 'interior');
      parts.add('straw', box(0.3, 0.012, 0.45, sx * (FW / 2 - 0.2), y0, z), 'interior');
    }
    for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) L({ x: -0.5 + i * 0.2, z: -1.2 + j * 0.25, y: y0 + loftY + 0.025 }, a => a('straw', new THREE.BoxGeometry(1.0 * M, 0.45 * M, 0.5 * M).translate(0, 0.225 * M, 0)));
    I({ x: 0.0, z: -1.3 }, a => Furniture.ladder(a, loftY / M));
    I({ x: -0.25, z: 0.2 }, a => Furniture.barrel(a));
    c.C({ x: 0.2, z: 0.9 }, a => Clutter.bucket(a), 0.8);
    c.C({ x: 0.3, z: 0.5, rot: 1 }, a => Clutter.broom(a), 0.6);
  }, new Parts(seed, opts));
  return group;
}

export const OLD_BUILDERS: Record<string, (def: KitPieceDef, seed?: number, opts?: BuildOpts) => THREE.Group> = { farmhouse, trailer, barn };
