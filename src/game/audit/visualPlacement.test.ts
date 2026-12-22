/**
 * Visual integrity gate, layer 1b (docs/VISUAL_QA.md): the place invariants over region x lot type x seed, as pure logic (no GPU, no world mesh).
 * sim/sceneAudit.test.ts already sweeps seed 1 on every region's listings and the steep lots; this adds the seeds it does not use, every lot
 * archetype on every lot-bearing region, and the two things the starter proposal promises: it is COMPLETE (a house, water, a privy, power and
 * food are proposed, or a stated reason is given) and fully BUILDABLE (every piece passes the same site rules the player's hand placement does,
 * nothing overlaps, the planner's drawn fence is a closed loop except at its gates, and it stays on the lot and off the water).
 */
import { describe, expect, it } from 'vitest';
import { corpus, makeScene, layStarterCompound, pointMemo, sceneProblems, type SceneSpec } from '../../sim/sceneAudit';
import { REGION_IDS, type RegionId } from '../../sim/regions';
import { hasLots, makeLotSite } from '../../sim/lotListing';
import { planStarter } from '../../sim/starterCompound';
import { planProblem } from '../../sim/construction';
import { KIT, footprint } from '../buildkit/kit';
import { siteProblem } from '../buildkit/underground';
import { padClash } from '../buildkit/padRules';
import type { Pt } from '../../sim/perimeter';

const LOT_KINDS = ['ridge', 'hillside', 'bench', 'gorge', 'mesa', 'saddle', 'bluff', 'island', 'plateau'] as const;
/**
 * Findings the gate caught that are LOGGED, not fixed here (docs/VISUAL_QA.md "open findings"): the starter planner tests the house's footprint and
 * the ring of its pad against the road's cut and fill, but the world then grades the pad with the neighbors' levels in play and the apron reaches a
 * few inches further, so on a steep road bank a house can land half on the cut. Each entry must still reproduce: when the planner is fixed the entry
 * fails as "no longer happens" and is deleted, so this list can only shrink.
 */
const KNOWN_OPEN: readonly string[] = [
  "appalachia#5.0 saddle 5ac | structure stands on the road's cut or fill | timber_cabin s1",
];
const seenOpen = new Set<string>(), regionsRun = new Set<string>();
/** Split a list of problem lines into the new ones (returned) and the known-open ones (recorded). */
const fresh = (lines: string[]): string[] => lines.filter(l => { const k = KNOWN_OPEN.find(o => l.startsWith(o)); if (k) { seenOpen.add(k); return false; } return true; });
const fmt = (ps: Array<{ scene: string; what: string; detail: string }>) => ps.map(p => `${p.scene} | ${p.what} | ${p.detail}`);

