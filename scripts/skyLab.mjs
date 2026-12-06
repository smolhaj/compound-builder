/**
 * Sky palette lab (gfx-light-1): apply palette variants in the page and shoot each, to tune colors in one load.
 *   node scripts/skyLab.mjs --hour 12.5 --palette day --variants '[{"zenith":[.03,.12,.46],"horizonAnti":[.3,.46,.78]}]' --out /tmp/x [--yaw 0.5]
 * Always ?lowrender, shots at Medium via renderFull.
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5521)), outDir = resolve(opt('--out', '/tmp/claude-0/gfx/light/lab'));
const hour = Number(opt('--hour', 12.5)), pal = opt('--palette', 'day'), yaw = Number(opt('--yaw', 0.8));
const variants = JSON.parse(opt('--variants', '[{}]'));
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-dev-shm-usage'] });
const page = await browser.newPage({ viewport: { width: 1000, height: 620 } });
page.setDefaultTimeout(300000);
page.on('pageerror', e => console.error('PAGEERROR', e.message));
try {
  await page.goto(`http://localhost:${port}/?lowrender&clean&seed=7&region=plains`);
  await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 300000 });
  await page.evaluate(([hour, yaw]) => {
    const cb = window.__cb; cb.game.getState().setSpeed(0); cb.store.getState().setQuality('medium');
    const s = cb.store.getState(); s.setWeatherMode('clear'); s.setSeasonMode('summer'); s.setDayOfYear(226); s.setTimeOfDay(hour);
    const c = cb.world.camp; const [ex, ez] = cb.world.openSpotNear(c.x, c.z + 12, 0.8);
    const sd = cb.ws._sunDir; cb.cam.placeEye(ex, ez, ex + Math.sin(yaw) * 20, ez + Math.cos(yaw) * 20, 0.35);
  }, [hour, yaw]);
  if (opt('--weather', null)) await page.evaluate(([hour, mode]) => { const cb = window.__cb; cb.qa.weather = true; cb.store.getState().setWeatherMode(mode); for (let i = 0; i < 16; i++) cb.weather.sim.update(5, 'summer', hour, mode); cb.valley?.snap?.(); }, [hour, opt('--weather', 'clear')]);
  await page.waitForTimeout(1500);
  const mod = '/src/engine/world/sky/ProceduralSky.ts';
  const orig = await page.evaluate(async ([mod, pal]) => { const m = await import(mod); const p = m.SKY_PALETTES[pal]; const o = {}; for (const k of Object.keys(p)) o[k] = typeof p[k] === 'number' ? p[k] : [p[k].r, p[k].g, p[k].b]; window.__orig = o; return o; }, [mod, pal]);
  if (opt('--weather', null)) console.log('WX', JSON.stringify(await page.evaluate(() => window.__cb.ws._weather)));
  for (let i = 0; i < variants.length; i++) {
    await page.evaluate(async ([mod, pal, v, orig, hour]) => {
      const m = await import(mod); const p = m.SKY_PALETTES[pal];
      for (const k of Object.keys(orig)) { if (typeof orig[k] === 'number') p[k] = v[k] ?? orig[k]; else p[k].setRGB(...(v[k] ?? orig[k])); }
      window.__cb.ws.updateDayNight(hour); if (window.__probeWx) console.log(JSON.stringify(window.__cb.ws._weather));
      await window.__cb.qa.renderFull('medium');
    }, [mod, pal, variants[i], orig, hour]);
    await page.waitForTimeout(200);
    const f = `${outDir}/${pal}-${hour}-v${i}.png`; await page.screenshot({ path: f }); console.log(f);
  }
} catch (e) { console.error('ERR', e.message); }
await browser.close(); vite.kill(); process.exit(0);
