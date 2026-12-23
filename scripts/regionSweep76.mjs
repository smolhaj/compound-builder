/**
 * Region sweep 76: per region, 5 views (aerial, eye with person, farm/crop-pasture, creek, forest edge) x 3 looks (noon summer, dusk, winter day).
 *   flock /tmp/cb.lock node scripts/regionSweep76.mjs --regions pnw,plains --out /tmp/claude-0/regions76/frames --port 5821 [--size 1280x800] [--looks noon,dusk,winter] [--views aerial,eye,farm,water,forest]
 * Seasons go through seasonQa.setSeasonDay (reads the drawn season back).
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { setSeasonDay } from './seasonQa.mjs';
import { hideTreesNear, restoreTrees } from './lotQaEye.mjs';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5821)), outDir = resolve(opt('--out', '/tmp/claude-0/regions76/frames'));
const regions = opt('--regions', 'mountain_west').split(',');
const views = opt('--views', 'aerial,eye,farm,water,forest').split(',');
const [W, H] = opt('--size', '1280x800').split('x').map(Number);
const quality = opt('--quality', 'high');
const hide = opt('--hide', '').split(',').filter(Boolean);   // QA only: world layers hidden for the frame (sage, willow, cover), to tell which layer a colour belongs to
const LOOKS = { noon: { tod: 12.5, doy: 196 }, dusk: { tod: 19.3, doy: 196 }, winter: { tod: 12, doy: 20 }, spring: { tod: 12.5, doy: 110 }, fall: { tod: 12.5, doy: 290 }, falldusk: { tod: 18.2, doy: 290 } };
const looks = opt('--looks', 'noon,dusk,winter').split(',');
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.setDefaultTimeout(300000);
page.on('pageerror', e => console.error('PAGEERROR', e.message));
const POSE = {
  aerial: () => { const { world, cam } = window.__cb, h = world.home, cx = (h.x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2; cam.target.set(cx, world.groundAt(cx, cz), cz); cam.radius = Math.max(h.x1 - h.x0, h.z1 - h.z0) * 0.95 + 18; cam.pitch = 0.78; cam.yaw = 0.5; return 'ok'; },
  eye: () => { const { world, cam } = window.__cb, c = world.camp; const p = world.family.positions()[0] ?? { x: c.x, z: c.z }; const [ex, ez] = world.openSpotNear(p.x - 2.6, p.z + 1.4, 0.8); cam.placeEye(ex, ez, p.x, p.z, 0.45); return JSON.stringify({ ax: ex, az: ez, bx: p.x, bz: p.z }); },
  farm: () => { const { world, cam } = window.__cb, f = world.farms[0]; if (!f) return 'none'; const tx = f.x + Math.cos(f.rot) * 20, tz = f.z + Math.sin(f.rot) * 20; cam.target.set(tx, world.groundAt(tx, tz), tz); cam.radius = 46; cam.pitch = 0.42; cam.yaw = 1.0; return 'ok'; },
  // Farmland 83: eye level at the neighbor's paddock fence, looking along the fence into the home field
  farmeye: () => { const { world, cam } = window.__cb, f = world.farms[0]; if (!f) return 'none'; const c = Math.cos(f.rot), sn = Math.sin(f.rot); const W = (lx, lz) => [f.x + lx * c + lz * sn, f.z - lx * sn + lz * c]; const [ex, ez] = W(10.5, -5.5), [tx, tz] = W(14, 14); cam.placeEye(ex, ez, tx, tz, 0.45); return 'ok'; },
  // regions112: free pose, view 'at:dx,dz,radius,pitch,yaw' = offset from camp
  creekeye: () => { const { world, cam } = window.__cb, c = world.camp, cr = world.parcel.creek; if (!world.parcel.hasStream) return 'none'; const x = c.x + 6, z = cr.zAt(x); const [ex, ez] = world.openSpotNear(x - 4, z + 4.5, 0.8); cam.placeEye(ex, ez, x + 8, cr.zAt(x + 8), 0.45); return JSON.stringify({ ax: ex, az: ez, bx: x + 8, bz: cr.zAt(x + 8) }); },
  water: () => { const { world, cam } = window.__cb, c = world.camp, cr = world.parcel.creek; if (!world.parcel.hasStream) return 'none'; const x = c.x + 4, z = cr.zAt(x); cam.target.set(x, world.groundAt(x, z), z); cam.radius = 22; cam.pitch = 0.32; cam.yaw = 0.9; return 'ok'; },
  forest: () => { const { world, cam } = window.__cb, c = world.camp, P = world.parcel; let best = null; for (let r = 30; r < 240 && !best; r += 6) for (let a = 0; a < 6.28; a += 0.2) { const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r, f = P.natural(x, z).forest, f2 = P.natural(x + 8 * Math.cos(a), z + 8 * Math.sin(a)).forest; if (f < 0.3 && f2 > 0.45) { best = { x, z, a }; break; } } if (!best) return 'none'; const ca = best.a + Math.PI; const [ex, ez] = world.openSpotNear(best.x + Math.cos(ca) * 12, best.z + Math.sin(ca) * 12, 1.2); cam.placeEye(ex, ez, best.x + Math.cos(best.a) * 10, best.z + Math.sin(best.a) * 10, 0.9); return JSON.stringify({ ax: ex, az: ez, bx: best.x + Math.cos(best.a) * 10, bz: best.z + Math.sin(best.a) * 10 }); },
};
try {
  for (const region of regions) {
    await page.goto(`http://localhost:${port}/?lowrender&looktier=high&clean&seed=7&region=${region}`);
    await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 300000 });
    await page.evaluate(q => { const { game, store } = window.__cb; game.getState().setSpeed(0); store.getState().setQuality(q); window.__cb.qa.hideHud?.(true); }, quality);
    for (const ln of looks) {
      const L = LOOKS[ln];
      await page.evaluate(() => { const s = window.__cb.store.getState(); s.setSeasonMode('auto'); s.setWeatherMode('clear'); });
      await setSeasonDay(page, L.doy, { tod: L.tod });
      await page.waitForTimeout(500);
      for (const v of views) {
        await page.evaluate(restoreTrees);
        await page.evaluate(h => { const w = window.__cb.world; for (const k of ['sage', 'willow', 'cover']) if (w[k]) w[k].visible = !h.includes(k); }, hide);
        const r = v.startsWith('at:') ? await page.evaluate(a => { const { world, cam } = window.__cb, c = world.camp; const [dx, dz, rad, pit, yaw] = a; const x = c.x + dx, z = c.z + dz; cam.target.set(x, world.groundAt(x, z), z); cam.radius = rad; cam.pitch = pit; cam.yaw = yaw; return 'ok'; }, v.slice(3).split(':').join(',').split(',').map(Number)) : await page.evaluate(`(${POSE[v].toString()})()`);
        // eye and forest poses: the trunks within 1.6 u of the sight line are hidden for the frame only (a trunk in the lens of a dense wood)
        if (r.startsWith('{')) await page.evaluate(hideTreesNear, { ...JSON.parse(r), r: 1.6 });
        if (r === 'none') { console.log(`${region}-${ln}-${v} SKIP none`); continue; }
        await page.evaluate(q => window.__cb.qa.renderFull(q), quality);
        await page.waitForTimeout(200);
        const f = `${outDir}/${region}-${ln}-${v.replace(/[:,]/g, '_')}.png`;
        await page.screenshot({ path: f }); console.log(f);
      }
    }
  }
} catch (e) { console.error('ERR', e.message); }
await browser.close(); vite.kill();
process.exit(0);
