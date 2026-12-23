// Performance budget check (CI-runnable, no GPU): loads the mountain showcase headless at each quality tier with `&lowrender&looktier=<tier>`
// (the world is built at that tier, nothing is drawn every frame), counts what the scene would send to the GPU from the scene graph
// (src/game/perfCensus.ts) and compares it with scripts/perfBudget.json. Exit 1 when a count is over its budget.
//
//   node scripts/perfBudget.mjs [--tiers low,medium,high] [--scenes a,b] [--print] [--watchdog-min N] [--dist dir] [--json out.json]
//   (--print: just show the numbers, e.g. to set a new budget; --watchdog-min or PERF_WATCHDOG_MIN: minutes allowed for the whole run, default 48;
//    --dist: serve an existing build dir instead of ./dist; the port is auto-picked when 4195 is busy, so a stale preview cannot break the run)
//   (heap: read after two drawn frames, like a played game, where the baked building batches have freed their CPU arrays; --lowheap reads it without drawing, the old number)
//   needs a built app (`npm run build`) and playwright with chromium; the budget and how to change it: docs/DECISIONS.md
//
// Counts are deterministic (seeded world); load time is JS-only (no GL) and noisy, so it only fails at a wide margin (`loadMsFail`).
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const tiers = opt('--tiers', 'low,medium,high').split(',');
let port = Number(opt('--port', 4195)); const printOnly = args.includes('--print'), showTop = args.includes('--top'), showCats = args.includes('--cats');
const budget = JSON.parse(readFileSync(new URL('./perfBudget.json', import.meta.url), 'utf8'));
const MOAT_SETUP = `{ const G = window.__cb.game, c = window.__cb.world.camp, R = 13;
  G.getState().planRun('moat', [[c.x - R, c.z - R], [c.x + R, c.z - R], [c.x + R, c.z + R], [c.x - R, c.z + R], [c.x - R, c.z - R]], []);
  G.getState().planRun('covered_bridge', [[c.x - 2, c.z + R + 1], [c.x - 2, c.z + R - 1]], []);
  G.setState(s => { const g = structuredClone(s.game); for (const r of g.perimeter) { r.done = r.hours; r.supplied = true; r.finishedAt = g.clock.t - 10; } return { game: g }; }); }`;
const only = opt('--scenes', '') ? opt('--scenes', '').split(',') : null;   // e.g. --scenes dome_glass,dome_arcology
const EXTRA = { grown_nobatch: { query: (budget.scenes.grown?.query ?? '') + '&nobatch', tiers: {} },   // (the grown homestead of game/grownScene.ts with the building batches off: the before numbers)
   mountain_nobatch: { query: budget.scenes.mountain.query + '&nobatch', tiers: {} }, moat: { query: 'clean&seed=7&region=pnw&lot=hillside&lotcut&relief=9&acres=40&lotseed=8&elev=600&showcase=mountain', tiers: {}, setup: MOAT_SETUP } };   // (print-only: the mountain showcase with a moat ring and a covered bridge; no limits, so never over budget)
