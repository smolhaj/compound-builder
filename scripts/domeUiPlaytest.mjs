// Dome through the real UI: Build > Enclosure card, place on the map by mouse, select it, read the panel; geothermal / control block texts; console errors.
//   flock /tmp/cb.lock node scripts/domeUiPlaytest.mjs <outDir> [port] [tier=glass|geodesic|arcology]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const out = process.argv[2], port = Number(process.argv[3] || 6431), tier = process.argv[4] || 'glass';
const cardIdx = { geodesic: 1, glass: 2, arcology: 3 }[tier];
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1512, height: 860 } });
page.setDefaultTimeout(300000);
const issues = [];
const issue = s => { if (!issues.includes(s)) { issues.push(s); console.log('ISSUE', s); } };
page.on('pageerror', e => issue('PAGEERROR ' + e.message.slice(0, 300)));
page.on('console', m => { if ((m.type() === 'error' || m.type() === 'warning')) { const t = m.text(); if (!/GPU stall|ReadPixels|React DevTools/.test(t)) issue(`console ${m.type()}: ${t.slice(0, 250)}`); } });
let n = 0;
const shot = async name => { await page.evaluate(() => window.__cb.qa.renderFull('high')); const f = `${out}/${String(++n).padStart(2, '0')}-${name}.png`; await page.screenshot({ path: f }); console.log('shot', f); };
const txt = () => page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '));
const st = () => page.evaluate(() => { const g = window.__cb.game.getState().game; return { money: Math.round(g.money), structs: g.structures.map(s => [s.kind, s.id, Math.round(s.x), Math.round(s.z), s.finishedAt !== null]).filter(s => /dome|geo|control/.test(s[0])), sel: window.__cb.game.getState().selected ?? null }; });
try {
  await page.goto(`http://localhost:${port}/?new&lowrender&looktier=high&layout=a&region=mountain_west`);
  await page.getByText('1. Region').waitFor();
  await page.waitForFunction(() => window.__cb?.qa?.lowrender);
  for (const b of ['Next', 'Next']) await page.getByRole('button', { name: b, exact: true }).first().click();
  await page.getByRole('button', { name: 'Buy it and start' }).click();
  await page.waitForFunction(() => !window.__cb.game.getState().setupOpen);
  await page.evaluate(() => { const cb = window.__cb; cb.game.getState().setSpeed(0); cb.game.getState().setWelcome?.(false); cb.game.setState(s => ({ game: { ...s.game, money: 90_000_000 } })); const c = cb.world.camp; cb.cam.target.set(c.x, 0, c.z); cb.cam.radius = 30; cb.cam.pitch = 1.0; });
  await page.waitForTimeout(1500);
  await page.getByTestId('bar-build').click(); await page.mouse.move(700, 500); await page.waitForTimeout(400);
  await page.getByTestId('build-chips').getByRole('button', { name: 'Enclosure', exact: true }).click(); await page.waitForTimeout(500);
  const cards = page.locator('[data-testid="build-card"]');
  console.log('cards', await cards.count());
  await cards.nth(cardIdx).hover(); await page.waitForTimeout(500);
  console.log('HOVER ' + (await txt()).slice(0, 900));
  await shot('01hover');
  await cards.nth(cardIdx).click(); await page.waitForTimeout(800);
  console.log('tool ' + await page.evaluate(() => window.__cb.game.getState().game.tool ?? null));
  // hover the map at its centre: the ghost, then place
  await page.mouse.move(760, 420, { steps: 6 }); await page.waitForTimeout(700);
  console.log('GHOST ' + (await txt()).slice(0, 500));
  await shot('02ghost');
  await page.mouse.click(760, 420); await page.waitForTimeout(1200);
  if (!(await st()).structs.length) {   // the click was refused ("Outside your land" over the camp): find a legal spot the way the placement tool does, then place there
    const r = await page.evaluate(k => { const cb = window.__cb, c = cb.world.camp, sp = cb.tool.findSpot(k, c.x, c.z, 0, 60); if (!sp) return null; cb.tool.setKind(k); cb.tool.hoverAt(sp[0], sp[1], 0); cb.tool.placeHere(); return sp; }, { geodesic: 'dome_geodesic', glass: 'dome_glass', arcology: 'dome_arcology' }[tier]);
    console.log('findSpot ' + JSON.stringify(r));
  }
  console.log('after place ' + JSON.stringify(await st()));
  await shot('03placed');
  // finish it (QA shortcut) and open its panel by selecting it
  await page.evaluate(() => window.__cb.game.setState(s => { const g = structuredClone(s.game); for (const st of g.structures) { st.stage = 5; st.done = 0; st.finishedAt = 0; } return { game: g }; }));
  const id = (await st()).structs.find(s => /dome/.test(s[0]))?.[1];
  if (!id) issue('no dome placed via UI'); else {
    await page.evaluate(i => window.__cb.game.getState().select(i), id); await page.waitForTimeout(1200);
    console.log('PANEL ' + (await txt()).slice(0, 1500));
    await shot('04panel');
    const btns = await page.getByRole('button').allInnerTexts(); console.log('BUTTONS ' + btns.join(' / ').slice(0, 1200));
    for (const re of [/geothermal/i, /control/i, /airlock/i]) { const b = page.getByRole('button', { name: re }).first(); if (await b.count()) { console.log('has button', re); } }
  }
  writeFileSync(`${out}/issues.json`, JSON.stringify(issues, null, 1));
} catch (e) { console.log('CRASH ' + e.stack); }
finally { console.log('ISSUES', JSON.stringify(issues)); await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
