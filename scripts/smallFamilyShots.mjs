/**
 * The gate card with "Take cover and send for help" for a small family (sim/smallFamily.ts), desktop 1280x800.
 *   flock /tmp/cb.lock node scripts/smallFamilyShots.mjs --out shots/smallfamily [--port 5391]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
const { chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5391)), out = resolve(opt('--out', 'shots/smallfamily'));
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(120000);
page.on('pageerror', e => console.log('PAGEERROR', e.message));
try {
  await page.goto(`http://localhost:${port}/?new&lowrender&looktier=high`);
  await page.getByText('1. Region').waitFor();
  await page.waitForFunction(() => window.__cb?.qa?.lowrender);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Buy it and start' }).click();
  await page.waitForFunction(() => !window.__cb.game.getState().setupOpen);
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    const G = window.__cb.game; G.getState().setSpeed(0);
    const g = structuredClone(G.getState().game);
    g.gate.pending = { id: 'qa1', kind: 'gang', day: Math.floor(g.clock.t), title: 'An armed crew', dossier: ['5 of them, organized, rifles.', 'They know what they want, and they think you have it.'], size: 5, armed: true, strength: 60, wants: { canned: 8, fuel: 4 }, stances: ['hide', 'cover', 'parley', 'defend', 'trade'], temper: 'hard' };
    G.setState({ game: g });
  });
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.__cb.qa.renderNow());
  await page.screenshot({ path: `${out}/01-gate-card-cover.png` });
  console.log('shot', out);
} finally { await browser.close(); vite.kill(); }
