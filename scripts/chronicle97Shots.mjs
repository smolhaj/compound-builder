/**
 * Chronicle 97 frames at 1280x800: the folded Years > Chronicle list, the calm Mending row (no red hurt alarm) and the Projects tab with "Clear stuck projects".
 * One seeded injection; run it in a worktree of main for the "before" frames and here for the "after" frames.
 *   flock /tmp/cb.lock node scripts/chronicle97Shots.mjs --root <dir> --out /tmp/claude-0/chronicle97/after [--port 5981]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5981)), root = resolve(opt('--root', '.')), outDir = resolve(opt('--out', '/tmp/claude-0/chronicle97/after'));
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(240000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  await page.goto(`http://localhost:${port}/?lowrender=0.6&seed=7`);
  await page.waitForFunction(() => window.__cb?.qa?.lowrender);
  await page.evaluate(() => { window.__cb.store.getState().setQuality('low'); window.__cb.game.getState().setSpeed(0); });
  const frames = async n => { const f0 = await page.evaluate(() => window.__cb.qa.frames); await page.waitForFunction(k => window.__cb.qa.frames >= k, f0 + n, { polling: 200 }); };
  const shot = async name => { await frames(2); await page.screenshot({ path: `${outDir}/${name}.png` }); console.log(name); };
  await page.evaluate(async () => {
    const cb = window.__cb, g = structuredClone(cb.game.getState().game);
    const { planStructure } = await import('/src/sim/construction.ts');
    g.clock.t = 3650 + 120; g.money = 400000;
    const [a, b, c, d] = g.people, yr = Math.floor(g.clock.t / 365) + 2027;
    const E = (kind, text) => g.lineage.chronicle.push({ t: g.clock.t - 3, year: yr, kind, text });
    for (let i = 0; i < 3; i++) E('threat', `${a.first} fell in the yard and lay there a while before anyone came.`);
    E('birth', `${c.first} was born on the place.`);
    for (const [m, p] of [[a, c], [a, d], [b, c], [b, d], [d, c], [c, d]]) E('bond', `${m.first} has taken ${p.first} under their wing, showing them the trade.`);
    for (let i = 0; i < 2; i++) E('bond', `${a.first} and ${b.first} have fallen out; they keep to opposite ends of the work now.`);
    E('death', `${d.first} died, old and loved.`);
    // a long mend: the bone was set 60 days ago
    g.personState[0].needs.health = 75;
    g.personState[0].needs.hurt = [{ what: 'broken hip', sev: 40, med: { kind: 'fracture', day: Math.floor(g.clock.t) - 60, care: 'set at the clinic', bone: 'hip', set: 'good' } }];
    // stuck projects: three staked houses that waited 100 days for logs
    g.stalls = {};
    for (let i = 0; i < 3; i++) { const st = planStructure(g, 'log_house', 14 + i * 9, 30, 0); st.stage = i === 2 ? 2 : 1; g.stalls['s:' + st.id] = { since: g.clock.t - 100, seen: g.clock.t }; }
    cb.game.setState({ game: g });
  });
  await frames(3);
  await shot('1-card');
  await page.getByRole('button', { name: /^Years/ }).first().click();
  await page.getByRole('button', { name: /^Chronicle/ }).first().click();
  await frames(2);
  await shot('2-years');
  await page.getByRole('button', { name: /^Projects/ }).first().click();
  await frames(2);
  const stuck = page.locator('[data-testid="stuck-row"]').first();
  await stuck.scrollIntoViewIfNeeded().catch(() => {});
  await shot('3-projects');
} finally { await browser.close(); vite.kill(); }
