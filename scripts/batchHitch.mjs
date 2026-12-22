/**
 * Frame-time probe for the first bake of the building batches (game/buildkit/buildingBatch.ts) on the grown homestead (game/grownScene.ts): starts with
 * ?nobatch, lets the unbatched scene settle, turns batching on and prints the frame times of the first frames after it (the bake, the upload and any shader
 * link). Software GL, so compare runs of the same box only.
 *   flock /tmp/cb.lock node scripts/batchHitch.mjs --dist dist [--runs 3] [--q medium]
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const dist = opt('--dist', 'dist'), runs = Number(opt('--runs', 3)), q = opt('--q', 'medium'), port = Number(opt('--port', 4311));
const query = 'clean&seed=7&region=appalachia&lot=bench&relief=4&acres=80&lotseed=8&elev=400&grown=1&nobatch';
setTimeout(() => process.exit(2), 1500000).unref();
const srv = spawn('node', ['node_modules/vite/bin/vite.js', 'preview', '--port', String(port), '--strictPort', '--outDir', dist], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, no) => { srv.stdout.on('data', d => /localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, '')) && ok()); srv.on('exit', c => no(new Error('preview ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  for (let r = 0; r < runs; r++) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } }); page.setDefaultTimeout(900000);
    await page.addInitScript(q => { try { localStorage.setItem('cb.quality', q); } catch { /* none */ } }, q);   // (boot AT the tier: no quality switch after boot, so the compile target is the frame's)
    await page.goto(`http://localhost:${port}/?${query}`);
    await page.waitForFunction(() => window.__cb?.qa && window.__grown);
    await page.evaluate(q => { window.__cb.game.getState().setSpeed(0); }, q);
    console.log('quality at boot:', await page.evaluate(() => window.__cb.store.getState().quality));
    // the time of each of the next n frames (ms between frame counts)
    const frames = n => page.evaluate(async n => {
      const f0 = window.__cb.qa.frames, out = []; let last = performance.now();
      while (window.__cb.qa.frames < f0 + n) { await new Promise(r => setTimeout(r, 10)); const f = window.__cb.qa.frames - f0; while (out.length < f) { const t = performance.now(); out.push(Math.round(t - last)); last = t; } }
      return out;
    }, n);
    const before = await frames(8);   // (the programs and uploads of the unbatched scene are done)
    const nb = () => page.evaluate(() => { const ps = window.__cb.world._ws.renderer.info.programs ?? []; return `${ps.length} (${ps.filter(p => /batch/.test(p.cacheKey)).length} batch)`; });
    const keys0 = await page.evaluate(() => (window.__cb.world._ws.renderer.info.programs ?? []).map(p => p.cacheKey));
    const p0 = await nb();
    await page.evaluate(() => window.__cb.world.setBatching(true));
    const bake = await frames(6);
    const after = await frames(4);
    const res = { batch: await page.evaluate(() => window.__cb.world.batchStats()), programs: await nb() };
    console.log(`run ${r + 1}: unbatched ${JSON.stringify(before.slice(-4))} | first frames after batching on ${JSON.stringify(bake)} | settled ${JSON.stringify(after)} | programs before ${p0} | ${JSON.stringify(res)}`);
    if (opt('--diff', '0') === '1') {
      const keys1 = await page.evaluate(() => (window.__cb.world._ws.renderer.info.programs ?? []).map(p => p.cacheKey));
      const old = new Set(keys0), fresh = keys1.filter(k => !old.has(k) && /batch/.test(k)), oldB = keys0.filter(k => /batch/.test(k));
      const tok = k => new Set(k.split(','));
      for (const k of fresh.slice(0, 3)) { const t = tok(k); let best = null, bd = 1e9; for (const o of oldB) { const u = tok(o); let d = 0; for (const x of t) if (!u.has(x)) d++; for (const x of u) if (!t.has(x)) d++; if (d < bd) { bd = d; best = u; } } console.log('NEW key differs from nearest warmed by', bd, 'tokens: only-new', [...t].filter(x => !best?.has(x)).join(' '), '| only-warmed', [...(best ?? [])].filter(x => !t.has(x)).join(' ')); }
    }
    await page.close();
  }
} finally { await browser.close(); srv.kill(); }
