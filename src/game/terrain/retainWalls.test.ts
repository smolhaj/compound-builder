import { LONG_TEST_MS } from '../../testTime';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { RW, planPad, wallAt, type Rect } from '../../sim/retainPlan';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RetainWallLayer, wallGeometry, drawnStair, hillTop } from './RetainWalls';
import { crossesHard, walkRoute } from '../paths/walkRoute';
import { inStair } from '../../sim/retainPlan';

const fp: Rect = { x0: -0.75, z0: -0.75, x1: 0.75, z1: 0.75 };
const natural = (_x: number, z: number) => 10 - 0.25 * z;
const plan = planPad(fp, natural);
/** The terrain as the world draws it: the pad flat inside its rect, the natural ground beyond the short skirt. */
const ground = (x: number, z: number): number => {
  const d = Math.max(plan.rect.x0 - x, x - plan.rect.x1, plan.rect.z0 - z, z - plan.rect.z1, 0);
  if (d >= plan.skirt) return natural(x, z);
  const t = d / plan.skirt, k = 1 - t * t * (3 - 2 * t);
  return natural(x, z) + (plan.y - natural(x, z)) * k;
};
const tris = (g: THREE.BufferGeometry) => (g.index?.count ?? g.attributes.position.count) / 3;

describe('retaining wall geometry', () => {
  it('has nothing before the foundation work starts, and grows with it', () => {
    expect(wallGeometry(plan, 0, ground, 1, 'near')).toBeNull();
    const half = wallGeometry(plan, 0.5, ground, 1, 'near')!, full = wallGeometry(plan, 1, ground, 1, 'near')!;
    half.computeBoundingBox(); full.computeBoundingBox();
    expect(half.boundingBox!.max.y).toBeLessThan(full.boundingBox!.max.y);
    expect(tris(full)).toBeGreaterThan(tris(half));
  });

  it('stands as high as the plan says: the cut wall tops out at the ground above the pad, the fill wall is footed at the ground below it', () => {
    const g = wallGeometry(plan, 1, ground, 1, 'near')!;
    g.computeBoundingBox();
    const top = g.boundingBox!.max.y, bot = g.boundingBox!.min.y;
    expect(top).toBeGreaterThan(plan.y + plan.maxH * 0.9);
    expect(top).toBeLessThan(plan.y + plan.maxH + 0.06);       // the coping is a hand above the ground
    expect(bot).toBeLessThan(plan.y - plan.maxH * 0.9);
    expect(bot).toBeGreaterThan(plan.y - plan.maxH - 0.14);    // footed a little below the ground, never hanging in the air
  });

  it('has colours and normals, no uvs, and a sane size; the far version is a good deal lighter and keeps the stairs', () => {
    const near = wallGeometry(plan, 1, ground, 1, 'near')!, far = wallGeometry(plan, 1, ground, 1, 'far')!;
    expect(near.getAttribute('color')).toBeTruthy();
    expect(near.getAttribute('normal')).toBeTruthy();
    expect(near.getAttribute('uv')).toBeUndefined();
    expect(tris(near)).toBeGreaterThan(500);
    expect(tris(near)).toBeLessThan(40000);
    expect(tris(far)).toBeLessThan(tris(near) / 2);
    expect(plan.stairs.length).toBeGreaterThan(0);
    // a stair stands only once the wall is whole
    const unfinished = wallGeometry(plan, 0.875, ground, 1, 'far')!;
    expect(tris(far)).toBeGreaterThan(tris(unfinished) - 1);
  });

  it('is the same wall for the same seed and a different heap for another', () => {
    const a = wallGeometry(plan, 1, ground, 5, 'near')!, b = wallGeometry(plan, 1, ground, 5, 'near')!, c = wallGeometry(plan, 1, ground, 6, 'near')!;
    expect(Array.from(a.attributes.position.array.slice(0, 60))).toEqual(Array.from(b.attributes.position.array.slice(0, 60)));
    expect(Array.from(a.attributes.position.array.slice(0, 60))).not.toEqual(Array.from(c.attributes.position.array.slice(0, 60)));
  });
});

