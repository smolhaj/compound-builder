// "What the land gives" frames: Land drawer, What it gives page, by region and season, at two window sizes.
//   flock /tmp/cb.lock node scripts/landGivesShots.mjs <outDir> [port=5993]
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const out = process.argv[2], port = Number(process.argv[3] || 5993);
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const CASES = [
  { name: 'mtwest-melt', w: 1280, h: 800, region: 'mountain_west', doy: 120, spring: true, creek: true, aquifer: 1, pressure: 0 },
  { name: 'appalachia-fall', w: 1280, h: 800, region: 'appalachia', doy: 285, spring: true, creek: true, aquifer: 0.9, pressure: 0.2 },
  { name: 'desert-latesummer', w: 1512, h: 860, region: 'desert', doy: 230, spring: false, creek: false, aquifer: 0.6, pressure: 0.6 },
  { name: 'pnw-summer', w: 1512, h: 860, region: 'pnw', doy: 200, spring: true, creek: true, aquifer: 1, pressure: 0.05 },
];
try {
  for (const c of CASES) {
    const page = await browser.newPage({ viewport: { width: c.w, height: c.h } });
    page.setDefaultTimeout(600000);
    page.on('pageerror', e => console.error('pageerror:', e.message));
    await page.goto(`http://localhost:${port}/?seed=7&lowrender=0.9&looktier=high`);
    await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 300000 });
    await page.evaluate(c => {
      const cb = window.__cb, G = cb.game; G.getState().setSpeed(0);
      G.setState(s => { const g = structuredClone(s.game); g.site.region = c.region; g.site.spring = c.spring; g.site.creek = c.creek; g.site.timber = 1.1;
        const cur = ((g.clock.startDoy - 1 + Math.floor(g.clock.t)) % 365) + 1; g.clock.t += (c.doy - cur + 365) % 365;
        g.wild.aquifer = c.aquifer; g.wild.pressure = c.pressure; g.wild.forage = { nuts: 0.6 }; g.stock.snares = 1; return { game: g }; });
      cb.store.getState().setHudHidden(false); G.getState().dismissCard?.();
    }, c);
    await page.getByRole('button', { name: /^Land/ }).first().click({ timeout: 8000 }).catch(e => console.error('land tab', e.message));
    await page.getByRole('button', { name: /What it gives/ }).first().click({ timeout: 8000 }).catch(e => console.error('page chip', e.message));
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${out}/${c.name}.png` });
    console.error('shot', c.name);
    await page.close();
  }
} finally { await browser.close(); vite.kill(); }
