/**
 * Interior / building-look frames: a farmhouse and a timber cabin, furnished, at eye level and in cutaway / x-ray, day and night.
 *   flock /tmp/cb.lock node scripts/interiorShots.mjs --out shots/interiors [--port 5991] [--only a,b] [--q medium]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5991)), q = opt('--q', 'medium'), outDir = resolve(opt('--out', '/tmp/claude-0/interiors'));
const only = opt('--only', '') ? opt('--only', '').split(',') : null;
const KIND = opt('--kind', 'farmhouse');
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(600000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  await page.goto(`http://localhost:${port}/?clean&lowrender=0.75&seed=7`);
  await page.waitForFunction(() => window.__cb?.qa?.renderFull);
  await page.evaluate(([q, kind]) => {
    const cb = window.__cb, G = cb.game; G.getState().setSpeed(0); cb.store.getState().setQuality(q);
    const c = cb.world.camp, g = structuredClone(G.getState().game);
    g.structures = [{ id: 'h1', kind, x: c.x - 3, z: c.z - 4, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 }];
    g.disaster.kind = null; g.disaster.phase = 'peace'; g.clock.speed = 0;
    G.setState({ game: g });
    window.__h = { x: c.x - 3, z: c.z - 4 };
  }, [q, KIND]);
  const settle = async () => { for (let i = 0; i < 3; i++) await page.evaluate(q => window.__cb.qa.renderFull(q), q); await page.waitForTimeout(200); };
  await settle();
  const shot = async (name, o) => {
    if (only && !only.some(k => name.includes(k))) return;
    await page.evaluate(([o]) => {
      const { world, cam, store } = window.__cb, s = store.getState(), h = window.__h;
      s.setTimeOfDay(o.hour); s.setBuildingView(o.view); s.setWeatherMode('clear');
      cam.target.set(h.x + (o.dx ?? 0), world.groundAt(h.x, h.z) + (o.ty ?? 0.5), h.z + (o.dz ?? 0)); cam.radius = o.r; cam.pitch = o.pitch; cam.yaw = o.yaw;
    }, [o]);
    await settle(); await settle();
    await page.screenshot({ path: `${outDir}/${KIND}-${name}.png` }); console.error('shot', name);
  };
  // a walker at the door: put the first family member at the front door and frame them with the house behind
  const person = async (name, hour, view) => {
    if (only && !only.some(k => name.includes(k))) return;
    const ok = await page.evaluate(([hour, view]) => {
      const { world, cam, store } = window.__cb, s = store.getState(), h = window.__h;
      const ag = [...world.family._agents.values()][0]; if (!ag) return false;
      ag.x = h.x + 0.35; ag.z = h.z + 0.95; if (ag.rot !== undefined) ag.rot = 0.4;
      s.setTimeOfDay(hour); s.setBuildingView(view); s.setWeatherMode('clear');
      cam.target.set(ag.x, world.groundAt(ag.x, ag.z) + 0.15, ag.z); cam.radius = 1.8; cam.pitch = 0.1; cam.yaw = 0.7; return true;
    }, [hour, view]);
    if (!ok) { console.error('no walker for', name); return; }
    await settle(); await settle();
    await page.screenshot({ path: `${outDir}/${KIND}-${name}.png` }); console.error('shot', name);
  };
  await person('day-person-door', 12, 'full');
  await person('night-person-door', 21.5, 'full');
  await shot('day-eye-front', { hour: 12, view: 'full', r: 5, pitch: 0.12, yaw: 0 });
  await shot('day-eye-side', { hour: 12, view: 'full', r: 5, pitch: 0.12, yaw: 1.2 });
  await shot('day-cutaway-high', { hour: 12, view: 'cutaway', r: 4.5, pitch: 0.95, yaw: 0.3 });
  await shot('day-cutaway-low', { hour: 12, view: 'cutaway', r: 3.2, pitch: 0.5, yaw: 0.4 });
  await shot('day-xray', { hour: 12, view: 'xray', r: 4, pitch: 0.7, yaw: 0.5 });
  await shot('night-eye', { hour: 21.5, view: 'full', r: 5, pitch: 0.12, yaw: 0.3 });
  await shot('night-cutaway', { hour: 21.5, view: 'cutaway', r: 4, pitch: 0.8, yaw: 0.3 });
} finally { await browser.close(); vite.kill(); }
