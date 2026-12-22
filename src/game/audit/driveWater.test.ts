/**
 * The drive keeps off the water: every station of the planned drive that is not on a bridge, ford, culvert or low-water crossing stays clear of the creek, pond or
 * river by at least DRIVE_SHORE (u; the road's half width and its graded shoulder). DRIVEWATER_REPORT=1 prints the numbers; AUDIT_FULL=1 adds two more seeds.
 */
import { describe, expect, it } from 'vitest';
import { buildAuditWorld } from './harness';
import { listings } from '../../sim/site';
import { REGION_IDS } from '../../sim/regions';
import { spanIndices } from '../../sim/roadPlan';
import { roadPlanFor } from '../../sim/roadState';

const env = (k: string): string | undefined => (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env[k];
export const DRIVE_SHORE = 0.3;

describe('the drive and the water', () => {
  for (const r of REGION_IDS) for (const seed of (env('AUDIT_FULL') ? [3, 11, 21] : [3])) {
    it(`${r} seed ${seed}`, { timeout: 180_000 }, () => {
      const site = listings(seed, r)[0];
      const a = buildAuditWorld(site, seed, 'bare');
      const plan = roadPlanFor(a.g.site, a.g.seed, a.world.parcel);
      const spans = plan.structures.map(s => spanIndices(plan, s));
      const on = (i: number) => spans.some(([i0, i1]) => i >= i0 - 2 && i <= i1 + 2);
      const P = a.world.parcel;
      let worst = Infinity, at = '';
      plan.pts.forEach((p, i) => {
        if (on(i)) return;
        for (let k = 0; k < 16; k++) {
          const ang = k / 16 * Math.PI * 2;
          for (let d = 0; d <= DRIVE_SHORE; d += 0.05) if (P.isCreek(p.x + Math.cos(ang) * d, p.z + Math.sin(ang) * d)) { if (d < worst) { worst = d; at = `${p.x.toFixed(1)},${p.z.toFixed(1)} i${i}`; } break; }
        }
      });
      if (env('DRIVEWATER_REPORT')) console.log(`DRIVEWATER ${r} ${seed} ${worst === Infinity ? 'clear' : worst.toFixed(2) + ' at ' + at}`);
      expect(worst, `drive within ${DRIVE_SHORE} u of water at ${at}`).toBe(Infinity);
    });
  }
});
