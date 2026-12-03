/**
 * Governance shots: Family > How the place is run (forms, two faction lines, someone restless) and the Compound board morale-row note,
 * at 1280x800 and 1920x1080.   node scripts/govShots.mjs [--port 5263] [--out shots/gov]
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
const port = Number(opt('--port', 5263));
const outDir = resolve(opt('--out', 'shots/gov'));
mkdirSync(outDir, { recursive: true });

const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => {
  vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); });
  vite.on('exit', c => fail(new Error(`vite exited ${c}`)));
});
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  for (const [tag, vp] of [['1280', { width: 1280, height: 800 }], ['1920', { width: 1920, height: 1080 }]]) {
    const page = await browser.newPage({ viewport: vp });
    page.setDefaultTimeout(240000);
    page.on('pageerror', e => console.error('pageerror:', e.message));
    await page.goto(`http://localhost:${port}/?lowrender=0.6&seed=7`);
    await page.waitForFunction(() => window.__cb?.qa?.lowrender);
    await page.evaluate(() => { window.__cb.store.getState().setQuality('low'); window.__cb.game.getState().setSpeed(0); });
    const frames = async (n) => { const f0 = await page.evaluate(() => window.__cb.qa.frames); await page.waitForFunction(k => window.__cb.qa.frames >= k, f0 + n, { polling: 200 }); };
    const shot = async (name) => { await frames(2); await page.mouse.move(vp.width - 5, vp.height - 5); await frames(1); await page.screenshot({ path: `${outDir}/${tag}-${name}.png` }); console.log(tag, name); };
    // a hamlet: 14 more grown people (6 newcomers), two fighters, two farmers; the kin-newcomer line split, fighters-farmers uneasy, one newcomer restless
    await page.evaluate(() => { const cb = window.__cb, g = cb.game.getState().game;
      const base = g.people.find(p => !p.kid), bps = g.personState[g.people.indexOf(base)];
      for (let k = 0; k < 14; k++) {
        const p = structuredClone(base); p.id = `x${k}`; p.first = ['Marta', 'Joel', 'Ines', 'Walt', 'Dora', 'Cal', 'Nell', 'Abel', 'Rosa', 'Tom', 'Greta', 'Hank', 'Lila', 'Ora'][k]; p.partner = undefined; p.job = undefined; p.guard = undefined; p.elder = undefined; p.age = 25 + k; p.gen = 1;
        if (k < 6) { p.origin = { kind: 'stranger', since: 0 }; p.kin = false; } else { p.origin = undefined; p.kin = true; }
        p.skills = { ...p.skills, hunter: k % 6 === 0 || k === 7 ? 6 : 0, gardener: k % 6 === 1 || k === 9 ? 6 : 0 };
        g.people.push(p); g.personState.push({ ...structuredClone(bps), id: p.id });
        g.personState[g.personState.length - 1].needs.morale = k < 6 ? 25 : 70;
      }
      g.governance = { day: 0, lastLeave: -999, departed: [{ day: 0, names: ['Perrin'], why: 'low spirits', took: '3 canned food, 1 staples' }],
        lines: { kin_new: { tension: 72, stage: 2 }, soldier_farmer: { tension: 44, stage: 1 } },
        restless: { x2: { since: g.clock.t, why: 'a split with the relatives' }, x4: { since: g.clock.t, why: 'low spirits' } } };
      cb.game.setState({ game: { ...cb.game.getState().game } }); });
    await frames(3);
    await page.getByRole('button', { name: /^Family/ }).first().click();
    if (await page.getByTestId('page-chip-home').count()) await page.getByTestId('page-chip-home').click();
    await page.getByText('How the place is run').first().scrollIntoViewIfNeeded();
    await shot('1-family-governance');
    await page.getByText('House rules').first().scrollIntoViewIfNeeded();
    await shot('2-family-rules');
    await page.getByRole('button', { name: /^Board/ }).first().click();
    await shot('3-board-morale');
    await page.close();
  }
} finally { await browser.close(); vite.kill(); }
