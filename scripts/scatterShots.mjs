/**
 * Ground-cover frames (scatter54): sage stands, crop fields and the first view, at a pose list.
 *   flock /tmp/cb.lock node scripts/scatterShots.mjs --out /tmp/claude-0/scatter54/x --query "seed=9&region=mountain_west&lot=bench&lotseed=11&relief=8&acres=40&elev=1800"
 *        [--doy 195] [--q medium|high] [--vp 1280x800] [--tod 11] [--poses '[{"name":"a","r":60,"p":0.7,"yaw":0.5,"dx":0,"dz":0}]'] [--eye] [--port 5761]
 * Poses are offsets from the camp: orbit radius, pitch, yaw. --eye adds an eye-level frame beside the person.
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5761)), outDir = resolve(opt('--out', '/tmp/scatter'));
const [vw, vh] = opt('--vp', '1280x800').split('x').map(Number);
const quality = opt('--q', 'medium'), doy = Number(opt('--doy', 195)), tod = Number(opt('--tod', 11));
const query = opt('--query', 'seed=9&region=mountain_west&lot=bench&lotseed=11&relief=8&acres=40&elev=1800');
const poses = JSON.parse(opt('--poses', '[{"name":"aerial","r":70,"p":0.75,"yaw":0.5},{"name":"aerial2","r":40,"p":0.6,"yaw":2.2}]'));
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: vw, height: vh } });
page.setDefaultTimeout(600000);
page.on('pageerror', e => console.error('PAGEERROR', e.message));
try {
  await page.goto(`http://localhost:${port}/?lowrender&clean&${query}`);
  await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 600000 });
  await page.evaluate(([t, doy, q]) => { const { game, store } = window.__cb; game.getState().setSpeed(0); game.setState(s => { const g = structuredClone(s.game); g.clock.startDoy = doy; return { game: g }; }); store.getState().setQuality(q); store.getState().setTimeOfDay(t); store.getState().setDayOfYear(doy); }, [tod, doy, quality]);
  await page.waitForTimeout(2500);
  // (cropblock60) the drawn day is worldStore.dayOfYear, not the clock's startDoy: with the clock paused the world stayed on the new game's day (April 15 here), so every 'July' frame was a spring frame and the pale gray 'crop block' was lying snow. setDayOfYear snaps the season; crop colors then ease per drawn frame, so draw until they settle
  for (let i = 0; i < 50; i++) await page.evaluate(() => window.__cb.qa.renderNow());
  const shot = async name => { await page.evaluate(q => window.__cb.qa.renderFull(q), quality); await page.waitForTimeout(300); const f = `${outDir}/${name}-${quality}-${vw}.png`; await page.screenshot({ path: f }); console.log(f); };
  for (const p of poses) {
    await page.evaluate(p => { const { world, cam } = window.__cb, c = world.camp, x = c.x + (p.dx ?? 0), z = c.z + (p.dz ?? 0); cam.target.set(x, world.groundAt(x, z), z); cam.radius = p.r; cam.pitch = p.p; cam.yaw = p.yaw; }, p);
    await shot(p.name);
  }
  if (args.includes('--eye')) {
    const pp = await page.evaluate(() => { const { world } = window.__cb, c = world.camp, ps = world.family.positions(), p = ps[0] ?? { x: c.x, z: c.z }; return { px: p.x, pz: p.z }; });
    for (const [i, [ox, oz]] of [[-3, 1.5], [2.5, 3]].entries()) {
      await page.evaluate(([pp, ox, oz]) => { const { world, cam } = window.__cb; const [ex, ez] = world.openSpotNear(pp.px + ox, pp.pz + oz, 0.8); cam.placeEye(ex, ez, pp.px, pp.pz, 0.45); }, [pp, ox, oz]);
      await shot('eye' + i);
    }
  }
} catch (e) { console.error('ERR', e.message); }
await browser.close(); vite.kill(); process.exit(0);
