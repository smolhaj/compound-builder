/**
 * CPU cost of the two hitches a player feels while building (docs/perf/speed146.md), and signatures of what comes out, so two checkouts can be compared:
 *   SPEED=1 SPEED_OUT=/tmp/a.json npx vitest run scripts/speedBench.test.ts
 * "replant": `HomesteadWorld._plant` repeated on a finished world, and one building staked on it. "planner": the starter planner over lots.
 * CPU milliseconds of this process (`process.cpuUsage`), median of the repeats; the signatures must be equal between checkouts.
 */
import { describe, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { buildAuditWorld } from '../src/game/audit/harness';
import { CLASSIC, type Site } from '../src/sim/site';
import { makeLotSite, REGION_LOTS } from '../src/sim/lotListing';
import { makeScene } from '../src/sim/sceneAudit';
import { planStarter } from '../src/sim/starterCompound';
import { creekOff } from '../src/sim/creekLine';
import { fuzz } from '../src/sim/fuzz/stallFuzz';
import type { LotKind } from '../src/sim/lots';
import type { RegionId } from '../src/sim/regions';
import type { HomesteadWorld } from '../src/game/HomesteadWorld';

const cpu = (f: () => void): number => { const a = process.cpuUsage(); f(); const b = process.cpuUsage(a); return (b.user + b.system) / 1000; };
const median = (l: number[]): number => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];
const sha = (v: unknown): string => createHash('sha1').update(JSON.stringify(v)).digest('hex').slice(0, 16);

interface Inner { _plant(q: string): void; forest: { meshes: unknown[] }; sage: unknown; rocks: unknown; willow: unknown; _treeById: Map<number, unknown>; _planted: unknown[] }
/** Everything a replant draws: trees (id, place, look), the lookup, and the shrubs and rocks as the world lists them, plus every instance matrix of the clumps. */
function worldSig(w: HomesteadWorld): string {
  const i = w as unknown as Inner, mats: number[][] = [];
  for (const set of [i.forest, i.sage, i.rocks, i.willow]) for (const m of ((set as { meshes?: Array<{ instanceMatrix?: { array: ArrayLike<number> } }> }).meshes ?? [])) if (m.instanceMatrix) mats.push(Array.from(m.instanceMatrix.array));
  return [w.treeSpecs, [...i._treeById.values()], w.lowCover, mats].map(sha).join(' ');
}

const WORLDS: Array<[string, Site, number]> = [
  ['mountain_west classic', CLASSIC, 7], ['ozarks classic', { ...CLASSIC, region: 'ozarks' }, 3],
  ['pnw hillside', makeLotSite({ region: 'pnw', kind: 'hillside', relief: 9, seed: 13, creek: true }), 5],
  ['mountain_west bench', makeLotSite({ region: 'mountain_west', kind: 'bench', relief: 8, seed: 8 }), 6],
];

describe.skipIf(!process.env.SPEED)('speed bench', () => {
  it('runs', { timeout: 3_600_000 }, () => {
    const out: Record<string, unknown> = {}, parts = (process.env.SPEED_PARTS ?? 'replant,planner,fuzz').split(',');
    const save = () => writeFileSync(process.env.SPEED_OUT ?? '/dev/stderr', JSON.stringify(out, null, 1));
    if (parts.includes('replant')) for (const q of ['medium', 'low'] as const) for (const [label, site, seed] of WORLDS) {
      const a = buildAuditWorld(site, seed, 'built', 1, q), w = a.world, i = w as unknown as Inner;
      const inner: Record<string, number[]> = {};
      for (const m of ['_plantForest', '_plantShrubs', '_buildFarms', '_lotFeatures', '_syncUnderground', '_refoot', '_snapCamp', '_applyView'] as const) {
        if (!(w as unknown as Record<string, unknown>)[m]) continue;
        const f = (w as unknown as Record<string, (...x: unknown[]) => unknown>)[m].bind(w);
        (w as unknown as Record<string, unknown>)[m] = (...x: unknown[]) => { let r: unknown; (inner[m] ??= []).push(cpu(() => { r = f(...x); })); return r; };
      }
      { const T = w.terrain as unknown as Record<string, (...x: unknown[]) => unknown>, f = T.refresh.bind(T); T.refresh = (...x) => { let r: unknown; (inner.terrainRefresh ??= []).push(cpu(() => { r = f(...x); })); return r; }; }
      const t: number[] = [];
      for (let k = 0; k < Number(process.env.SPEED_N ?? 9); k++) t.push(cpu(() => i._plant(q)));
      // five plots staked in a row, each with its pad graded (the first one warms the code up)
      const c = w.camp, stakes = [0, 1, 2, 3, 4, 5].map(n => cpu(() => w.addStructure({ id: `bench_${n}`, kind: 'garden', x: Math.round(c.x) + 25 - n * 9, z: Math.round(c.z) + 20 + (n % 2) * 6, rot: 0 }))).slice(1), one = median(stakes);
      out[`replant ${q} ${label}`] = { plantMs: +median(t).toFixed(1), stakeMs: +one.toFixed(1), inner: Object.fromEntries(Object.entries(inner).map(([k, v]) => [k, +median(v).toFixed(1)])), sig: worldSig(w) };
      save();
    }
    if (parts.includes('planner')) {
      let total = 0; const sigs: Record<string, string> = {};
      for (const region of Object.keys(REGION_LOTS) as RegionId[]) for (const kind of Object.keys(REGION_LOTS[region]?.kinds ?? {}) as LotKind[]) {
        const site = makeLotSite({ region, kind, seed: 6, relief: region === 'north_woods' ? 3 : 8, acres: 40, elevM: 1800 }), sc = makeScene(site, 8, `${region}/${kind}`);
        const geo = { drive: sc.access.drive, center: [sc.camp.x, sc.camp.z] as [number, number], roadGate: [sc.access.gate.x, sc.access.gate.z] as [number, number], creekZ: (x: number) => sc.parcel.creek.zAt(x), creekOff: (x: number, z: number) => creekOff(sc.parcel.creek, x, z), creekHalf: sc.parcel.creek.halfWidth };
        const r: unknown[] = [];
        total += cpu(() => { for (const money of [600_000, 60_000]) { sc.g.money = money; r.push(planStarter(sc.g, { query: sc.query, geo })); r.push(planStarter(sc.g, { query: sc.query, geo, skip: ['garden'] })); } });
        sigs[sc.label] = sha(r);
      }
      out.planner = { lots: Object.keys(sigs).length, cpuMs: Math.round(total), sigs }; save();
    }
    if (parts.includes('fuzz')) for (const seed of (process.env.SPEED_SEEDS ?? '1002').split(',').map(Number)) {
      let r: unknown; const ms = cpu(() => { r = fuzz(seed); }); out[`fuzz ${seed}`] = { cpuMs: Math.round(ms), sig: sha(r) }; save();
    }
  });
});
