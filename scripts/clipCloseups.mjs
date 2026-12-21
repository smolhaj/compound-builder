/**
 * Close-up cutaway frames of single spots in a lodge with the kitchen kit (clip audit: is a stove clear of its shelf, a fridge of its wall?).
 *   flock /tmp/cb.lock node scripts/clipCloseups.mjs --out /tmp/claude-0/clip [--port 5996]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5996)), outDir = resolve(opt('--out', '/tmp/claude-0/clip'));
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(900000);
  await page.goto(`http://localhost:${port}/?clean&lowrender=0.75&seed=7`);
  await page.waitForFunction(() => window.__cb?.qa?.renderFull);
  await page.evaluate(() => {
    const cb = window.__cb, G = cb.game; G.getState().setSpeed(0); cb.store.getState().setQuality('medium');
    const c = cb.world.camp, g = structuredClone(G.getState().game);
    g.clock.t = 3700;
    g.structures = [{ id: 'k0', kind: 'lodge', x: c.x - 6, z: c.z - 14, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 3700, furnish: ['kitchen'] }];
    g.disaster.kind = null; g.disaster.phase = 'peace'; g.clock.speed = 0;
    G.setState({ game: g });
    window.__c = { x: c.x - 6, z: c.z - 14 };
  });
  const settle = async () => { for (let i = 0; i < 3; i++) await page.evaluate(() => window.__cb.qa.renderFull('medium')); await page.waitForTimeout(150); };
  await settle();
  const shot = async (name, dx, dz, ty, r, pitch, yaw) => {
    await page.evaluate(([dx, dz, ty, r, pitch, yaw]) => {
      const { world, cam, store } = window.__cb, s = store.getState(), c = window.__c;
      s.setTimeOfDay(12); s.setBuildingView('cutaway'); s.setWeatherMode('clear');
      cam.target.set(c.x + dx, world.groundAt(c.x, c.z) + ty, c.z + dz); cam.radius = r; cam.pitch = pitch; cam.yaw = yaw;
    }, [dx, dz, ty, r, pitch, yaw]);
    await settle(); await settle();
    await page.screenshot({ path: `${outDir}/close-${name}-1280x800.png` }); console.error('shot', name);
  };
  // the stove and the book shelf on the left wall; the fridge beside them
  await shot('stove-shelf-a', -0.8, 0.0, 0.6, 1.3, 0.55, 1.4);
  await shot('stove-shelf-b', -0.8, 0.0, 0.6, 1.3, 0.55, 4.5);
  await shot('stove-shelf-top', -0.8, 0.0, 0.6, 1.6, 1.3, 1.4);
  // the white water heater and the mechanical room's partition (basement, right front)
  await shot('heater-a', 0.8, 0.8, 0.1, 1.3, 0.55, 3.0);
  await shot('heater-top', 0.8, 0.8, 0.1, 1.6, 1.3, 3.0);
} finally { await browser.close(); vite.kill(); }