/** An instanced near wall as one plain geometry (what the GPU draws). */
function bake(m: THREE.InstancedMesh): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [], mx = new THREE.Matrix4();
  for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, mx); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(Float32Array.from(m.geometry.getAttribute('position').array), 3)); g.setIndex(m.geometry.index); parts.push(g.applyMatrix4(mx).toNonIndexed()); }
  return mergeGeometries(parts, false);
}

describe('the near wall is drawn as instances of one box', () => {
  it('the same boxes in the same colors as the merged mesh, in a tenth of the bytes', () => {
    const layer = new RetainWallLayer();
    layer.set('a', plan, 1, 5);
    layer.update(new THREE.Vector3(0, 5, 0), 'high', ground, 0.5);
    const near = layer.group.children.filter(c => c.name.endsWith('_near')) as THREE.InstancedMesh[], merged = wallGeometry(plan, 1, ground, 5, 'near')!;
    expect(near.length).toBe(1);
    const box = (p: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => new THREE.Box3().setFromBufferAttribute(p as THREE.BufferAttribute);
    const a = bake(near[0]).getAttribute('position'), b = merged.getAttribute('position');
    expect(a.count).toBe(b.count);
    expect(box(a).min.distanceTo(box(b).min)).toBeLessThan(1e-4); expect(box(a).max.distanceTo(box(b).max)).toBeLessThan(1e-4);
    // stone by stone (36 corners each, laid in the same order): the same center, the same 8-bit color
    const col = merged.getAttribute('color'), c = near[0].instanceColor!.array;
    let worst = 0, off = 0;
    for (let s = 0; s < near[0].count; s++) {
      for (const get of ['getX', 'getY', 'getZ'] as const) { let u = 0, v = 0; for (let k = 0; k < 36; k++) { u += a[get](s * 36 + k); v += b[get](s * 36 + k); } worst = Math.max(worst, Math.abs(u - v) / 36); }
      if ([col.getX(s * 36), col.getY(s * 36), col.getZ(s * 36)].some((v, i) => Math.round(Math.min(1, v) * 255) !== c[s * 3 + i])) off++;
    }
    expect(worst).toBeLessThan(1e-4); expect(off).toBe(0);
    expect(near[0].instanceMatrix.array.byteLength + near[0].instanceColor!.array.byteLength).toBeLessThan((b.count * 18) / 9);
    layer.dispose();
  });
});

describe('the far wall leaves out only faces nobody sees', () => {
  // looking at the wall from the open side and along it, up high and at eye level: the first thing a ray meets is where it was with every face drawn
  const rows = (cutSide: boolean): number => {
    const far = wallGeometry(plan, 1, ground, 1, 'far')!, mesh = new THREE.Mesh(far, new THREE.MeshBasicMaterial({ side: THREE.FrontSide })), both = new THREE.Mesh(far, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    const ray = new THREE.Raycaster(), z = cutSide ? plan.rect.z0 : plan.rect.z1, from = cutSide ? 20 : z + 20;
    let through = 0, n = 0;
    for (const [ex, ey] of [[0, 1], [0, 12], [14, 2], [-14, 6]]) for (let i = 0; i <= 60; i++) for (let j = 0; j <= 12; j++) {
      const x = plan.rect.x0 + (plan.rect.x1 - plan.rect.x0) * (0.03 + 0.94 * i / 60), y = Math.max(plan.y, ground(x, z)) - 0.02 - 0.012 * j, o = new THREE.Vector3(ex, plan.y + ey, from), d = new THREE.Vector3(x, y, z).sub(o).normalize();
      ray.set(o, d);
      const front = ray.intersectObject(mesh)[0], any = ray.intersectObject(both)[0];
      if (!any) continue;
      n++; if (!front || front.distance - any.distance > 0.02) through++;   // (a ray that enters by a missing face meets the inside of another one first)
    }
    expect(n).toBeGreaterThan(500);
    return through / n;
  };
  it('a ray from the open side never enters a slab through a hole', () => { expect(rows(true)).toBeLessThan(0.004); expect(rows(false)).toBeLessThan(0.004); });
  it('and a level fill wall draws a third of the triangles it did', () => {
    const steep = (_x: number, z: number) => 10 - 0.35 * z, big = planPad({ x0: -14, z0: -14, x1: 14, z1: 14 }, steep), g = wallGeometry(big, 1, steep, 1, 'far')!, fill = big.runs[2], slabs = fill.pts.length - 1;
    const pos = g.getAttribute('position'); let n = 0;
    for (let i = 0; i < pos.count; i += 3) if (pos.getZ(i) > big.rect.z1 - 1 && Math.abs(pos.getX(i)) < 13) n++;
    expect(n / (slabs * 26 / 28)).toBeLessThan(9);   // (24 with every face)
  });
});

describe('the wall layer', () => {
  it('draws one mesh per wall and level of detail, swaps them with the camera, and builds a couple a frame', () => {
    const layer = new RetainWallLayer();
    layer.set('a', plan, 1, 1);
    layer.set('b', planPad({ x0: 4, z0: 4, x1: 5.5, z1: 5.5 }, natural), 1, 2);
    expect(layer.count).toBe(2);
    layer.update(new THREE.Vector3(0, 5, 0), 'high', ground, 0.5);
    const meshes = layer.group.children as THREE.Mesh[];
    expect(meshes.length).toBe(4);
    const vis = (n: string) => meshes.filter(m => m.name.endsWith(n) && m.visible).length;
    expect(vis('_near')).toBeGreaterThan(0);
    layer.update(new THREE.Vector3(200, 5, 200), 'high', ground, 0.5);
    expect(vis('_near')).toBe(0);
    expect(vis('_far')).toBe(2);
    layer.dispose();
  });

  it('merges the visible walls of a cell into one draw each for the near and the far ones (more than eight of them), gives the sources back when one goes, and frees what it merged', () => {
    const layer = new RetainWallLayer();
    for (let i = 0; i < 10; i++) layer.set('w' + i, planPad({ x0: 4 * i, z0: 4, x1: 4 * i + 1.5, z1: 5.5 }, natural), 1, i + 1);
    layer.update(new THREE.Vector3(0, 5, 0), 'high', ground, 0.5, 99);
    const meshes = () => layer.group.children as THREE.Mesh[];
    const drawn = () => meshes().filter(m => m.visible && m.layers.isEnabled(0));
    const merged = () => meshes().filter(m => m.name === 'retaining_merged');
    expect(merged().map(m => m instanceof THREE.InstancedMesh).sort()).toEqual([false, true]);
    expect(drawn().length).toBe(2);
    const all = (l: THREE.Mesh[]) => l.reduce((n, m) => n + tris(m.geometry) * (m instanceof THREE.InstancedMesh ? m.count : 1), 0);
    expect(all(merged())).toBe(all(meshes().filter(m => m.name !== 'retaining_merged' && m.visible)));
    let disposed = 0; for (const m of merged()) (m instanceof THREE.InstancedMesh ? m : m.geometry as unknown as THREE.InstancedMesh).addEventListener('dispose', () => { disposed++; });
    for (let i = 0; i < 3; i++) layer.remove('w' + i);
    layer.update(new THREE.Vector3(0, 5, 0), 'high', ground, 0.5, 99);   // seven left: back to one mesh each
    expect(merged().length).toBe(0); expect(disposed).toBe(2);
    expect(drawn().length).toBe(7);
    layer.dispose();
  });

  it('stops a walk at a finished wall but not at a stair, and not while the wall is only begun', () => {
    const layer = new RetainWallLayer();
    layer.set('a', plan, 0.25);
    const north = plan.runs[0];
    const [px, pz] = north.pts[Math.floor(north.pts.length / 4)];
    const onWall = (x: number, z: number) => layer.blocks(x, z - RW.SKIRT / 2);
    expect(onWall(px, pz)).toBe(false);
    const v0 = layer.version;
    layer.set('a', plan, 1);
    expect(layer.version).toBe(v0 + 1);
    // somewhere along the cut wall that is not at the stair
    let hit = 0;
    for (const [x, z] of north.pts) if (wallAt(plan, x, z - RW.SKIRT / 2) >= RW.BARRIER_H && onWall(x, z)) hit++;
    expect(hit).toBeGreaterThan(north.pts.length / 2);
    const s = plan.stairs[0];
    expect(layer.atStair(s.x + s.dx * 0.05, s.z + s.dz * 0.05)).toBe(true);
    expect(layer.blocks(s.x + s.dx * 0.05, s.z + s.dz * 0.05)).toBe(false);
    expect(layer.stairs().length).toBe(plan.stairs.length);
    layer.remove('a');
    expect(layer.count).toBe(0);
    expect(layer.blocks(px, pz)).toBe(false);
  });
});

describe('people and the wall', () => {
  it('a walk that would cross a finished wall goes round to its stair and never through the wall', () => {
    const layer = new RetainWallLayer();
    layer.set('a', plan, 1);
    const hard = (x: number, z: number) => layer.blocks(x, z);
    const s = plan.stairs[0], px = -s.dz, pz = s.dx;
    // from beside the stair's top on the high side to beside its foot on the low side: the straight line crosses the wall away from the stair
    const from: [number, number] = [s.x - s.dx * 0.8 + px * 1.3, s.z - s.dz * 0.8 + pz * 1.3], to: [number, number] = [s.x + s.dx * (s.len + 0.8) - px * 1.3, s.z + s.dz * (s.len + 0.8) - pz * 1.3];
    expect(crossesHard(hard, from, to)).toBe(true);
    const route = walkRoute(from, to, { blocked: hard, hard }, () => []);
    expect(route.length).toBeGreaterThan(1);
    const full = [from, ...route];
    expect(crossesHard(hard, full[0], full[full.length - 1], 0)).toBe(true);
    // no leg of the way crosses the wall, and it uses the stair
    for (let i = 1; i < full.length; i++) expect(crossesHard(hard, full[i - 1], full[i], 0.01, 0.125)).toBe(false);   // (the router's own sampling)
    let through = false;
    for (let i = 1; i < full.length; i++) for (let k = 0; k <= 20; k++) { const t = k / 20; if (inStair(plan.stairs, full[i - 1][0] + (full[i][0] - full[i - 1][0]) * t, full[i - 1][1] + (full[i][1] - full[i - 1][1]) * t, 0.01)) through = true; }
    expect(through).toBe(true);
  });

  it('a wall with no way over leaves everything open: nobody is walled into a pad', () => {
    const bowl = (x: number, z: number) => 10 + 0.6 * Math.hypot(x, z);
    const p = planPad({ x0: -0.3, z0: -0.3, x1: 0.3, z1: 0.3 }, bowl);
    const layer = new RetainWallLayer();
    layer.set('b', p, 1);
    if (!p.barrier) for (const run of p.runs) for (const [x, z] of run.pts) expect(layer.blocks(x, z)).toBe(false);
  });
});

describe('a fill wall is footed in the ground that falls away outside it', () => {
  // the same pad on a hill that drops steeply just past the wall (the lot's own relief: a 3 : 1 fall under a graded pad)
  const drop = (x: number, z: number): number => {
    const d = Math.max(plan.rect.x0 - x, x - plan.rect.x1, plan.rect.z0 - z, z - plan.rect.z1, 0);
    return ground(x, z) - 3.0 * Math.max(0, d - plan.skirt);
  };
  it('the plan-footed wall would hang over the drop; the drawn wall reaches the ground a stride out from its face', () => {
    const lowOf = (gr: (x: number, z: number) => number) => { const g = wallGeometry(plan, 1, gr, 1, 'near')!; g.computeBoundingBox(); return g.boundingBox!.min.y; };
    const flat = lowOf(ground), steep = lowOf(drop);
    expect(steep).toBeLessThan(flat - 0.02);
    // every footing on the fill side: the lowest point of the wall in a 0.1 u cell is at or under the ground a stride past its face
    const g = wallGeometry(plan, 1, drop, 1, 'near')!, pos = g.getAttribute('position');
    const cols = new Map<number, number>();
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i), x = pos.getX(i);
      if (z < plan.rect.z1 + 0.03 || z > plan.rect.z1 + RW.SKIRT + 0.01 || Math.abs(x) > 0.9) continue;   // (the middle of the south side, clear of the corners)
      const k = Math.round(x / 0.3);
      cols.set(k, Math.min(cols.get(k) ?? Infinity, pos.getY(i)));
    }
    let checked = 0;
    for (const [k, y] of cols) {
      const cx = k * 0.3;
      checked++;
      expect(y, `footing at x ${cx.toFixed(1)} floats`).toBeLessThanOrEqual(drop(cx, plan.rect.z1 + RW.SKIRT + 0.08) + 0.04);
    }
    expect(checked).toBeGreaterThan(4);
  });
  it('the top of the wall stays at the pad level however far the footing goes down', () => {
    const g = wallGeometry(plan, 1, drop, 1, 'near')!;
    g.computeBoundingBox();
    expect(g.boundingBox!.max.y).toBeLessThan(plan.y + plan.maxH + 0.06);
  });
});

