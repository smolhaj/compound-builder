// The Comfort group of the Build tab through the real HUD (layout A) at 1280x800: the group, then each piece hovered for its bill and time.
//   node scripts/comfortBuildShots.mjs <outDir> [port=5981]
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const out = process.argv[2], port = Number(process.argv[3] || 5981);
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(300000);
page.on('pageerror', e => console.log('PAGEERROR', e.message.slice(0, 200)));
const click = async name => { await page.getByRole('button', { name, exact: true }).first().click(); await page.waitForTimeout(350); };
const shot = async name => { await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(500); await page.screenshot({ path: `${out}/${name}.png` }); console.log(name); };
try {
  await page.goto(`http://localhost:${port}/?new&lowrender&layout=a&region=pnw`);
  await page.getByText('1. Region').waitFor();
  await page.waitForFunction(() => window.__cb?.qa?.lowrender);
  await click('Next'); await click('Next'); await page.getByRole('button', { name: 'Buy it and start' }).click();
  await page.waitForFunction(() => !window.__cb.game.getState().setupOpen);
  await page.evaluate(() => { const st = window.__cb.game.getState(); st.setSpeed(0); window.__cb.store.getState().setQuality('low'); st.setWelcome(false); });
  await page.waitForTimeout(1200);
  await page.getByTestId('bar-build').click(); await page.mouse.move(640, 600); await page.waitForTimeout(400);
  const chips = page.getByTestId('build-chips');
  console.log('chips', await chips.innerText());
  await chips.getByRole('button', { name: /Comfort/ }).first().click(); await page.waitForTimeout(500);
  await shot('01-build-tab-comfort');
  const cards = page.locator('[data-testid="build-card"]');
  const n = await cards.count(); console.log('cards', n);
  for (let i = 0; i < n; i++) {
    const name = (await cards.nth(i).innerText()).split('\n')[0].toLowerCase().replace(/[^a-z]+/g, '-');
    await cards.nth(i).hover(); await page.waitForTimeout(600);
    await shot(`02-card-${i}-${name}`);
  }
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
