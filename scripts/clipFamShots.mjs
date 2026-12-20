// Close frames of the clip-family fixes (sills, hydro door, freezer, floodlight lamps, bunker bench, hatch frame).
//   flock /tmp/cb.lock node scripts/clipFamShots.mjs <outDir> <tag> [port] [only=substring]
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const out = process.argv[2], tag = process.argv[3] || 'x', port = Number(process.argv[4] || 5977), only = process.argv[5] || '';
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(900000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  await page.goto(`http://localhost:${port}/?seed=7&clean&lowrender=0.75`);
  await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 300000 });
  await page.evaluate(() => window.__cb.store.getState().setQuality('high'));
  const frames = async (n = 1) => { for (let i = 0; i < n; i++) await page.evaluate(() => window.__cb.qa.renderNow()); };
  await page.evaluate(() => {
    const cb = window.__cb, G = cb.game, c = cb.world.camp; G.getState().setSpeed(0);
    window.__b = {};
    const place = (key, kind, dx, dz, rot = 0, extra = {}) => { const sp = cb.tool.findSpot(kind, c.x + dx, c.z + dz, rot, 8); if (!sp) { console.warn('no spot', key); return; } G.getState().plan(kind, sp[0], sp[1], rot); const s = G.getState().game.structures.at(-1); window.__b[key] = s; };
    place('lodge', 'lodge', -9, -3); place('hydro', 'micro_hydro', 8, -3); place('cellar', 'root_cellar', 8, 4); place('tower', 'watchtower_flood', -3, 7);
    place('corridor', 'bunker_corridor', 1.0, -9.75, 1);
    G.setState(s => {
      const g = structuredClone(s.game);
      for (const st of g.structures) { st.stage = 99; st.done = 0; st.finishedAt = 0; st.supplied = true; if (st.kind === 'lodge') st.furnish = ['kitchen', 'sitting', 'workroom']; }
      g.utilities.lit = ['x'];
      return { game: g };
    });
    cb.store.getState().setHudHidden?.(true);
  });
  await frames(2);
  const pose = (key, e, l, fov = 70) => page.evaluate(([key, e, l, fov]) => { const cb = window.__cb, b = window.__b[key], W = cb.world; const a = W.localToWorld(b.id, ...e), z = W.localToWorld(b.id, ...l); cb.qa.pose = { x: a.x, y: a.y, z: a.z, lx: z.x, ly: z.y, lz: z.z, fov }; }, [key, e, l, fov]);
  const set = js => page.evaluate(js => new Function('cb', js)(window.__cb), js);
  const shot = async name => { if (only && !name.includes(only)) return; await frames(3); await page.evaluate(() => { const cb = window.__cb, p = cb.qa.pose; if (p) cb.ws.camera.position.set(p.x, p.y, p.z); cb.world._litNow = new Set(); cb.world._updateLights(0.3); }); await frames(2); await page.evaluate(() => window.__cb.qa.renderFull('high')); await page.screenshot({ path: `${out}/${tag}-${name}.png` }); console.error('shot', name); };
  await set("cb.store.getState().setUnderground(false); cb.store.getState().setBuildingView('cutaway'); cb.store.getState().setTimeOfDay(12);");
  // lodge sills: fridge and shelf under the left window, counter, fireplace corner
  await pose('lodge', [-0.25, 0.33, -0.05], [-0.9, 0.2, -0.08]); await shot('lodge-sill-fridge');
  await pose('lodge', [-0.25, 0.33, 0.45], [-0.9, 0.2, 0.68]); await shot('lodge-sill-counter');
  await pose('lodge', [0.1, 0.4, -0.55], [-0.62, 0.2, -1.15]); await shot('lodge-sill-fireplace');
  await pose('lodge', [0.3, 0.33, 0.1], [0.91, 0.2, -0.05]); await shot('lodge-sill-washstand');
  // micro hydro door, outside and in
  await set("cb.store.getState().setBuildingView('full');");
  await pose('hydro', [0.5, 0.2, 1.3], [-0.1, 0.1, 0.2]); await shot('hydro-door-out');
  await pose('hydro', [0.9, 0.35, 0.9], [-0.3, 0.1, 0.0]); await shot('hydro-door-out2');
  await set("cb.store.getState().setBuildingView('cutaway');");
  await pose('hydro', [0.2, 0.3, 0.3], [-0.2, 0.1, 0.15]); await shot('hydro-door-in');
  await pose('cellar', [0.0, 0.3, 0.45], [-0.05, 0.1, 0.07]); await shot('cellar-freezer');
  await pose('cellar', [0.35, 0.4, 0.5], [-0.05, 0.05, 0.1]); await shot('cellar-freezer2');
  // floodlight tower lamp heads at night with power
  await set("cb.store.getState().setBuildingView('full'); cb.store.getState().setTimeOfDay(23);");
  await pose('tower', [0.5, 0.75, 0.9], [0.1, 0.76, 0.0], 55); await shot('tower-lamps-night');
  await pose('tower', [0.5, 0.9, 0.5], [0.0, 0.76, 0.0], 40); await shot('tower-lamps-night2');
  await set("cb.store.getState().setTimeOfDay(12);");
  await pose('tower', [0.5, 0.9, 0.5], [0.0, 0.76, 0.0], 40); await shot('tower-lamps-day');
  // bunker corridor bench
  await set("cb.store.getState().setUnderground(true); cb.ws.outdoorLight = 0.04;");
  await pose('corridor', [0.0, 0.25, -0.4], [0.17, 0.1, 0.0], 80); await shot('corridor-bench');
  await pose('corridor', [-0.1, 0.22, -0.3], [0.2, 0.05, 0.05], 70); await shot('corridor-bench2');
} finally { await browser.close(); vite.kill(); }