const scenes = Object.fromEntries(Object.entries({ ...budget.scenes, ...EXTRA }).filter(([k]) => !only || only.includes(k)));
const watchdogMin = Number(opt('--watchdog-min', process.env.PERF_WATCHDOG_MIN || 48));
setTimeout(() => { console.error(`perfBudget watchdog: over ${watchdogMin} minutes, giving up`); process.exit(2); }, watchdogMin * 60 * 1000).unref();
// a stale `vite preview` (or anything else) on the port must not break the run: take the next free port
port = await (async () => { const net = await import('node:net'); for (let p = port; p < port + 40; p++) { const free = await new Promise(ok => { const s = net.createServer(); s.once('error', () => ok(false)); s.once('listening', () => s.close(() => ok(true))); s.listen(p, '127.0.0.1'); }); if (free) return p; } throw new Error('no free port near ' + port); })();
const srv = spawn('node', ['node_modules/vite/bin/vite.js', 'preview', '--port', String(port), '--strictPort', ...(opt('--dist', '') ? ['--outDir', opt('--dist', '')] : [])], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, no) => { srv.stdout.on('data', d => /localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, '')) && ok()); srv.on('exit', c => no(new Error('preview exited ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-accelerated-2d-canvas', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
let failed = false; const rows = [];
const step = m => console.error(`[${new Date().toISOString().slice(11, 19)}] ${m}`);
try {
  for (const [sceneName, sc] of Object.entries(scenes)) for (const tier of tiers) {
    const ctx = await browser.newContext({ viewport: { width: 1000, height: 640 } });
    const page = await ctx.newPage(); page.setDefaultTimeout(Number(process.env.PERF_TIMEOUT || 150000));
    page.on('pageerror', e => { console.error('pageerror:', e.message); failed = true; });
    page.on('console', c => { if (c.type() === 'error') step('console error: ' + c.text().slice(0, 200)); });
    page.on('crash', () => { step('PAGE CRASHED'); failed = true; });
    step(`${sceneName}/${tier}: loading`);
    const t0 = Date.now();
    await page.goto(`http://localhost:${port}/?${sc.query}&lowrender&looktier=${tier}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__cb?.qa?.frames > 2, null, { polling: 100 });
    if (sc.query.includes('showcase=')) await page.waitForFunction(() => window.__showcase, null, { polling: 200 });
    if (sc.query.includes('grown=1')) { await page.waitForFunction(() => window.__grown, null, { polling: 200 }); const gr = await page.evaluate(() => window.__grown); if (gr.error) { console.error('grown scene failed: ' + gr.error); failed = true; } else step('grown: ' + JSON.stringify(gr)); await page.waitForTimeout(1500); }
    if (sc.setup) await page.evaluate(sc.setup);
    const loadMs = Date.now() - t0;
    // the camera the probe uses: aerial over the compound (building LOD reads the camera), a few update frames to settle
    await page.evaluate(() => { const cb = window.__cb, c = cb.world.camp; cb.qa.pose = null; cb.cam.target.set(c.x, 0, c.z + 4); cb.cam.yaw = 0.4; cb.cam.pitch = 0.75; cb.cam.radius = 34; });
    await page.evaluate(() => new Promise(ok => { const f0 = window.__cb.qa.frames; const w = () => (window.__cb.qa.frames >= f0 + 8 ? ok() : setTimeout(w, 30)); w(); }));
    // heap: force a GC and let it settle, then take the lowest of a few samples (a reading straight after boot swings by tens of MB with GC timing)
    const m = await page.evaluate(async (drawn) => { window.__cb.world.settleBatches?.(); await new Promise(r => setTimeout(r, 100)); const c = window.__cb.census(); if (drawn && window.__cb.qa.renderNow) { /* two drawn frames, as a played game has: the baked building batches let go of their CPU arrays once they are uploaded (a ?lowrender page never uploads them, so they read as heap that a real game does not hold) */ await window.__cb.qa.renderNow(); await window.__cb.qa.renderNow(); } let heap = Infinity; for (let i = 0; i < 4; i++) { /* a plain gc() leaves the reading swinging by tens of MB with sweep timing on a loaded runner; a synchronous last-resort major GC gives a stable reading (budget unchanged) */ if (window.gc) { try { window.gc({ type: 'major', execution: 'sync', flavor: 'last-resort' }); } catch { window.gc(); } } await new Promise(r => setTimeout(r, 150)); if (performance.memory) heap = Math.min(heap, performance.memory.usedJSHeapSize / 1048576); } return { ...c, why: window.__cb.world.batchWhy?.() ?? {}, heapMB: Number.isFinite(heap) ? heap : 0, showcaseMs: window.__showcaseMs ?? 0, problems: window.__showcase?.problems?.length ?? 0 }; }, !args.includes('--lowheap'));
    await ctx.close();
    if (tier === 'low') { m.shadowTriangles = 0; m.shadowCasters = 0; }   // (no shadow pass at Low)
    const lim = sc.tiers[tier] ?? {};
    const checks = ['drawCalls', 'triangles', 'shadowTriangles', 'shadowCasters', 'heapMB'].map(k => ({ k, v: m[k], max: lim[k], bad: lim[k] != null && m[k] > lim[k] }));
    if (lim.loadMsFail != null && loadMs > lim.loadMsFail) checks.push({ k: 'loadMs', v: loadMs, max: lim.loadMsFail, bad: true });
    if (m.problems) checks.push({ k: 'showcaseProblems', v: m.problems, max: 0, bad: true });
    rows.push({ scene: sceneName, tier, loadMs, boxLoad: +(await import('node:os')).loadavg()[0].toFixed(2), ...Object.fromEntries(checks.map(c => [c.k, Math.round(c.v)])) });
    const bad = checks.filter(c => c.bad);
    console.log(`${sceneName}/${tier}: calls ${m.drawCalls} tris ${m.triangles} (${(m.triangles / 1000).toFixed(0)}k) shadowTris ${m.shadowTriangles} (${(m.shadowTriangles / 1000).toFixed(0)}k) casters ${m.shadowCasters} heap ${m.heapMB.toFixed(2)}MB load ${loadMs}ms (box load ${(await import('node:os')).loadavg()[0].toFixed(1)}, script ${Math.round(m.showcaseMs)}ms)`
      + (bad.length ? '  OVER BUDGET: ' + bad.map(c => `${c.k} ${Math.round(c.v)} > ${c.max}`).join(', ') : '  ok'));
    if (showCats) { const why = m.why ?? {}; console.log('  not batched: ' + Object.entries(why).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `${v}x ${k}`).join(' ;; ')); }
    if (showCats) {
      const CAT = [['buildings', /^building/], ['fences, walls, gates', /perimeter|Group>(walls|retaining|gate|fence|wall)|^walls|retaining|gate/i], ['people and animals', /family|bunker-folk|dogs|cats|livestock|wildlife|fleet|^truck/], ['trees and plants', /forest|regional_trees|willow|sagebrush|ground_cover|plants|shrub|farTrees|orchard|overgrowth/], ['water', /stream|water_|regional_water|lake|pond|flood/i], ['terrain and sky', /^terrain|^sky|ridges|rocks|cliff|snow_drifts/], ['paths and roads', /paths|road|county/i], ['fx and weather', /smoke|fire|weather|battle|felt|beacons|breath|contact_shadows|lived_in|stock_tank|foodShelves|regional_props|night|glow/i]];
      const cats = {}; for (const [k, v] of Object.entries(m.byLabel)) { const c = (CAT.find(([, re]) => re.test(k)) ?? ['other'])[0]; (cats[c] ??= { calls: 0, tris: 0, casters: 0, labels: [] }); cats[c].calls += v.calls; cats[c].tris += v.tris; cats[c].casters += v.casters; if (v.calls) cats[c].labels.push(k); }
      console.log('  categories: ' + Object.entries(cats).sort((a, b) => b[1].calls - a[1].calls).map(([k, v]) => `${k} ${v.calls}c ${(v.tris / 1000).toFixed(0)}k ${v.casters}s`).join(' | '));
      console.log('  other/unsorted labels: ' + (cats.other?.labels ?? []).join(', '));
      if (Object.keys(m.byKind ?? {}).length) console.log('  byKind (own draw calls): ' + Object.entries(m.byKind).sort((a, b) => b[1].calls - a[1].calls).map(([k, v]) => `${k}[${v.objects}o ${v.calls}c]`).join(' '));
    }
    if (showCats) { console.log('  byLabel: ' + Object.entries(m.byLabel).sort((a, b) => b[1].calls - a[1].calls).map(([k, v]) => `${k}[${v.objects}o ${v.calls}c ${(v.tris / 1000).toFixed(0)}k ${v.casters}s]`).join(' ')); console.log('  byLayer (inside buildings): ' + Object.entries(m.byLayer).sort((a, b) => b[1].calls - a[1].calls).map(([k, v]) => `${k}[${v.calls}c ${(v.tris / 1000).toFixed(0)}k ${v.casters}s]`).join(' ')); }
    if (showTop) console.log('  top: ' + (m.top ?? []).slice(0, 8).map(t => `${t.label}[${t.calls}c ${(t.tris / 1000).toFixed(0)}k]`).join(' '));
    if (bad.length && !printOnly) failed = true;
  }
} finally { await browser.close(); srv.kill(); }
if (opt('--json', '')) (await import('node:fs')).writeFileSync(opt('--json', ''), JSON.stringify({ when: new Date().toISOString(), rows }, null, 1));
process.exit(failed ? 1 : 0);
