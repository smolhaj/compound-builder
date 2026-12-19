/**
 * QA: the deciduous crowns (crown-20): eye level under the canopy with a person, forest interior, creek, aerial, dusk.
 * node scripts/crownShots.mjs --region ozarks --seed 3 --out /tmp/x --tag after [--port 5883]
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
  const shot = async nm => { await page.evaluate(() => window.__cb.qa.renderFull('medium')); const f = `${out}/crown-${tag}-${nm}.jpg`; await page.screenshot({ path: f, type: 'jpeg', quality: 80 }); console.log(f); };
  const set = t => page.evaluate(t => { const s = window.__cb.store.getState(); s.setTimeOfDay(t); s.setWeatherMode('clear'); s.setSeasonMode?.('summer'); }, t);
  const pose = async (p, wait = 1500) => { await page.evaluate(p => { window.__cb.qa.pose = p; }, p); await page.waitForTimeout(wait); };
  const spots = await page.evaluate(() => { const w = window.__cb.world; return [...w.stream.willowSpots(), ...w.lakes.willowSpots()]; });
  const w0 = spots[0];
  await set(13);
  if (w0) {
    const eyePose = (back, side, eye, fov) => page.evaluate(([w, back, side, eye, fov]) => {
      const cb = window.__cb, wo = cb.world, gr = wo.groundAt, ex = w.x + back * w.r, ez = w.z + side * w.r;
      wo.qaFigure?.(w.x + 0.45 * w.r, w.z - 0.1 * w.r);
      cb.qa.pose = { x: ex, y: gr(ex, ez) + eye, z: ez, lx: w.x + 0.45 * w.r, ly: gr(w.x, w.z) + 0.24, lz: w.z - 0.1 * w.r, fov };
    }, [w0, back, side, eye, fov]);
    await eyePose(1.9, 0.3, 0.26, 62); await page.waitForTimeout(1500); await shot('creek-eye');
    await eyePose(0.9, 0.2, 0.2, 70); await page.waitForTimeout(1500); await shot('creek-under');
    await page.evaluate(([w]) => { const cb = window.__cb, gr = cb.world.groundAt; cb.qa.pose = { x: w.x - 2.2 * w.r, y: gr(w.x - 2.2 * w.r, w.z) + 0.26, z: w.z, lx: w.x, ly: gr(w.x, w.z) + 1.4, lz: w.z, fov: 75 }; }, [w0]);
    await page.waitForTimeout(1500); await shot('creek-up');
    await page.evaluate(w => { const cb = window.__cb; cb.qa.pose = null; cb.cam.target.set(w.x, cb.world.groundAt(w.x, w.z), w.z); cb.cam.radius = 8; cb.cam.pitch = 1.1; cb.cam.yaw = 0.4; }, w0);
    await page.waitForTimeout(1500); await shot('creek-aerial');
    await set(18.6);
    await page.evaluate(([w]) => { const cb = window.__cb, gr = cb.world.groundAt; cb.qa.pose = { x: w.x + 1.9 * w.r, y: gr(w.x + 1.9 * w.r, w.z + 0.3 * w.r) + 0.26, z: w.z + 0.3 * w.r, lx: w.x + 0.45 * w.r, ly: gr(w.x, w.z) + 0.24, lz: w.z - 0.1 * w.r, fov: 62 }; }, [w0]);
    await page.waitForTimeout(1500); await shot('creek-dusk');
    await set(13);
  }
  // forest interior: the densest broadleaf spot near the lot
  const f = await page.evaluate(() => { const cb = window.__cb, wo = cb.world, gr = wo.groundAt; const c = cb.cam.target; return { x: c.x, z: c.z, gy: gr(c.x, c.z) }; });
  console.log('cam target', JSON.stringify(f));
  for (const [nm, dx, dz] of [['forest-a', 6, 6], ['forest-b', -9, 5], ['forest-c', 4, -10]]) {
    await page.evaluate(([f, dx, dz]) => { const cb = window.__cb, gr = cb.world.groundAt; const x = f.x + dx, z = f.z + dz; cb.qa.pose = { x, y: gr(x, z) + 0.26, z, lx: x + 2.2, ly: gr(x, z) + 0.8, lz: z + 1.6, fov: 70 }; cb.world.qaFigure?.(x + 0.6, z + 0.5); }, [f, dx, dz]);
    await page.waitForTimeout(1500); await shot(nm);
  }
  // dusk and night on the forest poses (same camera as the day frame, for the before/after pixel diff)
  const poseA = ([f, dx, dz]) => { const cb = window.__cb, gr = cb.world.groundAt; const x = f.x + dx, z = f.z + dz; cb.qa.pose = { x, y: gr(x, z) + 0.26, z, lx: x + 2.2, ly: gr(x, z) + 0.8, lz: z + 1.6, fov: 70 }; cb.world.qaFigure?.(x + 0.6, z + 0.5); };
  for (const [nm, t, dx, dz] of [['dusk-forest-a', 18.6, 6, 6], ['night-forest-a', 23, 6, 6], ['night-forest-b', 23, -9, 5]]) {
    await set(t);
    await page.evaluate(poseA, [f, dx, dz]);
    await page.waitForTimeout(1500); await shot(nm);
  }
  await set(13);
  await page.evaluate(f => { const cb = window.__cb; cb.qa.pose = null; cb.cam.target.set(f.x, f.gy, f.z); cb.cam.radius = 26; cb.cam.pitch = 0.8; cb.cam.yaw = 0.7; }, f);
  await page.waitForTimeout(1500); await shot('aerial-wide');
} catch (e) { console.error('ERR', e.message); }
await browser.close(); vite.kill(); process.exit(0);
