/**
 * Terrain / vegetation / water look sheet: one region per run, four seasons, aerial + eye level with a person.
 *   flock /tmp/cb.lock node scripts/landShots.mjs --region pnw --out docs/ux/land-look/after [--seasons spring,summer,fall,winter] [--views aerial,eye,water] [--quality high] [--hour 11]
 * Software GL draws on request (?lowrender) at the asked quality tier through qa.renderFull; note the tier in the report.
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const region = opt('--region', 'mountain_west');
const seasons = opt('--seasons', 'spring,summer,fall,winter').split(',');
const views = opt('--views', 'aerial,eye').split(',');
const quality = opt('--quality', 'medium');
const warm = Number(opt('--warm', '60'));
const hour = Number(opt('--hour', '11'));
const port = Number(opt('--port', Number(process.env.LPORT ?? 5977)));
const pre = opt('--pre', '');   // JS run in the page (with `cb`) after the pose is set, e.g. to hide a layer for a bisect
const tag = opt('--tag', '');
const outDir = resolve(opt('--out', 'docs/ux/land-look'));
const DOY = { spring: 110, summer: 200, fall: 290, winter: 20 };
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--disable-dev-shm-usage', '--in-process-gpu', '--num-raster-threads=1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const t0 = Date.now(); const lap = m => console.error(`[${Math.round((Date.now() - t0) / 1000)}s] ${m}`);
try {
  const page = await browser.newPage({ viewport: { width: Number(opt('--w', 1280)), height: Number(opt('--h', 800)) } });
  page.setDefaultTimeout(900000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  page.on('console', m => { if (m.type() === 'error') console.error('console:', m.text().slice(0, 300)); });
  await page.goto(`http://localhost:${port}/?seed=7&clean&lowrender=1&looktier=${quality}&region=${region}&acres=40&lotseed=8`);
  await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 1200000 });
  const frames = async k => { const f0 = await page.evaluate(() => window.__cb.qa.frames); await page.waitForFunction(x => window.__cb.qa.frames >= x, f0 + k, { polling: 200 }); };
  const sp = await page.evaluate(() => {
    const cb = window.__cb, c = cb.world.camp;
    cb.game.getState().setSpeed(0);
    cb.store.getState().setWeatherMode('clear');
    const [fx, fz] = cb.world.openSpotNear(c.x + 3, c.z + 4, 0.3); cb.world.qaFigure(fx, fz);
    cb.store.getState().setHudHidden?.(true);
    return { x: c.x, z: c.z, fx, fz };
  });
  let warmed = false;
  for (const season of seasons) {
    await page.evaluate(([s, h, d]) => { const st = window.__cb.store.getState(); st.setTimeOfDay(h); st.setSeasonMode(s); st.setDayOfYear?.(d); }, [season, hour, DOY[season]]);
    for (const view of views) {
      await page.evaluate(([v, sp]) => {
        const cb = window.__cb, gr = cb.world.groundAt;
        if (v === 'eye') { const x = sp.fx + 3.5, z = sp.fz + 5; cb.qa.pose = { x, y: gr(x, z) + 0.34, z, lx: sp.fx, ly: gr(sp.fx, sp.fz) + 0.16, lz: sp.fz, fov: 66 }; }
        else if (v === 'far') { const x = sp.x - 14, z = sp.z + 16; cb.qa.pose = { x, y: gr(x, z) + 0.5, z, lx: sp.x + 20, ly: gr(sp.x, sp.z) + 1.4, lz: sp.z - 12, fov: 70 }; }
        else if (v === 'water') { const p = cb.world.parcel; const cz = p.creek.zAt(sp.x); const x = sp.x, z = cz + 3; cb.qa.pose = { x, y: gr(x, z) + 0.36, z, lx: x + 5, ly: gr(x, cz), lz: p.creek.zAt(x + 5), fov: 66 }; }
        else { cb.qa.pose = null; cb.cam.target.set(sp.x, 0, sp.z); cb.cam.radius = 80; cb.cam.pitch = 0.55; cb.cam.yaw = 0.8; }
      }, [view, sp]);
      if (pre) await page.evaluate(js => new Function('cb', js)(window.__cb), pre);
      await frames(warmed ? 8 : warm); warmed = true;
      await page.evaluate(q => window.__cb.qa.renderFull(q), quality);
      const f = `${outDir}/${region}-${season}-${view}${tag}.png`; await page.screenshot({ path: f }); lap(f);
    }
  }
} catch (e) { console.error('ERR', e.message); }
await browser.close(); vite.kill(); process.exit(0);
