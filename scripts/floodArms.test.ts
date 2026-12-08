/** Measurement only (off by default): the flood hit replayed on the same worlds with each warning-days answer. FARMS=12 npx vitest run scripts/floodArms.test.ts */
import { describe, expect, it } from 'vitest';
import { appendFileSync } from 'node:fs';
import { newGame } from '../src/sim/state';
import { effectsDay } from '../src/sim/effects';
import { FX } from '../src/sim/disasterFx';
import { floodOf, floodDepthFt } from '../src/sim/disasters/dam_flood';
import { resolveCard } from '../src/sim/physicalFelt';
import { physicalOf } from '../src/sim/physical';
import { groundOf } from '../src/sim/terrainState';
import { riseAboveCreek, floodplainAt } from '../src/sim/terrain';
import { REGION_IDS, PLAYABLE, type RegionId } from '../src/sim/regions';
const N = Number(process.env.FARMS ?? 0);
const REGIONS = REGION_IDS.filter(r => PLAYABLE.has(r)) as RegionId[];
const ARMS: Record<string, Array<[string, string]>> = { none: [], old: [['f_prep', 'move']], stock_herd: [['f_prep', 'herd']], bags: [['f_line', 'ring']], family: [['f_family', 'bench']], all: [['f_prep', 'herd'], ['f_line', 'ring'], ['f_family', 'bench']] };
describe.skipIf(!N)('flood arms', () => {
  it('replays', () => {
    for (const spot of ['lowest', 'marginal'] as const) for (const diff of ['standard', 'cozy'] as const) for (const [arm, answers] of Object.entries(ARMS)) {
      let ruined = 0, major = 0, wet = 0, animals = 0, hurt = 0, cost = 0, worlds = 0;
      for (let j = 0; j < N; j++) {
        const g = newGame(9100 + j, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'dam_flood', difficulty: diff });
        g.site.region = REGIONS[j % REGIONS.length]; g.money = 20_000; g.stock.goat = 6; g.stock.pig = 3;
        const gr = groundOf(g); let best = { x: 10, z: 10, r: 9 }; const stg = floodOf(g).stage;
        if (gr) for (let x = -80; x <= 80; x += 2) for (let z = -80; z <= 80; z += 2) {
          const r = riseAboveCreek(gr, x, z); if (r === null || r < 0.02 || !floodplainAt(gr, x, z)) continue;
          if (spot === 'lowest' ? r < best.r : (() => { const d = floodDepthFt(g, { id: 'p', kind: 'timber_cabin', x, z }, stg); return d > 0.3 && d < 3.5 && (best.r === 9 || d < best.r); })()) best = { x, z, r: spot === 'lowest' ? r : floodDepthFt(g, { id: 'p', kind: 'timber_cabin', x, z }, stg) };
        }
        for (const [k, i] of [['timber_cabin', 0], ['garden', 1], ['field', 2], ['outhouse', 3], ['well_hand', 4]] as const) g.structures.push({ id: 'm' + i, kind: k, x: best.x + i * 2, z: best.z, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 });
        g.clock.t = g.disaster.hitAt - 1; g.disaster.phase = 'warning'; floodOf(g);
        const m0 = g.money;
        for (const [id, c] of answers) { if (diff === 'cozy' && id !== 'f_prep') continue; resolveCard(g, id, c); }
        cost += m0 - g.money;
        g.clock.t = g.disaster.hitAt; g.disaster.phase = 'active';
        const a0 = (g.stock.goat ?? 0) + (g.stock.pig ?? 0);
        FX.dam_flood.onHit!(g); effectsDay(g);
        animals += a0 - ((g.stock.goat ?? 0) + (g.stock.pig ?? 0));
        for (const r of Object.values(physicalOf(g).damage)) if (r.hazard === 'flood') { if (r.level === 3) ruined++; else if (r.level === 2) major++; else wet++; }
        hurt += g.personState.filter(p => p.needs.hurt.length > 0).length; worlds++;
      }
      appendFileSync(process.env.FARMS_OUT ?? '/tmp/farms.jsonl', JSON.stringify({ spot, diff, arm, worlds, ruined, major, wet, animalsLost: animals, hurt, avgCost: Math.round(cost / worlds) }) + '\n');
    }
    expect(true).toBe(true);
  }, 600_000);
});
