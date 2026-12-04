/**
 * Camp polish frames (first evening): real play (title, wizard by buttons, no ?lowrender), then frames at set hours.
 *   flock /tmp/cb.lock node scripts/campPolishShots.mjs <outDir> [--hours 21.5,2] [--views aerial,zoom,walk] [--ref] [--port 5983]
 * Software GL steps the tier down to Low within seconds, so every real-play frame is Low. `--ref` also draws each frame with
 * `?lowrender&looktier=high` + renderFull('high') for a High reference of the same hour and camera.
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const out = args.find(a => !a.startsWith('--') && !args[args.indexOf(a) - 1]?.startsWith('--')) ?? '/tmp/claude-0/cp4/out';
const port = Number(opt('--port', 5983));
const hours = opt('--hours', '21.5,2').split(',').map(Number), views = opt('--views', 'aerial,zoom,walk').split(','), ref = args.includes('--ref');
const SEED = Number(opt('--seed', 7));
const size = opt('--size', '1280x800').split('x').map(Number);
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let n = 0;
const base = `http://localhost:${port}/`;
async function newPage(q) {
  const page = await browser.newPage({ viewport: { width: size[0], height: size[1] } });
  page.setDefaultTimeout(120000);
  page.on('pageerror', e => console.log('PAGEERROR', e.message.slice(0, 200)));
  await page.goto(base + q);
  await page.evaluate(() => { try { localStorage.clear(); } catch {} });
  await page.goto(base + q);
  await page.waitForTimeout(2500);
  return page;
}
const say = m => console.log(`[${new Date().toISOString().slice(11, 19)}] ${m}`);
async function start(page) {
  say('wizard');
  const ng = page.getByRole('button', { name: /New game/ });
  if (await ng.count()) await ng.first().click();   // (with ?seed= the title is skipped and the wizard is already up)
  await page.getByText('1. Region').waitFor(); await page.evaluate(s => window.__cb.store.setState({ seed: s }), SEED); await page.waitForTimeout(500);   // (pin the lot: the seed is random per run)
  await page.getByRole('button', { name: 'Next', exact: true }).click(); await page.waitForTimeout(500);
  const cards = page.locator('button', { hasText: /acres/ }).filter({ hasText: /Leaves \$/ });
  if (await cards.count()) { const texts = await cards.allInnerTexts(); say('lots: ' + texts.map(t => t.replace(/\s+/g, ' ').slice(0, 90)).join(' || ')); const pick = args.includes('--lotn') ? cards.nth(Number(opt('--lotn', 0))) : args.includes('--last') ? cards.last() : args.includes('--nohouse') ? (cards.filter({ hasNotText: /house|cabin|home|trailer|mobile/i }).first()) : cards.first(); await pick.click(); }
  await page.getByRole('button', { name: 'Next', exact: true }).click(); await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Buy it and start' }).click();
  await page.waitForFunction(() => !window.__cb.game.getState().setupOpen);
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__cb.game.getState().setSpeed(0));
  for (let i = 0; i < 4; i++) { const nx = page.locator('[data-testid=welcome-next]'); if (!(await nx.count())) break; await nx.click().catch(() => {}); await page.waitForTimeout(300); }
}
// clock.t is in days; the hour of day reads from the fraction. Probe the mapping once, then aim.
async function setHour(page, h) {
  say('hour ' + h);
  for (let k = 0; k < 3; k++) {
    const cur = await page.evaluate(() => window.__cb.store.getState().timeOfDay);
    let d = h - cur; if (d > 12) d -= 24; if (d < -12) d += 24;
    if (Math.abs(d) < 0.05) return;
    await page.evaluate(d => {
      const gs = window.__cb.game; const g = gs.getState().game;
      gs.setState({ game: { ...g, clock: { ...g.clock, t: g.clock.t + d / 24 } } });
    }, d);
    const f0 = await page.evaluate(() => window.__cb.qa.frames);
    await page.waitForFunction(n => window.__cb.qa.frames >= n, f0 + 3, { polling: 200 });
  }
}
async function frame(page, name, full) {
  if (full) await page.evaluate(() => window.__cb.qa.renderFull('high'));
  else { const f0 = await page.evaluate(() => window.__cb.qa.frames); await page.waitForFunction(n => window.__cb.qa.frames >= n, f0 + 4, { polling: 200 }); }
  const f = `${out}/${String(++n).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: f, timeout: 180000 });
  const info = await page.evaluate(() => { const cb = window.__cb, p = cb.ws.camera.position, c = cb.world.camp; return { hour: +cb.store.getState().timeOfDay.toFixed(2), q: cb.store.getState().quality, campDist: +Math.hypot(p.x - c.x, p.z - c.z).toFixed(2), camY: +p.y.toFixed(2), fire: +(cb.world.atmos?.firePit?.lit ?? -1).toFixed(2) }; });
  console.log(f, JSON.stringify(info));
}
async function camView(page, v) {
  await page.evaluate(v => {
    const cb = window.__cb, c = cb.world.camp;
    if (cb.tour.active) document.querySelector('[data-testid=bar-cam-diorama]')?.click();
    if (v === 'aerial') { cb.cam.target.set(c.x, 0, c.z); cb.cam.radius = 22; cb.cam.pitch = 0.9; }
    else if (v === 'zoom') { cb.cam.target.set(c.x, 0, c.z); cb.cam.radius = 4; cb.cam.pitch = 0.6; }
  }, v);
}
async function menuShots(page) {
  // the Menu button: hover (the card), press (the popover opens, the card goes), then both frames
  const b = page.locator('[data-testid=top-menu]');
  await b.hover(); await page.waitForTimeout(1800);
  await frame(page, 'menu-1-hover-card', false);
  await b.click(); await page.waitForTimeout(2500);
  await frame(page, 'menu-2-popover-open', false);
  const tip = await page.locator('[data-hover-card]').count();
  console.log('hover cards present while popover open:', tip);
  await b.click(); await page.mouse.move(600, 500);
}
async function run(page, tag, full) {
  if (args.includes('--fire')) await page.evaluate(f => { window.__cb.world.atmos.qa.fire = f; }, Number(opt('--fire', 0.18)));
  for (const h of hours) {
    await setHour(page, h);
    // let the family settle where the hour puts them (the clock jump leaves them where 17:00 did): run the sim a few seconds, then hold
    await page.evaluate(() => window.__cb.game.getState().setSpeed(1)); await page.waitForTimeout(Number(opt('--settle', 5000)));
    await page.evaluate(() => window.__cb.game.getState().setSpeed(0)); await setHour(page, h); await page.waitForTimeout(600);
    for (const v of views) {
      if (v === 'walk') { await page.evaluate(() => { const cb = window.__cb; if (!cb.tour.active) document.querySelector('[data-testid=bar-cam-walk]')?.click(); }); }
      else await camView(page, v);
      await page.waitForTimeout(800);
      await frame(page, `${tag}-${String(h).replace('.', '_')}-${v}`, full);
    }
  }
}
try {
  say('open');
  const p1 = await newPage('');
  await start(p1);
  await run(p1, 'real', false);
  if (args.includes('--menu')) { await camView(p1, 'aerial'); await menuShots(p1); }
  await p1.close();
  if (ref) {
    const p2 = await newPage('?lowrender&looktier=high');
    await start(p2);
    await run(p2, 'ref', true);
  }
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
