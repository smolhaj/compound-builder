// Hired crews, road folk and the family drawn with one figure kit: a yard with six sites and a crew of four on each, by day and at dusk, close and from the usual height, one of
// the family building beside them; walkers, riders and a truck bed on the road; roadside people of the felt layer; the picnic table with a small child. Prints the census of the big-crew scene.
//   node scripts/crewShots.mjs --out <dir> [--port 5790] [--only crew,road,felt,table,census]
import { pinSeasonToClock } from './seasonQa.mjs';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5790)), out = resolve(opt('--out', 'shots/crews')), only = opt('--only', '').split(',').filter(Boolean), want = n => !only.length || only.includes(n);
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(400000);
page.on('pageerror', e => console.error('PAGEERROR', e.message));
const shot = async n => { await page.evaluate(() => { window.__cb.qa.renderNow(); window.__cb.qa.renderFull('medium'); }); await page.waitForTimeout(150); await page.screenshot({ path: `${out}/${n}.png` }); console.log(n); };
const eye = (fx, fz, tx, tz, h = 0.3) => page.evaluate(([fx, fz, tx, tz, h]) => window.__cb.cam.placeEye(fx, fz, tx, tz, h), [fx, fz, tx, tz, h]);
const above = (x, z, r, p = 0.7, y = 0.7) => page.evaluate(([x, z, r, p, y]) => { const { cam, world } = window.__cb; cam.target.set(x, world.groundAt(x, z), z); cam.radius = r; cam.pitch = p; cam.yaw = y; cam.placeOrbit?.(); }, [x, z, r, p, y]);
const hour = async h => { await page.evaluate(h => { const s = window.__cb.store.getState(); s.setWeatherMode('clear'); s.setSeasonMode('summer'); s.setDayOfYear(172); s.setTimeOfDay(h); }, h); };
try {
  await page.goto(`http://localhost:${port}/?lowrender&clean&seed=7&region=plains`);
  await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 400000 });
  await page.evaluate(() => { const { game, store } = window.__cb; game.getState().setSpeed(0); store.getState().setQuality('medium'); });
  const sites = await page.evaluate(async () => {
    const { blueprintOf } = await import('/src/sim/construction.ts');
    const G = window.__cb.game, c = window.__cb.world.camp, g = structuredClone(G.getState().game);
    const day = Math.floor(g.clock.t / 7) * 7 + 7;
    g.clock.t = day + 4 / 24; g.clock.ticks = Math.round(g.clock.t / (0.25 / 24));   // a Monday, 10 a.m.
    const B = [['timber_cabin', 7, -5, 2], ['barn', 13, -3.5, 3], ['workshop', 7, 5, 1], ['root_cellar', 2.5, -9, 1], ['chicken_coop', 3, 8, 2], ['greenhouse', 13, 8, 2]], out = [];
    g.crews ??= [];
    B.forEach(([kind, dx, dz, stage], i) => {
      const id = `q${i}`, st = { id, kind, x: c.x + dx, z: c.z + dz, rot: 0, stage, done: 0, supplied: true, permit: 'ok' };
      try { const s = blueprintOf(st).stages; st.stage = Math.min(stage, s.length - 1); st.done = s[st.stage].hours * 0.5; } catch { return; }
      g.structures.push(st); g.crews.push({ id: `cc${i}`, target: id, hiredAt: day, hours: 0, paid: 0 }); out.push([kind, st.x, st.z]);
    });
    const p = g.personState.findIndex((_, i) => !g.people[i].kid);
    g.personState[p].task = 'build'; g.personState[p].target = 'q0'; g.personState[p].away = null;
    G.setState({ game: g });
    return out;
  });
  await pinSeasonToClock(page, { settle: 12 }); await page.waitForTimeout(1500);
  const [, cx, cz] = sites[0];
  if (want('census')) for (const tier of ['low', 'medium', 'high']) {
    await above(cx, cz, 30);
    const m = await page.evaluate(async tier => { window.__cb.store.getState().setQuality(tier); window.__cb.qa.renderNow(); await new Promise(r => setTimeout(r, 1500)); window.__cb.world.settleBatches?.(); window.__cb.qa.renderNow(); const c = window.__cb.census(); return { tier, drawCalls: c.drawCalls, triangles: c.triangles, shadowTriangles: c.shadowTriangles, shadowCasters: c.shadowCasters }; }, tier);
    console.log('CENSUS', JSON.stringify(m));
  }
  await page.evaluate(() => window.__cb.store.getState().setQuality('medium'));
  if (want('crew')) for (const [h, tag] of [[11, 'day'], [19.7, 'dusk']]) {
    await hour(h);
    await above(cx + 2, cz + 3, 17, 0.7); await shot(`crew-${tag}-1-usual`);
    await above(cx, cz, 6.5, 0.55, 0.9); await shot(`crew-${tag}-2-near`);
    await eye(cx + 2.4, cz + 2.4, cx, cz); await shot(`crew-${tag}-3-eye`);
    await eye(cx + 0.9, cz + 2.3, cx, cz + 1.3, 0.24); await shot(`crew-${tag}-4-wall`);
    const [, bx, bz] = sites[1]; await eye(bx + 2.6, bz + 2.8, bx, bz); await shot(`crew-${tag}-5-barn`);
    const [, wx, wz] = sites[2]; await eye(wx + 2.2, wz + 2, wx, wz); await shot(`crew-${tag}-6-workshop`);
  }
  if (want('road')) {
    await hour(11);
    await page.evaluate(() => {
      const M = (kind, gap, lat, tint, riders = 0, loaded = false) => ({ kind, gap, lat, tint, riders, loaded });
      const P = (id, cls, dir, members) => ({ id, cls, dir, speed: 0.45, members, lights: false, heads: members.length });
      const list = [P('w1', 'wanderers', 1, [M('cart', 0, 0.42, 0.1, 0, true), M('walker', 0.25, 0.38, 0.2, 0, true), M('walker', 0.45, 0.5, 0.6), M('walker', 0.7, 0.42, 0.9, 0, true)]), P('w2', 'traffic', -1, [M('bicycle', 0, 0.3, 0.4), M('motorcycle', 1.1, 0.17, 0.4), M('pickup', 2.4, 0.17, 0.35, 3, true)])];
      const gz = window.__cb.world.access.drive[0][1];
      window.__cb.world.roadLife.qaSet(list.map((spec, i) => ({ spec, z: gz + i * 1.2 })));
    });
    const at = await page.evaluate(() => { const { world } = window.__cb, z = world.access.drive[0][1]; return [world.county.x(z), z, world.county.x(z + 2), world.county.x(z - 1)]; });
    await page.waitForTimeout(600);
    await above(at[0], at[1], 20, 0.6); await shot('road-1-usual');
    await eye(at[0] - 1.8, at[1] + 1.2, at[0], at[1] - 0.2); await shot('road-2-walkers');
    await eye(at[0] - 1.0, at[1] + 2.6, at[0], at[1] + 1.75, 0.2); await shot('road-3-riders');
    await eye(at[0] - 0.9, at[1] + 4.7, at[0], at[1] + 3.8, 0.42); await shot('road-4-bed'); await above(at[0], at[1] + 3.7, 3.2, 0.8); await shot('road-5-bed-above');
  }
  if (want('table')) {
    await hour(12);
    const t = await page.evaluate(async () => {
      const G = window.__cb.game, c = window.__cb.world.camp, g = structuredClone(G.getState().game);
      g.structures = g.structures.filter(s => !/^q/.test(s.id)); g.crews = [];
      const kids = g.people.filter(p => p.kid); if (kids[0]) { kids[0].age = 3; }
      const t = Math.floor(g.clock.t) + 6 / 24; g.clock.t = t; g.clock.ticks = Math.round(t / (0.25 / 24));
      g.personState.forEach(p => { p.task = 'meal'; p.target = null; });
      G.setState({ game: g });
      await new Promise(r => setTimeout(r, 2500));
      const a = [...window.__cb.world.family._agents.entries()].map(([id, v]) => ({ id, x: v.x, z: v.z, age: g.people.find(p => p.id === id)?.age }));
      return { camp: [c.x, c.z], a };
    });
    console.log(JSON.stringify(t));
    const k = t.a.filter(p => p.age < 12).sort((a, b) => a.age - b.age)[0] ?? t.a[0];
    for (const [i, [dx, dz]] of [[1.1, 0.5], [-1.1, 0.5], [0.4, 1.2], [0.4, -1.2]].entries()) { await eye(k.x + dx, k.z + dz, k.x, k.z, 0.26); await shot(`table-${i + 1}`); }
  }
  if (want('felt')) {
    for (const [kind, day] of [['invasion', 20], ['mass_exodus', 10], ['zombies', 10]]) {
      await page.goto(`http://localhost:${port}/?lowrender&clean&seed=7&region=plains&feltkind=${kind}&feltday=${day}`);
      await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 400000 });
      await page.waitForFunction(() => window.__showcase, null, { polling: 200 });
      await page.evaluate(() => { window.__cb.store.getState().setQuality('medium'); const g = window.__cb.game; console.log(g.getState().game.disaster.kind); });
      await hour(11); for (let i = 0; i < 6; i++) { await page.evaluate(() => { window.__cb.feltSync?.(true); window.__cb.qa.renderNow(); }); await page.waitForTimeout(500); }
      const f = await page.evaluate(() => { const w = window.__cb.world; const l = w.feltFolk?.() ?? []; return { n: l.length, at: l.slice(0, 1).map(p => [p.pose.x, p.pose.z]) }; });
      console.log(kind, JSON.stringify(f));
      if (f.n) { const [x, z] = f.at[0]; await above(x, z, 18, 0.55); await shot(`felt-${kind}-above`); await eye(x - 1.7, z + 1.4, x, z); await shot(`felt-${kind}-eye`); }
    }
  }
} catch (e) { console.error('ERR', e.stack); }
await browser.close(); vite.kill(); process.exit(0);
