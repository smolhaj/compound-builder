/**
 * Which part of a frame do the building batches change: the same eye-level pose with every kind of mesh kept out of the batches in turn.
 *   flock /tmp/cb.lock node scripts/batchDebugShots.mjs --out /tmp/claude-0/townperf98/dbg [--view eye|air] [--time 12]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const out = resolve(opt('--out', '/tmp/claude-0/townperf98/dbg')), port = Number(opt('--port', 5463)), t = Number(opt('--time', 12)), view = opt('--view', 'eye');
mkdirSync(out, { recursive: true });
setTimeout(() => { console.error('watchdog'); process.exit(2); }, 1500000).unref();
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => /localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, '')) && ok()); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } }); page.setDefaultTimeout(600000);
  page.on('pageerror', e => console.error('PAGEERROR', e.message));
  await page.goto(`http://localhost:${port}/?clean&seed=7&region=appalachia&lot=bench&relief=4&acres=80&lotseed=8&elev=400&grown=1`);
  await page.waitForFunction(() => window.__cb?.qa && window.__grown);
  await page.evaluate(t => { const { game, store } = window.__cb; game.getState().setSpeed(0); store.getState().setWeatherMode('clear'); store.getState().setSeasonMode('summer'); store.getState().setQuality('medium'); store.getState().setTimeOfDay(t); }, t);
  const settle = async n => { const f0 = await page.evaluate(() => window.__cb.qa.frames); await page.waitForFunction(([f0, n]) => window.__cb.qa.frames >= f0 + n, [f0, n], { polling: 100 }); };
  await settle(40);
  const S = await page.evaluate(() => { const cb = window.__cb, g = cb.game.getState().game, w = cb.world; const h = g.structures.find(s => s.kind === 'log_house') ?? g.structures[0]; return { x: h.x, z: h.z, cx: w.camp.x, cz: w.camp.z }; });
  if (view === 'eye') await page.evaluate(({ x, z }) => { const { world } = window.__cb, gr = world.groundAt, ex = x + 4.2, ez = z + 5.2; window.__cb.qa.pose = { x: ex, y: gr(ex, ez) + 0.5, z: ez, lx: x, ly: gr(x, z) + 0.35, lz: z, fov: 55 }; }, S);
  else await page.evaluate(({ cx, cz }) => { const { cam } = window.__cb; window.__cb.qa.pose = null; cam.target.set(cx, 0, cz + 4); cam.yaw = 0.4; cam.pitch = 0.75; cam.radius = 34; }, S);
  const shot = async name => { await settle(3); await page.screenshot({ path: `${out}/${view}-${name}.png` }); console.log('shot', name, JSON.stringify(await page.evaluate(() => { const c = window.__cb.census(); const w = window.__cb.world, g = window.__cb.game.getState().game; const h = g.structures.find(s => s.kind === 'log_house'); const b = w._built.get(h.id); const wear = b.group.children.filter(o => o.isMesh && o.geometry.getAttribute('aWear')).map(o => o.name.replace('bldg_', '') + ':' + [...o.geometry.getAttribute('aWear').array].map(v => +v.toFixed(2)).join('/') + (o.layers.mask === 1 ? '' : '@L')); return { calls: c.drawCalls, batch: w.batchStats(), wear: wear.slice(0, 8) }; }))); };
  await page.evaluate(() => window.__cb.world.setBatching(false)); await settle(8); await shot('0-off');
  await page.evaluate(() => window.__cb.world.setBatching(true));
  const V = {
    '1-all': null,
    '2-no-transparent': 'm => m.material.transparent',
    '3-no-wear': 'm => !!m.material.defines && "WEAR" in m.material.defines',
    '4-only-wear': 'm => !(!!m.material.defines && "WEAR" in m.material.defines)',
    '5-no-agewear': 'm => m.material.name === "kit_age_wear"',
    '6-no-glass-glow': 'm => /glass|glow|spill/.test(m.material.name)',
    '7-all-again': null,
    '8-no-transparent-again': 'm => m.material.transparent',
    '9-all-again': null,
  };
  for (const [name, f] of Object.entries(V)) { await page.evaluate(f => window.__cb.world.batchDebug(f ? eval(f) : null), f); await settle(10); await page.evaluate(() => window.__cb.world.settleBatches()); await settle(3); await shot(name); }
} finally { await browser.close(); vite.kill(); }
