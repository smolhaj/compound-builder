/**
 * Walk / Fly / Tour with a drawer and the View box open: what is on screen at eye level, and after H.
 *   flock /tmp/cb.lock node scripts/cameraHudShots.mjs <outDir> [port]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const [out = 'shots/camerahud', portArg = '6471'] = process.argv.slice(2);
const port = Number(portArg);
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(180000);
  page.on('pageerror', e => console.error('pageerror', e.message));
  await page.goto(`http://localhost:${port}/?seed=7&region=mountain_west&lowrender&looktier=high`);
  await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 180000 });
  await page.evaluate(() => {
    const cb = window.__cb, G = cb.game, c = cb.world.camp; G.getState().setSpeed(0);
    G.setState(s => ({ game: { ...s.game, money: 5_000_000 } }));
    for (const [k, dx, dz] of [['timber_cabin', 8, 0], ['workshop', -8, 4], ['barn', 0, -12]]) { const sp = cb.tool.findSpot(k, c.x + dx, c.z + dz, 0, 3); if (sp) G.getState().plan(k, sp[0], sp[1], 0); }
  });
  const draw = async () => { for (let i = 0; i < 3; i++) await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(300); };
  const shot = async name => { await draw(); await page.screenshot({ path: `${out}/${name}.png`, timeout: 120000 }); console.log('shot', name); };
  const ui = () => page.evaluate(() => ({ mode: window.__cb.store.getState().cameraMode, hidden: window.__cb.store.getState().hudHidden, view: window.__cb.store.getState().viewOpen, drawer: !!document.querySelector('[data-drawer]') }));
  const prep = async () => {   // diorama, a drawer and the View box open
    await page.evaluate(() => window.__cb.store.getState().setCameraMode('diorama'));
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    const proj = page.locator('[data-testid="bar-projects"]').first();
    if (await proj.count()) await proj.click();
    await page.locator('[data-testid="view-toggle"]').first().click();
    await page.waitForTimeout(200);
  };
  await prep(); console.log('diorama', JSON.stringify(await ui())); await shot('0-diorama');
  const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : ['enter', 'H', 'exit'];   // ONLY=enter shoots just the first frame of each mode
for (const m of (process.env.MODES || 'walk,fly,tour').split(',')) {
    await prep();
    await page.evaluate(m => window.__cb.store.getState().setCameraMode(m), m === 'tour' ? 'cinematic' : m);
    await page.waitForTimeout(1500); console.log(m, JSON.stringify(await ui())); await shot(`${m}-1-enter`);
    if (!ONLY.includes('H')) continue;
    await page.keyboard.press('KeyH'); await page.waitForTimeout(300); console.log(m, 'H', JSON.stringify(await ui())); await shot(`${m}-2-H`);
    if (!ONLY.includes('exit')) continue;
    await page.keyboard.press('Escape'); await page.waitForTimeout(300); console.log(m, 'exit', JSON.stringify(await ui())); await shot(`${m}-3-exit`);
  }
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
