// canopy35 forest-interior frames (derived from macFrames.mjs): the densest woods away from the compound, eye level and looking up, day and dusk. Five stills of the mountain showcase at Medium (day eye with a person, aerial, night,
// forest interior, cabin cutaway), lowrender (drawn on request, sim paused), PNG straight from the canvas. Run it from the tree to measure
// (it serves that tree's source with scripts/vite.shots.config.ts), then compare two output dirs with scripts/pngDiff.mjs.
// (REGION=mountain_west env var picks the region, default pnw; frames spring, springup, fall, fallup, airsummer, airspring, airfall, airwinter added in seasons46)
//   node scripts/canopyShots.mjs --out dir [--port 5981] [--q medium|high] [--size 1280x800] [--frames day,up,dusk,duskup,night,nightup,winter,winterup]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5981)), outDir = resolve(opt('--out', 'canopyframes')), q = opt('--q', 'medium');
const [vw, vh] = opt('--size', '1280x800').split('x').map(Number), want = opt('--frames', 'day,up,dusk,duskup').split(',');
mkdirSync(outDir, { recursive: true });
const dist = opt('--dist', '');   // --dist dir: serve a built app with `vite preview` instead of the tree's dev server
const vite = spawn('node', dist ? ['node_modules/vite/bin/vite.js', 'preview', '--outDir', dist, '--port', String(port), '--strictPort'] : ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: vw, height: vh } });
  page.setDefaultTimeout(900000);
  page.on('pageerror', e => console.error('PAGEERROR', e.message));
  await page.goto(`http://localhost:${port}/?lowrender=0.75&clean&seed=7&region=${process.env.REGION||"pnw"}&lot=hillside&lotcut&relief=9&acres=40&lotseed=8&elev=600&showcase=mountain`);
  await page.waitForFunction(() => window.__cb?.qa?.renderNow && window.__showcase, null, { timeout: 900000 });
  const rep = await page.evaluate(() => window.__showcase);
  if (rep.error) { console.error(rep.error); process.exit(2); }
  await page.evaluate(() => { const { game, store } = window.__cb; game.getState().setSpeed(0); store.getState().setTimeOfDay(10); store.getState().setWeatherMode('clear'); store.getState().setSeasonMode('summer'); });
  for (let i = 0; i < 14; i++) { await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(120); }   // (the woods are planted a few chunks a frame)
  const draw = async () => { for (let i = 0; i < 3; i++) await page.evaluate(qq => window.__cb.qa.renderFull(qq), q); };
  const save = async name => { await draw(); const png = await page.evaluate(() => document.querySelector('canvas').toDataURL('image/png')); writeFileSync(`${outDir}/${name}.png`, Buffer.from(png.split(',')[1], 'base64')); console.error('shot', name); };
  const orbit = (r, pitch, yaw, x, z, lift, hour) => page.evaluate(([r, pitch, yaw, x, z, lift, hour]) => { const { world, cam, store } = window.__cb; store.getState().setTimeOfDay(hour); window.__cb.qa.pose = null; world.setEyeView?.(null); cam.target.set(x, world.groundAt(x, z) + lift, z); cam.radius = r; cam.pitch = pitch; cam.yaw = yaw; }, [r, pitch, yaw, x, z, lift, hour]);
  const camp = await page.evaluate(() => { const c = window.__cb.world.camp; return { x: c.x, z: c.z }; });
  await page.evaluate(() => {
    const cb = window.__cb, W = cb.world, c = W.camp, ts = W.treeSpecs.filter(t => Math.hypot(t.x - c.x, t.z - c.z) > 30); let best = null, bn = -1;
    for (let i = 0; i < ts.length; i += 7) { let n = 0; for (const u of ts) if (Math.hypot(u.x - ts[i].x, u.z - ts[i].z) < 3) n++; if (n > bn) { bn = n; best = ts[i]; } }
    window.__spot = best;
  });
  const pose = (up, hour) => page.evaluate(([up, hour]) => {
    const cb = window.__cb, W = cb.world, g = W.groundAt, best = window.__spot, [cx, cz] = W.openSpotNear(best.x + 1.2, best.z, 0.2);
    cb.store.getState().setTimeOfDay(hour);
    cb.qa.pose = up ? { x: cx, y: g(cx, cz) + 0.16, z: cz, lx: cx - 1.0, ly: g(cx, cz) + 0.16 + 1.4, lz: cz + 0.4, fov: 70 } : { x: cx, y: g(cx, cz) + 0.22, z: cz, lx: best.x - 1.5, ly: g(best.x, best.z) + 0.3, lz: best.z + 0.6, fov: 70 };
  }, [up, hour]);
  const F = { day: [false, 11], up: [true, 11], dusk: [false, 18.3], duskup: [true, 18.3], night: [false, 23.5], nightup: [true, 23.5], winter: [false, 11, 'winter'], winterup: [true, 11, 'winter'], spring: [false, 11, 'spring'], springup: [true, 11, 'spring'], fall: [false, 11, 'fall'], fallup: [true, 11, 'fall'] };
  const AIR = { airsummer: 'summer', airspring: 'spring', airfall: 'fall', airwinter: 'winter' };
  const personPose = hour => page.evaluate(hour => { const cb = window.__cb, W = cb.world, g = W.groundAt, ps = W.family.positions(); if (!ps.length) throw new Error('no people drawn'); const p = ps[0]; const [cx, cz] = W.openSpotNear(p.x + 0.9, p.z + 0.9, 0.2); cb.store.getState().setTimeOfDay(hour); cb.qa.pose = { x: cx, y: g(cx, cz) + 0.22, z: cz, lx: p.x, ly: g(p.x, p.z) + 0.16, lz: p.z, fov: 55 }; }, hour);
  for (const k of want) {
    if (AIR[k]) { await page.evaluate(sn => window.__cb.store.getState().setSeasonMode(sn), AIR[k]); const sp = await page.evaluate(() => ({ x: window.__spot.x, z: window.__spot.z })); await orbit(34, 0.75, 0.6, sp.x, sp.z, 0, 8); await save(k); continue; }
    if (k === 'person') { await page.evaluate(() => window.__cb.store.getState().setSeasonMode('summer')); await personPose(10); await save(k); continue; } const [up, hour, season = 'summer'] = F[k]; await page.evaluate(sn => window.__cb.store.getState().setSeasonMode(sn), season); await pose(up, hour); await save(k); }
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
