import { describe, expect, it } from 'vitest';
import { BED, curbSpan, interiorPlan, plantRoom, LANE_W, PATH_W, BENCH, type Obstacle } from './domeInteriorPlan';

const R = 6, angles = [0, 2.094, 4.189];
const clear = (o: readonly Obstacle[], pts: Array<{ x: number; z: number }>, pad: number): boolean => pts.every(p => !o.some(q => Math.abs(p.x - q.x) < q.hx + pad && Math.abs(p.z - q.z) < q.hz + pad));

describe('dome interior plan', () => {
  it('a glass dome gets paths from every airlock, benches, crates, signs, a plaza with planters and lamps', () => {
    const p = interiorPlan('glass', R, angles, []);
    expect(p.segs.length).toBeGreaterThan(15); expect(p.benches.length).toBeGreaterThan(3);
    expect(p.crates.length).toBe(3); expect(p.signs.length).toBe(3);
    expect(p.plaza).not.toBeNull(); expect(p.planters.length).toBeGreaterThan(0); expect(p.lamps.length).toBeGreaterThanOrEqual(3);
  });
  it('houses get a pool of light around them, and a ring path runs around the middle', () => {
    const p = interiorPlan('glass', R, angles, [{ x: 1, z: 1, hx: 0.5, hz: 0.4, home: true }, { x: -2, z: 1, hx: 0.5, hz: 0.4 }]);
    expect(p.glows.length).toBe(1);
    expect(p.segs.filter(s => Math.abs(Math.hypot(s.x, s.z) - R * 0.6) < 0.05).length).toBeGreaterThan(20);
  });
  it('a vehicle port gets a paved lane (wider than a footpath) and nothing is set in it', () => {
    const p = interiorPlan('glass', R, [0, 2.094], [], 1, [4.189]);
    const lane = p.segs.filter(s => (s.w ?? 0) >= LANE_W);
    expect(p.lamps.some(l => Math.abs(l.x * Math.cos(4.189) - l.z * Math.sin(4.189)) < LANE_W / 2 + 0.5 && l.x * Math.sin(4.189) + l.z * Math.cos(4.189) > R * 0.4)).toBe(true);
    expect(lane.length).toBeGreaterThan(3);   // (the lane starts at the inner gate, short of the chamber)
    const a = 4.189;
    for (const q of [...p.benches, ...p.crates, ...p.signs, ...p.lamps]) {
      const al = q.x * Math.sin(a) + q.z * Math.cos(a), ac = Math.abs(q.x * Math.cos(a) - q.z * Math.sin(a));
      if (al > R * 0.4) expect(ac).toBeGreaterThan(LANE_W / 2);
    }
  });
  it('an earthen dome has nothing', () => { const p = interiorPlan('earthen', 1, [0], []); expect(p.segs.length + p.benches.length).toBe(0); });
  it('nothing is put on a building, and everything stays under the shell', () => {
    const obs: Obstacle[] = [{ x: -0.8, z: 0.8, hx: 0.9, hz: 0.5 }, { x: 2, z: -1, hx: 1, hz: 1 }, { x: 0, z: 4.3, hx: 0.6, hz: 0.6 }];
    const p = interiorPlan('glass', R, angles, obs);
    const all = [...p.segs, ...p.benches, ...p.crates, ...p.signs, ...p.planters, ...p.lamps];
    expect(clear(obs, p.segs, PATH_W / 2)).toBe(true);
    expect(clear(obs, p.benches, BENCH.len / 2)).toBe(true);
    expect(clear(obs, [...p.crates, ...p.signs, ...p.planters, ...p.lamps], 0)).toBe(true);
    expect(all.every(q => Math.hypot(q.x, q.z) < R * 0.95)).toBe(true);
  });
  it('props stay out of the lane in front of each airlock door', () => {
    const p = interiorPlan('arcology', 15, angles, []);
    for (const a of angles) for (const q of [...p.benches, ...p.crates, ...p.signs]) {
      const along = q.x * Math.sin(a) + q.z * Math.cos(a), across = Math.abs(q.x * Math.cos(a) - q.z * Math.sin(a));
      if (along > 15 * 0.7) expect(across).toBeGreaterThan(PATH_W / 2 + BENCH.dep / 2);
    }
  });
  it('a bench is person scale (seat under a person, back under a doorway)', () => { expect(BENCH.seat).toBeLessThan(0.28 / 2); expect(BENCH.back).toBeLessThan(0.28); });
});