describe('visual placement gate: seeds the scene audit does not use', () => {
  for (const region of REGION_IDS) {
    it(`${region}: two listings on seed 5, starter laid, no scene problem, proposal complete and legal`, { timeout: 120_000 }, () => {
      regionsRun.add(region);
      const bad: string[] = [];
      for (const spec of corpus([5], [region]).slice(0, 2)) {
        const sc = makeScene(spec.site, spec.seed, spec.label);
        sc.g.money = 600_000;
        sc.query = pointMemo(sc.query);   // (the proposal, the checks below and layStarterCompound ask the same points)
        const geo = { creekZ: (x: number) => sc.parcel.creek.zAt(x), creekHalf: sc.parcel.creek.halfWidth, roadGate: [sc.access.gate.x, sc.access.gate.z] as Pt, drive: sc.access.drive, center: [sc.camp.x, sc.camp.z] as Pt, ground: (x: number, z: number) => sc.parcel.natural(x, z).h };
        // the proposal itself (before anything is laid)
        const plan = planStarter(sc.g, { query: sc.query, geo });
        if (plan.problem) bad.push(`${spec.label}: no proposal: ${plan.problem}`);
        else {
          const live = plan.pieces.filter(p => !p.later);
          const keys = live.map(p => p.key);
          if (!keys.includes('home')) bad.push(`${spec.label}: no house proposed (${plan.pieces.find(p => p.key === 'home')?.laterWhy ?? 'no reason'})`);
          for (const p of plan.pieces.filter(p => p.later && !p.laterWhy)) bad.push(`${spec.label}: ${p.key} dropped with no reason`);
          const placed: Array<{ id: string; kind: string; x: number; z: number; rot: number }> = [];
          for (const p of live) {
            if (!KIT[p.kind]) { bad.push(`${spec.label}: ${p.key} is not a kit piece (${p.kind})`); continue; }
            const why = siteProblem(KIT[p.kind], p.x, p.z, p.rot, sc.query, placed as never) ?? padClash(KIT[p.kind], p.x, p.z, p.rot, sc.query.height, placed as never, undefined, sc.query.lot) ?? planProblem(sc.g, p.kind);
            if (why && !/cash|afford|fund|permit/i.test(String(why))) bad.push(`${spec.label}: ${p.key} at ${p.x.toFixed(1)},${p.z.toFixed(1)} fails its site rules: ${why}`);
            const f = footprint(KIT[p.kind], p.x, p.z, p.rot);
            for (const q of placed) { const o = footprint(KIT[q.kind], q.x, q.z, q.rot); if (f.x0 < o.x1 && f.x1 > o.x0 && f.z0 < o.z1 && f.z1 > o.z0) bad.push(`${spec.label}: ${p.key} overlaps ${q.id}`); }
            placed.push({ id: p.key, kind: p.kind, x: p.x, z: p.z, rot: p.rot });
          }
          // the drawn fence: a closed loop except where a gate or the creek opens it
          if (plan.yard && !plan.yard.later) {
            const wp = plan.yard.plan, ends: Array<{ p: Pt; run: number }> = [];
            wp.runs.forEach((r, i) => { if (r.pts.length > 1) ends.push({ p: r.pts[0], run: i }, { p: r.pts[r.pts.length - 1], run: i }); });
            // an end is closed when another end (or its own run's other end) meets it; loose ends are legal only where a gate or the creek opens the line
            const loose = ends.filter((e, i) => !ends.some((o, j) => j !== i && Math.hypot(o.p[0] - e.p[0], o.p[1] - e.p[1]) < 0.75));
            if (loose.length && wp.gates === 0 && wp.creekCrossings === 0 && wp.barsM === 0) bad.push(`${spec.label}: fence has ${loose.length} open end(s) and no gate or creek to explain them, e.g. ${loose[0].p.map(v => v.toFixed(1))}`);
          }
        }
        layStarterCompound(sc);
        bad.push(...fresh(fmt(sceneProblems(sc))));
      }
      expect(bad).toEqual([]);
    });
  }
  it('every known-open finding still reproduces (delete the entry when it is fixed)', () => {
    // (runs after the region cases in this file: they fill seenOpen; a lone run of this case skips)
    if (seenOpen.size === 0) return;
    expect([...KNOWN_OPEN].filter(k => !seenOpen.has(k) && /^(mountain_west|appalachia)#5/.test(k) && regionsRun.has(k.split('#')[0]))).toEqual([]);
  });
});

describe('visual placement gate: every lot archetype on every lot-bearing region', () => {
  const regions = REGION_IDS.filter(hasLots) as RegionId[];
  it('has regions with lots', () => expect(regions.length).toBeGreaterThan(2));
  it(`the starter compound lands legally on each of ${LOT_KINDS.length} archetypes at moderate relief in each lot-bearing region`, { timeout: 600_000 }, () => {
    const bad: string[] = [];
    let n = 0;
    for (const region of regions) for (const [i, kind] of LOT_KINDS.entries()) {
      let site;
      try { site = makeLotSite({ region, kind, relief: 6, seed: 20 + i }); } catch { continue; }
      const spec: SceneSpec = { label: `${region} ${kind}`, site, seed: 30 + i };
      const sc = makeScene(spec.site, spec.seed, spec.label);
      layStarterCompound(sc);
      n++;
      bad.push(...fresh(fmt(sceneProblems(sc))));
    }
    expect(n).toBeGreaterThan(regions.length * 3);
    expect(bad).toEqual([]);
  });
});
