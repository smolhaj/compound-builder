/**
 * Construction-stage frames (docs/buildkit/construction-stages.md): a cabin at every stage, a barn at three, a watch tower and a wall run under construction,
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
const parts = opt('--only', 'cabin,barn,tower,wall,anim').split(',');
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
  // an open, flat, dry spot near the camp (no tree within 2.2 u, no creek within 3, a gentle slope), 6 to 20 u from it, for every scene
  await page.evaluate(() => {
    const { world } = window.__cb, c = world.camp, G = world.groundAt;
    const free = (x, z) => {
      for (const t of world.treeSpecs) if (Math.hypot(t.x - x, t.z - z) < 2.4) return false;
      for (let a = 0; a < 8; a++) for (const r of [1.5, 3]) if (world.parcel.isCreek(x + Math.cos(a * 0.785) * r, z + Math.sin(a * 0.785) * r)) return false;
      const h = G(x, z); for (const [dx, dz] of [[1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]]) if (Math.abs(G(x + dx, z + dz) - h) > 0.07) return false;
      return !world.onBuilding(x, z, 1.5, true);
    };
    let best = null;
    for (let r = 6; r <= 20 && !best; r += 1) for (let i = 0; i < 24 && !best; i++) { const x = c.x + Math.cos(i / 24 * 6.283) * r, z = c.z + Math.sin(i / 24 * 6.283) * r; if (free(x, z)) best = { x, z }; }
    window.__site = best ?? { x: c.x - 10, z: c.z - 10 };
    console.log('site', JSON.stringify(window.__site), best ? 'free' : 'FALLBACK');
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
          const run = per.planRun(g, r.kind, r.pts.map(p => [S.x + p[0], S.z + p[1]]), [], 0, true);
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
      cam.target.set(c.x + o.x, world.groundAt(c.x + o.x, c.z + o.z) + (o.ty ?? 0.35), c.z + o.z); cam.radius = o.r; cam.pitch = o.pitch; cam.yaw = o.yaw;
      if (o.person) {
        const ag = [...world.family._agents.values()][0];
        if (ag) { ag.x = c.x + o.person[0]; ag.z = c.z + o.person[1]; if (ag.rot !== undefined) ag.rot = Math.PI; }
      }
    }, [o]);
    await page.evaluate(() => window.__sync());
    await settle(page); await settle(page);
    await page.screenshot({ path: `${outDir}/${name}-${tag}.png` }); console.error('shot', name);
  };
  if (parts.includes('cabin')) {
    // one cabin at a time, at each stage: (stage, fraction through it)
    const steps = [[0, 0.5, 'stakes'], [1, 0.6, 'foundation'], [2, 0.5, 'frame'], [3, 0.5, 'rafters'], [3, 0.95, 'roofing'], [4, 0.4, 'siding'], [4, 0.95, 'finish'], [5, 0, 'done']];
    for (const [st, f, nm] of steps) {
      await setup([{ id: 'c', kind: 'timber_cabin', dx: 0, dz: 0, stage: st, f, crew: st > 0 && st < 5 }]);
      await shot(`cabin-${nm}-eye`, { hour: 12, x: 0, z: 0, r: 5, pitch: 0.18, yaw: 0.5, person: [2.2, 2.0] });
      if (['stakes', 'frame', 'roofing', 'done'].includes(nm)) await shot(`cabin-${nm}-above`, { hour: 12, x: 0, z: 0, r: 9, pitch: 0.85, yaw: 0.4 });
      if (['frame', 'siding'].includes(nm)) await shot(`cabin-${nm}-night`, { hour: 21.5, x: 0.6, z: 0, r: 5, pitch: 0.2, yaw: 0.5 });
    }
  }
  if (parts.includes('barn')) {
    for (const [st, f, nm] of [[1, 0.7, 'foundation'], [2, 0.6, 'frame'], [4, 0.5, 'siding']]) {
      await setup([{ id: 'b', kind: 'barn', dx: 0, dz: 0, stage: st, f, crew: true }]);
      await shot(`barn-${nm}-eye`, { hour: 12, x: 0, z: 0, r: 12, pitch: 0.2, yaw: 0.6, person: [4.5, 4] });
      await shot(`barn-${nm}-above`, { hour: 12, x: 0, z: 0, r: 14, pitch: 0.8, yaw: 0.4 });
    }
  }
  if (parts.includes('tower')) {
    for (const [st, f, nm] of [[2, 0.6, 'frame'], [3, 0.5, 'cab']]) {
      await setup([{ id: 't', kind: 'watchtower_wood', dx: 0, dz: 0, stage: st, f, crew: true }]);
      await shot(`tower-${nm}-eye`, { hour: 12, x: 0, z: 0, r: 9, pitch: 0.15, yaw: 0.5, ty: 0.9, person: [1.8, 1.6] });
    }
  }
  if (parts.includes('wall')) {
    for (const [kind, f, nm] of [['stone_wall', 0.25, 'stone-25'], ['stone_wall', 0.55, 'stone-55'], ['stone_wall', 0.9, 'stone-90'], ['log_palisade', 0.5, 'palisade-50']]) {
      await setup([], [{ kind, pts: [[-6, 0], [6, 0]], f }]);
      await shot(`wall-${nm}-eye`, { hour: 12, x: 0.6, z: 0, r: 5, pitch: 0.15, yaw: 0.5, person: [-0.8, 1.2] });
      await shot(`wall-${nm}-above`, { hour: 12, x: 0, z: 0, r: 12, pitch: 0.8, yaw: 0.3 });
      if (nm === 'stone-55') await shot(`wall-${nm}-night`, { hour: 21.5, x: 0.6, z: 0, r: 5, pitch: 0.2, yaw: 0.5 });
    }
  }
  if (parts.includes('waiting')) {
    // projects that wait on materials for a long time (playthru 92): staked at stage 0, stage 1 with nothing supplied, a large kind, and a bare field beside them
    for (const [kind, st, nm] of [['log_house', 0, 'loghouse-stakes'], ['log_house', 1, 'loghouse-found'], ['barn', 1, 'barn-found'], ['timber_cabin', 2, 'cabin-frame']]) {
      await setup([{ id: 'w', kind, dx: 0, dz: 0, stage: st, f: 0, supplied: false }, { id: 'w2', kind: 'barn', dx: 12, dz: 0, stage: 1, f: 0, supplied: false }]);
      await shot(`waiting-${nm}-above`, { hour: 12, x: 6, z: 0, r: 22, pitch: 0.95, yaw: 0.2 });
      await shot(`waiting-${nm}-eye`, { hour: 12, x: 0, z: 0, r: 9, pitch: 0.2, yaw: 0.5, person: [3, 3] });
    }
  }
  if (parts.includes('fieldwait')) {
    // a field and a garden at the plowed-ground stage with nothing supplied for the planting (playthru 92: near-black slabs beside the compound)
    await setup([{ id: 'f', kind: 'field', dx: 0, dz: 0, stage: 2, f: 0, supplied: false }, { id: 'g', kind: 'garden', dx: 9, dz: 0, stage: 2, f: 0, supplied: false }]);
    await shot('fieldwait-above', { hour: 12, x: 4.5, z: 0, r: 16, pitch: 1.1, yaw: 0.2 });
    await shot('fieldwait-eye', { hour: 12, x: 0, z: 0, r: 7, pitch: 0.25, yaw: 0.5, person: [3.5, 3] });
    await shot('fieldwait-dusk', { hour: 19.5, x: 4.5, z: 0, r: 16, pitch: 0.9, yaw: 0.2 });
  }
  if (parts.includes('anim')) {
    // the same cabin frame at three clock times: the hammer arm, the legs and the carrier's place change
    await setup([{ id: 'c', kind: 'timber_cabin', dx: 0, dz: 0, stage: 3, f: 0.5, crew: true }]);
    for (const t of [0.3, 2.1, 4.4]) {
      await page.evaluate(async t => { (await import('/src/game/buildkit/siteDress.ts')).setSiteClock(t); }, t);
      await shot(`anim-cabin-t${t}-eye`, { hour: 12, x: 0, z: 0, r: 4.5, pitch: 0.2, yaw: 0.9 });
    }
  }
} finally { await browser.close(); vite.kill(); }
