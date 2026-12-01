/**
 * Before/after frames for UI pass 2: default HUD, Family (folded and one person open), Build, Defense Staff page; desktop only; prints the action bar widths.
 *   flock /tmp/cb.lock node scripts/uiPass2Shots.mjs <worktree> <outDir> <port> [desk|phone]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const [root, out, portArg = '5911', only] = process.argv.slice(2);
const { chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs');
mkdirSync(out, { recursive: true });
const port = Number(portArg);
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const small = () => {   // visible text under 12px, and fixed boxes that overflow the window
  const bad = {}; for (const e of document.querySelectorAll('#root *')) { if (e.closest('canvas') || ![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 1)) continue; const r = e.getBoundingClientRect(); if (r.width < 2 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue; const fs = parseFloat(getComputedStyle(e).fontSize); if (fs < 12) bad[fs] = (bad[fs] || 0) + 1; }
  return bad;
};
try {
  for (const [tag, vp] of [['desk', { width: 1280, height: 800 }]].filter(x => !only || x[0] === only)) {
    const page = await browser.newPage({ viewport: vp });
    page.setDefaultTimeout(60000);
    page.on('pageerror', e => console.error('pageerror:', e.message));
    await page.goto(`http://localhost:${port}/?lowrender&looktier=high&seed=7`);
    await page.waitForFunction(() => window.__cb?.qa?.lowrender);
    await page.evaluate(() => { window.__cb.store.getState().setQuality('low'); window.__cb.game.getState().setSpeed(0); });
    const shot = async name => { await page.evaluate(() => window.__cb.qa.renderNow?.()); await page.waitForTimeout(300); await page.screenshot({ path: `${out}/${tag}-${name}.png` }); console.log(tag, name, 'under12px', JSON.stringify(await page.evaluate(small))); };
    await page.evaluate(() => { const cb = window.__cb, c = cb.world.camp, G = cb.game.getState();
      for (const [k, dx, dz] of [['timber_cabin', 0, 0], ['well_hand', 8, 0], ['solar_array', 0, 8], ['garden', 8, 8], ['outhouse', -6, 4]]) { const sp = cb.tool.findSpot(k, c.x + dx, c.z + dz, 0); if (sp) G.plan(k, sp[0], sp[1], 0); }
      const g = cb.game.getState().game; g.money = 60000; for (const st of g.structures) { st.finishedAt = g.clock.t; st.stage = 99; }
      cb.game.setState({ game: { ...cb.game.getState().game } }); });
    await page.evaluate(() => window.__cb.game.getState().advance(40)); await page.waitForTimeout(600);
    await page.evaluate(() => window.__cb.game.getState().dismissCard?.());
    if (tag === 'phone') { await page.getByRole('button', { name: 'OK', exact: true }).click({ timeout: 3000 }).catch(() => {}); await page.evaluate(() => window.__cb.store.getState().setHudHidden(false)); await page.waitForTimeout(400); }
    await shot('00-default');
    const key = async (k, name) => { await page.keyboard.press('Escape'); await page.waitForTimeout(150); await page.keyboard.press(k); await page.waitForTimeout(400); await shot(name); };
    await key('f', '10-family');
    const row = page.locator('[data-testid^="person-"] button').first();
    if (await row.count()) { await row.click(); await page.waitForTimeout(300); await shot('10-family-open'); }
    await key('b', '10-build');
    await key('d', '10-defense');
    const pg = page.getByRole('button', { name: /Staff & reputation/ }); if (await pg.count()) { await pg.click(); await page.waitForTimeout(400); await shot('10-defense-staff'); }
    await page.keyboard.press('Escape');
    for (const w of [1280, 1100, 880]) { await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(300); console.log('bar', w, JSON.stringify(await page.evaluate(() => { const b = document.querySelector('[data-testid="action-bar"]').getBoundingClientRect(); return { mode: document.querySelector('[data-testid="action-bar"]').dataset.mode, w: Math.round(b.width), l: Math.round(b.left) }; }))); if (w === 1100 || w === 880) await shot('20-bar-' + w); }
    await page.close();
  }
} finally { await browser.close(); vite.kill(); }
