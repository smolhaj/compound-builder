/**
 * Quick task menu shots: Family row menu, remembered choice, a person in the world, narrow case; 1280x800 and 1512x860.
 *   node scripts/quickTaskShots.mjs [--port 5281] [--out /tmp/claude-0/quicktask]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); }
catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5281));
const outDir = resolve(opt('--out', '/tmp/claude-0/quicktask'));
mkdirSync(outDir, { recursive: true });

const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => {
  vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); });
  vite.on('exit', c => fail(new Error(`vite exited ${c}`)));
});
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  for (const [tag, vp] of [['1280', { width: 1280, height: 800 }], ['1512', { width: 1512, height: 860 }]]) {
    const page = await browser.newPage({ viewport: vp });
    page.setDefaultTimeout(240000);
    page.on('pageerror', e => console.error('pageerror:', e.message));
    await page.goto(`http://localhost:${port}/?lowrender=0.6&seed=7`);
    await page.waitForFunction(() => window.__cb?.qa?.lowrender);
    await page.evaluate(() => { try { localStorage.removeItem('cb.quicktask'); } catch {} window.__cb.store.getState().setQuality('low'); window.__cb.game.getState().setSpeed(0); });
    const frames = async (n) => { const f0 = await page.evaluate(() => window.__cb.qa.frames); await page.waitForFunction(k => window.__cb.qa.frames >= k, f0 + n, { polling: 200 }); };
    const shot = async (name) => { await page.evaluate(() => window.__cb.qa.renderNow()); await frames(2); await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(250); await page.screenshot({ path: `${outDir}/${tag}-${name}.png` }); console.log(tag, name); };
    // mid-morning, a few jobs waiting
    await page.evaluate(() => { const g = window.__cb.game.getState().game; g.clock.t = Math.floor(g.clock.t) + 0.42; window.__cb.game.setState({ game: { ...g } }); });
    await frames(3);
    await page.keyboard.press('KeyF'); await frames(2);
    await shot('1-family-closed');
    const WO = process.env.WORLD_ONLY === '1';
    const first = page.locator('[data-testid^="task-btn-"]').first();
    if (!WO) {
    await first.click(); await shot('2-row-menu-open');
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await shot('3-row-menu-keyboard');
    await page.keyboard.press('Enter'); await shot('4-row-picked');
    await first.click(); await shot('5-row-menu-remembered');
    await page.getByTestId('quick-task-more').click(); await shot('6-row-menu-all');
    await page.keyboard.press('Escape'); await shot('7-after-esc-drawer-kept');
    }
    // a person in the world
    const where = await page.evaluate(() => { const cb = window.__cb; const f = cb.world.family.positions().find(p => cb.world.family.shown.has(p.id)); if (!f) return null; cb.cam.glideTo(f.x, f.z, 9, 0.7, 0); return f; });
    console.log(tag, 'person outdoors:', !!where);
    await frames(4);
    const scr = await page.evaluate(() => { const cb = window.__cb, f = cb.world.family.positions().find(p => cb.world.family.shown.has(p.id)); if (!f) return null; const v = new cb.THREE.Vector3(f.x, (f.y ?? cb.world.groundAt(f.x, f.z)) + 0.14, f.z).project(cb.ws.camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; });
    await shot('8-world-person');
    if (scr) {
      await page.mouse.click(scr.x, scr.y); await shot('9-world-menu');
      await page.keyboard.press('Digit1'); await shot('10-world-picked');
      await page.mouse.click(scr.x, scr.y); await shot('11-world-menu-remembered');
      await page.keyboard.press('Escape');
    }
    // night
    await page.evaluate(() => { const g = window.__cb.game.getState().game; g.clock.t = Math.floor(g.clock.t) + 0.95; window.__cb.game.setState({ game: { ...g } }); });
    await frames(4); await page.locator('[data-testid^="task-btn-"]').nth(1).click(); await shot('12-night-row-menu');
    await page.close();
  }
  if (process.env.WORLD_ONLY !== '1') {
  // narrow window
  const page = await browser.newPage({ viewport: { width: 1100, height: 700 } });
  page.setDefaultTimeout(240000);
  await page.goto(`http://localhost:${port}/?lowrender=0.6&seed=7`);
  await page.waitForFunction(() => window.__cb?.qa?.lowrender);
  await page.evaluate(() => { window.__cb.store.getState().setQuality('low'); window.__cb.game.getState().setSpeed(0); });
  await page.keyboard.press('KeyF'); await page.waitForTimeout(800);
  await page.locator('[data-testid^="task-btn-"]').first().click(); await page.waitForTimeout(600);
  await page.screenshot({ path: `${outDir}/narrow-1100-row-menu.png` }); console.log('narrow');
  await page.close();
  }
} finally { await browser.close(); vite.kill(); }
