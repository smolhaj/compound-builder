/**
 * Household bonds shots: the Family tab's "Close to each other" rows and the chronicle lines, at 1280x800 and phone width.
 *   node scripts/bondShots.mjs [--port 5347] [--out shots/peopledepth]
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
const port = Number(opt('--port', 5347));
const outDir = resolve(opt('--out', 'shots/peopledepth'));
mkdirSync(outDir, { recursive: true });

const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => {
  vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); });
  vite.on('exit', c => fail(new Error(`vite exited ${c}`)));
});
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  for (const [tag, vp] of [['desk', { width: 1280, height: 800 }]]) {
    const page = await browser.newPage({ viewport: vp });
    page.setDefaultTimeout(240000);
    page.on('pageerror', e => console.error('pageerror:', e.message));
    await page.goto(`http://localhost:${port}/?lowrender=0.6&looktier=high&seed=7`);
    await page.waitForFunction(() => window.__cb?.qa?.lowrender);
    await page.evaluate(() => { window.__cb.store.getState().setQuality('low'); window.__cb.game.getState().setSpeed(0); });
    const frames = async (n) => { const f0 = await page.evaluate(() => window.__cb.qa.frames); await page.waitForFunction(k => window.__cb.qa.frames >= k, f0 + n, { polling: 200 }); };
    const shot = async (name) => { await frames(2); await page.screenshot({ path: `${outDir}/${tag}-${name}.png` }); console.log(tag, name); };
    await page.evaluate(() => { const cb = window.__cb, g = cb.game.getState().game;
      g.clock.t = 12;
      const [a, b, c, d] = g.people;
      for (const p of g.people) { p.skills.medic = 0; p.skills.mechanic = 1; }
      a.skills.gardener = 6; b.skills.builder = 5;
      if (d) { d.kid = false; d.age = 21; d.partner = undefined; d.kin = true; }
      g.personState.forEach((ps, i) => { ps.needs.morale = i % 2 ? 44 : 50; });
      g.lineage.courting = [];
      g.gate.camps = [{ id: 'c1', title: 'A couple from the subdivision', people: [{ ...b, id: 'x1', first: 'Dale', kid: false }, { ...b, id: 'x2', first: 'Mara', kid: false }], brings: {}, from: 2, until: 32, character: 'lazy', learned: [], hungry: 0, fed: 56000, worked: 62 }];
      cb.game.setState({ game: { ...cb.game.getState().game } }); });
    await frames(3);
    await page.getByRole('button', { name: /^Family/ }).first().click().catch(() => {});
    await page.getByText('First weeks').first().scrollIntoViewIfNeeded();
    await shot('1-gaps');
    await page.getByText('Courtship and children').first().scrollIntoViewIfNeeded();
    await shot('2-courtship');
    await page.getByText('best for').first().scrollIntoViewIfNeeded();
    await shot('3-bestfor');
    await page.getByRole('button', { name: /^Outside/ }).first().click(); await frames(2);
    await page.getByRole('button', { name: /^Camps/ }).first().click(); await frames(2);
    await page.getByText('Hours per adult').first().scrollIntoViewIfNeeded();
    await shot('4-trial');
    await page.close();
  }
} finally { await browser.close(); vite.kill(); }
