/**
 * Region sweep: per region, aerial + eye level (with a person for scale) across times of day, seasons and weather.
 *   flock /tmp/cb.lock node scripts/regionSweep.mjs --regions mountain_west,ozarks --out shots/region-sweep/before --port 5811 [--looks noon,dawn,dusk,night,spring,fall,winter,rain,snow,fog] [--views aerial,eye] [--lot hillside]
 * Always ?lowrender&looktier=high, 1280x800, frames lifted with renderFull('high').
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5811)), outDir = resolve(opt('--out', 'shots/region-sweep'));
const regions = opt('--regions', 'mountain_west').split(',');
const views = opt('--views', 'aerial,eye,road,roadalong,mesa').split(',');
const quality = opt('--quality', 'high');
const seed = opt('--seed', '7');
// look: tod, day of year, season mode, weather mode
const LOOKS = {
  pm: { tod: 15, doy: 200, season: 'summer', mode: 'clear' },
  noon: { tod: 13, doy: 200, season: 'summer', mode: 'clear' },
  dawn: { tod: 6.3, doy: 200, season: 'summer', mode: 'clear' },
  dusk: { tod: 19.2, doy: 200, season: 'summer', mode: 'clear' },
  night: { tod: 23, doy: 200, season: 'summer', mode: 'clear' },
  spring: { tod: 12, doy: 110, season: 'spring', mode: 'clear' },
  fall: { tod: 12, doy: 290, season: 'fall', mode: 'clear' },
  winter: { tod: 12, doy: 20, season: 'winter', mode: 'clear' },
  rain: { tod: 11, doy: 292, season: 'fall', mode: 'rain' },
  snow: { tod: 11, doy: 15, season: 'winter', mode: 'snow' },
  fog: { tod: 7, doy: 288, season: 'fall', mode: 'fog' },
};
const TARGET = {
  clear: { cloud: 0, cumulus: 0.12, cirrus: 0.25, rain: 0, snow: 0, fog: 0, storm: 0, wind: 0.2, wetness: 0, snowCover: 0 },
  rain: { cloud: 0.88, cumulus: 0.15, cirrus: 0, rain: 0.6, snow: 0, fog: 0.3, storm: 0, wind: 0.45, wetness: 0.8, snowCover: 0 },
  snow: { cloud: 0.85, cumulus: 0.1, cirrus: 0, rain: 0, snow: 0.7, fog: 0.25, storm: 0, wind: 0.3, wetness: 0.3, snowCover: 0.9 },
  fog: { cloud: 0.45, cumulus: 0, cirrus: 0, rain: 0, snow: 0, fog: 1, storm: 0, wind: 0.05, wetness: 0.2, snowCover: 0 },
};
const looks = opt('--looks', 'noon,dawn,dusk,night,spring,fall,winter,rain,snow,fog').split(',');
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(300000);
page.on('pageerror', e => console.error('PAGEERROR', e.message));
page.on('console', m => { if (m.type() === 'error') console.error('console:', m.text().slice(0, 200)); });
try {
  for (const region of regions) {
    await page.goto(`http://localhost:${port}/?lowrender&looktier=high&clean&seed=${seed}&region=${region}`);
    await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 300000 });
    await page.evaluate(q => { const { game, store } = window.__cb; game.getState().setSpeed(0); store.getState().setQuality(q); }, quality);
    for (const ln of looks) {
      const L = LOOKS[ln];
      await page.evaluate(p => {
        const cb = window.__cb, s = cb.store.getState();
        cb.qa.weather = p.mode !== 'clear';
        s.setWeatherMode(p.mode); s.setSeasonMode(p.season); s.setDayOfYear(p.doy); s.setTimeOfDay(p.tod);
      }, L);
      await page.waitForTimeout(800);
      await page.evaluate(([m, T, tod]) => { const cb = window.__cb; Object.assign(cb.weather.outputs, T[m]); cb.valley.snap(); }, [L.mode, TARGET, L.tod]);
      await page.waitForTimeout(1500);
      for (const v of views) {
        if (v === 'aerial') await page.evaluate(() => { const { world, cam } = window.__cb, h = world.home, cx = (h.x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2; cam.target.set(cx, world.groundAt(cx, cz), cz); cam.radius = Math.max(h.x1 - h.x0, h.z1 - h.z0) * 0.95 + 18; cam.pitch = 0.78; cam.yaw = 0.5; });
        else if (v === 'road' || v === 'roadalong') await page.evaluate(m => { const { world, cam } = window.__cb, h = world.home, gz0 = (h.z0 + h.z1) / 2; let gz = gz0; for (let d = 0; d < 120; d += 2) { for (const z of [gz0 + d, gz0 - d]) { const ok = [-8, -4, 0, 4, 8, 12].every(o => !world.countyGaps.some(g => z + o > g.z0 - 2 && z + o < g.z1 + 2)); if (ok) { gz = z; d = 999; break; } } } const rx = world.county.x(gz); if (m === 'road') { const [ex, ez] = world.openSpotNear(rx - 1.4, gz - 2, 0.3); if (window.__roadFig?.w !== world) window.__roadFig = { w: world, at: world.qaCountyFigure(gz + 3.2, -0.9) }; cam.placeEye(ex, ez, rx + 0.4, gz + 5, 0.4); } else { cam.placeEye(rx - 0.05, gz - 5, rx + 0.05, gz + 14, 0.35); } }, v);
        else if (v === 'mesa') await page.evaluate(() => { const { world, cam } = window.__cb, h = world.home, cx = (h.x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2; cam.target.set(cx + 40, world.groundAt(cx + 40, cz), cz); cam.radius = 190; cam.pitch = 0.5; cam.yaw = -0.9; });
        else await page.evaluate(() => { const { world, cam } = window.__cb, c = world.camp; const p = world.family.positions()[0] ?? { x: c.x, z: c.z }; const [ex, ez] = world.openSpotNear(p.x - 2.6, p.z + 1.4, 0.8); cam.placeEye(ex, ez, p.x, p.z, 0.45); });
        await page.evaluate(q => window.__cb.qa.renderFull(q), quality);
        await page.waitForTimeout(250);
        const f = `${outDir}/${region}-${ln}-${v}.png`;
        await page.screenshot({ path: f }); console.log(f);
      }
    }
  }
} catch (e) { console.error('ERR', e.message); }
await browser.close(); vite.kill();
process.exit(0);
