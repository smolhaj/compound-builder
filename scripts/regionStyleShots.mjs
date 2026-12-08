/**
 * Regional building style (docs/depth/regions.md): a cabin, a farmhouse, a barn and a workshop per region, eye level (a person beside the cabin for scale),
 * from above and wide, in the season of your choice.
 *   flock /tmp/cb.lock timeout 900 node scripts/regionStyleShots.mjs --out /tmp/claude-0/regions/style --regions new_england,desert --doy 200 --tod 14 [--w 1280 --h 800]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5361)), outDir = resolve(opt('--out', 'shots/region-style')), W = Number(opt('--w', 1280)), H = Number(opt('--h', 800));
const regions = opt('--regions', 'new_england,desert,north_woods,mountain_west').split(','), doy = Number(opt('--doy', 200)), tod = Number(opt('--tod', 14)), tag = opt('--tag', 'day');
const season = opt('--season', 'auto'), snow = opt('--snow', '0');
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.setDefaultTimeout(600000);
page.on('pageerror', e => console.error('PAGEERROR', e.message));
const frame = async (n = 2) => { for (let i = 0; i < n; i++) { await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(200); } };
try {
  for (const region of regions) {
    await page.goto(`http://localhost:${port}/?lowrender&looktier=high&clean&seed=7&region=${region}`);
    await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 600000 });
    await page.evaluate(() => { const { game, store } = window.__cb; game.getState().setSpeed(0); store.getState().setQuality('high'); store.getState().setWeatherMode('clear'); });
    await page.waitForTimeout(1500);
    const info = await page.evaluate(async ([doy, tod, season, snow]) => {
      const cb = window.__cb, G = cb.game, c = cb.world.camp, s = cb.store.getState();
      s.setSeasonMode(season); s.setDayOfYear(doy); s.setTimeOfDay(tod);
      if (+snow > 0) { cb.qa.weather = true; s.setWeatherMode('snow'); }
      const g = structuredClone(G.getState().game); g.structures = [];
      G.setState({ game: g });
      const placed = [];
      const kinds = [['timber_cabin', 0, 0], ['farmhouse', 0, 0], ['barn', 0, 0], ['workshop', 0, 0]];
      let ax = c.x, az = c.z;
      for (const [kind] of kinds) {
        let best = null;
        for (const r of [0, 1, 2, 3]) { const sp = cb.tool.findSpot(kind, ax, az, r, 40); if (sp) { best = { sp, r }; break; } }
        if (!best) continue;
        const cur = structuredClone(G.getState().game);
        cur.structures.push({ id: 'q' + placed.length, kind, x: best.sp[0], z: best.sp[1], rot: best.r, stage: 99, done: 0, supplied: true, finishedAt: 0 });
        cur.utilities.lit = cur.structures.map(x => x.id);
        G.setState({ game: cur }); placed.push({ kind, x: best.sp[0], z: best.sp[1] });
      }
      return placed;
    }, [doy, tod, season, snow]);
    console.error(region, JSON.stringify(info));
    await page.waitForTimeout(1500);
    await frame(3);
    const VIEWS = [['eye', 3.0, 0.1, 0.5, 0], ['above', 4.5, 0.9, 0.5, 0], ['wide', 11, 0.62, 2.2, 0], ['eye2', 3.2, 0.12, -0.7, 1]];
    for (const [view, R, pitch, yaw, which] of VIEWS) {
      await page.evaluate(([R, pitch, yaw, view, which]) => {
        const cb = window.__cb, w = cb.world, sts = cb.game.getState().game.structures, st = sts[Math.min(which, sts.length - 1)];
        const gy = w.groundAt(st.x, st.z), sx = Math.sin(yaw), cz = Math.cos(yaw);
        if (view.startsWith('eye')) w.qaFigure(st.x + sx * R * 0.5 + cz * 0.45, st.z + cz * R * 0.5 - sx * 0.45);
        cb.cam.target.set(st.x, gy + (view.startsWith('eye') ? 0.22 : 0.1), st.z); cb.cam.radius = R; cb.cam.yaw = yaw; cb.cam.pitch = pitch;
      }, [R, pitch, yaw, view, which]);
      await frame(3);
      const f = `${outDir}/${region}-${view}-${tag}.png`;
      await page.screenshot({ path: f }); console.error('shot', f);
    }
  }
} catch (e) { console.error('ERR', e.message); }
await browser.close(); vite.kill();
process.exit(0);
