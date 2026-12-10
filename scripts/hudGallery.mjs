/**
 * HUD gallery: every drawer (and its sub-page chips), the Field Guide, overlays, a gate card and a choice card, HUD included.
 *   flock /tmp/cb.lock node scripts/hudGallery.mjs --out /tmp/claude-0/gallery/hud --port 5813 [--w 1280 --h 800] [--region ozarks] [--seed 7]
 * Prints one line per frame plus any page error or NaN / undefined text found in a drawer.
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5813)), outDir = resolve(opt('--out', 'shots/hud'));
const W = Number(opt('--w', 1280)), H = Number(opt('--h', 800)), seed = opt('--seed', '7'), region = opt('--region', 'ozarks');
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.setDefaultTimeout(120000);
page.on('pageerror', e => console.log('PAGEERROR', e.message.slice(0, 300)));
let n = 0;
const shot = async name => {
  await page.evaluate(() => window.__cb.qa.renderNow()).catch(() => {});
  await page.waitForTimeout(250);
  const f = `${outDir}/${W}-${String(++n).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: f }).catch(e => console.log('shot failed', name, e.message.slice(0, 80)));
  const t = await page.evaluate(() => document.body.innerText);
  const m = t.match(/.{0,40}(\bNaN\b|\bundefined\b|\[object|Infinity).{0,40}/);
  console.log(f, m ? 'BADTEXT ' + m[0].replace(/\n/g, ' ') : '');
};
const G = fn => page.evaluate(fn);
try {
  await page.goto(`http://localhost:${port}/?lowrender&seed=${seed}&region=${region}`);
  await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 300000 });
  await page.evaluate(() => { try { localStorage.setItem('cb.quality', 'medium'); } catch {} window.__cb.game.getState().setSpeed(0); });
  await page.waitForTimeout(800);
  await shot('start-no-drawer');
  // some life on the place: stake a few things and advance
  await page.evaluate(() => {
    const cb = window.__cb, c = cb.world.camp, G = cb.game;
    const g = structuredClone(G.getState().game); g.money = Math.max(g.money, 40000); g.paper.permits = true; G.setState({ game: g });
    for (const [k, dx, dz] of [['timber_cabin', 0, 6], ['well_hand', 5, 0], ['field', -8, -4], ['workshop', 8, 6]]) {
      const sp = cb.tool.findSpot(k, c.x + dx, c.z + dz, 0); if (!sp) continue;
      cb.tool.setKind(k); cb.tool.hoverAt(sp[0], sp[1], 0); cb.tool.placeHere(); cb.tool.setKind(null);
    }
    G.getState().advance(12);
  });
  await page.waitForTimeout(500);
  const open = async id => { await page.keyboard.press('Escape'); const b = page.getByTestId('bar-' + id); if (await b.count()) await b.click().catch(() => {}); await page.waitForTimeout(500); };
  const chips = async () => page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.closest('[data-testid^="drawer"], [role="dialog"], aside') ).map(b => b.innerText.trim()).filter(Boolean).slice(0, 40));
  const ORDER = [['build', []], ['projects', []], ['supplies', ['Stores', 'Keeping & wild', 'Fields', 'Food plan']], ['utilities', ['Heat', 'Power', 'Water']], ['land', ['The place', 'What it gives', 'Paperwork', 'Next door']],
    ['family', ['People', 'Medical', 'Work and money', 'Home']], ['outside', ['The world', 'Neighbors', 'Security']], ['defense', ['Score', 'Walls & towers', 'Ground', 'Houses', 'Road', 'Checks']],
    ['chronicle', ['Family', 'Eras & milestones']], ['board', ['Status', 'Radio', 'Log']]];
  for (const [id, pages] of ORDER) {
    await open(id);
    await shot(`${id}`);
    for (const p of pages) {
      const b = page.getByRole('button', { name: p, exact: true }).first();
      if (await b.count()) { await b.click().catch(() => {}); await page.waitForTimeout(400); await shot(`${id}-${p.replace(/[^a-z]+/gi, '-').toLowerCase()}`); }
    }
  }
  // a person row opened and folded
  await open('family');
  const p0 = page.getByRole('button', { name: 'People', exact: true }).first(); if (await p0.count()) await p0.click().catch(() => {});
  await page.evaluate(() => { const g = window.__cb.game.getState(); g.select?.(null); });
  const row = page.locator('[data-testid^="person-row"], [data-person]').first();
  if (await row.count()) { await row.click().catch(() => {}); await page.waitForTimeout(400); await shot('family-person-row-open'); }
  // Field Guide
  await page.keyboard.press('Escape'); await page.keyboard.press('KeyI'); await page.waitForTimeout(700); await shot('field-guide');
  await page.keyboard.type('flood'); await page.waitForTimeout(500); await shot('field-guide-search-flood');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await page.keyboard.press('Shift+Slash'); await page.waitForTimeout(500); await shot('key-sheet-question');
  await page.keyboard.press('Escape');
  // overlays
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.__cb.store.getState().setBlueprint(true)); await page.waitForTimeout(500); await shot('overlay-blueprint');
  await page.evaluate(() => { const s = window.__cb.store.getState(); s.setBlueprint(false); s.setTerrainMode('hazard'); }); await page.waitForTimeout(500); await shot('overlay-terrain-hazard');
  await page.evaluate(() => { const s = window.__cb.store.getState(); s.setTerrainMode('water'); }); await page.waitForTimeout(500); await shot('overlay-terrain-water');
  await page.evaluate(() => { const s = window.__cb.store.getState(); s.setTerrainMode('off'); s.setSightMode('road'); }); await page.waitForTimeout(500); await shot('overlay-sightlines-road');
  await page.evaluate(() => { const s = window.__cb.store.getState(); s.setSightMode('off'); });
  // weather and times with the HUD
  await page.evaluate(() => { const s = window.__cb.store.getState(); s.setTimeOfDay(23); }); await page.waitForTimeout(600); await shot('hud-night');
  await page.evaluate(() => { const s = window.__cb.store.getState(); s.setTimeOfDay(12); s.setSeasonMode('winter'); s.setDayOfYear(20); s.setWeatherMode('snow'); }); await page.waitForTimeout(1500); await shot('hud-snow');
  await page.evaluate(() => { const s = window.__cb.store.getState(); s.setWeatherMode('rain'); s.setSeasonMode('fall'); s.setDayOfYear(292); }); await page.waitForTimeout(1500); await shot('hud-storm-rain');
  await page.evaluate(() => { const s = window.__cb.store.getState(); s.setWeatherMode('clear'); });
  // advance to a gate decision or card
  const hit = await page.evaluate(() => { const G = window.__cb.game; for (let i = 0; i < 900; i++) { G.getState().advance(1); const g = G.getState().game; if (g.gate.pending || g.gate.card || G.getState().cutscene) return { day: Math.floor(g.clock.t), pend: g.gate.pending?.kind ?? null, card: !!g.gate.card }; } return null; });
  console.log('gate hit', JSON.stringify(hit));
  await page.waitForTimeout(800); await shot('gate-or-card-1');
  for (let k = 2; k <= 4; k++) {
    const done = await page.evaluate(() => { const G = window.__cb.game, s = G.getState(), e = s.game.gate.pending; if (e) { s.answer(e.stances[0]); return 'answered'; } if (s.game.gate.card) { s.dismissCard(); return 'dismissed'; } return 'none'; });
    for (const re of [/^Skip/, /^Watch$/, /^(Continue|Carry on|Pick up the pieces)/]) { const b = page.getByRole('button', { name: re }).first(); if (await b.count()) await b.click().catch(() => {}); }
    await page.waitForTimeout(400);
    const hit2 = await page.evaluate(() => { const G = window.__cb.game; for (let i = 0; i < 400; i++) { G.getState().advance(1); const g = G.getState().game; if (g.gate.pending || g.gate.card) return { day: Math.floor(g.clock.t), pend: g.gate.pending?.kind ?? null, card: !!g.gate.card }; } return null; });
    console.log('step', k, done, JSON.stringify(hit2));
    await page.waitForTimeout(800); await shot(`gate-or-card-${k}`);
  }
} catch (e) { console.log('ERR', e.stack?.slice(0, 600)); }
await browser.close(); vite.kill();
process.exit(0);
