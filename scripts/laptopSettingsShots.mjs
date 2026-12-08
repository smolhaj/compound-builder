/**
 * Settings frames for the laptop-safe defaults: the View box (Graphics, Frame cap, Resolution) at 1280x800 and 1512x860, then the top settings (High, native resolution, no cap).
 *   flock /tmp/cb.lock node scripts/laptopSettingsShots.mjs <outDir> [port]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const [out = 'shots/laptop', portArg = '6471'] = process.argv.slice(2);
const port = Number(portArg);
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(180000);
  page.on('pageerror', e => console.error('pageerror', e.message));
  await page.goto(`http://localhost:${port}/?seed=7&region=mountain_west&lowrender&looktier=${process.env.TOP ? 'high' : 'medium'}`);
  await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 180000 });
  await page.evaluate(() => {
    const cb = window.__cb, G = cb.game, c = cb.world.camp; G.getState().setSpeed(0);
    G.setState(s => ({ game: { ...s.game, money: 5_000_000 } }));
    for (const [k, dx, dz] of [['timber_cabin', 8, 0], ['workshop', -8, 4], ['barn', 0, -12]]) { const sp = cb.tool.findSpot(k, c.x + dx, c.z + dz, 0, 3); if (sp) G.getState().plan(k, sp[0], sp[1], 0); }
  });
  const draw = async () => { for (let i = 0; i < 3; i++) await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(300); };
  const shot = async name => { await draw(); await page.screenshot({ path: `${out}/${name}.png`, timeout: 120000 }); console.log('shot', name); };
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await page.locator('[data-testid="view-toggle"]').first().click();
  await page.waitForTimeout(300);
  const vals = () => page.evaluate(() => { const s = window.__cb.store.getState(); return { quality: s.quality, frameCap: s.frameCap, pixelCap: s.pixelCap, dpr: window.devicePixelRatio }; });
  if (!process.env.TOP) for (const [w, h] of [[1280, 800], [1512, 860]]) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(400);
    console.log(w, h, JSON.stringify(await vals())); await shot(`settings-${w}x${h}-default`);
  }
  if (process.env.TOP) {
  // top settings: High, native resolution (2x ratio on a Retina screen), no frame cap, Diorama look on
  await page.evaluate(() => { const s = window.__cb.store.getState(); s.setQuality('high', true); s.setPixelCap(2); s.setFrameCap(0); s.setTiltShift(true); });
  await page.setViewportSize({ width: 1512, height: 860 }); await page.waitForTimeout(600);
  console.log('top', JSON.stringify(await vals())); await shot('settings-1512x860-top');
  await page.setViewportSize({ width: 1280, height: 800 }); await page.waitForTimeout(400); await shot('settings-1280x800-top');
  }
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