describe('a stretch that turns from cut to fill takes each stone by its own sign', () => {
  // the south side's ground is above the pad on the west half and below it on the east, the change quick enough that no sample falls between
  const nat = (x: number, z: number) => 10 - 0.4 * (z - 0.5) * Math.tanh(x * 12);
  const p2 = planPad(fp, nat);
  const gr = (x: number, z: number): number => {
    const d = Math.max(p2.rect.x0 - x, x - p2.rect.x1, p2.rect.z0 - z, z - p2.rect.z1, 0);
    if (d >= p2.skirt) return nat(x, z);
    const t = d / p2.skirt, k = 1 - t * t * (3 - 2 * t);
    return nat(x, z) + (p2.y - nat(x, z)) * k;
  };
  it('no stone of the fill half hangs over the ground below it', () => {
    const run = p2.runs.find(r => r.side === 2)!;
    expect(run.h.some(v => v > RW.MIN_H) && run.h.some(v => v < -RW.MIN_H)).toBe(true);
    const g = wallGeometry(p2, 1, gr, 1, 'near')!, pos = g.getAttribute('position');
    const cols = new Map<number, number>();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      if (x < 0.3 || x > p2.rect.x1 - 0.2 || z < p2.rect.z1 + 0.03 || z > p2.rect.z1 + RW.SKIRT + 0.01) continue;   // (the fill half of the south side, clear of the turn and the corner)
      const k = Math.round(x / 0.3);
      cols.set(k, Math.min(cols.get(k) ?? Infinity, pos.getY(i)));
    }
    expect(cols.size).toBeGreaterThan(1);
    for (const [k, y] of cols) expect(y, `footing at x ${(k * 0.3).toFixed(1)} floats`).toBeLessThanOrEqual(gr(k * 0.3, p2.rect.z1 + RW.SKIRT + 0.04) + 0.04);
  });
});

