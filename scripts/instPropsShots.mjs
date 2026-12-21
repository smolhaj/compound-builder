/**
 * Instprops 93: eye-level and aerial frames of the neighbor farm's small instanced props (fence posts and rails, old cars, stock tank, trough),
 * with optional controlled experiments on the RegionalProps meshes.
 *   flock /tmp/cb.lock node scripts/instPropsShots.mjs --regions rust_belt --looks noon,dusk --views cars,fence,tank,aerial --exp base,noshadow,double --out DIR --port 5931 [--size 1280x800] [--person]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { setSeasonDay } from './seasonQa.mjs';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5931)), outDir = resolve(opt('--out', '/tmp/claude-0/instprops93/frames'));
const regions = opt('--regions', 'rust_belt').split(',');
const views = opt('--views', 'cars,fence,aerial').split(',');
const exps = opt('--exp', 'base').split(',');
const [W, H] = opt('--size', '1280x800').split('x').map(Number);
const LOOKS = { noon: { tod: 12.5, doy: 196 }, dusk: { tod: 19.3, doy: 196 } };
const looks = opt('--looks', 'noon').split(',');
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.setDefaultTimeout(300000);
page.on('pageerror', e => console.error('PAGEERROR', e.message));
// farm-local frame helper: W(lx, lz); views are placed relative to the farmstead
const LOC = `const f = world.farms[0]; const c = Math.cos(f.rot), sn = Math.sin(f.rot); const Wl = (lx, lz) => [f.x + lx * c + lz * sn, f.z - lx * sn + lz * c];`;
const POSE = {
  cars: `(() => { const { world, cam } = window.__cb; ${LOC} const [ex, ez] = Wl(-6.4, -1.2), [tx, tz] = Wl(-6.0, 0.6); cam.placeEye(ex, ez, tx, tz, 0.3); return 'ok'; })()`,
  carsfar: `(() => { const { world, cam } = window.__cb; ${LOC} const [ex, ez] = Wl(-3.2, -3.4), [tx, tz] = Wl(-6.2, 0.6); cam.placeEye(ex, ez, tx, tz, 0.45); return 'ok'; })()`,
  fence: `(() => { const { world, cam } = window.__cb; ${LOC} const [ex, ez] = Wl(15.5, 2), [tx, tz] = Wl(18, 9); cam.placeEye(ex, ez, tx, tz, 0.3); return 'ok'; })()`,
  tank: `(() => { const { world, cam } = window.__cb; const m = world._props.objects.find(o => o.name === 'regional_cyl'); const T = window.__cb.THREE, a = new T.Matrix4(), p = new T.Vector3(), q = new T.Quaternion(), sc = new T.Vector3(); let best = null, bd = 1e9; const f = world.farms[0]; for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, a); a.decompose(p, q, sc); if (Math.abs(sc.y - 0.075) < 1e-4) { const d = Math.hypot(p.x - f.x, p.z - f.z); if (d < bd) { bd = d; best = p.clone(); } } } if (!best) return 'none'; const dx = f.x - best.x, dz = f.z - best.z, L = Math.hypot(dx, dz); cam.placeEye(best.x + dx / L * 2.2 + dz / L * 0.8, best.z + dz / L * 2.2 - dx / L * 0.8, best.x, best.z, 0.25); return 'ok'; })()`,
  farmeye: `(() => { const { world, cam } = window.__cb; ${LOC} const [ex, ez] = Wl(10.5, -5.5), [tx, tz] = Wl(14, 14); cam.placeEye(ex, ez, tx, tz, 0.45); return 'ok'; })()`,
  aerial: `(() => { const { world, cam } = window.__cb; ${LOC} const tx = f.x + Math.cos(f.rot) * 10, tz = f.z + Math.sin(f.rot) * 10; cam.target.set(tx, world.groundAt(tx, tz), tz); cam.radius = 30; cam.pitch = 0.5; cam.yaw = 1.0; return 'ok'; })()`,
};
const EXP = {
  base: '',
  noshadow: `for (const o of world._props.objects) { o.castShadow = false; o.receiveShadow = false; }`,
  norecv: `for (const o of world._props.objects) { o.receiveShadow = false; }`,
  double: `for (const o of world._props.objects) { o.material.side = 2; o.material.needsUpdate = true; }`,
  basic: `for (const o of world._props.objects) { o.material.emissive.setRGB(0.2, 0.2, 0.2); o.material.needsUpdate = true; }`,
  white: `for (const o of world._props.objects) { const c = new window.__cb.THREE.Color(1,1,1); for (let i = 0; i < o.count; i++) o.setColorAt(i, c); o.instanceColor.needsUpdate = true; }`,
  rough: `for (const o of world._props.objects) { o.material.roughness = 1; o.material.metalness = 0; o.material.envMapIntensity = 3; o.material.needsUpdate = true; }`,
  dump: `window.__dump = world._props.objects.map(o => o.name + ' n=' + o.count + ' cast=' + o.castShadow + ' recv=' + o.receiveShadow + ' env=' + o.material.envMapIntensity + ' tonemap=' + o.material.toneMapped);`,
};
try {
  for (const region of regions) {
    await page.goto(`http://localhost:${port}/?lowrender&looktier=high&clean&seed=7&region=${region}`);
    await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 300000 });
    await page.evaluate(() => { const { game, store } = window.__cb; game.getState().setSpeed(0); store.getState().setQuality('high'); window.__cb.qa.hideHud?.(true); });
    for (const ln of looks) {
      const L = LOOKS[ln];
      await page.evaluate(() => { const s = window.__cb.store.getState(); s.setSeasonMode('auto'); s.setWeatherMode('clear'); });
      await setSeasonDay(page, L.doy, { tod: L.tod });
      await page.waitForTimeout(500);
      for (const v of views) for (const e of exps) {
        const r = await page.evaluate(POSE[v]);
        if (r === 'none') continue;
        await page.evaluate(`(() => { const { world } = window.__cb; ${EXP[e]} })()`);
        await page.evaluate(() => window.__cb.qa.renderFull('high'));
        await page.waitForTimeout(200);
        const file = `${outDir}/${region}-${ln}-${v}-${e}.png`;
        await page.screenshot({ path: file }); console.log(file);
        if (e === 'dump') console.log(await page.evaluate(() => window.__dump));
        // undo: reload-free reset for the next experiment
        await page.evaluate(`(() => { const { world } = window.__cb; for (const o of world._props.objects) { o.castShadow = ['regional_wall','regional_roof','regional_gambrel','regional_cyl'].includes(o.name); o.receiveShadow = true; o.material.side = 0; o.material.emissive.setRGB(0,0,0); o.material.needsUpdate = true; } })()`);
      }
    }
  }
} catch (e) { console.error('ERR', e.message); }
await browser.close(); vite.kill();
process.exit(0);
