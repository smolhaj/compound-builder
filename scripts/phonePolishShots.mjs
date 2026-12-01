/**
 * Phone / tablet / desktop frames: the Compound board (Threats and Waiting rows), the action bar and every drawer reachable, the "staked out" toast with a drawer open, and the neighbor household line.
 *   node scripts/phonePolishShots.mjs --out shots/phonepolish [--port 5611]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
const { chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5611)), out = resolve(opt('--out', 'shots/phonepolish'));
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const sizes = { phone: [390, 844], tablet: [820, 1180], desktop: [1280, 800] };
let bad = 0;
try {
  for (const [name, [w, h]] of Object.entries(sizes)) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    page.setDefaultTimeout(120000);
    page.on('pageerror', e => { bad++; console.log('PAGEERROR', e.message); });
    await page.goto(`http://localhost:${port}/?seed=7&lowrender&looktier=high`);
    await page.waitForFunction(() => window.__cb?.qa?.lowrender);
    await page.evaluate(() => { window.__cb.game.getState().setSpeed(0); window.__cb.store.getState().setHudHidden?.(false); });
    await page.waitForTimeout(1200);
    const shot = async tag => { await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(400); const f = `${out}/${name}-${tag}.png`; await page.screenshot({ path: f }); console.log(f); };
    const bar = await page.evaluate(() => { const s = document.querySelector('[data-testid=bar-panels]'); const bs = [...document.querySelectorAll('[data-testid^="bar-"][aria-label]')]; return { scroll: s ? [s.scrollWidth, s.clientWidth] : null, more: !!document.querySelector('[data-testid=bar-panels-more-right]') }; });
    console.log(name, 'strip', JSON.stringify(bar));
    await shot('bar');
    // every drawer reachable: scroll each button into view, click it, check it is inside the viewport
    const ids = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="bar-"][data-open]')].map(e => e.getAttribute('data-testid')));
    for (const id of ids) {
      await page.evaluate(t => document.querySelector(`[data-testid="${t}"]`).scrollIntoView({ inline: 'center' }), id);
      const r = await page.evaluate(t => { const b = document.querySelector(`[data-testid="${t}"]`).getBoundingClientRect(); return [Math.round(b.left), Math.round(b.right)]; }, id);
      const ok = r[0] >= 0 && r[1] <= w; if (!ok) bad++;
      console.log(name, id, r, ok ? 'reachable' : 'CUT OFF');
    }
    await page.evaluate(() => document.querySelector('[data-testid="bar-utilities"]')?.scrollIntoView({ inline: 'center' }));
    await page.waitForTimeout(300); await shot('bar-utilities-scrolled');
    // board with a long last-survivor style line in Threats and Waiting
    await page.evaluate(() => document.querySelector('[data-testid="bar-board"]')?.click());
    await page.waitForTimeout(500);
    await shot('board');
    // the staked-out toast with a drawer open
    await page.evaluate(async () => { const m = await import('/src/ui/hud/toastStore.ts'); m.useToasts.getState().add('f9', '3 things staked out: $4,200 of materials are on order, $9,800 left.', 'good', 30000); });
    await page.waitForTimeout(600);
    await shot('toast-over-drawer');
    const ov = await page.evaluate(() => { const t = document.querySelector('[data-testid=toast-stack]')?.getBoundingClientRect(); const d = document.querySelector('[role=dialog], [data-testid=drawer]')?.getBoundingClientRect(); return { t: t && [t.left, t.top, t.right, t.bottom].map(Math.round), d: d && [d.left, d.top, d.right, d.bottom].map(Math.round) }; });
    console.log(name, 'toast/drawer', JSON.stringify(ov));
    await page.close();
  }
} finally { vite.kill(); await browser.close(); }
console.log(bad ? 'FAIL ' + bad : 'PASS');
