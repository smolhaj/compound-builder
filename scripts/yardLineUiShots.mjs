/**
 * The free Standard yard line through the real HUD: new game by the wizard, open the starter card (the fence row reads free), Place all, then the Defense step.
 *   node scripts/yardLineUiShots.mjs --out shots/yardlineui [--port 5342]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
const { chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5342)), out = resolve(opt('--out', 'shots/yardlineui'));
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(120000);
const issues = [];
page.on('pageerror', e => { issues.push('PAGEERROR ' + e.message); console.log('PAGEERROR', e.message); });
page.on('console', m => { if (m.type() === 'error') { issues.push(m.text().slice(0, 200)); console.log('CONSOLE ERROR', m.text().slice(0, 200)); } });
let n = 0;
const shot = async name => { await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(500); const f = `${out}/${String(++n).padStart(2, '0')}-${name}.png`; await page.screenshot({ path: f }); console.log('shot', f); };
const st = () => page.evaluate(() => { const g = window.__cb.game.getState().game; return { t: Math.floor(g.clock.t), money: Math.round(g.money), structures: g.structures.map(s => s.kind + (s.finishedAt !== null ? '*' : '')), runs: g.perimeter.length, tool: window.__cb.game.getState().tool, preview: window.__cb.store.getState().starterPreview?.pieces.filter(p => !p.later).length ?? null }; });
const click = async (name, exact = true) => { await page.getByRole('button', { name, exact }).first().click(); await page.waitForTimeout(400); };
try {
  await page.goto(`http://localhost:${port}/?new&lowrender`);
  await page.getByText('1. Region').waitFor();
  await page.waitForFunction(() => window.__cb?.qa?.lowrender);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Buy it and start' }).click();
  await page.waitForFunction(() => !window.__cb.game.getState().setupOpen);
  await page.evaluate(() => { const g = window.__cb.game.getState(); g.setSpeed(0); window.__cb.store.getState().setQuality('low'); const c = window.__cb.world.camp, cam = window.__cb.cam; cam.target.set(c.x, 0, c.z); cam.radius = 24; cam.pitch = 1.0; cam.yaw = 0.6; });
  await page.waitForTimeout(1500);
  console.log('start', JSON.stringify(await st()));
  await shot('1-start');
  const buildTab = page.getByRole('button', { name: /^Build/ }).first();
  if (await buildTab.count()) await buildTab.click().catch(() => {});
  await page.getByText('Lay out a starter compound').first().waitFor();
  await shot('2-build-drawer');
  await click('Lay out a starter compound');
  await page.waitForTimeout(800);
  await shot('3-starter-card');
  console.log('card', JSON.stringify(await st()));
  await click('Place all');
  await page.waitForTimeout(1000);
  await shot('4-placed');
  console.log('after place all', JSON.stringify(await st()));
  await page.evaluate(() => window.__cb.game.getState().advance(2));
  await shot('5-two-days');
  console.log('final', JSON.stringify(await page.evaluate(() => window.__cb.game.getState().game.perimeter.map(r => [r.kind, r.finishedAt !== null, Math.round(r.done), Math.round(r.hours)]))));
} catch (e) { console.log('ERR', e.message); await page.screenshot({ path: `${out}/err.png` }); }
console.log('issues', JSON.stringify(issues));
await browser.close(); vite.kill();
process.exit(0);
