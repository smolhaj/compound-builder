/**
 * Compound board shots: fresh start, mid-game (roof, well, solar, garden, guards), a crisis; at 1280x800 and phone width.
 *   node scripts/boardShots.mjs [--port 5261] [--out /tmp/claude-0/armory/frames]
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
const port = Number(opt('--port', 5261));
const outDir = resolve(opt('--out', '/tmp/claude-0/armory/frames'));
mkdirSync(outDir, { recursive: true });

const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => {
  vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); });
  vite.on('exit', c => fail(new Error(`vite exited ${c}`)));
});
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  for (const [tag, vp] of [['d1280', { width: 1280, height: 800 }], ['d1512', { width: 1512, height: 860 }]]) {
    const page = await browser.newPage({ viewport: vp });
    page.setDefaultTimeout(240000);
    page.on('pageerror', e => console.error('pageerror:', e.message));
    await page.goto(`http://localhost:${port}/?lowrender=0.6&seed=7`);
    await page.waitForFunction(() => window.__cb?.qa?.lowrender);
    await page.evaluate(() => { window.__cb.store.getState().setQuality('low'); window.__cb.game.getState().setSpeed(0); });
    const frames = async (n) => { const f0 = await page.evaluate(() => window.__cb.qa.frames); await page.waitForFunction(k => window.__cb.qa.frames >= k, f0 + n, { polling: 200 }); };
    const shot = async (name) => { await frames(2); await page.screenshot({ path: `${outDir}/${tag}-${name}.png` }); console.log(tag, name); };
    await page.evaluate(() => { const cb = window.__cb, g = cb.game.getState().game; g.money = 5000; g.stock.gun_cleaning = 0; g.stock.gun_safe = 0;
      g.armory.guns.push({ id: 'g90', model: 'colt_6920', condition: 0.9, fired: 800, dirty: 700, where: 'house', carrier: null }, { id: 'g91', model: 'ruger_gp100', condition: 0.95, fired: 200, dirty: 120, where: 'house', carrier: null }, { id: 'g92', model: 'rem_700', condition: 1, fired: 10, dirty: 0, where: 'house', carrier: null });
      g.armory.wear = 0.45; g.armory.trust = 35; g.disaster.hitAt = g.clock.t - 200; g.disaster.kind = g.disaster.kind || 'grid_down';
      { const cb2 = window.__cb; const sp = cb2.world.camp; void sp; g.perimeter.push({ id: 'qa_run', kind: 'woven_wire', pts: [[0, 0], [20, 0], [20, 20], [0, 20], [0, 0]], gates: [], done: 80, hours: 80, supplied: true, finishedAt: g.clock.t - 100 }); }
      g.people[0].age = 68; g.armory.ammo = { '556': 300, '357': 60, '308': 40 }; g.armory.damp = { '556': 0.32, '308': 0.12 };
      cb.game.setState({ game: { ...cb.game.getState().game } }); });
    await frames(3);
    await page.keyboard.press('KeyD'); await frames(3); await shot('1-defense-top');
    await page.evaluate(() => { for (const el of document.querySelectorAll('*')) if (el.scrollHeight > el.clientHeight + 20 && getComputedStyle(el).overflowY !== 'visible') el.scrollTop = 0; });
    await shot('2-defense-again');
    await page.close();
  }
} finally { await browser.close(); vite.kill(); }

