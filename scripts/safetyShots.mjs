/**
 * Frames of the safety net: the recover screen (error boundary), the lost-graphics notice, the save-failed banner,
 * the photo viewer and the Save menu closing on Esc.   node scripts/safetyShots.mjs [--out dir]
 * (Run under `flock /tmp/cb.lock`; starts its own Vite server.)
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const out = resolve(opt('--out', 'shots/safety')); mkdirSync(out, { recursive: true });
const port = Number(opt('--port', 5198));
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error(`vite ${c}`))); });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const log = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(120000);
  page.on('pageerror', e => log.push('pageerror: ' + e.message));
  const open = async () => { await page.goto(`http://localhost:${port}/?seed=7`); await page.waitForFunction(() => window.__cb, null, { timeout: 90000 }); await page.waitForTimeout(3000); };
  const shot = async n => { await page.screenshot({ path: `${out}/${n}.png` }); console.log('shot', n); };

  // 1. lost graphics
  await open();
  await page.evaluate(() => document.dispatchEvent(new Event('webglcontextlost', { cancelable: true })));
  await page.waitForTimeout(600); await shot('lost-context');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  log.push('lost notice after Esc: ' + (await page.locator('[role=alertdialog]').count()));
  await shot('lost-context-after-esc');

  // 2. save failed banner
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function () { throw new DOMException('quota', 'QuotaExceededError'); };
    window.__restorePut = () => { IDBObjectStore.prototype.put = put; };
  });
  await page.evaluate(async () => { const m = await import('/src/store/saveStatus.ts'); await m.saveNow(); });
  await page.waitForTimeout(500); await shot('save-failed-banner');

  // 3. recover screen: break the render by emptying the store
  await page.evaluate(() => window.__restorePut());
  await page.goto(`http://localhost:${port}/?seed=7&qa=crash`);
  await page.waitForTimeout(800); await shot('recover-screen');
  const hasRecover = await page.locator('[role=alertdialog]').count();
  log.push('recover dialogs: ' + hasRecover);

  // 4. no-WebGL screen with a stored autosave, export it
  const p2 = await ctx.newPage(); p2.setDefaultTimeout(60000);
  await p2.goto(`http://localhost:${port}/?seed=7`);
  await p2.waitForFunction(() => window.__cb, null, { timeout: 90000 });
  await p2.evaluate(async () => { const m = await import('/src/store/saveStatus.ts'); await m.saveNow(); });
  await p2.close();
  const p3 = await ctx.newPage(); p3.setDefaultTimeout(60000);
  await p3.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...r) { return /webgl/.test(t) ? null : g.call(this, t, ...r); }; });
  await p3.goto(`http://localhost:${port}/?seed=7`);
  await p3.waitForTimeout(4000);
  await p3.screenshot({ path: `${out}/no-webgl.png` }); console.log('shot no-webgl');
  const dl = p3.waitForEvent('download', { timeout: 8000 }).catch(() => null);
  await p3.getByText('Export my game').click();
  const d = await dl; log.push('no-webgl export download: ' + (d ? d.suggestedFilename() : 'none'));
  await p3.screenshot({ path: `${out}/no-webgl-exported.png` });
} finally { console.log(log.join('\n')); await browser.close(); vite.kill(); }
