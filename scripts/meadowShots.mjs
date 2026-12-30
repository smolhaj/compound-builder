/**
 * The ground itself (ground190): the near meadow at eye level with a person, the feet, a steep bank near the house, the end of a built drive, and the place from above.
 *   flock /tmp/cb.lock timeout 900 node scripts/meadowShots.mjs <outDir> [port]
 * env: REGIONS=mountain_west.1,desert.0 (region.listing)  TIERS=medium  VIEWS=meadow,feet,bank,bankup,drive,above,high  HOUR=10  DOY=165  SEED=2  VP=1280x800
 *      ROOT=<another checkout> (before / after: the poses come from the ground, so they are the same)  Q=<extra query>  CENSUS=1 (print what the cover draws)
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { setSeasonDay } from './seasonQa.mjs';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const [out = '/tmp/meadow', port = '5992'] = process.argv.slice(2), E = process.env, list = (k, d) => (E[k] ?? d).split(',').filter(Boolean);
mkdirSync(out, { recursive: true });
const [width, height] = (E.VP ?? '1280x800').split('x').map(Number), t0 = Date.now(), log = (...a) => console.log(`${Math.round((Date.now() - t0) / 1000)}s`, ...a);
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', port, '--strictPort'], { cwd: E.ROOT, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  for (const place of list('REGIONS', 'mountain_west.1')) for (const tier of list('TIERS', 'medium')) {
    const ctx = await browser.newContext({ viewport: { width, height } }), page = await ctx.newPage();
    page.setDefaultTimeout(240000);
    page.on('pageerror', e => log('PAGEERROR', e.message.slice(0, 300)));
    page.on('console', m => { if (m.type() === 'error') log('console', m.text().slice(0, 1200)); });
    await ctx.addInitScript(q => localStorage.setItem('cb.quality', q), tier);
    await page.goto(`http://localhost:${port}/?clean&seed=${E.SEED ?? 2}&listing=${place}&lowrender=1&looktier=${tier}${E.Q ? '&' + E.Q : ''}`);
    await page.waitForFunction(() => window.__cb?.world && window.__cb.qa?.frames > 3);
    await page.evaluate(() => { const { game, store } = window.__cb; game.getState().setSpeed(0); store.getState().setWeatherMode('clear'); });
    await setSeasonDay(page, +(E.DOY ?? 165), { tod: +(E.HOUR ?? 10) });
    if (list('VIEWS', 'meadow').includes('drive')) await page.evaluate(() => window.__cb.world.setDrive(true));
    for (const view of list('VIEWS', 'meadow,feet,bank,drive,above')) {
      const ok = await page.evaluate(v => {
        const { qa, world } = window.__cb, c = world.camp, gy = (x, z) => world.groundAt(x, z);
        if (v === 'above' || v === 'high') { const r = v === 'high' ? 30 : 12; qa.pose = { x: c.x + r, z: c.z + r * 0.8, y: gy(c.x, c.z) + r * 1.4, lx: c.x, ly: gy(c.x, c.z), lz: c.z }; return true; }
        if (v === 'drive') {
          const d = world.access.drive, e = d[d.length - 1]; let i = d.length - 1; while (i > 0 && Math.hypot(d[i][0] - e[0], d[i][1] - e[1]) < 1.6) i--;
          const [x, z] = d[i], l = Math.hypot(e[0] - x, e[1] - z) || 1, nx = -(e[1] - z) / l, nz = (e[0] - x) / l, ex = x + nx * 1.5, ez = z + nz * 1.5;
          qa.pose = { x: ex, z: ez, y: gy(ex, ez) + 0.5, lx: (x + e[0]) / 2, ly: gy(x, z), lz: (z + e[1]) / 2 }; return true;
        }
        if (v.startsWith('bank')) {
          // ground near 1 : 1.2 within 40 units of the camp, looked at from below it
          let best = null;
          for (let a = 0; a < 64; a++) for (let r = 5; r < 45; r += 0.7) {
            const x = c.x + Math.cos(a * Math.PI / 32) * r, z = c.z + Math.sin(a * Math.PI / 32) * r, gx = (gy(x + 0.5, z) - gy(x - 0.5, z)), gz = (gy(x, z + 0.5) - gy(x, z - 0.5)), g = Math.hypot(gx, gz);
            if (world.stream?.depthAt?.(x, z) > 0) continue;
            if (g > 1.1) continue;   // (a bank, not a cliff)
            if (!best || Math.abs(g - 0.8) < Math.abs(best.g - 0.8)) best = { x, z, g, gx: gx / (g || 1), gz: gz / (g || 1) };
          }
          const b = best, r = v === 'bankup' ? 9 : 2.6, ex = b.x - b.gx * r, ez = b.z - b.gz * r;
          world.qaFigure?.(b.x - b.gx * 1.3 + b.gz * 0.5, b.z - b.gz * 1.3 - b.gx * 0.5);
          qa.pose = { x: ex, z: ez, y: Math.max(gy(ex, ez) + 0.32, v === 'bankup' ? gy(b.x, b.z) + 7 : -1e9), lx: b.x, ly: gy(b.x, b.z), lz: b.z }; return b.g;
        }
        const [ex, ez] = world.openSpotNear(c.x + 7, c.z + 5, 1), ux = -0.86, uz = -0.51;
        world.qaFigure?.(ex + ux * 1.7 + uz * 0.35, ez + uz * 1.7 - ux * 0.35);
        const y = gy(ex, ez) + 0.29;
        qa.pose = v === 'feet' ? { x: ex, z: ez, y, lx: ex + ux * 0.8, lz: ez + uz * 0.8, ly: gy(ex + ux * 0.8, ez + uz * 0.8) } : { x: ex, z: ez, y, lx: ex + ux * 5, lz: ez + uz * 5, ly: y - 0.75 };
        return true;
      }, view);
      for (let i = 0; i < 3; i++) await page.evaluate(() => window.__cb.qa.renderNow());
      await page.evaluate(q => window.__cb.qa.renderFull(q), tier);
      const f = `${out}/${place}-${view}-${tier}.png`; await page.screenshot({ path: f });
      log(f, ok === true ? '' : ok, E.CENSUS ? JSON.stringify(await page.evaluate(() => window.__cb.world.cover?.counts)) : '');
    }
    await ctx.close();
  }
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
