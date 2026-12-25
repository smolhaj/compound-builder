/**
 * Clip frames (owner rule: open every frame looking for clipping): furnished cutaways of several buildings in ONE render run, plus a deck view.
 *   flock /tmp/cb.lock node scripts/clipShots.mjs --out /tmp/claude-0/clip [--port 5993] [--q medium] [--only lodge,clinic] [--size 1512x860]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5993)), q = opt('--q', 'medium'), outDir = resolve(opt('--out', '/tmp/claude-0/clip'));
const [W, H] = opt('--size', '1512x860').split('x').map(Number);
const only = opt('--only', '') ? opt('--only', '').split(',') : null;
mkdirSync(outDir, { recursive: true });
// [name, kinds side by side, camera views [suffix, view, radius, pitch, yaw, dx, dz]]
const SETS = [
  ['clinic-school', ['clinic', 'schoolroom'], [['cutaway-high', 'cutaway', 7, 0.95, 0.3], ['cutaway-low', 'cutaway', 4.5, 0.5, 0.5]]],
  ['timber_cabin', ['timber_cabin'], [['cutaway-high', 'cutaway', 4.5, 0.95, 0.3], ['cutaway-low', 'cutaway', 3.2, 0.5, 0.4]]],
  ['farmhouse', ['farmhouse'], [['cutaway-high', 'cutaway', 5, 0.95, 0.3], ['cutaway-low', 'cutaway', 3.5, 0.5, 0.4]]],
  ['lodge', ['lodge'], [['cutaway-high', 'cutaway', 7, 0.95, 0.3], ['cutaway-low', 'cutaway', 5, 0.5, 0.4], ['deck', 'full', 6, 0.55, 0.9], ['dormer-e', 'full', 3.4, 0.3, 1.57], ['dormer-w', 'full', 3.4, 0.3, 4.71], ['roof-above', 'full', 4.5, 1.1, 0.8]]],
  ['stone_house', ['stone_house'], [['cutaway-high', 'cutaway', 6, 0.95, 0.3]]],
  ['timber_frame', ['timber_frame'], [['cutaway-high', 'cutaway', 6, 0.95, 0.3], ['cutaway-low', 'cutaway', 4, 0.5, 0.4]]],
  ['container_house', ['container_house'], [['cutaway-high', 'cutaway', 6, 0.95, 0.3]]],
  ['adobe_house', ['adobe_house'], [['cutaway-high', 'cutaway', 5, 0.95, 0.3]]],
  ['meeting_hall', ['meeting_hall'], [['cutaway-high', 'cutaway', 6, 0.95, 0.3], ['cutaway-stage', 'cutaway', 3.2, 0.55, 3.3]]],
  ['sheep_barn', ['sheep_barn'], [['cutaway-high', 'cutaway', 6, 0.95, 0.3]]],
  ['log_house', ['log_house'], [['cutaway-high', 'cutaway', 6, 0.95, 0.3], ['cutaway-low', 'cutaway', 3.8, 0.5, 0.4]]],
  ['battery_shed', ['battery_shed'], [['cutaway-high', 'cutaway', 3.5, 0.95, 0.3]]],
  ['grain_mill-trade_post', ['grain_mill', 'trade_post'], [['cutaway-high', 'cutaway', 6, 0.95, 0.3]]],
];
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.setDefaultTimeout(600000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  await page.goto(`http://localhost:${port}/?clean&lowrender=0.75&seed=7`);
  await page.waitForFunction(() => window.__cb?.qa?.renderFull);
  const settle = async () => { for (let i = 0; i < 3; i++) await page.evaluate(q => window.__cb.qa.renderFull(q), q); await page.waitForTimeout(200); };
  for (const [name, kinds, views] of SETS) {
    if (only && !only.some(k => name.includes(k))) continue;
    await page.evaluate(([q, kinds, name]) => {
      const cb = window.__cb, G = cb.game; G.getState().setSpeed(0); cb.store.getState().setQuality(q);
      const c = cb.world.camp, g = structuredClone(G.getState().game);
      g.structures = kinds.map((kind, i) => ({ id: `h${name}${i}`, kind, x: c.x - 3 + i * 3.2, z: c.z - 4, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 }));
      g.disaster.kind = null; g.disaster.phase = 'peace'; g.clock.speed = 0;
      G.setState({ game: g });
      window.__h = { x: c.x - 3 + (kinds.length - 1) * 1.6, z: c.z - 4 };
    }, [q, kinds, name]);
    await settle(); await settle(); await settle();   // (a new kind takes a few frames to build; a stale building from the last set would be shot otherwise)
    for (const [suffix, view, r, pitch, yaw] of views) {
      await page.evaluate(([view, r, pitch, yaw]) => {
        const { world, cam, store } = window.__cb, s = store.getState(), h = window.__h;
        s.setTimeOfDay(12); s.setBuildingView(view); s.setWeatherMode('clear');
        cam.target.set(h.x, world.groundAt(h.x, h.z) + 0.3, h.z); cam.radius = r; cam.pitch = pitch; cam.yaw = yaw;
      }, [view, r, pitch, yaw]);
      await settle(); await settle();
      await page.screenshot({ path: `${outDir}/${name}-${suffix}-${W}x${H}.png` }); console.error('shot', name, suffix);
    }
  }
} finally { await browser.close(); vite.kill(); }
