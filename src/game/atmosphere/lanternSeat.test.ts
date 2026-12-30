import { describe, expect, it } from 'vitest';
import { lanternPlan, lanternScale, POLE } from './lanternPlan';
import { PERIMETER, type PerimeterKind, type Pt } from '../../sim/perimeter';

const sq = (h: number): Pt[] => [[-h, -h], [h, -h], [h, h], [-h, h], [-h, -h]];
const KINDS = (Object.keys(PERIMETER) as PerimeterKind[]).filter(k => { const d = PERIMETER[k]; return !d.shell && d.height >= 0.3 && d.blocks.people >= 0.3; });
const plan = (kind: PerimeterKind, w = 1.2) => lanternPlan([{ id: 'r', kind, pts: sq(12), gates: [{ at: 36, w }], finishedAt: 0 } as never]);

describe('a lantern on a wall stands on something', () => {
  it('every pole reaches from the lantern to the ground, on every kind of wall', () => {
    expect(KINDS.length).toBeGreaterThan(10);
    for (const k of KINDS) for (const l of plan(k)) {
      expect(l.y, k).toBeGreaterThanOrEqual(PERIMETER[k].height);          // over the wall top, so its light clears it
      expect(l.y - POLE * lanternScale(l), k).toBeLessThan(0);
    }
  });
  it('nothing hangs in a gateway: the gate lamp is beside the opening, a lantern on the other side of it', () => {
    for (const k of KINDS) for (const w of [0.6, 1.2, 2]) {
      const p = plan(k, w), by = p.filter(l => Math.abs(l.x - 12) < 0.01 && Math.abs(l.z) < 3);   // (arc 36 of the ring is the middle of its x = 12 side)
      expect(p.filter(l => l.gate).length, k).toBe(1);
      expect(by.length, k).toBe(2);
      for (const l of by) { expect(Math.abs(l.z), k).toBeGreaterThan(w / 2 + 0.1); expect(Math.abs(l.z), k).toBeLessThan(w / 2 + 0.4); }
      expect(by[0].z * by[1].z, k).toBeLessThan(0);
    }
  });
});
