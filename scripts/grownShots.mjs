/**
 * Same-pose before / after frames for the building batches (game/buildkit/buildingBatch.ts) on the grown homestead (game/grownScene.ts): batching off
 * (what every building drew before), batching off again (the noise floor between two frames of the same state), batching on, at each pose and hour.
 * Prints the draw calls of each and the pixel difference (mean and max absolute difference per channel, and the share of pixels over 8/255):
 * off vs off is the renderer's own noise, off vs on is the batches'.
 *   flock /tmp/cb.lock node scripts/grownShots.mjs --out /tmp/claude-0/townperf98/frames [--times 12,22] [--views air,mid,eye] [--q medium] [--url 'clean&seed=7&region=appalachia&lot=bench&relief=4&acres=80&lotseed=8&elev=400&grown=1']
 */
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const out = resolve(opt('--out', '/tmp/claude-0/townperf98/frames')), q = opt('--q', 'medium'), port = Number(opt('--port', 5461));
const times = opt('--times', '12,22').split(',').map(Number), views = opt('--views', 'air,mid,eye').split(',');
const query = opt('--url', 'clean&seed=7&region=appalachia&lot=bench&relief=4&acres=80&lotseed=8&elev=400&grown=1');
mkdirSync(out, { recursive: true });
setTimeout(() => { console.error('watchdog'); try { vite.kill(); } catch { /* not started */ } process.exit(2); }, 3600000).unref();
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => /localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, '')) && ok()); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const rows = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } }); page.setDefaultTimeout(600000);
  page.on('console', m => { if (m.type() === 'error') console.error('console', m.text().slice(0, 300)); });
  page.on('pageerror', e => console.error('PAGEERROR', e.message));
  await page.goto(`http://localhost:${port}/?${query}`);   // (the live render loop, not ?lowrender: renderFull builds every building again, and a building just built has no wear until the next frame)
  await page.waitForFunction(() => window.__cb?.qa && window.__grown);
  console.error('grown', JSON.stringify(await page.evaluate(() => window.__grown)));
  await page.evaluate(q => { const { game, store } = window.__cb; game.getState().setSpeed(0); store.getState().setWeatherMode('clear'); store.getState().setSeasonMode('summer'); store.getState().setQuality(q); }, q);
  const settle = async n => { const f0 = await page.evaluate(() => window.__cb.qa.frames); await page.waitForFunction(([f0, n]) => window.__cb.qa.frames >= f0 + n, [f0, n], { polling: 100 }); };
  await settle(25);
  const S = await page.evaluate(() => { const cb = window.__cb, g = cb.game.getState().game, w = cb.world; const h = g.structures.find(s => s.kind === 'log_house') ?? g.structures[0]; return { x: h.x, z: h.z, cx: w.camp.x, cz: w.camp.z }; });
  const poses = {
    air: () => page.evaluate(({ cx, cz }) => { const { cam } = window.__cb; window.__cb.qa.pose = null; cam.target.set(cx, 0, cz); cam.yaw = 0.4; cam.pitch = 0.75; cam.radius = 60; }, S),
    mid: () => page.evaluate(({ cx, cz }) => { const { cam } = window.__cb; window.__cb.qa.pose = null; cam.target.set(cx, 0, cz + 4); cam.yaw = 0.4; cam.pitch = 0.75; cam.radius = 34; }, S),
    // wear-heavy close poses (the batch wear table must give each source its own weathering): a year-15 log house and a painted house, eye level, 3 units off the wall
    logh: () => page.evaluate(() => { const { world, game } = window.__cb, h = game.getState().game.structures.find(s => s.kind === 'log_house'), gr = world.groundAt, ex = h.x + 2.2, ez = h.z + 3.2; window.__cb.qa.pose = { x: ex, y: gr(ex, ez) + 0.5, z: ez, lx: h.x, ly: gr(h.x, h.z) + 0.3, lz: h.z, fov: 60 }; }),
    paint: () => page.evaluate(() => { const { world, game } = window.__cb, h = game.getState().game.structures.find(s => s.kind === 'cottage') ?? game.getState().game.structures.find(s => s.kind === 'guest_house'), gr = world.groundAt, ex = h.x + 2.2, ez = h.z + 3.2; window.__cb.qa.pose = { x: ex, y: gr(ex, ez) + 0.5, z: ez, lx: h.x, ly: gr(h.x, h.z) + 0.3, lz: h.z, fov: 60 }; }),
    eye: () => page.evaluate(({ x, z }) => { const { world } = window.__cb, gr = world.groundAt, ex = x + 4.2, ez = z + 5.2; window.__cb.qa.pose = { x: ex, y: gr(ex, ez) + 0.5, z: ez, lx: x, ly: gr(x, z) + 0.35, lz: z, fov: 55 }; }, S),
  };
  const shot = async (name) => { await settle(2); const p = `${out}/${name}.png`; await page.screenshot({ path: p }); return p; };
  const calls = () => page.evaluate(() => { const c = window.__cb.census(); return { calls: c.drawCalls, tris: c.triangles, casters: c.shadowCasters, batch: window.__cb.world.batchStats() }; });
  const diff = async (a, b) => {
    const A = readFileSync(a).toString('base64'), B = readFileSync(b).toString('base64');
    return page.evaluate(async ([A, B]) => {
      const load = s => new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.src = 'data:image/png;base64,' + s; });
      const [ia, ib] = await Promise.all([load(A), load(B)]);
      const px = i => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(0, 0, i.width, i.height).data; };
      const da = px(ia), db = px(ib); let sum = 0, max = 0, over = 0, n = da.length / 4;
      for (let i = 0; i < da.length; i += 4) { const d = Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2])); sum += (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2])) / 3; if (d > max) max = d; if (d > 8) over++; }
      return { mean: +(sum / n).toFixed(4), max, over8: +(100 * over / n).toFixed(4) };
    }, [A, B]);
  };
  for (const t of times) {
    await page.evaluate(t => window.__cb.store.getState().setTimeOfDay(t), t);
    await settle(6);
    for (const v of views) {
      await poses[v]();
      const tag = `${v}-${String(t).replace('.', 'h')}`;
      await page.evaluate(() => window.__cb.world.setBatching(false)); await settle(3);
      const c0 = await calls(); const a1 = await shot(`${tag}-off1`); const a2 = null;
      await page.evaluate(() => { window.__cb.world.setBatching(true); window.__cb.world.settleBatches(); }); await settle(4);
      const c1 = await calls(); const b1 = await shot(`${tag}-on`);
      const row = { tag, off: c0, on: c1, batch: await diff(a1, b1) };
      // the same again with everything that moves on its own (trees in the wind, water, smoke, people, animals, weather) hidden, so the noise floor is the renderer's alone
      await page.evaluate(() => { const h = []; window.__cb.ws.scene.children.forEach(c => { if (/^(forest_|regional_trees|willow|sagebrush|smoke|water_|stream|livestock|wildlife|family|weather_|fire_|snow_|roadLife|truck|overgrowth|bunker-folk|battle|regional_water|night_beacons)/.test(c.name || c.userData.type || '') && c.visible) { c.visible = false; h.push(c); } }); window.__stillHidden = h; });
      await page.evaluate(() => window.__cb.world.setBatching(false)); await settle(3);
      const s1 = await shot(`${tag}-still-off1`), s2 = await shot(`${tag}-still-off2`);
      await page.evaluate(() => { window.__cb.world.setBatching(true); window.__cb.world.settleBatches(); }); await settle(4);
      const s3 = await shot(`${tag}-still-on`);
      row.stillNoise = await diff(s1, s2); row.stillBatch = await diff(s1, s3);
      await page.evaluate(() => { for (const c of window.__stillHidden ?? []) c.visible = true; });
      rows.push(row); console.log(JSON.stringify(row));
    }
  }
  writeFileSync(`${out}/grownShots.json`, JSON.stringify(rows, null, 1));
} finally { await browser.close(); vite.kill(); }
