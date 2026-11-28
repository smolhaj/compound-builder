/**
 * Playtest of the Walk / Fly / Tour cameras through the real HUD buttons and keys.
 *   flock /tmp/cb.lock node scripts/camPlaytest.mjs --out /tmp/claude-0/pt3/cam1 --start 'seed=7&region=mountain_west' [--port 5981]
 * Records per-frame camera samples (ground clearance, inside building / wall / tree), Esc restoring, console errors; writes report.json + shots.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5981)), out = resolve(opt('--out', '/tmp/claude-0/pt3/cam')), start = opt('--start', 'seed=7&region=mountain_west');
const hour = Number(opt('--hour', 15));
mkdirSync(out, { recursive: true });
const report = { start, issues: [], notes: [], samples: {} };
const issue = s => { if (!report.issues.includes(s)) { report.issues.push(s); console.log('ISSUE', s); } };
const note = s => { report.notes.push(s); console.log(s); };
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(120000);
page.on('pageerror', e => issue('PAGEERROR ' + e.message.slice(0, 300)));
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') { const t = m.text().slice(0, 300); if (!/GPU stall|ReadPixels/.test(t)) issue(`console ${m.type()}: ${t}`); } });
page.on('crash', () => { console.log('PAGE CRASHED'); issue('PAGE CRASHED'); });
browser.on('disconnected', () => console.log('BROWSER DISCONNECTED'));
let n = 0;
const shot = async name => { await page.evaluate(() => window.__cb.qa.renderFull('high')).catch(() => {}); const f = `${out}/${String(++n).padStart(2, '0')}-${name}.png`; await page.screenshot({ path: f, timeout: 180000 }); console.log('shot', f); return f; };
const state = () => page.evaluate(() => {
  const cb = window.__cb, c = cb.ws.camera, w = cb.world, p = c.position;
  return { mode: cb.store.getState().cameraMode, hud: cb.store.getState().hudHidden, x: +p.x.toFixed(3), y: +p.y.toFixed(3), z: +p.z.toFixed(3), fov: c.fov, near: c.near, ground: +w.groundAt(p.x, p.z).toFixed(3), th: +w.tourHeight(p.x, p.z).toFixed(3), tourActive: cb.tour.active, dioramaOn: cb.cam.enabled, caption: cb.store.getState().tourCaption?.title ?? null, speed: cb.game.getState().game.clock.speed, lock: !!document.pointerLockElement };
});
const clickBtn = async (name, tip) => { const b = page.getByRole('button', { name, exact: true }); if (!(await b.count())) { issue('button missing: ' + name); return false; } await b.first().click(); return true; };
// samples the camera on an interval while keys are held; `inside` checks building / wall / tree intrusion
const probe = () => page.evaluate(() => {
  const cb = window.__cb, c = cb.ws.camera, w = cb.world, p = c.position;
  const th = w.tourHeight(p.x, p.z);
  return { x: p.x, y: p.y, z: p.z, clear: p.y - th, blocked: w.tourBlocked(p.x, p.z, 0.05), solid: w.tourSolid(p.x, p.y, p.z), mode: cb.store.getState().cameraMode };
});
async function hold(keys, ms, label, every = 100) {
  const rows = []; for (const k of keys) await page.keyboard.down(k);
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { rows.push({ t: Date.now() - t0, ...(await probe()) }); await page.waitForTimeout(every); }
  for (const k of keys) await page.keyboard.up(k);
  report.samples[label] = rows;
  return rows;
}
const summarize = (label, rows) => {
  const clr = rows.map(r => r.clear), minC = Math.min(...clr), maxC = Math.max(...clr);
  const jump = rows.slice(1).reduce((m, r, i) => Math.max(m, Math.abs(r.clear - rows[i].clear)), 0);
  const dist = rows.length > 1 ? Math.hypot(rows.at(-1).x - rows[0].x, rows.at(-1).z - rows[0].z) : 0;
  const blockedN = rows.filter(r => r.blocked).length, solidN = rows.filter(r => r.solid).length;
  const s = { label, n: rows.length, minClear: +minC.toFixed(3), maxClear: +maxC.toFixed(3), maxStep: +jump.toFixed(3), moved: +dist.toFixed(2), blockedSamples: blockedN, solidSamples: solidN };
  note('SUMMARY ' + JSON.stringify(s));
  if (blockedN) issue(`${label}: camera inside a blocked cell in ${blockedN}/${rows.length} samples`);
  if (solidN) issue(`${label}: camera inside a solid wall in ${solidN}/${rows.length} samples`);
  return s;
};

await page.goto(`http://localhost:${port}/?${start}&lowrender&looktier=high`);
await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 600000 });
await page.evaluate(h => { const cb = window.__cb; cb.game.getState().setSpeed(0); cb.store.getState().setTimeOfDay?.(h); cb.store.getState().setWeatherMode?.('clear'); }, hour);
for (let i = 0; i < 6; i++) await page.evaluate(() => window.__cb.qa.renderNow());
await page.waitForTimeout(500);
const info = await page.evaluate(() => { const cb = window.__cb, g = cb.game.getState().game; return { camp: [cb.world.camp.x, cb.world.camp.z], structs: g.structures.map(s => [s.kind, +s.x.toFixed(1), +s.z.toFixed(1), s.finishedAt !== null]), runs: g.perimeter.length, trees: cb.world.treeSpecs.length, setup: cb.game.getState().setupOpen }; });
note('INFO ' + JSON.stringify(info).slice(0, 700));
// something to collide with: a house, walls round it (the default start may have none)
await page.evaluate(() => {
  const cb = window.__cb, G = cb.game, c = cb.world.camp;
  G.setState(s => ({ game: { ...s.game, money: 5_000_000 } }));
  for (const [k, dx, dz] of [['timber_cabin', 8, 0], ['workshop', -8, 4], ['barn', 0, -12]]) { const sp = cb.tool.findSpot(k, c.x + dx, c.z + dz, 0, 3); if (sp) G.getState().plan(k, sp[0], sp[1], 0); }
  const r = 14;
  try { G.getState().planRun('stone_wall', [[c.x - r, c.z - r], [c.x + r, c.z - r], [c.x + r, c.z + r], [c.x - r, c.z + r], [c.x - r, c.z - r]], [], 0); } catch (e) { /* ignore */ }
  G.setState(s => { const g = structuredClone(s.game); for (const st of g.structures) { st.stage = 5; st.done = 0; st.finishedAt = 0; } for (const r of g.perimeter) { r.done = r.hours; r.supplied = true; r.finishedAt = 0; } return { game: g }; });
  cb.cam.target.set(c.x, 0, c.z); cb.cam.radius = 26; cb.cam.pitch = 1.0; cb.cam.yaw = 0.3;
});
for (let i = 0; i < 12; i++) await page.evaluate(() => window.__cb.qa.renderNow());
await page.waitForTimeout(500);
const s0 = await state(); note('BASE ' + JSON.stringify(s0));
await shot('diorama-base');

