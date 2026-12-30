// Every animal the game draws, on one set of sheets: a row per model, a person beside each at eye level, side, walk, graze, the far level of detail and the
// diorama distance; day, then night. Only the real renderer on a neutral ground, no game (the animals inside buildings and scenes: herdShots.mjs).
//   flock /tmp/cb.lock node scripts/animalRoster.mjs <outDir> [port=5993]
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const out = process.argv[2], port = Number(process.argv[3] || 5993);
mkdirSync(out, { recursive: true });
const SHEETS = { stock: 'cow,steer@1,goat,sheep,pig,rabbit,hen,rooster', hoofed: 'deer,elk,moose,pronghorn,javelina', wild: 'bear,cougar,wolf,coyote,cat', small: 'turkey,grouse,duck,goose,rabbit,squirrel', dogs: 'dog_lab,dog_shepherd,dog_hound,dog_collie,dog_terrier,dog_mutt' };
const COLS = 'stand:eye:0,stand:side:0,walk:side:0,graze:side:0,stand:side:1,stand:side:2,stand:dio:1', NIGHT = 'stand:eye:0,stand:dio:1';
const only = process.argv[4] ? process.argv[4].split(',') : Object.keys(SHEETS);
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(180000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  for (const name of only) for (const night of [0, 1]) {
    const rows = SHEETS[name].split(','), cols = night ? NIGHT : COLS, cw = 270;
    await page.setViewportSize({ width: cols.split(',').length * cw, height: rows.length * Math.round(cw * 0.72) });
    await page.goto(`http://localhost:${port}/scripts/animalviewer.html?multi=${rows.join(',')}&cols=${cols}&cw=${cw}&person=1&q=medium&night=${night}`);
    await page.waitForFunction(() => window.__done);
    const f = `${out}/roster-${name}-${night ? 'night' : 'day'}.jpg`;
    await page.screenshot({ path: f, type: 'jpeg', quality: 88 }); console.log(f);
  }
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
