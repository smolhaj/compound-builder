/**
 * Before/after frame pairs for a global light change: the same scenes and cameras from two checkouts.
 *   flock /tmp/cb.lock node scripts/lightCompare.mjs --root /path/to/checkout --out /tmp/claude-0/lightcmp/after [--port 5990] [--only mountain,desert]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const root = resolve(opt('--root', '.')), out = resolve(opt('--out', '/tmp/claude-0/lightcmp/x')), port = Number(opt('--port', 5990));
const only = opt('--only', '') ? opt('--only', '').split(',') : null;
mkdirSync(out, { recursive: true });
const MTN = 'clean&seed=7&region=pnw&lot=hillside&lotcut&relief=9&acres=40&lotseed=8&elev=600&showcase=mountain';
const SCENES = {
  mountain: { q: MTN, shots: [['aerial-day', { hour: 12, aerial: 1 }], ['aerial-night', { hour: 22, aerial: 1 }], ['aerial-winter', { hour: 12, aerial: 1, season: 'winter' }], ['street-person', { hour: 12, eye: 1, person: 1 }]] },
  dome_glass: { q: MTN + '&domekind=glass', shots: [['aerial-day', { hour: 12, aerial: 1 }]] },
  dome_arcology: { q: MTN + '&domekind=arcology', shots: [['aerial-day', { hour: 12, aerial: 1 }]] },
  new_england: { q: 'clean&seed=7&region=new_england', shots: [['aerial-winter', { hour: 12, aerial: 1, season: 'winter' }], ['eye-winter', { hour: 12, eye: 1, season: 'winter', person: 1 }], ['aerial-summer', { hour: 12, aerial: 1, season: 'summer' }]] },
  desert: { q: 'clean&seed=7&region=desert', shots: [['aerial', { hour: 12, aerial: 1 }], ['eye-person', { hour: 12, eye: 1, person: 1 }]] },
  pnw: { q: 'clean&seed=7&region=pnw', shots: [['aerial', { hour: 12, aerial: 1 }], ['eye-person', { hour: 12, eye: 1, person: 1 }]] },
};
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  for (const [name, sc] of Object.entries(SCENES)) {
    if (only && !only.includes(name)) continue;
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } }); page.setDefaultTimeout(900000);
    page.on('pageerror', e => console.error('pageerror:', e.message));
    await page.goto(`http://localhost:${port}/?${sc.q}&lowrender=0.75`);
    await page.waitForFunction(() => window.__cb?.qa?.renderFull);
    if (sc.q.includes('showcase=')) await page.waitForFunction(() => window.__showcase, null, { polling: 200 });
    await page.evaluate(() => { const cb = window.__cb; cb.game.getState().setSpeed(0); cb.store.getState().setQuality('medium'); cb.store.getState().setWeatherMode('clear'); });
    for (let i = 0; i < 4; i++) { await page.evaluate(() => window.__cb.qa.renderFull('medium')); await page.waitForTimeout(150); }
    let person = false;
    for (const [tag, o] of sc.shots) {
      await page.evaluate(([o]) => {
        const { world, cam, store } = window.__cb, s = store.getState(), c = world.camp;
        s.setTimeOfDay(o.hour); s.setBuildingView('full'); s.setWeatherMode('clear'); s.setSeasonMode(o.season ?? 'summer');
        window.__cb.qa.pose = null;
        if (o.aerial) { cam.target.set(c.x, 0, c.z + 4); cam.yaw = 0.4; cam.pitch = 0.75; cam.radius = 34; }
        else { const [px, pz] = world.openSpotNear(c.x + 3, c.z + 6, 1.5); if (o.person && !window.__fig) { world.qaFigure(px, pz); window.__fig = 1; } cam.target.set(px + 0.4, world.groundAt(px, pz) + 0.3, pz); cam.yaw = 0.5; cam.pitch = 0.1; cam.radius = 4.5; }
      }, [o]);
      for (let i = 0; i < 3; i++) { await page.evaluate(() => window.__cb.qa.renderFull('medium')); await page.waitForTimeout(250); }
      await page.screenshot({ path: `${out}/${name}-${tag}.png` }); console.error('shot', name, tag);
    }
    await page.close();
  }
} finally { await browser.close(); vite.kill(); }