// ---- WALK ----
await clickBtn('Walk');
await page.waitForTimeout(1200);
let s = await state(); note('WALK enter ' + JSON.stringify(s));
if (s.mode !== 'walk' || !s.tourActive) issue('Walk button did not enter walk mode');
if (s.dioramaOn) issue('diorama camera still enabled in walk');
await page.screenshot({ path: `${out}/walk-hud.png` }); // HUD as the player sees it (no full render)
await shot('walk-enter');
const hint = await page.evaluate(() => document.body.innerText.match(/WASD[^\n]*/)?.[0] ?? null); note('walk hint: ' + hint);
const eyeClear = s.y - s.th; note('walk eye above floor ' + eyeClear.toFixed(3) + ' (person 0.28 tall: eye should be ~0.26)');
// click the canvas: pointer lock (or drag fallback)
if (process.env.NOMOUSE !== '1') { await page.mouse.move(640, 400); await page.mouse.down(); await page.mouse.move(700, 380, { steps: 5 }); await page.mouse.up(); }
s = await state(); note('after click-drag lock=' + s.lock);
await shot('walk-after-look');
const walkAll = [];
for (const [lab, keys, ms] of [['walk-fwd', ['w'], 4000], ['walk-fwd-run', ['w', 'Shift'], 4000], ['walk-strafe', ['d'], 2500], ['walk-back', ['s'], 2500]]) {
  const rows = await hold(keys, ms, lab); summarize(lab, rows); walkAll.push(...rows);
}
await shot('walk-after-moves');
// turn toward the house and walk into it (collision)
async function lookAt(tx, tz) { await page.evaluate(([tx, tz]) => { const t = window.__cb.tour, p = window.__cb.ws.camera.position; t._yaw = Math.atan2(-(tx - p.x), -(tz - p.z)); t._pitch = 0; }, [tx, tz]); }
const targets = await page.evaluate(() => { const g = window.__cb.game.getState().game; return g.structures.map(s => ({ kind: s.kind, x: s.x, z: s.z })); });
for (const t of targets.slice(0, 3)) {
  await lookAt(t.x, t.z); await page.waitForTimeout(150);
  const rows = await hold(['w'], 7000, 'walk-into-' + t.kind); const r = summarize('walk-into-' + t.kind, rows);
  const end = rows.at(-1), d = Math.hypot(end.x - t.x, end.z - t.z); note(`  ended ${d.toFixed(2)} from ${t.kind} centre`);
  await shot('walk-at-' + t.kind);
}
// into the perimeter wall
{ const c = info.camp; await lookAt(c[0] + 30, c[1]); await page.waitForTimeout(150); const rows = await hold(['w'], 7000, 'walk-into-wall'); summarize('walk-into-wall', rows); await shot('walk-at-wall'); }
// slopes: ground-following steps
const slopeRows = walkAll; const maxStep = slopeRows.slice(1).reduce((m, r, i) => Math.max(m, Math.abs((r.y - slopeRows[i].y))), 0); note('walk max per-sample eye step ' + maxStep.toFixed(3));
// Esc leaves
await page.keyboard.press('Escape'); await page.waitForTimeout(800);
s = await state(); note('WALK esc ' + JSON.stringify(s));
if (s.mode !== 'diorama' || s.tourActive || !s.dioramaOn) issue('Esc from walk did not return to diorama');
if (Math.abs(s.near - 0.05) > 0.0001 && s.near < 0.04) note('near after exit ' + s.near);
await shot('after-walk-esc');

