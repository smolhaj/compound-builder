/**
 * What a raid leaves on a house and a stone wall (scorch, rubble, a fallen wall length, bullet pocks, shattered windows) and what the place looks
 * like once the family has mended it: day and night, from the air and at eye level, before / after the raid / after the repair.
 *   node scripts/stageDamageShots.mjs [--port 5981] [--out docs/shots/stage-damage] [--quality medium]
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
    const h = 9;
    G.getState().planRun('stone_wall', [[sp[0] - h, sp[1] - h], [sp[0] + h, sp[1] - h], [sp[0] + h, sp[1] + h], [sp[0] - h, sp[1] + h], [sp[0] - h, sp[1] - h]], [], 0);
    window.__spot = sp;
  });
  await page.evaluate(async () => { const { boxOf } = await import('/src/sim/raidWear.ts'); const h = window.__cb.game.getState().game.structures.find(x => x.kind === 'timber_cabin'); window.__box = boxOf(h); });
  await frames(4);
  const when = (hour) => page.evaluate(h => {
    window.__cb.game.setState(s => {
      const g = structuredClone(s.game);
      for (const st of g.structures) { st.stage = 99; st.done = 0; st.finishedAt = 0; st.supplied = true; }
      for (const r of g.perimeter) { r.done = r.hours; r.supplied = true; r.finishedAt = 0; }
      g.disaster.kind = null; g.disaster.phase = 'peace'; g.clock.t = 30 + 0.25 + (h - 12) / 24; g.clock.speed = 0; g.gate.pending = null; g.gate.incoming = null;
      return { game: g, resumeTo: null };
    });
  }, hour);
  // the raid: a breach in the south wall, a blast by the east side of the house, a yard full of missed rounds, a crew at the house
  const raid = () => page.evaluate(async () => {
    const { applyRaidDamage } = await import('/src/sim/raidDamage.ts');
    const { boxOf } = await import('/src/sim/raidWear.ts');
    const { mulberry32 } = await import('/src/sim/rng.ts');
    const sp = window.__spot;
    window.__cb.game.setState(s => {
      const g = structuredClone(s.game), home = g.structures.find(x => x.kind === 'timber_cabin'), b = boxOf(home), cz = (b.z0 + b.z1) / 2;
      const ev = [{ t: 1, kind: 'rocket', from: 'r_2', x: b.x1 + 1.3, z: cz }, { t: 2, kind: 'breach', x: sp[0] + 3, z: sp[1] + 9.2 }, { t: 3, kind: 'breach', x: b.x1 + 1.5, z: b.z1 + 1.5 }];
      for (let i = 0; i < 18; i++) ev.push({ t: 4 + i, kind: 'shot', from: 'r_1', to: 'h_1', hit: false });
      const lines = applyRaidDamage(g, { events: ev, units: [] }, true, mulberry32(5));
      console.log('damage lines:', JSON.stringify(lines), JSON.stringify((g.raidDamage ?? []).map(d => d.kind)));
      return { game: g };
    });
  });
  const repair = () => page.evaluate(() => {
    window.__cb.game.setState(s => {
      const g = structuredClone(s.game);
      for (const d of g.raidDamage ?? []) { d.done = d.hours; d.supplied = true; }
      for (const st of g.structures) for (const f of st.fixes ?? []) f.done = f.hours;
      return { game: g };
    });
  });
  const view = async (mode) => { await page.evaluate(async () => { if (window.__wallPt) return; const { nearestWall } = await import('/src/sim/raidDamage.ts'); const sp = window.__spot, w = nearestWall(window.__cb.game.getState().game, sp[0] + 3, sp[1] + 9.2); window.__wallPt = [w.x, w.z]; }); return view0(mode); };
  const view0 = (mode) => page.evaluate(mode => {
    window.__cb.store.setState({ hudHidden: true });
    for (const el of document.querySelectorAll('#root *')) { if (el.tagName !== 'CANVAS' && getComputedStyle(el).position === 'fixed') el.style.visibility = 'hidden'; }
    const cb = window.__cb, sp = window.__spot, gr = cb.world.groundAt;
    const b = window.__box;
    if (mode === 'house') { const x = b.x1 + 2.3, z = b.z1 + 2.3; cb.qa.pose = { x, y: gr(x, z) + 0.3, z, lx: b.x1 - 0.2, ly: gr(b.x1, b.z1) + 0.2, lz: b.z1 - 0.6, fov: 72 }; }
    else if (mode === 'wall') { const [wx, wz] = window.__wallPt, dx = sp[0] - wx, dz = sp[1] - wz, l = Math.hypot(dx, dz), x = wx + dx / l * 3.4, z = wz + dz / l * 3.4; cb.qa.pose = { x, y: gr(x, z) + 0.3, z, lx: wx, ly: gr(wx, wz) + 0.22, lz: wz, fov: 66 }; }
    else if (mode === 'east') { const cz = (b.z0 + b.z1) / 2, x = b.x1 + 2.3, z = b.z1 + 0.3; cb.qa.pose = { x, y: gr(x, z) + 0.28, z, lx: b.x1, ly: gr(b.x1, cz) + 0.18, lz: cz + 0.2, fov: 64 }; }
    else if (mode === 'pocks') { const x = (b.x0 + b.x1) / 2 + 0.2, z = b.z1 + 1.5; cb.qa.pose = { x, y: gr(x, z) + 0.28, z, lx: x - 0.1, ly: gr(x, b.z1) + 0.2, lz: b.z1, fov: 62 }; }
    else { cb.qa.pose = null; cb.cam.target.set(sp[0] + 1.5, gr(sp[0], sp[1]), sp[1] + 3); cb.cam.radius = 15; cb.cam.pitch = 0.75; cb.cam.yaw = 0.7; }
  }, mode);
  for (const [hn, hour] of stages.includes('1') ? [['day', 12], ['night', 23]] : []) {
    await when(hour);
    for (const m of viewsOpt) { await view(m); await shot(`${tag}1-before-${hn}-${m}`); }
  }
  await when(12);
  await raid();
  for (const [hn, hour] of stages.includes('2') ? [['day', 12], ['night', 23]] : []) {
    await when(hour);
    for (const m of viewsOpt) { await view(m); await shot(`${tag}2-after-raid-${hn}-${m}`); }
  }
  await repair();
  for (const [hn, hour] of stages.includes('3') ? [['day', 12], ['night', 23]] : []) {
    await when(hour);
    for (const m of viewsOpt) { await view(m); await shot(`${tag}3-repaired-${hn}-${m}`); }
  }
  console.log(JSON.stringify(await page.evaluate(() => window.__cb.census().drawCalls ?? null)));
} finally {
  await browser.close();
  vite.kill();
  setTimeout(() => process.exit(0), 200);
}
