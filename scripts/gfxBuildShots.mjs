/**
 * Buildings / materials / props graphics pass: runs a SETS entry from shotSets.mjs (default gfxbuild) on a built dist (vite preview) with
 * ?lowrender (draws on request only, so a slow software-GL box does not crash), full pipeline per frame.
 *   npx vite build --outDir /tmp/cb-dist-x
 *   node scripts/gfxBuildShots.mjs --dist /tmp/cb-dist-x --out /tmp/shots [--set gfxbuild] [--only barn] [--q high] [--port 5440]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const dist = opt('--dist'), outDir = resolve(opt('--out', 'shots/gfxbuild')), setName = opt('--set', 'gfxbuild'), only = opt('--only', null), qual = opt('--q', 'high'), port = Number(opt('--port', 5440));
if (!dist) { console.error('--dist <built outDir> is required'); process.exit(1); }
mkdirSync(outDir, { recursive: true });
const { SETS } = await import('./shotSets.mjs');
const shots = (SETS[setName] ?? []).filter(s => !only || s.name.includes(only));
const vite = spawn('node', ['node_modules/vite/bin/vite.js', 'preview', '--outDir', dist, '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: Number(opt('--w', 1280)), height: Number(opt('--h', 800)) } });
page.setDefaultTimeout(1500000);
page.on('pageerror', e => console.error('PAGEERROR', e.message));
try {
  await page.goto(`http://localhost:${port}/?lowrender=1&looktier=${qual}&clean&seed=7`);
  await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 600000 });
  await page.evaluate(q => { const { game, store } = window.__cb; game.getState().setSpeed(0); store.getState().setQuality(q); window.__cb.qa.weather = true; }, qual);
  await page.waitForTimeout(1500);
  let n = 0;
  for (const s of shots) {
    n++;
    await page.evaluate(s => {
      const cb = window.__cb, st = cb.store.getState();
      cb.game.getState().setSpeed(0);
      st.setTimeOfDay(s.time ?? 10); st.setSeasonMode(s.season ?? 'summer'); if (s.doy) st.setDayOfYear(s.doy); st.setWeatherMode(s.weather ?? 'clear');
      cb.qa.pose = null; st.setBuildingView?.('full'); st.setUnderground?.(false);
      const c = s.cam; cb.world.setEyeView?.(null); cb.cam.target.set(c.x, 0, c.z); cb.cam.yaw = c.yaw; cb.cam.pitch = c.pitch; cb.cam.radius = c.radius;
      if (s.setup) new Function('cb', s.setup)(cb);
    }, s);
    for (let i = 0; i < 6; i++) { await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(150); }
    await page.evaluate(q => window.__cb.qa.renderFull(q), qual); await page.waitForTimeout(250);
    await page.evaluate(q => window.__cb.qa.renderFull(q), qual); await page.waitForTimeout(150);
    const file = `${outDir}/${String((SETS[setName] ?? []).indexOf(s) + 1).padStart(2, '0')}-${s.name}.png`;
    await page.screenshot({ path: file });
    console.log(file);
  }
} catch (e) { console.error('ERR', e.message); }
await browser.close(); vite.kill();
process.exit(0);
