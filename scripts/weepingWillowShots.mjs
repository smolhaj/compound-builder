/**
 * QA: the weeping willows of WaterEdgeRenderer (water_willows): eye level with a person beside the trunk, from under the skirt, looking up, and from above.
 * node scripts/weepingWillowShots.mjs --region ozarks --seed 3 --out /tmp/x --tag after [--port 5883]
 */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf('--' + k); return i >= 0 ? a[i + 1] : d; };
const region = opt('region', 'ozarks'), seed = opt('seed', '3'), out = opt('out', '/tmp/claude-0/collide2'), tag = opt('tag', 'x'), port = Number(opt('port', 5881));
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--disable-dev-shm-usage', '--in-process-gpu', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(900000);
  await page.goto(`http://localhost:${port}/?lowrender=0.9&looktier=medium&clean&seed=${seed}&region=${region}&showcase=mountain&rings=1`);
  await page.waitForFunction(() => window.__cb?.qa?.renderFull, null, { timeout: 1200000 });
  await page.evaluate(() => { const cb = window.__cb; cb.game.getState().setSpeed(0); cb.store.getState().setHudHidden?.(true); });
  await page.waitForFunction(() => !document.body.innerText.includes('Building the compound'), null, { timeout: 900000 }).catch(() => {});
  await page.waitForTimeout(3000);
  const shot = async nm => { await page.evaluate(() => window.__cb.qa.renderFull('medium')); const f = `${out}/weep-${tag}-${nm}.jpg`; await page.screenshot({ path: f, type: 'jpeg', quality: 80 }); console.log(f); };
  const spots = await page.evaluate(() => { const w = window.__cb.world; return [...w.stream.willowSpots(), ...w.lakes.willowSpots()]; });
  console.log(tag, 'weeping willows', JSON.stringify(spots));
  const w0 = spots[0];
  if (w0) {
    const poses = [['eye', 1.9, 0.3, 0.26, 0.9, 62], ['under', 0.9, 0.2, 0.2, 0.9, 70], ['up', 0.1, 0.1, 0.2, 0.0, 85]];
    for (const [nm, back, side, eye, fig, fov] of poses) {
      await page.evaluate(([w, back, side, eye, fig, fov, nm]) => {
        const cb = window.__cb, wo = cb.world, gr = wo.groundAt;
        const ex = w.x + back * w.r, ez = w.z + side * w.r;
        if (nm !== 'up') wo.qaFigure?.(w.x + 0.45 * w.r, w.z - 0.1 * w.r);
        const lx = nm === 'up' ? w.x : w.x + 0.45 * w.r, lz = nm === 'up' ? w.z : w.z - 0.1 * w.r;
        cb.qa.pose = { x: ex, y: gr(ex, ez) + eye, z: ez, lx, ly: nm === 'up' ? gr(w.x, w.z) + 1.6 : gr(lx, lz) + 0.24, lz, fov };
      }, [w0, back, side, eye, fig, fov, nm]);
      await page.waitForTimeout(1200);
      await shot(nm);
    }
    await page.evaluate(w => { const cb = window.__cb; cb.qa.pose = null; cb.cam.target.set(w.x, cb.world.groundAt(w.x, w.z), w.z); cb.cam.radius = 8; cb.cam.pitch = 1.1; cb.cam.yaw = 0.4; }, w0);
    await page.waitForTimeout(1200);
    await shot('aerial');
  }
} catch (e) { console.error('ERR', e.message); }
await browser.close(); vite.kill(); process.exit(0);
