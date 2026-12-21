// Fixed-frame capture for the no-visual-change proof (mac-23): five stills of the mountain showcase at Medium (day eye with a person, aerial, night,
// forest interior, cabin cutaway), lowrender (drawn on request, sim paused), PNG straight from the canvas. Run it from the tree to measure
// (it serves that tree's source with scripts/vite.shots.config.ts), then compare two output dirs with scripts/pngDiff.mjs.
//   node scripts/macFrames.mjs --out dir [--port 5981] [--q medium] [--dist builtDir] [--bake] [--first] [--size 1512x860] (--first: keep the weather as booted and print whether the sky environment exists)
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5981)), outDir = resolve(opt('--out', 'macframes')), q = opt('--q', 'medium');
mkdirSync(outDir, { recursive: true });
const dist = opt('--dist', '');   // --dist dir: serve a built app with `vite preview` instead of the tree's dev server
const vite = spawn('node', dist ? ['node_modules/vite/bin/vite.js', 'preview', '--outDir', dist, '--port', String(port), '--strictPort'] : ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: Number(opt('--size', '1280x800').split('x')[0]), height: Number(opt('--size', '1280x800').split('x')[1]) } });
  page.setDefaultTimeout(900000);
  page.on('pageerror', e => console.error('PAGEERROR', e.message));
  await page.goto(`http://localhost:${port}/?lowrender=0.75&clean&seed=7&region=pnw&lot=hillside&lotcut&relief=9&acres=40&lotseed=8&elev=600&showcase=mountain`);
  await page.waitForFunction(() => window.__cb?.qa?.renderNow && window.__showcase, null, { timeout: 900000 });
  const rep = await page.evaluate(() => window.__showcase);
  if (rep.error) { console.error(rep.error); process.exit(2); }
  await page.evaluate(first => { const { game, store } = window.__cb; game.getState().setSpeed(0); store.getState().setTimeOfDay(10); if (!first) store.getState().setWeatherMode('clear'); store.getState().setSeasonMode('summer'); }, args.includes('--first'));
  // --bake (the old tree only bakes the sky's environment at the first weather or tint change, and a lifted lowrender frame resets its hour guard, so it never does here): the "settled" look players saw in practice
  for (let i = 0; i < 14; i++) { await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(120); }   // (the woods are planted a few chunks a frame)
    // --bake: bake the environment inside every frame, from the sky that frame's updateDayNight just set (a lifted frame resets the old tree's bake guard, and the Low look it drops back to clears the map)
  if (args.includes('--bake')) await page.evaluate(() => { const ws = window.__cb.ws, f = ws.updateDayNight.bind(ws); ws.updateDayNight = t => { f(t); if (!ws.scene.environment && ws._quality !== 'low') ws._updateEnvMap(); }; });
  const draw = async () => { for (let i = 0; i < 3; i++) await page.evaluate(qq => window.__cb.qa.renderFull(qq), q); };
  const save = async name => { await draw(); const png = await page.evaluate(() => document.querySelector('canvas').toDataURL('image/png')); writeFileSync(`${outDir}/${name}.png`, Buffer.from(png.split(',')[1], 'base64')); console.error('shot', name); };
  const orbit = (r, pitch, yaw, x, z, lift, hour) => page.evaluate(([r, pitch, yaw, x, z, lift, hour]) => { const { world, cam, store } = window.__cb; store.getState().setTimeOfDay(hour); window.__cb.qa.pose = null; world.setEyeView?.(null); cam.target.set(x, world.groundAt(x, z) + lift, z); cam.radius = r; cam.pitch = pitch; cam.yaw = yaw; }, [r, pitch, yaw, x, z, lift, hour]);
  const camp = await page.evaluate(() => { const c = window.__cb.world.camp; return { x: c.x, z: c.z }; });
  // 1. day, eye level, a person in frame (a person is ~0.28 tall)
  await page.evaluate(() => { const cb = window.__cb, W = cb.world, g = W.groundAt, ps = W.family.positions(); if (!ps.length) throw new Error('no people drawn'); const p = ps[0]; const [cx, cz] = W.openSpotNear(p.x + 0.9, p.z + 0.9, 0.2); cb.store.getState().setTimeOfDay(10); cb.qa.pose = { x: cx, y: g(cx, cz) + 0.22, z: cz, lx: p.x, ly: g(p.x, p.z) + 0.16, lz: p.z, fov: 55 }; });
  await save('1-day-eye-person');
  // 2. aerial over the compound
  await orbit(40, 0.5, 0.4, camp.x, camp.z, 1, 10); await save('2-aerial');
  // 3. night
  await orbit(24, 0.4, 0.9, camp.x, camp.z, 0.8, 23); await save('3-night');
  // 4. forest interior: the densest spot of the woods away from the compound, eye level
  await page.evaluate(() => { const cb = window.__cb, W = cb.world, g = W.groundAt, c = W.camp, ts = W.treeSpecs.filter(t => Math.hypot(t.x - c.x, t.z - c.z) > 30); let best = null, bn = -1; for (let i = 0; i < ts.length; i += 7) { let n = 0; for (const u of ts) if (Math.hypot(u.x - ts[i].x, u.z - ts[i].z) < 3) n++; if (n > bn) { bn = n; best = ts[i]; } } const [cx, cz] = W.openSpotNear(best.x + 1.2, best.z, 0.2); cb.store.getState().setTimeOfDay(11); cb.qa.pose = { x: cx, y: g(cx, cz) + 0.22, z: cz, lx: best.x - 1.5, ly: g(best.x, best.z) + 0.3, lz: best.z + 0.6, fov: 70 }; });
  await save('4-forest-interior');
  // 5. a cabin or house from above in the cutaway view
  const st = await page.evaluate(() => { const g = window.__cb.game.getState().game; const s = g.structures.find(x => /cabin|house|lodge/.test(x.kind) && !x.unplaced) ?? g.structures[0]; return { x: s.x, z: s.z, kind: s.kind }; });
  console.error('cabin', JSON.stringify(st));
  await orbit(6, 1.0, 0.6, st.x, st.z, 0.3, 14);
  await page.evaluate(() => window.__cb.store.getState().setBuildingView('cutaway'));
  await save('5-cabin-cutaway');
  console.error('environment', await page.evaluate(() => !!window.__cb.ws.scene.environment));
  const progs = await page.evaluate(() => { const r = window.__cb.ws.renderer; r.info.autoReset = false; r.info.reset(); r.render(window.__cb.ws.scene, window.__cb.ws.camera); return { programs: r.info.programs.length, calls: r.info.render.calls }; });
  writeFileSync(`${outDir}/info.json`, JSON.stringify(progs));
  console.error('programs', JSON.stringify(progs));
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
