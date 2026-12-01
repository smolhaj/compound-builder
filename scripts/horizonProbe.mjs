/** Probe: which scene layer draws the far-land slab under the horizon? Hides each top-level scene child in turn and shoots the horizon strip. */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5941)), out = opt('--out', '/home/user/cbshots/probe'), region = opt('--region', 'mountain_west'), tod = Number(opt('--tod', 13));
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(300000);
await page.goto(`http://localhost:${port}/?lowrender&looktier=high&clean&seed=7&region=${region}`);
await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 300000 });
await page.evaluate(([t]) => { const cb = window.__cb, s = cb.store.getState(); cb.game.getState().setSpeed(0); s.setQuality('high'); cb.qa.weather = false; s.setWeatherMode('clear'); s.setSeasonMode('summer'); s.setDayOfYear(200); s.setTimeOfDay(t);
  const { world, cam } = cb, c = world.camp; const p = world.family.positions()[0] ?? { x: c.x, z: c.z }; const [ex, ez] = world.openSpotNear(p.x - 2.6, p.z + 1.4, 0.8); cam.placeEye(ex, ez, p.x, p.z, 0.45); }, [tod]);
await page.waitForTimeout(2500);
const names = await page.evaluate(() => window.__cb.ws.scene.children.map((c, i) => `${i}:${c.type}:${c.name || c.userData?.type || ''}:${c.children.length}`));
console.log(names.join('\n'));
const shoot = async (tag) => { await page.evaluate(() => window.__cb.qa.renderFull('high')); await page.waitForTimeout(200); await page.screenshot({ path: `${out}/${region}-${tag}.png`, clip: { x: 640, y: 120, width: 640, height: 200 } }); };
await shoot('base');
const only = opt('--only', 'terrain,distant_ridges,weather_fogbank,regional_water,sky,forest_conifer_lod2,regional_trees_lod1,weather_precip').split(',');
for (let i = 0; i < names.length; i++) {
  if (!only.some(o => names[i].split(':')[2] === o)) continue;
  await page.evaluate(k => { window.__cb.ws.scene.children[k].visible = false; }, i);
  await shoot(`hide-${names[i].split(':')[2]}${i}`);
  await page.evaluate(k => { window.__cb.ws.scene.children[k].visible = true; }, i);
}
await browser.close(); vite.kill(); process.exit(0);
