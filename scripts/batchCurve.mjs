// Draw calls against the number of finished buildings, with the building batches off and on (docs/perf/grown_homestead.md).
//   node scripts/batchCurve.mjs [--sizes 5,8,12,16,20,24] [--stuck 0] [--tier medium] [--min 1] [--keep 1] [--dist dist]
// Each size is the grown scene (`&grown=N&stuck=K`) at one tier, once with `&nobatch` and once with `&batchmin=--min` (so the batches start at once), plus the
// default thresholds ("now"). Prints one row per size: draw calls, shadow casters, baked meshes, the heap. Hold /tmp/cb.lock around it.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const sizes = opt('--sizes', '5,8,12,16,20,24').split(',').map(Number), stuck = Number(opt('--stuck', 0)), tier = opt('--tier', 'medium');
const modes = opt('--modes', 'off,now,on').split(','), min = opt('--min', '1'), keep = opt('--keep', '1');
let port = 4300 + Math.floor(Math.random() * 300);
const srv = spawn('node', ['node_modules/vite/bin/vite.js', 'preview', '--port', String(port), '--strictPort', ...(opt('--dist', '') ? ['--outDir', opt('--dist', '')] : [])], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, no) => { srv.stdout.on('data', d => /localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, '')) && ok()); srv.on('exit', c => no(new Error('preview exited ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
const base = 'clean&seed=7&region=appalachia&lot=bench&relief=4&acres=80&lotseed=8&elev=400';
try {
  for (const n of sizes) {
    const row = { n, stuck };
    for (const mode of modes) {
      const ctx = await browser.newContext({ viewport: { width: 1000, height: 640 } }), page = await ctx.newPage(); page.setDefaultTimeout(150000);
      const extra = mode === 'off' ? '&nobatch' : mode === 'on' ? `&batchmin=${min}&batchkeep=${keep}` : '';
      await page.goto(`http://localhost:${port}/?${base}&grown=${n}&stuck=${stuck}${extra}&lowrender&looktier=${tier}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.__cb?.qa?.frames > 2, null, { polling: 100 });
      await page.waitForFunction(() => window.__grown, null, { polling: 200 });
      const gr = await page.evaluate(() => window.__grown); if (gr.error) throw new Error(gr.error);
      await page.waitForTimeout(1500);
      await page.evaluate(() => { const cb = window.__cb, c = cb.world.camp; cb.qa.pose = null; cb.cam.target.set(c.x, 0, c.z + 4); cb.cam.yaw = 0.4; cb.cam.pitch = 0.75; cb.cam.radius = 34; });
      await page.evaluate(() => new Promise(ok => { const f0 = window.__cb.qa.frames; const w = () => (window.__cb.qa.frames >= f0 + 8 ? ok() : setTimeout(w, 30)); w(); }));
      const m = await page.evaluate(async () => { window.__cb.world.settleBatches?.(); await new Promise(r => setTimeout(r, 200)); const c = window.__cb.census(); let heap = Infinity; for (let i = 0; i < 3; i++) { if (window.gc) window.gc(); await new Promise(r => setTimeout(r, 150)); if (performance.memory) heap = Math.min(heap, performance.memory.usedJSHeapSize / 1048576); } const b = window.__cb.world.batchStats(); const h1 = Math.round(heap); let h2 = Infinity; if (window.__cb.qa.renderNow) { await window.__cb.qa.renderNow(); await window.__cb.qa.renderNow(); for (let i = 0; i < 3; i++) { if (window.gc) window.gc(); await new Promise(r => setTimeout(r, 150)); if (performance.memory) h2 = Math.min(h2, performance.memory.usedJSHeapSize / 1048576); } } return { calls: c.drawCalls, casters: c.shadowCasters, tris: c.triangles, heap: h1, heapDrawn: Number.isFinite(h2) ? Math.round(h2) : null, cells: b.cells, bmesh: b.batchMeshes, bb: b.buildings }; });
      row[mode] = { ...m, placed: gr.structures };
      await ctx.close();
    }
    console.log(JSON.stringify(row));
  }
} finally { await browser.close(); srv.kill(); }
