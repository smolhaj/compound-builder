/**
 * Quake cracks (cabin) and the barn's forced and boarded door, day and night, eye level and aerial (stageDamageShots harness).
 *   node scripts/quakeBarnShots.mjs [--port 5981] [--out docs/shots/stage-damage] [--quality medium]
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
const port = Number(opt('--port', 5981)), quality = opt('--quality', 'medium');
const viewsOpt = opt('--views', 'aerial,house,east,wall').split(',');
const tag = opt('--tag', '');
const stages = opt('--stages', '1,2,3').split(',');
const outDir = resolve(opt('--out', 'docs/shots/stage-damage'));
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => {
  vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); });
  vite.on('exit', c => fail(new Error(`vite exited ${c}`)));
});
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(900000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  await page.goto(`http://localhost:${port}/?seed=7&lowrender`);
  await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 300000 });
  await page.evaluate(() => { window.__cb.qa.weather = true; });
  const frames = async (k) => { const f0 = await page.evaluate(() => window.__cb.qa.frames); await page.waitForFunction(x => window.__cb.qa.frames >= x, f0 + k, { polling: 200 }); };
  let warmed = false;
  const shot = async (name) => { await frames(warmed ? 10 : 12); for (const n of ['OK', 'Close', 'Got it']) { const b = page.getByRole('button', { name: n, exact: true }); if (await b.count()) { await b.first().click({ timeout: 2000 }).catch(() => {}); await frames(3); } } warmed = true; await page.evaluate(q => window.__cb.qa.renderFull(q), quality); const f = `${outDir}/${name}.png`; await page.screenshot({ path: f }); console.log(f); };
  await page.evaluate(() => {
    const cb = window.__cb, G = cb.game, c = cb.world.camp;
    const sp = cb.tool.findSpot('timber_cabin', c.x, c.z, 0);
    G.getState().plan('timber_cabin', sp[0], sp[1], 0);
    const sb = cb.tool.findSpot('barn', sp[0] + 16, sp[1] + 2, 0);
    G.getState().plan('barn', sb[0], sb[1], 0);
    window.__spot = sp; window.__sb = sb;
  });
  await page.evaluate(async () => { const { boxOf } = await import('/src/sim/raidWear.ts'); const S = window.__cb.game.getState().game.structures; window.__bc = boxOf(S.find(x => x.kind === 'timber_cabin')); window.__bb = boxOf(S.find(x => x.kind === 'barn')); });
  await frames(4);
  const setup = (hour, quake, door) => page.evaluate(([h, quake, door]) => {
    window.__cb.game.setState(s => {
      const g = structuredClone(s.game);
      for (const st of g.structures) { st.stage = 99; st.done = 0; st.finishedAt = 0; st.supplied = true; }
      g.disaster.kind = null; g.disaster.phase = 'peace'; g.clock.t = 30 + 0.25 + (h - 12) / 24; g.clock.speed = 0;
      g.disaster.fx = g.disaster.fx || {};
      const dmg = {};
      if (quake) for (const st of g.structures) dmg[st.id] = { level: 2, hazard: 'quake', t: g.clock.t - 0.2 };
      g.disaster.fx.physical = { ...(g.disaster.fx.physical || {}), damage: dmg };
      g.raidDamage = door ? [{ id: 'd', kind: 'breach', x: 0, z: 0, day: 0, hours: 10, done: 0, supplied: true, bill: {} }] : [];
      for (const st of g.structures) st.fixes = door ? [{ part: 'glass', cond: 'poor', hours: 10, done: door === 'boarded' ? 3 : 0, supplied: true }] : [];
      return { game: g, resumeTo: null };
    });
  }, [hour, quake, door]);
  const view = (mode) => page.evaluate(mode => {
    window.__cb.store.setState({ hudHidden: true });
    for (const el of document.querySelectorAll('#root *')) { if (el.tagName !== 'CANVAS' && getComputedStyle(el).position === 'fixed') el.style.visibility = 'hidden'; }
    const cb = window.__cb, sp = window.__spot, sb = window.__sb, gr = cb.world.groundAt;
    const st = cb.game.getState().game.structures;
    const pose = (x, z, lx, lz, fov, ey = 0.3, ly = 0.25) => { cb.qa.pose = { x, y: gr(x, z) + ey, z, lx, ly: gr(lx, lz) + ly, lz, fov }; };
    const c = window.__bc, b = window.__bb, cx = (c.x0 + c.x1) / 2, cz = (c.z0 + c.z1) / 2, bx = (b.x0 + b.x1) / 2, bz = (b.z0 + b.z1) / 2;
    if (mode === 'cabin') pose(cx + 0.6, c.z1 + 1.9, cx, c.z1, 66, 0.28, 0.2);
    else if (mode === 'cabin2') pose(c.x1 + 1.6, c.z1 + 1.2, c.x1, cz, 70, 0.28, 0.2);
    else if (mode === 'crackE') pose(c.x1 + 0.85, cz + 0.05, c.x1, cz + 0.03, 62, 0.25, 0.25);
    else if (mode === 'cabinW') pose(c.x0 - 1.6, c.z0 - 1.2, c.x0, cz, 70, 0.28, 0.2);
    else if (mode === 'cabinN') pose(cx - 0.6, c.z0 - 1.9, cx, c.z0, 66, 0.28, 0.2);
    else if (mode === 'barn') pose(bx + 0.8, b.z1 + 2.6, bx, b.z1, 62, 0.3, 0.22);
    else if (mode === 'barn2') pose(bx + 2.4, b.z1 + 1.6, bx, b.z1, 66, 0.3, 0.22);
    else { cb.qa.pose = null; cb.cam.target.set(cx + 3, gr(cx, cz), cz + 1); cb.cam.radius = 10; cb.cam.pitch = 0.8; cb.cam.yaw = 0.7; }
  }, mode);
  for (const [hn, hour] of [['day', 12], ['night', 23]]) {
    await setup(hour, true, null);
    console.log(await page.evaluate(async () => { const { damageLooks } = await import('/src/sim/damageLooks.ts'); return JSON.stringify([...damageLooks(window.__cb.game.getState().game)]); }));
    for (const m of (process.env.QV || 'aerial,cabin,cabin2,cabinW,cabinN').split(',')) { await view(m); await shot(`${tag}quake-${hn}-${m}`); }
    if (process.env.QONLY) continue;
    await setup(hour, false, 'breached');
    for (const m of ['aerial', 'barn', 'barn2']) { await view(m); await shot(`${tag}barn-breached-${hn}-${m}`); }
    await setup(hour, false, 'boarded');
    for (const m of ['barn', 'barn2']) { await view(m); await shot(`${tag}barn-boarded-${hn}-${m}`); }
  }
} finally { await browser.close(); vite.kill(); }
