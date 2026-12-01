/**
 * Before/after frames for the declutter pass: default HUD, Family, Build, Board, wizard steps 1 and 3, a raid; desktop and phone.
 *   flock /tmp/cb.lock node scripts/declutterShots.mjs <worktree> <outDir> <port> [desk|phone]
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
  for (const [tag, vp] of [['desk', { width: 1280, height: 800 }], ['phone', { width: 390, height: 844 }]].filter(x => !only || x[0] === only)) {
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
    await key('f', '10-family'); await key('b', '10-build'); await key('n', '10-board'); await page.keyboard.press('Escape');
    // top-bar needs-you overflow (phone) and a bottom-bar hover card (desktop)
    if (tag === 'phone') { await page.getByTestId('top-overflow').click({ timeout: 4000 }).catch(() => {}); await page.waitForTimeout(300); await shot('11-overflow'); await page.keyboard.press('Escape'); }
    else { await page.getByTestId('bar-family').hover(); await page.waitForTimeout(900); await shot('11-bar-hover'); await page.mouse.move(600, 300); }
    await page.evaluate(() => window.__cb.game.getState().openSetup(true, true)); await page.waitForTimeout(800);
    await shot('20-wizard-1');
    await page.getByRole('button', { name: 'Next' }).click().catch(() => {}); await page.waitForTimeout(400);
    const lot = page.locator('button', { hasText: /\$/ }).filter({ hasNotText: /Buy it/ });
    for (let i = 0, n = await lot.count(); i < n; i++) { if (/acre/i.test((await lot.nth(i).textContent()) || '')) { await lot.nth(i).click(); break; } }
    await page.getByRole('button', { name: 'Next' }).click().catch(() => {}); await page.waitForTimeout(400);
    await shot('20-wizard-3');
    await page.getByRole('button', { name: /Buy it and start/ }).click().catch(() => {}); await page.waitForTimeout(2500);
    await page.evaluate(() => { window.__cb.game.getState().setWelcome?.(true); window.__cb.demoBattle(); }); await page.waitForTimeout(3000);
    await shot('31-raid');
    await page.close();
  }
} finally { await browser.close(); vite.kill(); }