describe('a wall follows ground that was graded away after it was planned', () => {
  it('a cut wall whose slope was dug out by a later pad reaches the new ground; the top stays put', () => {
    // the north side is a cut wall (ground above the pad); a neighbour's pad then takes 0.35 u off the slope in front of it
    const dug = (x: number, z: number): number => ground(x, z) - (z < plan.rect.z0 + 0.2 ? 0.35 : 0);
    const north = (gr: (x: number, z: number) => number) => {
      const g = wallGeometry(plan, 1, gr, 1, 'near')!, pos = g.getAttribute('position');
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getX(i)) < 0.6 && pos.getZ(i) < plan.rect.z0 + 0.01 && pos.getZ(i) > plan.rect.z0 - 0.2) { lo = Math.min(lo, pos.getY(i)); hi = Math.max(hi, pos.getY(i)); }
      return { lo, hi };
    };
    const was = north(ground), now = north(dug);
    expect(now.lo).toBeLessThan(was.lo - 0.25);
    expect(now.lo).toBeLessThanOrEqual(dug(0, plan.rect.z0 - 0.05) - 0.01);
    expect(now.hi).toBeCloseTo(was.hi, 2);
  });
});

describe('the wall layer foots a standing wall again when its ground is regraded', () => {
  // a wall is built; later a neighbour's pad takes 0.35 u off the slope in front of the north (cut) side and drops the ground past the south (fill) side
  let lowered = false;
  const g2 = (x: number, z: number): number => ground(x, z) - (lowered ? 0.6 * Math.max(0, Math.min(1, (plan.rect.z0 - z) / 0.3)) + 0.6 * Math.max(0, Math.min(1, (z - plan.rect.z1) / 0.3)) : 0);
  const gaps = (layer: RetainWallLayer): number => {
    const m = layer.group.children.find(c => c.name.endsWith('_near')) as THREE.InstancedMesh, pos = bake(m).getAttribute('position');
    const cells = new Map<string, number>();
    for (let i = 0; i < pos.count; i++) { const k = `${Math.round(pos.getX(i) / 0.1)},${Math.round(pos.getZ(i) / 0.1)}`; cells.set(k, Math.min(cells.get(k) ?? Infinity, pos.getY(i))); }
    let worst = -Infinity;
    for (const [k, y] of cells) { const [cx, cz] = k.split(',').map(Number); if (Math.abs(cx * 0.1) > 0.6 || cz * 0.1 < plan.rect.z0 - 0.07 || cz * 0.1 > plan.rect.z1 + RW.SKIRT) continue;   /* the face and foot of the north and south walls, not the coping's lip past a cut wall's back */ worst = Math.max(worst, y - g2(cx * 0.1, cz * 0.1)); }
    return worst;
  };
  it('no stone hangs in the air after the ground under it moved, and the unchanged ground is left alone', () => {
    const layer = new RetainWallLayer(), cam = new THREE.Vector3(0, 5, 0);
    layer.set('a', plan, 1, 1);
    layer.update(cam, 'high', g2, 0.1);
    const before = (layer.group.children.find(c => c.name.endsWith('_near')) as THREE.Mesh).geometry;
    layer.update(cam, 'high', g2, 1);
    expect((layer.group.children.find(c => c.name.endsWith('_near')) as THREE.Mesh).geometry).toBe(before);   // (nothing moved: not rebuilt)
    lowered = true;
    expect(gaps(layer)).toBeGreaterThan(0.1);                        // the wall as built now hangs over the dug slope
    layer.update(cam, 'high', g2, 1);
    layer.update(cam, 'high', g2, 1);
    expect(gaps(layer)).toBeLessThanOrEqual(0.07);
    lowered = false;
    layer.dispose();
  });
});

