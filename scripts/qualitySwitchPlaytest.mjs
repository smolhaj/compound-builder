/**
 * Quality tiers Low / Medium / High switched mid-game through the real Graphics select, in diorama, walk and fly, at day and night, with the sim running.
 *   flock /tmp/cb.lock node scripts/qualitySwitchPlaytest.mjs --out /tmp/claude-0/pt3/q1 --start 'seed=5&region=appalachia' [--port 6318]
 * Real (not on-demand) rendering: this is the game loop as a player runs it. Reports console errors / pageerrors / lost contexts and frame time per tier.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 6318)), out = resolve(opt('--out', '/tmp/claude-0/pt3/q')), start = opt('--start', 'seed=5&region=appalachia');
mkdirSync(out, { recursive: true });
const issues = [], notes = [];
const issue = s => { if (!issues.includes(s)) { issues.push(s); console.log('ISSUE', s); } };
const note = s => { notes.push(s); console.log(s); };
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(300000);
page.on('pageerror', e => issue('PAGEERROR ' + e.message.slice(0, 300)));
page.on('crash', () => issue('PAGE CRASHED'));
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') { const t = m.text().slice(0, 300); if (!/GPU stall|ReadPixels|Download the React/.test(t)) issue(`console ${m.type()}: ${t}`); } });
let n = 0;
const shot = async name => { const f = `${out}/${String(++n).padStart(2, '0')}-${name}.png`; await page.screenshot({ path: f, timeout: 180000 }); console.log('shot', f); };
const q = () => page.evaluate(() => { const cb = window.__cb, s = cb.store.getState(), r = cb.ws.renderer; return { quality: s.quality, calls: r.info.render.calls, tris: r.info.render.triangles, frames: cb.qa.frames, ms: +cb.qa.frameMs.toFixed(1), shadows: r.shadowMap.enabled, pr: r.getPixelRatio(), ctxLost: r.getContext().isContextLost(), notice: s.perfNotice }; });
await page.goto(`http://localhost:${port}/?${start}`);
await page.waitForFunction(() => window.__cb?.qa, null, { timeout: 600000 });
await page.waitForTimeout(4000);
await page.evaluate(() => { const cb = window.__cb; cb.game.getState().setSpeed(2); cb.store.getState().setWeatherMode?.('clear'); });
note('start ' + JSON.stringify(await q()));
const setQ = async (v) => {
  const vt = page.getByTestId('view-toggle'); const sel = page.locator('select[aria-label="Graphics quality"]');
  if (!(await sel.count())) { await vt.click(); await page.waitForTimeout(300); }
  if (!(await sel.count())) { issue('Graphics select not found'); return; }
  await sel.selectOption(v); await page.waitForTimeout(2500);
  const s = await q(); note(`-> ${v}: ${JSON.stringify(s)}`);
  if (s.quality !== v) issue(`quality select ${v} left quality ${s.quality}`);
  if (s.ctxLost) issue(`context lost after ${v}`);
  if (v === 'low' && s.shadows) issue('Low still has shadows enabled');
  if (v !== 'low' && !s.shadows) issue(`${v} has no shadows enabled`);
};
const clickCam = async name => { await page.getByRole('button', { name, exact: true }).first().click(); await page.waitForTimeout(1200); };
const seq = [['medium', 'diorama'], ['high', 'diorama'], ['low', 'diorama'], ['high', 'walk'], ['low', 'walk'], ['medium', 'fly'], ['high', 'fly'], ['low', 'fly']];
let night = false;
for (const [v, cam] of seq) {
  if (cam !== 'diorama') await clickCam(cam[0].toUpperCase() + cam.slice(1));
  await setQ(v);
  if (!night && v === 'high' && cam === 'fly') { night = true; await page.evaluate(() => window.__cb.store.getState().setTimeOfDay(22)); await page.waitForTimeout(1500); await setQ('high'); await setQ('medium'); await setQ('low'); await setQ('high'); }
  await shot(`${v}-${cam}`);
  if (cam !== 'diorama') { await page.keyboard.press('Escape'); await page.waitForTimeout(800); }
  const day = await page.evaluate(() => window.__cb.game.getState().game.clock.t); note('sim day ' + day.toFixed(2));
}
// rapid toggling
for (let i = 0; i < 6; i++) await setQ(['low', 'medium', 'high'][i % 3]);
const final = await q(); note('final ' + JSON.stringify(final));
writeFileSync(`${out}/report.json`, JSON.stringify({ start, issues, notes }, null, 1));
console.log('ISSUES', JSON.stringify(issues, null, 1));
await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200);
