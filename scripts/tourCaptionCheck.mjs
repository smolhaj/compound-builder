// The Tour must stop at finished buildings with a caption. flock /tmp/cb.lock node scripts/tourCaptionCheck.mjs [port]
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const port = Number(process.argv[2] || 6461);
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
page.setDefaultTimeout(300000);
await page.goto(`http://localhost:${port}/?seed=7&region=mountain_west&lowrender`);
await page.waitForFunction(() => window.__cb?.qa?.renderNow);
await page.evaluate(() => {
  const cb = window.__cb, G = cb.game, c = cb.world.camp; G.getState().setSpeed(0);
  G.setState(s => ({ game: { ...s.game, money: 5_000_000 } }));
  for (const [k, dx, dz] of [['timber_cabin', 8, 0], ['workshop', -8, 4], ['barn', 0, -12]]) { const sp = cb.tool.findSpot(k, c.x + dx, c.z + dz, 0, 3); if (sp) G.getState().plan(k, sp[0], sp[1], 0); }
  G.setState(s => { const g = structuredClone(s.game); for (const st of g.structures) { st.stage = 5; st.done = 0; st.finishedAt = 0; } return { game: g }; });
});
for (let i = 0; i < 10; i++) await page.evaluate(() => window.__cb.qa.renderNow());
await page.getByRole('button', { name: 'Tour', exact: true }).first().click();
const caps = new Set();
for (let i = 0; i < 160; i++) { const c = await page.evaluate(() => window.__cb.store.getState().tourCaption?.title ?? null); if (c) caps.add(c); await page.waitForTimeout(500); }
console.log('CAPTIONS', JSON.stringify([...caps]));
await browser.close(); vite.kill(); setTimeout(() => process.exit(caps.size ? 0 : 1), 200);