describe('no stone, coping slab or tread of a wall hangs over the ground it stands on', () => {
  /** Every downward-facing face of every box (weep-hole squares aside): a point of it 6 cm in from the edge must have the ground within 3 cm, or another box of the wall right below it. Returns the worst gap in the air (u). */
  const worstHover = (plan: ReturnType<typeof planPad>, gr: (x: number, z: number) => number, seed: number): number => {
    const g = wallGeometry(plan, 1, gr, seed, 'near')!, pos = g.getAttribute('position'), nor = g.getAttribute('normal');
    const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    mesh.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(), dn = new THREE.Vector3(0, -1, 0);
    let worst = 0;
    for (let b = 0; b < pos.count / 36; b++) {
      const box = new THREE.Box3();
      for (let v = b * 36; v < b * 36 + 36; v++) box.expandByPoint(new THREE.Vector3(pos.getX(v), pos.getY(v), pos.getZ(v)));
      if (box.max.x - box.min.x < 0.045 && box.max.z - box.min.z < 0.045) continue;   // (a weep hole is a dark square set in the face, not a stone)
      for (let t = b * 36; t < b * 36 + 36; t += 3) {
        if (nor.getY(t) > -0.9) continue;
        const cx = (pos.getX(t) + pos.getX(t + 1) + pos.getX(t + 2)) / 3, cz = (pos.getZ(t) + pos.getZ(t + 1) + pos.getZ(t + 2)) / 3, y = pos.getY(t);
        const tri = [0, 1, 2].map(i => [pos.getX(t + i), pos.getZ(t + i)]);
        for (const [x, z] of [[cx, cz], ...tri.map(([px, pz]) => { const d = Math.hypot(cx - px, cz - pz) || 1, k = Math.min(0.06, 0.9 * d) / d; return [px + (cx - px) * k, pz + (cz - pz) * k]; })]) {
          const gap = y - gr(x, z);
          if (gap <= 0.03) continue;
          ray.set(new THREE.Vector3(x, y - 0.004, z), dn); ray.far = 3;
          if (ray.intersectObject(mesh).length) continue;
          worst = Math.max(worst, gap);
        }
      }
    }
    g.dispose();
    return worst;
  };
  it('on eight different hillsides, drawn on the ground mesh as it is (cells 0.35 u on High, 0.8 u on Low, which round off the pad\'s edge)', { timeout: LONG_TEST_MS }, () => {
    for (const cell of [0.35, 0.8]) for (let seed = 1; seed <= 8; seed++) {
      const a = 0.1 + (seed % 7) * 0.08, b = ((seed * 13) % 11 - 5) * 0.08, c = (seed % 5) * 0.02;
      const nat = (x: number, z: number) => 10 + a * z + b * x + c * Math.sin(x * 7 + seed) * Math.cos(z * 5);
      const p = planPad({ x0: -0.55, z0: -0.9, x1: 0.55, z1: 0.9 }, nat);
      const exact = (x: number, z: number): number => {
        const d = Math.max(p.rect.x0 - x, x - p.rect.x1, p.rect.z0 - z, z - p.rect.z1, 0);
        if (d >= p.skirt) return nat(x, z);
        const t = d / p.skirt, k = 1 - t * t * (3 - 2 * t);
        return nat(x, z) + (p.y - nat(x, z)) * k;
      };
      // the terrain mesh: the exact ground at the grid's corners, two triangles per cell between them
      const ph = ((seed * 0.37) % 1) * cell;
      const mesh = (x: number, z: number): number => {
        const fx = (x - ph) / cell, fz = (z - ph) / cell, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
        const g = (ii: number, jj: number): number => exact(ii * cell + ph, jj * cell + ph);
        return u + v < 1 ? g(i, j) + u * (g(i + 1, j) - g(i, j)) + v * (g(i, j + 1) - g(i, j)) : g(i + 1, j + 1) + (1 - u) * (g(i, j + 1) - g(i + 1, j + 1)) + (1 - v) * (g(i + 1, j) - g(i + 1, j + 1));
      };
      expect(worstHover(p, mesh, seed), `hillside ${seed} on ${cell} u cells has a stone in the air`).toBeLessThanOrEqual(0.03);
    }
  });
});

