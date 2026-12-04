/**
 * Camp polish frames (first evening): real play (title, wizard by buttons, no ?lowrender), then frames at set hours.
 *   flock /tmp/cb.lock node scripts/campPolishShots.mjs <outDir> [--hours 21.5,2] [--views aerial,zoom,walk] [--ref] [--port 5985]
 * Software GL steps the tier down to Low within seconds, so every real-play frame is Low. `--ref` also draws each frame with
 * `?lowrender&looktier=high` + renderFull('high') for a High reference of the same hour and camera.
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const out = args.find(a => !a.startsWith('--') && !args[args.indexOf(a) - 1]?.startsWith('--')) ?? '/tmp/claude-0/vp5/out';
const port = Number(opt('--port', 5985));
const hours = opt('--hours', '21.5,2').split(',').map(Number), views = opt('--views', 'aerial,zoom,walk').split(','), ref = args.includes('--ref');
const SEED = Number(opt('--seed', 7));
const size = opt('--size', '1280x800').split('x').map(Number);
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let n = 0;
const base = `http://localhost:${port}/`;
async function newPage(q) {
  const page = await browser.newPage({ viewport: { width: size[0], height: size[1] } });
  page.setDefaultTimeout(120000);
  page.on('pageerror', e => console.log('PAGEERROR', e.message.slice(0, 200)));
  await page.goto(base + q);
  await page.evaluate(() => { try { localStorage.clear(); } catch {} });
  await page.goto(base + q);
  await page.waitForTimeout(2500);
  return page;
}
const say = m => console.log(`[${new Date().toISOString().slice(11, 19)}] ${m}`);
async function start(page) {
  say('wizard');
  const ng = page.getByRole('button', { name: /New game/ });
  if (await ng.count()) await ng.first().click();   // (with ?seed= the title is skipped and the wizard is already up)
  await page.getByText('1. Region').waitFor(); await page.evaluate(s => window.__cb.store.setState({ seed: s }), SEED); await page.waitForTimeout(500);   // (pin the lot: the seed is random per run)
  await page.getByRole('button', { name: 'Next', exact: true }).click(); await page.waitForTimeout(500);
  const cards = page.locator('button', { hasText: /acres/ }).filter({ hasText: /Leaves \$/ });
  if (await cards.count()) { const texts = await cards.allInnerTexts(); say('lots: ' + texts.map(t => t.replace(/\s+/g, ' ').slice(0, 90)).join(' || ')); const pick = args.includes('--lotn') ? cards.nth(Number(opt('--lotn', 0))) : args.includes('--last') ? cards.last() : args.includes('--nohouse') ? (cards.filter({ hasNotText: /house|cabin|home|trailer|mobile/i }).first()) : cards.first(); await pick.click(); }
  await page.getByRole('button', { name: 'Next', exact: true }).click(); await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Buy it and start' }).click();
  await page.waitForFunction(() => !window.__cb.game.getState().setupOpen);
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__cb.game.getState().setSpeed(0));
  for (let i = 0; i < 4; i++) { const nx = page.locator('[data-testid=welcome-next]'); if (!(await nx.count())) break; await nx.click().catch(() => {}); await page.waitForTimeout(300); }
}
// clock.t is in days; the hour of day reads from the fraction. Probe the mapping once, then aim.
async function setHour(page, h) {
  say('hour ' + h);
  for (let k = 0; k < 3; k++) {
    const cur = await page.evaluate(() => window.__cb.store.getState().timeOfDay);
    let d = h - cur; if (d > 12) d -= 24; if (d < -12) d += 24;
    if (Math.abs(d) < 0.05) return;
    await page.evaluate(d => {
      const gs = window.__cb.game; const g = gs.getState().game;
      gs.setState({ game: { ...g, clock: { ...g.clock, t: g.clock.t + d / 24 } } });
    }, d);
    const f0 = await page.evaluate(() => window.__cb.qa.frames);
    await page.waitForFunction(n => window.__cb.qa.frames >= n, f0 + 3, { polling: 200 });
  }
}
async function frame(page, name, full) {
  if (full) await page.evaluate(() => window.__cb.qa.renderFull('high'));
  else { const f0 = await page.evaluate(() => window.__cb.qa.frames); await page.waitForFunction(n => window.__cb.qa.frames >= n, f0 + 4, { polling: 200 }); }
  const f = `${out}/${String(++n).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: f, timeout: 180000 });
  const info = await page.evaluate(() => { const cb = window.__cb, p = cb.ws.camera.position, c = cb.world.camp; return { hour: +cb.store.getState().timeOfDay.toFixed(2), q: cb.store.getState().quality, campDist: +Math.hypot(p.x - c.x, p.z - c.z).toFixed(2), camY: +p.y.toFixed(2), fire: +(cb.world.atmos?.firePit?.lit ?? -1).toFixed(2) }; });
  console.log(f, JSON.stringify(info));
}
async function camView(page, v) {
  await page.evaluate(v => {
    const cb = window.__cb, c = cb.world.camp;
    if (cb.tour.active) document.querySelector('[data-testid=bar-cam-diorama]')?.click();
    if (v === 'aerial') { cb.cam.target.set(c.x, 0, c.z); cb.cam.radius = 22; cb.cam.pitch = 0.9; }
    else if (v === 'zoom') { cb.cam.target.set(c.x, 0, c.z); cb.cam.radius = 4; cb.cam.pitch = 0.6; }
  }, v);
}

async function setFire(page, d, hour) {
  await page.evaluate(async ([d, hour]) => {
    const { triggerDisaster, tracksAt } = await import('/src/sim/disaster.ts');
    const G = window.__cb.game;
    G.setState(s => {
      const g = structuredClone(s.game);
      g.gate.pending = null; g.gate.incoming = null; g.clock.speed = 0;
      if (g.disaster.kind !== 'wildfire') { g.disaster.mode = 'sandbox'; g.disaster.phase = 'peace'; triggerDisaster(g.disaster, 0, 'wildfire', g.seed, 14); g.disaster.hitAt = 20; g.disaster.warnAt = 6; g.disaster.fate = 'full'; }
      g.clock.t = g.disaster.hitAt + d + (hour) / 24;
      g.disaster.phase = d < 3 ? 'impact' : 'survival';
      g.disaster.tracks = tracksAt(g.disaster, g.clock.t);
      return { game: g, resumeTo: null, dayCard: null };
    });
    window.__cb.feltSync?.(true);
  }, [d, hour]);
}
const mode = opt('--mode', 'fire');
// the instanced tree nearest the camp that is at least `min` units away (the trees' own LOD sets name their meshes; any InstancedMesh whose name has tree/forest/conifer counts)
async function nearTrees(page, n = 3) {
  return page.evaluate(n => {
    const cb = window.__cb, c = cb.world.camp, out = [], m4 = new (cb.ws.camera.matrix.constructor)();
    cb.ws.scene.traverse(o => {
      if (!o.isInstancedMesh || !/tree|forest|conifer|stand|broad/i.test(o.name || '') || !o.visible) return;
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); const e = m4.elements, d = Math.hypot(e[12] - c.x, e[14] - c.z); if (d > 6 && d < 60) out.push({ x: e[12], y: e[13], z: e[14], d, s: Math.hypot(e[4], e[5], e[6]), mesh: o.name }); }
    });
    out.sort((a, b) => a.d - b.d); return out.slice(0, n);
  }, n);
}
async function poseAt(page, t, dist, h, yawOff = 0) {
  await page.evaluate(([t, dist, h, yawOff]) => {
    const cb = window.__cb, c = cb.world.camp, gr = cb.world.groundAt;
    const dx = t.x - c.x, dz = t.z - c.z, L = Math.hypot(dx, dz) || 1, a = Math.atan2(dz, dx) + yawOff;
    const x = t.x - Math.cos(a) * dist, z = t.z - Math.sin(a) * dist;
    cb.store.setState({ hudHidden: true });
    cb.qa.pose = { x, y: gr(x, z) + h, z, lx: t.x, ly: gr(t.x, t.z) + 0.5, lz: t.z, fov: 62 };
  }, [t, dist, h, yawOff]);
}
async function setPeace(page) {
  await page.evaluate(() => { const G = window.__cb.game; G.setState(st => { const g = structuredClone(st.game); g.disaster.kind = null; g.disaster.phase = 'peace'; return { game: g, resumeTo: null, dayCard: null }; }); window.__cb.feltSync?.(true); });
}
async function setCam(page, v) {
  await page.evaluate(() => { window.__cb.qa.pose = null; });
  if (v === 'walk') { await page.evaluate(() => { const cb = window.__cb; if (!cb.tour.active) document.querySelector('[data-testid=bar-cam-walk]')?.click(); }); return; }
  await camView(page, v);
  if (v === 'far') await page.evaluate(() => { const cb = window.__cb; cb.cam.radius = 60; cb.cam.pitch = 0.55; });
  if (v === 'mid') await page.evaluate(() => { const cb = window.__cb; cb.cam.radius = 38; cb.cam.pitch = 0.5; });
}
// --plan "peace,hour:13,view:walk,shot:day-walk,tree:conifer:3,shot:conifer,fire:13,view:far,shot:fire-far"
try {
  say('open');
  const p = await newPage('');
  await start(p);
  await p.evaluate(() => window.__cb.store.setState({ hudHidden: !!window.__hide }));
  for (const step of opt('--plan', '').split(',').filter(Boolean)) {
    const [c, a, b] = step.split(':'); say('step ' + step);
    if (c === 'peace') await setPeace(p);
    else if (c === 'fire') { await setFire(p, 1, 0); await setHour(p, Number(a ?? 13)); }
    else if (c === 'hour') await setHour(p, Number(a));
    else if (c === 'view') { await setCam(p, a); await p.waitForTimeout(800); }
    else if (c === 'hud') await p.evaluate(h => window.__cb.store.setState({ hudHidden: h === '0' }), a);
    else if (c === 'tree') { const ts = (await nearTrees(p, 40)).filter(t => t.mesh.includes(a)); if (!ts.length) { say('no tree ' + a); continue; } await poseAt(p, ts[Math.min(ts.length - 1, Number(b ?? 0) > 0 ? 0 : 0)], Number(b ?? 3), 0.3); await p.waitForTimeout(600); }
    else if (c === 'drive') { await p.evaluate(([i, h]) => { const cb = window.__cb, d = cb.world.access.drive, gr = cb.world.groundAt; const a = d[Math.min(d.length - 2, i)], b = d[Math.min(d.length - 1, i + 3)]; const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
        const x = a[0] - dx / L * 1.2, z = a[1] - dz / L * 1.2; cb.store.setState({ hudHidden: true }); cb.qa.pose = { x, y: gr(x, z) + h, z, lx: b[0], ly: gr(b[0], b[1]) + 0.2, lz: b[1], fov: 64 }; }, [Number(a ?? 2), Number(b ?? 0.3)]); await p.waitForTimeout(700); }
    else if (c === 'day') { await p.evaluate(async d => { const G = window.__cb.game; G.setState(s => { const g = structuredClone(s.game); g.clock.t = d + 0.5; g.clock.speed = 0; return { game: g }; }); }, Number(a ?? 31)); await p.evaluate(() => { window.__cb.qa.pose = null; window.__cb.store.setState({ hudHidden: false }); }); await p.waitForTimeout(1500); }
    else if (c === 'wait') await p.waitForTimeout(Number(a ?? 2000));
    else if (c === 'settle') { await p.evaluate(() => window.__cb.game.getState().setSpeed(1)); await p.waitForTimeout(Number(a ?? 4000)); await p.evaluate(() => window.__cb.game.getState().setSpeed(0)); }
    else if (c === 'shot') await frame(p, a, false);
  }
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
