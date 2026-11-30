/**
 * Narrow-screen HUD audit: the first screens and the main panels at phone and tablet sizes.
 *   flock /tmp/cb.lock node scripts/narrowAudit.mjs <outDir> [port]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const [out = 'shots/narrow', portArg = '6481'] = process.argv.slice(2);
const port = Number(portArg);
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const SIZES = (process.env.DESKTOP ? [[1280, 800, 'desk']] : [[390, 844, 'phone'], [768, 1024, 'tablet']]).filter(s => !process.env.ONLY || s[2] === process.env.ONLY);
const pal = process.env.PALETTE || '';
try {
  for (const [width, height, tag] of SIZES) {
    const page = await browser.newPage({ viewport: { width, height } });
    page.setDefaultTimeout(180000);
    if (pal) await page.addInitScript(p => localStorage.setItem('cb.palette', p), pal);
    page.on('pageerror', e => console.error('pageerror', e.message));
    await page.goto(`http://localhost:${port}/?seed=7&region=mountain_west&lowrender&looktier=high`);
    await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 180000 });
    const draw = async () => { for (let i = 0; i < 3; i++) await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(300); };
    const shot = async name => { await draw(); await page.screenshot({ path: `${out}/${tag}-${name}.png`, timeout: 120000 }); console.log('shot', tag, name); };
    const overflow = async name => console.log(tag, name, 'overflow', JSON.stringify(await page.evaluate(() => {
      const bad = []; const vw = innerWidth, vh = innerHeight;
      for (const el of document.querySelectorAll('body *')) {
        const cs = getComputedStyle(el); if (cs.position !== 'fixed' && cs.position !== 'absolute') continue;
        const r = el.getBoundingClientRect(); if (r.width < 8 || r.height < 8 || r.right < -5000) continue;   // (the chip measurer sits at -99999 on purpose)
        if (r.right > vw + 1 || r.left < -1 || r.bottom > vh + 1 || r.top < -1) bad.push([el.tagName, el.getAttribute('data-testid') || el.getAttribute('data-drawer') || el.className?.toString().slice(0, 20), Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]);
      }
      return bad.slice(0, 12);
    })));
    await shot('0-start'); await overflow('start');
    const hide = page.locator('[data-testid="bar-hide"]').first();
    if (await hide.count() && (await hide.getAttribute('aria-pressed')) === 'true') { await hide.click(); await page.waitForTimeout(400); await shot('1-panels'); await overflow('panels'); }
    await page.evaluate(() => { const G = window.__cb.game; G.setState(s => ({ game: { ...s.game, money: 5_000_000 } })); });
    for (const id of (process.env.QUICK ? [] : ['bar-projects', 'bar-people', 'bar-build', 'bar-defense', 'bar-board', 'bar-guide'])) {
      const b = page.locator(`[data-testid="${id}"]`).first();
      if (await b.count()) { await b.click().catch(() => {}); await page.waitForTimeout(400); await shot(id); await overflow(id); await page.keyboard.press('Escape'); }
      else console.log(tag, 'no button', id);
    }
    // phone HUD checks: the top bar fits and carries the date, the panel strip hints at more, hover cards stay inside the window
    console.log(tag, 'top-bar', JSON.stringify(await page.evaluate(() => { const b = document.querySelector('[data-testid="top-bar-a"]').getBoundingClientRect(), c = document.querySelector('[data-testid="top-clock"]'); return { l: Math.round(b.left), r: Math.round(b.right), vw: innerWidth, clock: c ? c.textContent : null }; })));
    await page.evaluate(() => window.__cb.store.getState().setHudHidden(false)); await page.waitForTimeout(300);
    const strip = page.locator('[data-testid="bar-panels"]').first();
    console.log(tag, 'strip', JSON.stringify(await page.evaluate(() => { const e = document.querySelector('[data-testid="bar-panels"]'); return { sw: e.scrollWidth, cw: e.clientWidth, right: !!document.querySelector('[data-testid="bar-panels-more-right"]'), left: !!document.querySelector('[data-testid="bar-panels-more-left"]') }; })));
    await shot('2-strip-start');
    await strip.evaluate(e => { e.scrollLeft = e.scrollWidth; }); await page.waitForTimeout(400); await shot('3-strip-end');
    await strip.evaluate(e => { e.scrollLeft = 0; }); await page.waitForTimeout(300);
    const hov = async (id, name) => { const b = page.locator(`[data-testid="${id}"]`).first(); if (!(await b.count())) return; await b.hover(); await page.waitForTimeout(700); await shot(name);
      console.log(tag, name, 'card', JSON.stringify(await page.evaluate(() => { const c = document.querySelector('[data-hover-card]'); if (!c) return null; const r = c.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom), innerWidth]; }))); await page.mouse.move(200, 300); await page.waitForTimeout(400); };
    await hov('bar-board', 'hover-board'); await hov('bar-build', 'hover-build'); await hov('top-clock', 'hover-clock');
    if (process.env.TERRAIN) await page.evaluate(m => window.__cb.store.getState().setTerrainMode(m), process.env.TERRAIN);
    await page.locator('[data-testid="view-toggle"]').first().click().catch(() => console.log('no view toggle'));
    await page.waitForTimeout(300); if (process.env.TERRAIN) { await page.evaluate(() => window.__cb.store.getState().setViewOpen(false)); await page.waitForTimeout(300); await shot('terrain'); await page.evaluate(() => window.__cb.store.getState().setViewOpen(true)); } await page.locator('[data-testid="view-toggle"]').first().hover().catch(() => {}); await page.waitForTimeout(700); await shot('view'); await overflow('view');
    await page.close();
  }
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