describe('the far wall is a battered slab like the near wall', () => {
  const steep = (_x: number, z: number) => 10 - 0.5 * z;
  const p = planPad({ x0: -0.75, z0: -0.75, x1: 0.75, z1: 0.75 }, steep);
  const g = (x: number, z: number): number => {
    const d = Math.max(p.rect.x0 - x, x - p.rect.x1, p.rect.z0 - z, z - p.rect.z1, 0);
    if (d >= p.skirt) return steep(x, z);
    const t = d / p.skirt, k = 1 - t * t * (3 - 2 * t);
    return steep(x, z) + (p.y - steep(x, z)) * k;
  };
  /** The vertices of a mesh as [x, y, z]. */
  const verts = (geo: THREE.BufferGeometry): number[][] => { const pos = geo.getAttribute('position'); return Array.from({ length: pos.count }, (_, i) => [pos.getX(i), pos.getY(i), pos.getZ(i)]); };
  it('the far slab is battered: its coping stands as far out as the near wall\'s, not proud of it', () => {
    // the south side (normal +z) is the fill side on this hill: the farthest-out point of whatever stands in the top 3 cm of the wall
    const topOut = (detail: 'near' | 'far'): number => {
      const v = verts(wallGeometry(p, 1, g, 1, detail)!).filter(q => Math.abs(q[0]) < 0.6 && q[2] > p.rect.z1), top = Math.max(...v.map(q => q[1])) - 0.03;
      expect(v.length).toBeGreaterThan(20);
      return Math.max(...v.filter(q => q[1] > top).map(q => q[2] - p.rect.z1));
    };
    const near = topOut('near'), far = topOut('far');
    expect(near).toBeLessThan(RW.SKIRT - 0.02);               // (the near wall does lean in at the top)
    expect(far).toBeLessThanOrEqual(near + 0.012);
    expect(far).toBeGreaterThanOrEqual(near - 0.02);
  });
  for (const detail of ['near', 'far'] as const) {
    it(`a finished ${detail} wall stands the same distance from the pad at its foot whichever level of detail is drawn`, () => {
      const v = verts(wallGeometry(p, 1, g, 1, detail)!).filter(q => Math.abs(q[0]) < 0.6 && q[2] > p.rect.z1), low = Math.min(...v.map(q => q[1])) + 0.04;
      expect(v.length).toBeGreaterThan(20);
      const out = Math.max(...v.filter(q => q[1] < low).map(q => q[2] - p.rect.z1));
      expect(out).toBeGreaterThan(RW.SKIRT - 0.03);
    });
  }
});

