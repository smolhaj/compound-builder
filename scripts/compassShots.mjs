// The HUD compass (ui/hud/Compass.tsx): where it sits against the bottom bar and ticker at 1280x800 and 1512x860, a turned camera, and a click that turns the view north up.
//   flock /tmp/cb.lock node scripts/compassShots.mjs <outDir> [port=5996]
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const { chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs');
const out = process.argv[2], port = Number(process.argv[3] || 5996);
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(600000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  await page.goto(`http://localhost:${port}/?seed=7&region=mountain_west&lowrender=0.6`);
  await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 300000 });
  await page.evaluate(() => { window.__cb.game.getState().setSpeed(0); window.__cb.store.getState().setQuality('low'); });
  const draw = async () => { for (let i = 0; i < 3; i++) await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(400); };
  const dismiss = async () => { for (let i = 0; i < 4; i++) { await page.keyboard.press('Escape'); for (const n of ['Start', 'OK', 'Got it', 'Continue', 'Skip']) { const b = page.getByRole('button', { name: n, exact: true }).first(); if (await b.count()) await b.click({ timeout: 1500 }).catch(() => {}); } } };
  await draw(); await dismiss(); await page.evaluate(() => window.__cb.store.getState().setCameraMode?.('diorama')); await draw();
  const rects = () => page.evaluate(() => {
    const r = e => { if (!e) return null; const b = e.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), r: Math.round(b.right), b: Math.round(b.bottom) }; };
    const compass = document.querySelector('[data-testid="compass"]');
    // every fixed/absolute element near the compass that is not the compass itself
    const cb = compass?.getBoundingClientRect(); const hits = [];
    if (cb) for (const e of document.querySelectorAll('body *')) { if (e === compass || compass.contains(e) || e.contains(compass) || e.tagName === 'CANVAS') continue; const b = e.getBoundingClientRect(); if (b.width < 4 || b.height < 4) continue; const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || cs.display === 'none' || cs.pointerEvents === 'none' && !e.textContent?.trim()) continue; if (b.width > innerWidth * 0.9 && b.height > innerHeight * 0.9) continue; if (b.left < cb.right && b.right > cb.left && b.top < cb.bottom && b.bottom > cb.top && e.children.length === 0 || (b.left < cb.right && b.right > cb.left && b.top < cb.bottom && b.bottom > cb.top && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && b.width < innerWidth * 0.9)) hits.push({ tag: e.tagName, id: e.dataset?.testid ?? '', t: (e.textContent ?? '').trim().slice(0, 30), rect: r(e) }); }
    return { vp: [innerWidth, innerHeight], compass: r(compass), bottomBar: r(document.querySelector('[data-testid="bottom-bar"]')) , overlaps: hits.slice(0, 12), yaw: window.__cb.cam.yaw, title: compass?.title };
  });
  for (const [w, h] of [[1280, 800], [1512, 860]]) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(500); await draw();
    console.log(w + 'x' + h, JSON.stringify(await rects()));
    await page.screenshot({ path: `${out}/compass-${w}x${h}-default.png` });
    // zoom crop of the bottom right corner
    await page.screenshot({ path: `${out}/compass-${w}x${h}-corner.png`, clip: { x: w - 420, y: h - 160, width: 420, height: 160 } });
    // turn the camera, shoot, click, shoot
    await page.evaluate(() => { window.__cb.cam.yaw += 2.2; }); await draw();
    const y0 = await page.evaluate(() => window.__cb.cam.yaw);
    await page.screenshot({ path: `${out}/compass-${w}x${h}-turned.png`, clip: { x: w - 420, y: h - 160, width: 420, height: 160 } });
    await page.getByTestId('compass').click(); await page.waitForTimeout(2500); await draw();
    const y1 = await page.evaluate(() => window.__cb.cam.yaw);
    console.log('yaw before click', y0, 'after', y1);
    await page.screenshot({ path: `${out}/compass-${w}x${h}-after-click.png` });
    await page.screenshot({ path: `${out}/compass-${w}x${h}-after-click-corner.png`, clip: { x: w - 420, y: h - 160, width: 420, height: 160 } });
  }
} finally { await browser.close(); vite.kill(); }
