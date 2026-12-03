/**
 * Meeting hall and clinic: eye level and aerial, day and night, plus close frames (hall flag and notice board, clinic sign).
 *   flock /tmp/cb.lock node scripts/civicShots.mjs --out /tmp/qa/civic [--only meeting_hall,clinic] [--w 1280 --h 800]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
const { chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5351)), outDir = resolve(opt('--out', 'shots/civic')), W = Number(opt('--w', 1280)), H = Number(opt('--h', 800));
const tags = opt('--tags', 'day,night').split(','), viewOnly = opt('--views', '').split(',').filter(Boolean);
const kinds = opt('--only', 'meeting_hall,clinic').split(',');
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.setDefaultTimeout(300000);
page.on('pageerror', e => console.error('PAGEERROR', e.message));
const frame = async (n = 1) => { for (let i = 0; i < n; i++) { await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(200); } };
// views: [name, radius, pitch, yaw, target height, target offset (right, forward) in the building's frame]
const VIEWS = {
  meeting_hall: [['eye', 2.6, 0.1, 0.5], ['above', 3.4, 0.95, 0.5], ['aerial-far', 8, 0.8, 2.2], ['close-flag', 2.2, 0.0, 0.5], ['close-board', 1.4, 0.15, 0.2]],
  clinic: [['eye', 2.6, 0.1, 0.5], ['above', 3.4, 0.95, 0.5], ['aerial-far', 8, 0.8, 2.2], ['close-sign', 1.0, 0.2, 0.4], ['close-sign-above', 1.0, 0.9, 0.4]],
};
try {
  await page.goto(`http://localhost:${port}/?lowrender&looktier=high&clean&seed=7`);
  await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 300000 });
  await page.evaluate(() => { const { game, store } = window.__cb; game.getState().setSpeed(0); store.getState().setQuality('high'); store.getState().setWeatherMode('clear'); });
  await page.evaluate(async () => { window.__kit = (await import('/src/game/buildkit/kit.ts')).KIT; });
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
      cur.utilities.lit = ['q1'];
      G.setState({ game: cur });
      return { ok: true };
    }, [kind]);
    if (!info.ok) { console.error('NOSPOT', kind); continue; }
    for (const [tag, time] of [['day', 14], ['night', 21.1]].filter(([t]) => tags.includes(t))) {
      await page.evaluate(t => window.__cb.store.getState().setTimeOfDay(t), time);
      await frame(3);
      for (const [view, R, pitch, yaw] of VIEWS[kind].filter(v => !viewOnly.length || viewOnly.includes(v[0]))) {
        await page.evaluate(([R, pitch, yaw, view]) => {
          const cb = window.__cb, w = cb.world, st = cb.game.getState().game.structures[0], k = window.__kit[st.kind];
          const gy = w.groundAt(st.x, st.z), sx = Math.sin(yaw), cz = Math.cos(yaw);
          if (!view.startsWith('close')) w.qaFigure(st.x + sx * R * 0.5 + cz * 0.35, st.z + cz * R * 0.5 - sx * 0.35);
          const close = view.startsWith('close');
          let tx = st.x, tz = st.z, ty = gy + (view === 'eye' ? 0.22 : 0.1);
          if (close) {   // rot 0 assumed: front is +z; the flag stands at (hw+0.14, pz), the notice board at (-hw-0.14, pz), the clinic sign at (hw+0.16, pz)
            const hw = k.cellsX * 0.25, pz = k.cellsZ * 0.25 + k.porch;
            const off = { 'close-flag': [hw + 0.14, pz], 'close-board': [-hw - 0.14, pz], 'close-sign': [hw + 0.06, pz], 'close-sign-above': [hw + 0.06, pz] }[view];
            tx += off[0]; tz += off[1]; ty = gy + (view === 'close-flag' ? 0.7 : 0.2);
          }
          cb.cam.target.set(tx, ty, tz); cb.cam.radius = R; cb.cam.yaw = yaw; cb.cam.pitch = pitch;
        }, [R, pitch, yaw, view]);
        await frame(3);
        const f = `${outDir}/${W}-${kind}-${view}-${tag}.png`;
        await page.screenshot({ path: f }); console.error('shot', f);
      }
    }
  }
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