describe('the wall-foot bands (toe bands for the contact-shadow layer)', () => {
  it('a standing wall gives pieces along its foot on the open side, none before it stands, and a changed key when it grows', () => {
    const layer = new RetainWallLayer();
    layer.set('a', plan, 0.25, 1);
    expect(layer.toeBands()).toEqual([]);
    const k0 = layer.toeKey();
    layer.set('a', plan, 1, 1);
    expect(layer.toeKey()).not.toBe(k0);
    const bands = layer.toeBands();
    expect(bands.length).toBeGreaterThan(2);
    for (const b of bands) {
      expect(Math.hypot(b.ox, b.oz)).toBeCloseTo(1, 6);
      expect(Math.hypot(b.x1 - b.x0, b.z1 - b.z0)).toBeLessThanOrEqual(0.4);
      expect(b.h).toBeGreaterThan(0.02);
    }
    // the slope falls toward +z: the cut wall is on the -z side (its band lies on the pad, pointing +z), the fill wall on the +z side (its band lies out past the face, pointing +z too)
    const north = bands.filter(t => t.z0 < plan.rect.z0 + 0.01 && t.z1 < plan.rect.z0 + 0.01), south = bands.filter(t => t.z0 > plan.rect.z1 && t.z1 > plan.rect.z1);
    expect(north.length).toBeGreaterThan(0); expect(south.length).toBeGreaterThan(0);
    for (const t of [...north, ...south]) expect(t.oz).toBeCloseTo(1, 6);
    layer.dispose();
  });
});

