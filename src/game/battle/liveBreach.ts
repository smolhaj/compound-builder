/**
 * The gaps an invasion knocks through the wall while its cutscene plays (sim/breach.ts `gap` events). The world draws the fence runs from the
 * game state; this puts an extra bare opening on a copy of the run so the wall is really gone for the rest of the scene (and walkers can pass).
 * Never saved: the real, lasting gap is `sim/raidDamage.ts`, which the raid's commit writes. Cleared when the cutscene starts and stops.
 */
import type { PerimeterRun } from '../../sim/perimeter';

export interface LiveGap { runId: string; at: number; w: number }

let gaps: LiveGap[] = [];
let version = 0;
let memo: { src: readonly PerimeterRun[]; version: number; out: readonly PerimeterRun[] } | null = null;

export const liveBreach = {
  add(g: LiveGap): void {
    if (gaps.some(x => x.runId === g.runId && Math.abs(x.at - g.at) < 1e-6)) return;
    gaps = [...gaps, g]; version++;
  },
  clear(): void { if (gaps.length) { gaps = []; version++; } },
  get open(): readonly LiveGap[] { return gaps; },
  /** The runs as the world should draw them: the same array when nothing is open, otherwise copies of the broken runs with the opening added. */
  apply(runs: readonly PerimeterRun[]): readonly PerimeterRun[] {
    if (!gaps.length) return runs;
    if (memo && memo.src === runs && memo.version === version) return memo.out;
    const out = runs.map(r => {
      const mine = gaps.filter(g => g.runId === r.id);
      return mine.length ? { ...r, gates: [...r.gates, ...mine.map(g => ({ at: g.at, w: g.w, breach: true }))] } : r;
    });
    memo = { src: runs, version, out };
    return out;
  },
};

/**
 * The lasting gaps (sim/raidDamage.ts `breach` and `collapse`, until mended) as openings in the drawn runs, so a fence gap or a fallen length of wall
 * is really missing from the wall and the heap of blocks lies in the hole. Draw-only: the sim keeps its own rules for what a gap does. Pure; memoized on
 * the run array and the open ids.
 */
let dmemo: { src: readonly PerimeterRun[]; key: string; out: readonly PerimeterRun[] } | null = null;
export function withDamageGaps(runs: readonly PerimeterRun[], damage: ReadonlyArray<{ id: string; kind: string; x: number; z: number; runId?: string; done: number; hours: number }> | undefined): readonly PerimeterRun[] {
  const open = (damage ?? []).filter(d => (d.kind === 'breach' || d.kind === 'collapse') && d.runId && d.done < d.hours);
  if (!open.length) return runs;
  const key = open.map(d => d.id).join();
  if (dmemo && dmemo.src === runs && dmemo.key === key) return dmemo.out;
  const out = runs.map(r => {
    const mine = open.filter(d => d.runId === r.id);
    if (!mine.length) return r;
    const gates = mine.map(d => {
      let acc = 0, best = { at: 0, d: Infinity };
      for (let i = 1; i < r.pts.length; i++) {
        const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i], dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz), l2 = dx * dx + dz * dz || 1;
        const u = Math.max(0, Math.min(1, ((d.x - ax) * dx + (d.z - az) * dz) / l2)), dist = Math.hypot(d.x - (ax + dx * u), d.z - (az + dz * u));
        if (dist < best.d) best = { at: acc + len * u, d: dist };
        acc += len;
      }
      return { at: best.at, w: d.kind === 'collapse' ? 2.2 : 1.5, breach: true };
    });
    return { ...r, gates: [...r.gates, ...gates] };
  });
  dmemo = { src: runs, key, out };
  return out;
}