describe('where plants may grow (dome159)', () => {
  const cases = [['geodesic', 3], ['glass', 6], ['arcology', 9.35], ['arcology', 15]] as const;
  for (const [tier, r] of cases) it(`${tier} at ${r}: no plant on a path, the plaza, a prop, an airlock floor or the grow hall, and the borders run beside the paths`, () => {
    const p = interiorPlan(tier, r, [0.4, 2.4], [], 1, [4.2]), room = plantRoom(p);
    expect(p.locks.length).toBe(3);
    for (const s of p.segs) { expect(room.free(s.x, s.z)).toBe(false); const w = (s.w ?? PATH_W) / 2 + 0.03; expect(room.free(s.x + Math.cos(s.rot) * w, s.z - Math.sin(s.rot) * w)).toBe(false); }
    if (p.plaza) for (let a = 0; a < 6.3; a += 0.2) for (const k of [0, 0.5, 1]) expect(room.free(Math.sin(a) * p.plaza.r * k, Math.cos(a) * p.plaza.r * k)).toBe(false);
    for (const q of [...p.benches, ...p.planters, ...p.crates, ...p.signs, ...p.lamps]) expect(room.free(q.x, q.z)).toBe(false);
    for (const l of p.locks) for (let rho = l.r0; rho < l.r1; rho += 0.1) for (const k of [-1, 0, 1]) expect(room.free(Math.sin(l.a) * rho + Math.cos(l.a) * l.half * k, Math.cos(l.a) * rho - Math.sin(l.a) * l.half * k)).toBe(false);
    if (p.hydro) expect(room.free(p.hydro.x, p.hydro.z)).toBe(false);
    let bed = 0, lawn = 0;
    for (let x = -r; x < r; x += 0.07) for (let z = -r; z < r; z += 0.07) {
      if (Math.hypot(x, z) > r * 0.8) continue;
      const t = room.bed(x, z); if (t < 0) { lawn++; continue; }
      bed++;
      expect(t).toBeLessThanOrEqual(1);
      const d = Math.min(p.plaza ? Math.hypot(x, z) - p.plaza.r : Infinity, ...p.segs.map(s => Math.hypot(s.x - x, s.z - z) - PATH_W));
      expect(d).toBeLessThan(BED.off + BED.deep + 0.25);
    }
    expect(bed).toBeGreaterThan(20); expect(lawn).toBeGreaterThan(bed);
  });
  it('a curb is left out where it would cross another path or a joint, and kept whole on a straight path', () => {
    const plan = { segs: [{ x: 0, z: 0, rot: 0, len: 0.3 }, { x: 0, z: 0.3, rot: 0, len: 0.3 }, { x: 0.3, z: 0, rot: Math.PI / 2, len: 0.3 }], joints: [{ x: 0, z: 0.45, r: PATH_W / 2 + 0.017 }] };
    expect(curbSpan(plan, 0, -1)).toEqual({ mid: 0, len: 0.3 });
    const open = curbSpan(plan, 0, 1)!; expect(open === null || open.len < 0.3).toBe(true);        // the side path's mouth
    expect(curbSpan(plan, 1, 1)!.len).toBeLessThan(0.3); expect(curbSpan(plan, 1, 1)!.mid).toBeLessThan(0);   // stops at the joint slab
  });
  it('an earthen dome still knows its airlock floors', () => { expect(interiorPlan('earthen', 1, [0], []).locks.length).toBe(1); });
});
