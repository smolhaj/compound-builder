// Same-pose frames of the mountain showcase for a before/after pixel diff (shader program merging must not change a pixel).
//   node scripts/programFrames.mjs --dist dist --out dir [--tier medium] [--port 4182]
// Writes <out>/<tier>-<pose>.png per pose (day and night, aerial and low); diff two dirs with scripts/programDiff.py (or any image diff).
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const tier = opt('--tier', 'medium'), port = Number(opt('--port', 4182)), out = opt('--out', 'frames');
mkdirSync(out, { recursive: true });
const Q = 'clean&seed=7&region=pnw&lot=hillside&lotcut&relief=9&acres=40&lotseed=8&elev=600&showcase=mountain';
const POSES = [
  { name: 'day-aerial', time: 11, yaw: 0.6, pitch: 0.75, radius: 60 },
  { name: 'day-low', time: 15, yaw: -0.8, pitch: 0.16, radius: 14 },
  { name: 'night-aerial', time: 22.5, yaw: 0.6, pitch: 0.75, radius: 60 },
  { name: 'night-low', time: 21.5, yaw: -0.8, pitch: 0.16, radius: 14 },
];
const srv = spawn('node', ['node_modules/vite/bin/vite.js', 'preview', '--outDir', opt('--dist', 'dist'), '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, no) => { srv.stdout.on('data', d => { if (/localhost:\d+/.test(String(d))) ok(); }); srv.on('exit', c => no(new Error('preview ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(([t]) => { try { localStorage.setItem('cb.quality', t); } catch {} }, [tier]);
  const page = await ctx.newPage(); page.setDefaultTimeout(900000);
  await page.goto(`http://localhost:${port}/?${Q}`, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__cb?.qa, null, { polling: 50 });
  await page.waitForFunction(() => window.__showcase, null, { polling: 200 });
  for (const p of POSES) {
    await page.evaluate(p => {
      const { store, cam, world } = window.__cb, st = store.getState();
      window.__cb.game.getState().setSpeed(0); st.setTimeOfDay(p.time); st.setSeasonMode('auto'); st.setWeatherMode('clear'); window.__cb.qa.pose = null;
      const c = world.camp; cam.target.set(c.x, 0, c.z); cam.yaw = p.yaw; cam.pitch = p.pitch; cam.radius = p.radius;
    }, p);
    // settle: fog, sky and season ease toward the pose's time, so wait until the frame stops drifting (mean of a 160x100 thumbnail moves < 0.15 over 6 frames)
    let prev = null;
    for (let i = 0; i < 25; i++) {
      const f0 = await page.evaluate(() => window.__cb.qa.frames);
      await page.waitForFunction(n => window.__cb.qa.frames >= n, f0 + 6, { polling: 200 });
      const m = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 160; c.height = 100; const x = c.getContext('2d'); x.drawImage(document.querySelector('canvas'), 0, 0, 160, 100); const d = x.getImageData(0, 0, 160, 100).data; let t = 0; for (let k = 0; k < d.length; k += 4) t += d[k] + d[k + 1] + d[k + 2]; return t / (d.length / 4) / 3; });
      if (prev !== null && Math.abs(m - prev) < 0.15 && i >= 2) break;
      prev = m;
    }
    const png = await page.evaluate(() => document.querySelector('canvas').toDataURL('image/png'));
    writeFileSync(`${out}/${tier}-${p.name}.png`, Buffer.from(png.split(',')[1], 'base64')); console.log(p.name);
  }
} finally { await browser.close(); srv.kill(); setTimeout(() => process.exit(0), 200); }
