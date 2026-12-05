/**
 * Esc in the photo viewer, the Save menu and Walk mode, before and after the press (one Esc, one thing).
 *   flock /tmp/cb.lock node scripts/escViewShots.mjs --out shots/esc [--port 5981]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5981)), out = opt('--out', 'shots/esc'); mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(300000);
page.on('pageerror', e => console.error('PAGEERROR', e.message));
const snap = async n => { await page.evaluate(() => window.__cb.qa.renderNow?.()).catch(() => {}); await page.waitForTimeout(500); await page.screenshot({ path: `${out}/${n}.png` }); console.log(`${out}/${n}.png`); };
const up = sel => page.evaluate(s => !!document.querySelector(s), sel);
try {
  await page.goto(`http://localhost:${port}/?seed=7&lowrender`);
  await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 300000 });
  await page.evaluate(() => { window.__cb.game.getState().setSpeed(0); });
  await page.waitForTimeout(1500);
  // layout A: the top menu holds the Save controls inline
  await page.locator('button[aria-label*="enu" i], [data-testid="top-menu-button"]').first().click().catch(() => {});
  await page.waitForTimeout(500); await snap('1-menu-open');
  console.log('menu panel up', await up('[data-testid="top-menu-panel"]'));
  await page.keyboard.press('Escape'); await page.waitForTimeout(400); await snap('2-menu-after-esc');
  console.log('menu panel up after Esc', await up('[data-testid="top-menu-panel"]'));
  // Classic layout: the Save popover and the photo viewer
  await page.keyboard.press('Alt+KeyL'); await page.waitForTimeout(800);
  await page.getByRole('button', { name: 'Save', exact: true }).first().click(); await page.waitForTimeout(400); await snap('3-save-popover-open');
  console.log('save panel up', await up('[data-testid="save-menu-panel"]'));
  await page.keyboard.press('Escape'); await page.waitForTimeout(400); await snap('4-save-popover-after-esc');
  console.log('save panel up after Esc', await up('[data-testid="save-menu-panel"]'));
  await page.getByRole('button', { name: /^View/ }).first().click(); await page.waitForTimeout(300);
  await page.getByRole('button', { name: 'Photo', exact: true }).first().click(); await page.waitForTimeout(400);
  await page.getByTestId('photo-take').click(); await page.waitForTimeout(800);
  await page.getByRole('button', { name: /^Years/ }).first().click().catch(() => {}); await page.waitForTimeout(600); await snap('4b-years');
  const th = page.getByTestId('album-photo').first();
  console.log('album photos', await th.count());
  await th.locator('img, canvas').first().click({ force: true }); await page.waitForTimeout(500); await snap('5-photo-viewer-open');
  console.log('viewer up', await up('[data-testid="photo-viewer"]'));
  await page.keyboard.press('Escape'); await page.waitForTimeout(400); await snap('6-photo-viewer-after-esc');
  console.log('viewer up after Esc', await up('[data-testid="photo-viewer"]'));
} catch (e) { console.error('ERR', e.message); await page.screenshot({ path: `${out}/err.png` }); }
await browser.close(); vite.kill(); process.exit(0);
