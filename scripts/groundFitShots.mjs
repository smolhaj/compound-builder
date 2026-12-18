/**
 * (groundFitShots) A wall run being built on a steep slope: the carrier's feet follow the ground along its walk (siteDress.ts `walk.dy`).
 *   flock /tmp/cb.lock node scripts/groundFitShots.mjs --out /tmp/claude-0/groundfit/carrier [--port 5994]
 * Derived from stageShots.mjs: Construction-stage frames (docs/buildkit/construction-stages.md): a cabin at every stage, a barn at three, a watch tower and a wall run under construction,
 * day and night, eye level with a person for scale and from above.
 *   flock /tmp/cb.lock timeout 1500 node scripts/stageShots.mjs --out /tmp/claude-0/stages [--port 5994] [--w 1280 --h 800] [--only cabin,barn,tower,wall]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5994)), q = opt('--q', 'medium'), outDir = resolve(opt('--out', '/tmp/claude-0/stages'));
const W = Number(opt('--w', 1280)), H = Number(opt('--h', 800));
const parts = opt('--only', 'stone,palisade').split(',');
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const tag = `${W}x${H}`;
const settle = async page => { for (let i = 0; i < 3; i++) await page.evaluate(q => window.__cb.qa.renderFull(q), q); await page.waitForTimeout(200); };
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.setDefaultTimeout(900000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  await page.goto(`http://localhost:${port}/?clean&lowrender=0.75&seed=7`);
  await page.waitForFunction(() => window.__cb?.qa?.renderFull);
  page.on('console', m => { if (/^(site|state)/.test(m.text())) console.error(m.text()); });
  // the steepest open spot near the camp along one of 8 run directions (the run climbs the hill), clear of trees, creek and buildings
  await page.evaluate(() => {
    const { world } = window.__cb, c = world.camp, G = world.groundAt;
    const free = (x, z) => {
      for (const t of world.treeSpecs) if (Math.hypot(t.x - x, t.z - z) < 2.4) return false;
      return !world.onBuilding(x, z, 1.5, true) && !world.parcel.isCreek(x, z);
    };
    let best = null;
    for (let r = 6; r <= 34; r += 1.5) for (let i = 0; i < 32; i++) {
      const x = c.x + Math.cos(i / 32 * 6.283) * r, z = c.z + Math.sin(i / 32 * 6.283) * r;
      if (!free(x, z)) continue;
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4, dx = Math.cos(a), dz = Math.sin(a);
        const pts = [-6, -3, 0, 3, 6].map(t => [x + dx * t, z + dz * t]);
        if (!pts.every(p => free(p[0], p[1]))) continue;
        const rise = G(x + dx * 6, z + dz * 6) - G(x - dx * 6, z - dz * 6);
        const cross = Math.abs(G(x - dz * 2, z + dx * 2) - G(x + dz * 2, z - dx * 2));
        if (cross > 0.5 * Math.abs(rise)) continue;
        const sc = Math.abs(rise) / 12;
        if (sc < 0.7 && (!best || sc > best.sc)) best = { x, z, a, sc, rise };
      }
    }
    window.__site = best ?? { x: c.x - 10, z: c.z - 10, a: 0, sc: 0 };
    console.log('site', JSON.stringify(window.__site), best ? 'slope' : 'FALLBACK');
  });
  // set: [{ id, kind, dx, dz, stage, f, crew? }] (f: fraction of the stage's hours done); crew: a hired crew of four on it
  const setup = async (set, runs = [], o10) => {
    await page.evaluate(async ([q, set, runs, o10]) => {
      const cb = window.__cb, G = cb.game; G.getState().setSpeed(0); cb.store.getState().setQuality(q);
      const c = cb.world.camp, S = window.__site, g = structuredClone(G.getState().game);
      const { blueprintOf } = await import('/src/sim/construction.ts');
      g.structures = set.map(o => {
        const st = { id: o.id, kind: o.kind, x: S.x + o.dx, z: S.z + o.dz, rot: o.rot ?? 0, stage: o.stage, done: 0, supplied: o.supplied !== false, finishedAt: o.stage >= 5 ? 0 : null };
        if (o.stage < 5) st.done = (blueprintOf(st).stages[o.stage]?.hours ?? 1) * o.f;
        if (o.stage >= 5) st.stage = blueprintOf(st).stages.length;
        return st;
      });
      g.crews = set.filter(o => o.crew).map((o, i) => ({ id: 'cr' + i, target: o.id, hiredAt: 0, hours: 0, paid: 0 }));
      g.perimeter = [];
      if (runs.length) {
        const per = await import('/src/sim/perimeter.ts');
        for (const r of runs) {
          const run = per.planRun(g, r.kind, r.pts.map(p => [S.x + p[0] * Math.cos(S.a) - p[1] * Math.sin(S.a), S.z + p[0] * Math.sin(S.a) + p[1] * Math.cos(S.a)]), [], 0, true);
          run.supplied = true; run.done = run.hours * r.f; run.finishedAt = r.f >= 1 ? 0 : null; g.perimeter.push(run);
        }
      }
      g.clock.t = Math.floor(g.clock.t / 7) * 7 + (o10 ?? 4) / 24;   // a Monday: 10 a.m. (or `hour6`: hours after 6)
      g.disaster.kind = null; g.disaster.phase = 'peace'; g.clock.speed = 0;
      G.setState({ game: g });
      window.__c = { x: S.x, z: S.z };
      console.log('state', JSON.stringify(G.getState().game.structures.map(x => [x.id, x.stage, x.done, x.supplied])));
      window.__sync = async () => {
        const { siteHands } = await import('/src/sim/siteHands.ts');
        const game = G.getState().game;
        try { cb.world.syncProgress(game.structures, siteHands(game)); } catch (e) { console.log('state SYNCERR ' + e.message + ' ' + String(e.stack).split('\n')[1]); }
        for (const b of cb.world._built.values()) {
          const vis = {}; for (const o of b.group.children) if (o.isMesh && o.visible) vis[o.userData.layer] = (vis[o.userData.layer] ?? 0) + 1;
          console.log('state DIAG ' + JSON.stringify({ gs: game.structures.map(x => [x.id, x.stage, x.done, x.supplied, x.unplaced]), id: b.placed.id, key: b.key, finished: b.finished, gvis: b.group.visible, inScene: !!b.group.parent, pos: [b.group.position.x, b.group.position.z], siteH: b.group.userData.siteH, dress: !!b.group.getObjectByName('siteDress'), vis }));
        }
      };
      window.__dbg = () => ({ built: [...cb.world._built.keys()], dress: [...cb.world._built.values()].map(b => [b.key, b.group.userData.siteH, b.group.getObjectByName('siteDress')?.children.length ?? 0]) });
    }, [q, set, runs, o10]);
    await page.evaluate(() => window.__sync());
    await settle(page);
    console.error('built', JSON.stringify(await page.evaluate(() => window.__dbg())));
  };
  const shot = async (name, o) => {
    await page.evaluate(([o]) => {
      const { world, cam, store, qa } = window.__cb, s = store.getState(), c = window.__c;
      qa.pose = null;
      s.setTimeOfDay(o.hour); s.setBuildingView('full'); s.setWeatherMode('clear');
      const A = window.__site.a, rot = (u, v) => [u * Math.cos(A) - v * Math.sin(A), u * Math.sin(A) + v * Math.cos(A)], [tx, tz] = rot(o.x, o.z);
      cam.target.set(c.x + tx, world.groundAt(c.x + tx, c.z + tz) + (o.ty ?? 0.35), c.z + tz); cam.radius = o.r; cam.pitch = o.pitch; cam.yaw = o.yaw - A + 0 * 1;
      if (o.person) {
        const ag = [...world.family._agents.values()][0];
        if (ag) { const [px, pz] = rot(o.person[0], o.person[1]); ag.x = c.x + px; ag.z = c.z + pz; if (ag.rot !== undefined) ag.rot = Math.PI; }
      }
    }, [o]);
    await page.evaluate(() => window.__sync());
    await settle(page); await settle(page);
    await page.screenshot({ path: `${outDir}/${name}-${tag}.png` }); console.error('shot', name);
  };
  const clocks = [0, 2.25, 4.5, 6.75];
  for (const [kind, f, nm] of [['stone_wall', 0.55, 'stone-55'], ['log_palisade', 0.5, 'palisade-50']]) {
    if (!parts.includes(nm.split('-')[0])) continue;
    await setup([], [{ kind, pts: [[-6, 0], [6, 0]], f }]);
    for (const t of clocks) {
      await page.evaluate(async t => { (await import('/src/game/buildkit/siteDress.ts')).setSiteClock(t); }, t);
      await shot(`carrier-${nm}-t${t}-eye`, { hour: 12, x: 0.6, z: 0, r: 4.2, pitch: 0.12, yaw: 0.5, person: [-0.8, 1.2] });
    }
    await shot(`carrier-${nm}-above`, { hour: 12, x: 0, z: 0, r: 12, pitch: 0.8, yaw: 0.3 });
  }
} finally { await browser.close(); vite.kill(); }
