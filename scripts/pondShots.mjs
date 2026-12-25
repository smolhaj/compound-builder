/**
 * What a farm pond is good for, in the UI (docs/layout/farm_ponds.md): a listing card with a pond, the Land page, the Water, Food and Hunting pages, and the pond itself with a barn beside it.
 *   flock /tmp/cb.lock node scripts/pondShots.mjs --out /tmp/claude-0/ponds149/frames [--port 5849] [--only listing,land]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const out = opt('--out', '/tmp/pondshots'), port = Number(opt('--port', 5849)), only = opt('--only', '').split(',').filter(Boolean), want = n => !only.length || only.includes(n);
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(300000);
page.on('pageerror', e => console.error('PAGEERROR', e.message));
/** Draw the world (lowrender paints only when asked), look at the pond, then the frame. */
const shot = async n => {
  await page.evaluate(() => { const w = window.__cb; if (!w?.world?.parcel?.pond || !w.qa?.renderFull) return; const p = w.world.parcel.pond; w.cam.target.set(p.x, p.y, p.z); w.cam.radius = 26; w.cam.phi = 1.15; w.qa.renderFull('high'); }).catch(e => console.error('render', e.message));
  await page.waitForTimeout(6000); await page.screenshot({ path: `${out}/${n}.png`, timeout: 200000 }); console.log('shot', n); };
const click = async (re, exact) => { await page.getByRole('button', { name: re, exact }).first().click({ timeout: 15000 }).catch(e => console.error('click', String(re), e.message.split('\n')[0])); };
try {
  if (want('listing')) {
    await page.goto(`http://localhost:${port}/?new&seed=${opt('--seed', '7')}&lowrender=0.5`);
    await page.getByRole('button', { name: /Ozarks/ }).first().click();
    await click(/^(Next|Continue|Land)/);
    await page.waitForTimeout(3000);
    const row = page.getByText('Farm pond: stock water', { exact: false }).first();
    if (await row.count()) await row.scrollIntoViewIfNeeded(); else console.error('no pond listed for this seed');
    await shot('listing');
  }
  if (['land', 'water', 'food', 'fish', 'pond'].some(want)) {
    await page.goto(`http://localhost:${port}/?region=ozarks&nocreek&seed=7&lay=facing:N,road:deadR,woods:back,pond:yes&lowrender=0.8&looktier=high`);
    await page.waitForFunction(() => window.__cb?.qa?.renderNow && window.__cb.world?.parcel, null);
    await page.evaluate(() => {
      const cb = window.__cb, G = cb.game; G.getState().setSpeed(0);
      G.setState(s => { const g = structuredClone(s.game); g.clock.t += (160 - g.clock.startDoy + 365) % 365; g.stock.goat = 6; g.wild.pond = 0.55; return { game: g }; });
      cb.store.getState().setHudHidden(false); G.getState().dismissCard?.();
    });
    if (want('land')) { await click(/^Land/); await click(/What it gives/); await shot('land'); await page.keyboard.press('Escape'); }
    if (want('water')) { await click(/^(Systems|Power|Utilities)/); await click(/^Water/); await shot('water'); await page.keyboard.press('Escape'); }
    if (want('food')) { await click(/^Supplies/); await click(/^Stores/); await shot('food'); await page.keyboard.press('Escape'); }
    if (want('fish')) { await click(/^Supplies/); await click(/Keeping/); await click(/Hunting & fishing/); await page.getByTestId('pond-fish').scrollIntoViewIfNeeded(); await shot('fish');
      await page.evaluate(() => window.__cb.game.setState(s => { const g = structuredClone(s.game); g.stock.fishing_gear = 1; g.wild.pond = 1; return { game: g }; })); await shot('fish-license'); }
    if (want('pond')) {
      await page.keyboard.press('Escape');
      await page.evaluate(() => {
        const { world, cam, store } = window.__cb, p = world.parcel.pond; store.getState().setHudHidden(true); store.getState().setQuality('high');
        cam.target.set(p.x, p.y, p.z); cam.radius = 26; cam.phi = 1.15; window.__cb.qa.renderNow();
      });
      await shot('pond');
    }
  }
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
