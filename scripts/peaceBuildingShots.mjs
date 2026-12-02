/**
 * Peace buildings (schoolroom, grain mill, trade post): eye level with a person and from above, day and night, 1280x800.
 *   flock /tmp/cb.lock node scripts/peaceBuildingShots.mjs --out /tmp/peace [--port 5320] [--only grain_mill]
 * Always ?lowrender (software GL), the same placement path as buildingEyeSweep.mjs.
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
const { chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5320)), outDir = resolve(opt('--out', 'shots/peace-buildings'));
const only2 = opt('--tags', 'day,night').split(',');
const kinds = (opt('--only', 'schoolroom,grain_mill,trade_post,sawmill')).split(',');
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(300000);
page.on('pageerror', e => console.error('PAGEERROR', e.message));
const frame = async (n = 1) => { for (let i = 0; i < n; i++) { await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(200); } };
try {
  await page.goto(`http://localhost:${port}/?lowrender&looktier=high&clean&seed=7`);
  await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 300000 });
  await page.evaluate(() => { const { game, store } = window.__cb; game.getState().setSpeed(0); store.getState().setQuality('high'); store.getState().setWeatherMode('clear'); });
  await page.waitForTimeout(1500);
  for (const kind of kinds) {
    const info = await page.evaluate(async ([kind]) => {
      const cb = window.__cb, G = cb.game, c = cb.world.camp;
      const g = structuredClone(G.getState().game); g.structures = [];
      g.clock.t = 2 * 365 + 150.45; g.clock.ticks = Math.round(g.clock.t / (0.25 / 24));
      G.setState({ game: g });
      let best = null;
      for (const r of [0, 1, 2, 3]) { const sp = cb.tool.findSpot(kind, c.x, c.z, r, 40); if (sp) { best = { sp, r }; break; } }
      if (!best) return { ok: false };
      const cur = structuredClone(G.getState().game);
      cur.structures.push({ id: 'q1', kind, x: best.sp[0], z: best.sp[1], rot: best.r, stage: 99, done: 0, supplied: true, finishedAt: 0 });
      cur.utilities.lit = ['q1'];   // the lamp is on, so the windows glow at night
      G.setState({ game: cur });
      return { ok: true };
    }, [kind]);
    if (!info.ok) { console.error('NOSPOT', kind); continue; }
    for (const [tag, time] of [['day', 14], ['night', 21.1]].filter(([g]) => only2.includes(g))) {
      await page.evaluate(t => window.__cb.store.getState().setTimeOfDay(t), time);
      await frame(3);
      for (const [view, R, pitch, yaw] of [['eye', 2.6, 0.1, 0.5], ['above', 3.4, 0.95, 0.5]]) {
        await page.evaluate(([R, pitch, yaw, view]) => {
          const cb = window.__cb, w = cb.world, st = cb.game.getState().game.structures[0];
          const gy = w.groundAt(st.x, st.z), sx = Math.sin(yaw), cz = Math.cos(yaw);
          w.qaFigure(st.x + sx * R * 0.5 + cz * 0.35, st.z + cz * R * 0.5 - sx * 0.35);
          cb.cam.target.set(st.x, gy + (view === 'eye' ? 0.22 : 0.1), st.z); cb.cam.radius = R; cb.cam.yaw = yaw; cb.cam.pitch = pitch;
        }, [R, pitch, yaw, view]);
        await frame(3);
        const f = `${outDir}/${kind}-${view}-${tag}.png`;
        await page.screenshot({ path: f }); console.error('shot', f);
      }
    }
  }
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
