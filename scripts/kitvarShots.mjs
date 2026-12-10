/**
 * Kit variety frames (docs/buildkit/kit-variants.md): a row of 8 cabins, farmhouses, cottages and barns in each of several regions, eye level and above, day and
 * night, and a person for scale.
 *   flock /tmp/cb.lock timeout 3000 node scripts/kitvarShots.mjs --out /tmp/claude-0/kitvar [--regions mountain_west,new_england,desert,pnw] [--port 5994]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5994)), q = opt('--q', 'medium'), outDir = resolve(opt('--out', '/tmp/claude-0/kitvar'));
const regions = opt('--regions', 'mountain_west,new_england,desert,pnw').split(',');
const W = 1280, H = 800;
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const settle = async page => { for (let i = 0; i < 3; i++) await page.evaluate(q => window.__cb.qa.renderFull(q), q); await page.waitForTimeout(200); };
try {
  for (const region of regions) {
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    page.setDefaultTimeout(900000);
    page.on('pageerror', e => console.error('pageerror:', e.message));
    await page.goto(`http://localhost:${port}/?clean&lowrender=0.75&seed=7&region=${region}`);
    await page.waitForFunction(() => window.__cb?.qa?.renderFull);
    await page.evaluate(([q]) => {
      const cb = window.__cb, G = cb.game; G.getState().setSpeed(0); cb.store.getState().setQuality(q);
      const c = cb.world.camp, g = structuredClone(G.getState().game);
      const s = (id, kind, dx, dz) => ({ id, kind, x: c.x + dx, z: c.z + dz, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 });
      g.structures = [
        s('a1', 'timber_cabin', -12, -8), s('a2', 'farmhouse', -6, -8), s('a3', 'cottage', 0, -8), s('a4', 'log_house', 5, -8),
        s('a5', 'farmhouse', 11, -8), s('a6', 'timber_cabin', 17, -8),
        s('b1', 'barn', -4, 3), s('b2', 'sheep_barn', 6, 3), s('b3', 'chicken_coop', 12, 3), s('b4', 'outhouse', 15, 3), s('b5', 'guest_house', 20, -8),
      ];
      g.disaster.kind = null; g.disaster.phase = 'peace'; g.clock.speed = 0;
      G.setState({ game: g });
      window.__c = { x: c.x, z: c.z };
    }, [q]);
    await settle(page);
    const shot = async (name, o) => {
      await page.evaluate(([o]) => {
        const { world, cam, store } = window.__cb, s = store.getState(), c = window.__c;
        s.setTimeOfDay(o.hour); s.setBuildingView('full'); s.setWeatherMode('clear');
        cam.target.set(c.x + o.x, world.groundAt(c.x + o.x, c.z + o.z) + (o.ty ?? 0.35), c.z + o.z); cam.radius = o.r; cam.pitch = o.pitch; cam.yaw = o.yaw;
      }, [o]);
      await settle(page); await settle(page);
      await page.screenshot({ path: `${outDir}/${region}-${name}.png` }); console.error('shot', region, name);
    };
    await shot('row-eye', { hour: 12, x: 4, z: -8, r: 24, pitch: 0.14, yaw: 0 });
    await shot('row-above', { hour: 12, x: 4, z: -4, r: 28, pitch: 0.75, yaw: 0.12 });
    await shot('barns-eye', { hour: 12, x: 8, z: 3, r: 14, pitch: 0.16, yaw: 0.35 });
    await shot('row-night', { hour: 21, x: 4, z: -8, r: 24, pitch: 0.2, yaw: 0 });
    const ok = await page.evaluate(() => {
      const { world, cam, store } = window.__cb, s = store.getState(), c = window.__c;
      const ag = [...world.family._agents.values()][0]; if (!ag) return false;
      ag.x = c.x - 6; ag.z = c.z - 5.2; if (ag.rot !== undefined) ag.rot = Math.PI;
      s.setTimeOfDay(12); cam.target.set(ag.x, world.groundAt(ag.x, ag.z) + 0.25, ag.z); cam.radius = 3.2; cam.pitch = 0.14; cam.yaw = 0.4; return true;
    });
    if (ok) { await settle(page); await settle(page); await page.screenshot({ path: `${outDir}/${region}-person.png` }); console.error('shot', region, 'person'); }
    await page.close();
  }
} finally { await browser.close(); vite.kill(); }
