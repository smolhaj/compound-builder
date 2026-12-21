/** PROFILE=1 npx vitest run scripts/stepProfile.test.ts : a developed compound (walls, buildings, 6+ years) stepped for 60 sim days; prints ms per day and per frame-sized step. Run with NODE_OPTIONS=--cpu-prof for a profile. */
import { describe, it } from 'vitest';
import { appendFileSync, writeFileSync } from 'node:fs';
import { Session } from 'node:inspector';
import { place } from '../src/sim/raidTestKit';
import { step } from '../src/sim/engine';

const KINDS = ['lodge', 'greenhouse_heated', 'garden', 'orchard', 'solar_farm', 'battery_bank', 'watchtower_wood', 'barn', 'workshop'];
describe.skipIf(!process.env.PROFILE)('step profile', () => {
  it('developed compound', () => {
    const sess = new Session(); sess.connect(); sess.post('Profiler.enable'); sess.post('Profiler.start');
    for (const layout of ['container_gate', 'palisade_tower'] as const) {
      let g = place(11, 'standard', layout);
      KINDS.forEach((k, i) => g.structures.push({ id: `x${i}`, kind: k as never, x: -10 + (i % 4) * 6, z: -8 + Math.floor(i / 4) * 7, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 }));
      g = step(g, 20);
      const f0 = performance.now(); for (let i = 0; i < 300; i++) g = step(g, 0.0105); const frame = (performance.now() - f0) / 300;
      const d0 = performance.now(); for (let d = 0; d < 60; d++) g = step(g, 1); const day = (performance.now() - d0) / 60;
      appendFileSync(process.env.PERF_OUT ?? '/dev/stderr', `${layout}: structures ${g.structures.length} runs ${g.perimeter.length} json ${(JSON.stringify(g).length / 1e6).toFixed(2)} MB, step(0.0105) ${frame.toFixed(2)} ms, step(1 day) ${day.toFixed(2)} ms\n`);
    }
    sess.post('Profiler.stop', (_e, r) => { if (process.env.PROFILE_OUT) writeFileSync(process.env.PROFILE_OUT, JSON.stringify(r.profile)); });
  }, 600000);
});