describe('the landing of a cut stair', () => {
  it('reaches from the foot of the flight to the building edge when the stair lines up with it, and stops short of the footprint', () => {
    const cut = (_x: number, z: number): number => 10 + 0.3 * z;       // the hill rises toward +z: cut walls on that side
    const p = planPad(fp, cut);
    const s = p.stairs.find(q => q.cut);
    expect(s).toBeTruthy();
    expect(s!.walk ?? 0).toBeGreaterThan(0.05);
    // the flight lines up with the footprint: the foot plus the gap lands on its edge
    const edge = s!.z + s!.dz * (s!.len + s!.walk!);
    expect(edge).toBeCloseTo(fp.z1, 3);
    const g = wallGeometry(p, 1, (x, z) => (z > p.rect.z1 ? cut(x, z) : p.y), 1, 'near')!;
    g.computeBoundingBox();
    // no stone of the landing enters the footprint, and it lies on the pad (never hanging above it)
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i), x = pos.getX(i);
      if (Math.abs(x - s!.x) < 0.09 && z < fp.z1 + 1e-3 && z > fp.z1 - 0.2) expect(pos.getY(i)).toBeLessThan(p.y + 0.02);
    }
    // the first slab starts at the flight's foot: stone exists in the gap just in front of the footprint edge
    let any = false;
    for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getX(i) - s!.x) < 0.1 && pos.getZ(i) > fp.z1 + 0.003 && pos.getZ(i) < fp.z1 + 0.1) any = true;
    expect(any).toBe(true);
  });
});

describe('a cut wall holds the hill that is drawn behind it (scenery162)', () => {
  it('is topped to the drawn ground where the mesh climbs to the slope over a whole cell, and never stands over the plan', () => {
    // the drawn hill climbs from the pad to the natural slope over 0.5 u, not over the 14 cm of the plan
    const lag = (x: number, z: number): number => { const d = plan.rect.z0 - z; return d <= 0 || x < plan.rect.x0 || x > plan.rect.x1 ? ground(x, z) : plan.y + (ground(x, z) - plan.y) * Math.min(1, d / 0.5); };
    const run = plan.runs.find(r => r.side === 0)!, mid = Math.floor(run.h.length / 2), s = Math.abs(run.pts[mid][0] - run.pts[0][0]), top = plan.y + run.h[mid];
    expect(run.h[mid]).toBeGreaterThan(0.1);
    expect(hillTop(run, ground, s, top, plan.maxH)).toBeLessThanOrEqual(top);
    const t = hillTop(run, lag, s, top, plan.maxH);
    expect(t).toBeLessThan(top - 0.05);
    expect(t).toBeLessThan(lag(run.pts[mid][0], plan.rect.z0 - 0.3) + 0.03);
    for (const st of plan.stairs.filter(q => q.cut)) expect(drawnStair(st, lag).topY).toBeLessThanOrEqual(st.topY);
  });
});
