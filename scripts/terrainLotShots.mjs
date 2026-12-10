/**
 * Terrain QA (rock wall strips, cliffs, ponds, terraces): per scene an aerial, a cross-section side view, an eye frame chosen by line of sight to the person,
 * and a face frame from the foot. Copy of lotShots.mjs with a scene list.
 *   flock /tmp/cb.lock node scripts/terrainLotShots.mjs --out /tmp/claude-0/terrain [--port 5301] [--only cliff-plateau,canyon] [--tod 14]
 * Always ?lowrender (drawn on request, at Medium through qa.renderFull).
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5301)), outDir = resolve(opt('--out', 'shots/lots'));
const tod = Number(opt('--tod', 14)), only = opt('--only', null)?.split(',');
/** name and the query that shapes the lot */
const SCENES = [
  { name: 'cliff-plateau', q: 'lot=plateau&relief=9&lotseed=3&region=mountain_west' },
  { name: 'cliff-plateau-wing', q: 'lot=plateau&relief=10&lotseed=4&region=mountain_west' },
  { name: 'cliff-mesa', q: 'lot=mesa&relief=10&lotseed=3&region=mountain_west' },
  { name: 'canyon', q: 'lot=canyon_mouth&relief=8&lotseed=3&region=mountain_west' },
  { name: 'gorge', q: 'lot=gorge&relief=8&lotseed=6&region=mountain_west' },
  { name: 'pond-bluff', q: 'lot=bluff&relief=8&lotseed=3&region=mountain_west' },
  { name: 'pond-cove', q: 'lot=lake_cove&relief=8&lotseed=3&region=pnw' },
  { name: 'terrace-hillside', q: 'lot=hillside&relief=9&lotseed=3&lotcreek&lotcut&region=mountain_west' },
  { name: 'terrace-bench', q: 'lot=bench&relief=8&lotseed=5&lotcut&region=mountain_west' },
  { name: 'forest-clearing', q: 'lot=forest_clearing&relief=8&lotseed=2&region=appalachia' },
];
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(240000);
page.on('pageerror', e => console.error('PAGEERROR', e.message));
page.on('console', m => { if (m.type() === 'error') console.error('console', m.text().slice(0, 200)); });
try {
  for (const sc of SCENES) {
    if (only && !only.includes(sc.name)) continue;
    await page.goto(`http://localhost:${port}/?lowrender&clean&seed=7&acres=40&${sc.q}`);
    await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 240000 });
    await page.evaluate(([t]) => { const { game, store } = window.__cb; game.getState().setSpeed(0); store.getState().setQuality('medium'); store.getState().setTimeOfDay(t); }, [tod]);
    await page.waitForTimeout(1500);
    const shot = async name => { await page.evaluate(() => window.__cb.qa.renderFull('medium')); await page.waitForTimeout(300); const f = `${outDir}/${sc.name}-${name}.png`; await page.screenshot({ path: f }); console.log(f); };
    const info = await page.evaluate(() => { const { world } = window.__cb; return { camp: world.camp, tris: world.cliffs.tris, faces: world._faces?.length ?? 0 }; });
    console.log(sc.name, JSON.stringify(info));
    await page.evaluate(() => { const { world, cam } = window.__cb, h = world.home, cx = (h.x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2; cam.target.set(cx, world.groundAt(cx, cz), cz); cam.radius = Math.max(h.x1 - h.x0, h.z1 - h.z0) * 0.95 + 18; cam.pitch = 0.78; cam.yaw = 0.5; });
    await shot('aerial');
    // eye level with a person: the spot is picked by line of sight (no crest or hump between the eye and the person)
    await page.evaluate(() => {
      const { world, cam } = window.__cb, c = world.camp, ps = world.family.positions(), p = ps[0] ?? { x: c.x, z: c.z };
      const eyeH = 0.45;
      let best = null;
      for (let r = 2.6; r <= 6 && !best; r += 1.2) for (let k = 0; k < 16 && !best; k++) {
        const a = 0.9 + k * 0.39, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, [ex, ez] = world.openSpotNear(x, z, 0.8);
        const ey = world.groundAt(ex, ez) + eyeH, py = world.groundAt(p.x, p.z) + 0.2;
        let ok = Math.hypot(ex - p.x, ez - p.z) > 1.5;
        for (let i = 1; i < 12 && ok; i++) { const t = i / 12, y = ey + (py - ey) * t; if (world.groundAt(ex + (p.x - ex) * t, ez + (p.z - ez) * t) > y - 0.03) ok = false; }
        if (ok) best = [ex, ez];
      }
      const [ex, ez] = best ?? world.openSpotNear(p.x - 2.6, p.z + 1.4, 0.8);
      cam.placeEye(ex, ez, p.x, p.z, eyeH);
    });
    await shot('eye');
    await page.evaluate(() => { const { world, cam } = window.__cb, h = world.home, cx = (h.x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2; cam.target.set(cx, world.groundAt(cx, cz), cz); cam.radius = Math.max(h.x1 - h.x0, h.z1 - h.z0) * 0.9 + 14; cam.pitch = 0.28; cam.yaw = 0.9; });
    await shot('side');
    // the face from its foot: a person stands a few steps out from the longest face, the eye looks along the ground at the rock
    const face = await page.evaluate(() => {
      const { world, cam } = window.__cb, f = world._faces ?? [];
      if (!f.length) return false;
      const s = f[Math.floor(f.length / 2)], mx = (s.ax + s.bx) / 2, mz = (s.az + s.bz) / 2;
      const px = mx + s.nx * 1.6, pz = mz + s.nz * 1.6, ex0 = mx + s.nx * 5.2 + s.nz * 1.2, ez0 = mz + s.nz * 5.2 - s.nx * 1.2;
      const [ex, ez] = world.openSpotNear(ex0, ez0, 0.8);
      const pp = world.family.positions(); void pp;
      cam.placeEye(ex, ez, mx, mz, 0.5);
      return [mx, mz, px, pz];
    });
    if (face) { await page.evaluate(() => window.__cb.world.family?.positions?.()); await shot('face'); }
  }
} catch (e) { console.error('ERR', e.message); }
await browser.close(); vite.kill();
process.exit(0);