// ---- FLY ----
await clickBtn('Fly'); await page.waitForTimeout(1200);
s = await state(); note('FLY enter ' + JSON.stringify(s)); if (s.mode !== 'fly') issue('Fly button did not enter fly');
await shot('fly-enter');
for (const [lab, keys, ms] of [['fly-up', [' '], 2500], ['fly-fwd', ['w'], 3000], ['fly-fwd-boost', ['w', 'Shift'], 3000], ['fly-down', ['c'], 5000], ['fly-down-fwd', ['c', 'w'], 3000]]) { const rows = await hold(keys, ms, lab); summarize(lab, rows); }
await shot('fly-low');
for (const t of targets.slice(0, 3)) {
  await page.evaluate(([tx, tz]) => { const cb = window.__cb, t = cb.tour, p = cb.ws.camera.position; t._pos.set(p.x, cb.world.groundAt(p.x, p.z) + 0.5, p.z); t._yaw = Math.atan2(-(tx - p.x), -(tz - p.z)); t._pitch = 0; }, [t.x, t.z]);
  const rows = await hold(['w', 'Shift'], 6000, 'fly-into-' + t.kind); summarize('fly-into-' + t.kind, rows); await shot('fly-at-' + t.kind);
}
// wall
{ const c = info.camp; await page.evaluate(([cx, cz]) => { const cb = window.__cb, t = cb.tour; t._pos.set(cx, cb.world.groundAt(cx, cz) + 0.3, cz); t._yaw = Math.atan2(-30, 0); t._pitch = 0; }, c); const rows = await hold(['w', 'Shift'], 6000, 'fly-into-wall'); summarize('fly-into-wall', rows); await shot('fly-at-wall'); }
// wheel speed
await page.mouse.move(640, 400); await page.mouse.wheel(0, 300); await page.waitForTimeout(200);
await page.keyboard.press('Escape'); await page.waitForTimeout(800);
s = await state(); note('FLY esc ' + JSON.stringify(s)); if (s.mode !== 'diorama' || !s.dioramaOn) issue('Esc from fly did not return to diorama');

// ---- TOUR ----
await clickBtn('Tour'); await page.waitForTimeout(800);
s = await state(); note('TOUR enter ' + JSON.stringify(s)); if (s.mode !== 'cinematic') issue('Tour button did not enter cinematic');
const tourRows = []; const caps = new Set();
for (let i = 0; i < 90; i++) { const r = await probe(); const st = await state(); tourRows.push({ ...r, cap: st.caption }); if (st.caption && !caps.has(st.caption)) { caps.add(st.caption); await shot('tour-' + String(caps.size) + '-' + st.caption.replace(/\W+/g, '_').slice(0, 24)); } await page.waitForTimeout(500); }
report.samples.tour = tourRows; summarize('tour', tourRows);
note('tour captions ' + [...caps].join(' | '));
// the HUD during the tour (not a render): text, modals
const hudTxt = await page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | ').slice(0, 600)); note('tour HUD text ' + hudTxt);
await shot('tour-hud');
await page.keyboard.press('Escape'); await page.waitForTimeout(800);
s = await state(); note('TOUR esc ' + JSON.stringify(s)); if (s.mode !== 'diorama' || !s.dioramaOn || s.caption) issue('Esc from tour did not return cleanly (caption=' + s.caption + ')');
// restore check: diorama pose after exit vs before
const s1 = s; note(`diorama restore: before ${s0.x},${s0.y},${s0.z} after ${s1.x},${s1.y},${s1.z}`);
if (Math.hypot(s1.x - s0.x, s1.y - s0.y, s1.z - s0.z) > 0.5) issue('diorama camera not restored after tours (moved ' + Math.hypot(s1.x - s0.x, s1.y - s0.y, s1.z - s0.z).toFixed(2) + ')');
if (s1.speed !== s0.speed) issue('sim speed changed by tour: ' + s0.speed + ' -> ' + s1.speed);
await shot('after-tour-esc');
// mode switches walk <-> fly <-> tour back to back
for (const m of ['Walk', 'Fly', 'Walk', 'Tour', 'Fly']) { await clickBtn(m); await page.waitForTimeout(500); }
s = await state(); note('after switches ' + JSON.stringify(s));
await page.keyboard.press('Escape'); await page.waitForTimeout(400); s = await state(); if (s.mode !== 'diorama') issue('Esc after switches left mode ' + s.mode);
writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 1));
console.log('ISSUES', JSON.stringify(report.issues, null, 1));
await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200);
