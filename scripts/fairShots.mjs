/**
 * The county fair (sim/countyFair.ts): the notice, the afternoon, the evening card and the Farm season page in the HUD, and the ribbons at home.
 *   node scripts/fairShots.mjs [--port 6168] [--out /tmp/claude-0/fair168] [--set hud|home] [--w 1280]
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
const port = Number(opt('--port', 6168)), set = opt('--set', 'hud'), VP = Number(opt('--w', 1280));
const outDir = resolve(opt('--out', 'shots/fair'));
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => {
  vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); });
  vite.on('exit', c => fail(new Error(`vite exited ${c}`)));
});
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-dev-shm-usage', '--no-sandbox'] });
let bad = 0;
/** Put the game on the morning of a stage: 'notice' | 'stop' | 'result' | 'back' | 'section'. */
const stage = (page, what) => page.evaluate(async what => {
  const F = await import('/src/sim/countyFair.ts'), P = await import('/src/sim/pantry.ts'), S = await import('/src/sim/skills.ts'), H = await import('/src/sim/herd.ts');
  let out = null;
  window.__cb.game.setState(s => {
    const g = structuredClone(s.game);
    g.clock.speed = 0; g.gate.pending = null; g.gate.card = null; g.money = 24000; delete g.fair;
    const { doy } = (() => { const d = Math.floor(g.clock.t); return { doy: ((g.clock.startDoy - 1 + d) % 365) + 1 }; })();
    const at = F.fairDayOf(Math.floor(g.clock.t), doy);
    g.clock.t = at - F.NOTICE_DAYS; g.clock.ticks = Math.round(g.clock.t * 96);
    if (!g.pantry.items.home_canned) P.addFood(g, 'home_canned', 5);
    g.stock.fresh = 12; g.stock.canned = Math.max(g.stock.canned, 8); g.stock.goat = 5; g.stock.sheep = 4;
    H.herdOf(g).lines = { goat: { births: 18 } };
    for (const [i, p] of g.people.entries()) (S.learningOf(g).extra[p.id] ??= {}).cooking = 7 - i;
    g.chains = { ...(g.chains ?? { inv: {}, routes: [], nextRoute: 1, shorn: -1, made: {}, today: { day: -1, n: {} }, bought: {}, sold: 0, dropped: 0 }), inv: { blanket: 1, mittens: 4 }, made: { weave: 1, knit: 1 } };
    if (what === 'back') g.fair = { ...F.newFair(), held: 2024, off: 2, fell: true, went: 2, ribbons: [] };
    F.fairDay(g);
    if (what !== 'notice') {
      F.answerNotice(g, { go: true, entries: ['jar', 'goat', 'blanket'], stay: 1 });
      if (what !== 'section') {
        g.clock.t = at; F.fairDay(g); g.clock.t += 0.21; F.fairStep(g);
        if (what !== 'stop') { F.answerStop(g, 'young'); g.clock.t += 0.32; F.fairStep(g); }
        g.clock.ticks = Math.round(g.clock.t * 96);
      } else { g.clock.t = at - 6; g.clock.ticks = Math.round(g.clock.t * 96); g.fair.went = 3; g.fair.ribbons = [{ year: 2025, entry: 'jar', place: 2, pid: g.people[0].id, name: g.people[0].first }, { year: 2026, entry: 'goat', place: 1, pid: g.people[1].id, name: g.people[1].first, best: true }, { year: 2026, entry: 'blanket', place: 3, pid: g.people[0].id, name: g.people[0].first }]; }
    }
    out = JSON.stringify(g.fair?.card ?? null) + ' ' + JSON.stringify(g.fair?.last?.entries?.map(e => [e.id, e.score, e.place]) ?? null);
    return { game: g, resumeTo: null, dayCard: null };
  });
  return out;
}, what);
const info = (page, sel) => page.evaluate(sel => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), scrolls: e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1 }; }, sel);
try {
  if (set === 'hud') {
    const page = await browser.newPage({ viewport: { width: VP, height: VP === 1280 ? 800 : 860 } });
    page.setDefaultTimeout(600000);
    page.on('pageerror', e => { bad++; console.error('pageerror:', e.message); });
    await page.goto(`http://localhost:${port}/?seed=5&lowrender`);
    await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 300000 });
    for (const [w, sel] of [['notice', '[data-testid=fair-notice]'], ['stop', '[data-testid=fair-stop]'], ['result', '[data-testid=fair-result]'], ['back', '[data-testid=fair-result]']]) {
      console.log(w, await stage(page, w));
      await page.waitForSelector(sel, { timeout: 20000 });
      console.log(w, JSON.stringify(await info(page, sel)));
      await page.waitForTimeout(500); await page.screenshot({ path: `${outDir}/${w}-${VP}.png` });
    }
    console.log('section', await stage(page, 'section'));
    await page.waitForTimeout(400); await page.screenshot({ path: `${outDir}/todo-${VP}.png` });
    await page.keyboard.press('f'); await page.waitForTimeout(900);
    await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find(x => /County fair/i.test(x.textContent ?? '')); b?.scrollIntoView({ block: 'center' }); });
    await page.waitForTimeout(300); await page.screenshot({ path: `${outDir}/section-${VP}.png` });
  }
  if (set === 'home') {
    const page = await browser.newPage({ viewport: { width: VP, height: VP === 1280 ? 800 : 860 } });
    page.setDefaultTimeout(600000);
    page.on('pageerror', e => { bad++; console.error('pageerror:', e.message); });
    await page.goto(`http://localhost:${port}/?clean&lowrender=0.75&seed=7`);
    await page.waitForFunction(() => window.__cb?.qa?.renderFull);
    const settle = async () => { for (let i = 0; i < 3; i++) await page.evaluate(() => window.__cb.qa.renderFull('medium')); await page.waitForTimeout(200); };
    for (const kind of opt('--kinds', 'log_house,timber_cabin').split(',')) {
      await page.evaluate(kind => {
        const cb = window.__cb, G = cb.game; G.getState().setSpeed(0); cb.store.getState().setQuality('medium');
        const c = cb.world.camp, g = structuredClone(G.getState().game), y = 2027;
        g.structures = [{ id: 'h' + kind, kind, x: c.x - 3, z: c.z - 4, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 }];
        g.disaster.kind = null; g.disaster.phase = 'peace'; g.clock.speed = 0;
        const rb = (entry, place, best) => ({ year: y, entry, place, pid: g.people[0].id, name: g.people[0].first, ...(best ? { best: true } : {}) });
        g.fair = { year: y, went: 3, off: 0, shown: {}, blood: {}, met: {}, ribbons: [rb('jar', 1, true), rb('goat', 1), rb('loaf', 1), rb('apples', 2), rb('blanket', 3)] };
        G.setState({ game: g }); window.__h = { x: c.x - 3, z: c.z - 4 };
      }, kind);
      await settle(); await settle();
      const at = await page.evaluate(() => { let r = null; window.__cb.world._ws.scene.traverse(o => { if (o.userData?.ribbonAt) { const p = o.userData.ribbonAt; o.updateWorldMatrix(true, false); const v = o.position.clone().set(p.x, p.y, p.z).applyMatrix4(o.matrixWorld); r = { x: v.x, y: v.y, z: v.z, rot: p.rot + o.rotation.y }; } }); return r; });
      console.log(kind, 'ribbons at', JSON.stringify(at));
      if (!at) continue;
      for (const [name, hour, r, side, view] of [['day', 12, 0.62, 0.15, 'full'], ['day-person', 12, 0.75, 0.35, 'full'], ['night', 21, 0.62, 0.15, 'full'], ['night-person', 21, 0.75, 0.35, 'full'], ['day-above', 12, 5, 0.5, 'cutaway']]) {
        await page.evaluate(([at, name, hour, r, side, view]) => {
          const { world, cam, store } = window.__cb, s = store.getState();
          s.setTimeOfDay(hour); s.setBuildingView(view); s.setWeatherMode('clear');
          const nx = Math.sin(at.rot), nz = Math.cos(at.rot), tx = Math.cos(at.rot), tz = -Math.sin(at.rot);
          const ag = [...world.family._agents.values()][0];
          if (ag) { const near = name.includes('person'); ag.x = at.x + nx * (near ? 0.16 : 9) + tx * (near ? 0.17 : 0); ag.z = at.z + nz * (near ? 0.16 : 9) + tz * (near ? 0.17 : 0); if (ag.rot !== undefined) ag.rot = at.rot + Math.PI * 0.8; }
          cam.target.set(at.x, at.y - (name.includes('person') ? 0.06 : 0.02), at.z); cam.radius = r; cam.pitch = name === 'day-above' ? 0.9 : 0.04; cam.yaw = at.rot + side;
        }, [at, name, hour, r, side, view]);
        await settle(); await settle();
        const pose = await page.evaluate(() => { const c = window.__cb.world._ws?.camera ?? window.__cb.cam.camera; return c ? [c.position.x, c.position.y, c.position.z].map(v => +v.toFixed(2)) : null; });
        await page.screenshot({ path: `${outDir}/home-${kind}-${name}.png` }); console.log('shot', kind, name, JSON.stringify(pose));
      }
    }
  }
} finally { await browser.close(); vite.kill(); }
process.exit(bad ? 1 : 0);
