/**
 * Proof-of-concept showcase: a hillside survival homestead built through the real store actions (plan, order, setFinish,
 * furnishAll, planRun) from a fresh seeded game on a PNW hillside lot, then a gallery of frames.
 *   flock /tmp/cb.lock node scripts/showcase/homestead.mjs --out /tmp/claude-0/show-homestead [--sizes 1280x800,1512x860] [--port 5961]
 * Deterministic: seed=7, lotseed=8, fixed hours. Construction is fast-forwarded by marking each staked piece complete
 * (the same shortcut the other shot scripts use); everything else is a store action. Frames are never committed.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5961)), outDir = resolve(opt('--out', '/tmp/claude-0/show-homestead'));
const sizes = opt('--sizes', '1280x800,1512x860').split(',').map(s => s.split('x').map(Number));
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const LOT = 'region=pnw&lot=hillside&relief=9&acres=40&lotseed=8&elev=600';
const log = [];
try {
  for (const [W, H] of sizes) {
    const tag = `${W}x${H}`;
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    page.setDefaultTimeout(900000);
    page.on('pageerror', e => console.error('pageerror:', e.message));
    await page.goto(`http://localhost:${port}/?lowrender=0.75&clean&seed=7&${LOT}`);
    await page.waitForFunction(() => window.__cb?.qa?.renderFull, null, { timeout: 900000 });
    const built = await page.evaluate(async () => {
      const cb = window.__cb, G = cb.game, S = G.getState();
      S.setSpeed(0);
      const eco = await import('/src/sim/economy.ts');
      G.setState(s => ({ game: { ...s.game, money: Math.max(s.game.money, 400000) } }));
      const c = cb.world.camp, gr = cb.world.groundAt;
      // sites: search the camp's surroundings for a bench with a real grade (about 8 to 15 percent), put the cabin there,
      // the root cellar dug into the slope above it and the garden on the contour beside it
      const slopeAt = (x, z) => { const e = 1.5; return Math.hypot(gr(x + e, z) - gr(x - e, z), gr(x, z + e) - gr(x, z - e)) / (2 * e); };
      let best = null;
      for (let dx = -30; dx <= 30; dx += 2) for (let dz = -30; dz <= 30; dz += 2) {
        const x = c.x + dx, z = c.z + dz, sl = slopeAt(x, z);
        if (sl < 0.1 || sl > 0.16) continue;
        let ok = true, mean = 0; for (const [ox, oz] of [[8, 0], [-8, 0], [0, 8], [0, -8], [12, 12], [-12, -12]]) { const q = slopeAt(x + ox, z + oz); mean += q; if (q > 0.3) ok = false; }
        const d = Math.hypot(dx, dz); const score = d + Math.abs(mean / 6 - 0.12) * 100;
        if (ok && (!best || score < best.score)) best = { x, z, score, sl };
      }
      best = best ?? { x: c.x, z: c.z, sl: slopeAt(c.x, c.z) };
      const e = 1.5, gx = gr(best.x + e, best.z) - gr(best.x - e, best.z), gz = gr(best.x, best.z + e) - gr(best.x, best.z - e), gl = Math.hypot(gx, gz) || 1;
      const up = [gx / gl, gz / gl], side = [-up[1], up[0]];
      const cab = cb.world.openSpotNear(best.x, best.z, 3);
      const spots = { cabin: cab, cellar: cb.world.openSpotNear(cab[0] + up[0] * 10, cab[1] + up[1] * 10, 2), garden: cb.world.openSpotNear(cab[0] + side[0] * 11, cab[1] + side[1] * 11, 3) };
      const notes = { slope: +best.sl.toFixed(3), up, downhillYaw: Math.atan2(-up[0], -up[1]) };
      // 1. the cabin, with a chosen finish
      G.getState().setFinishPick({ wall: 'log', roof: 'shake' });
      const place = (kind, [x, z], rot) => { const n0 = G.getState().game.structures.length; G.getState().plan(kind, x, z, rot); const st = G.getState().game.structures.at(-1); notes[kind] = G.getState().game.structures.length > n0 ? [st.id, x, z, +gr(x, z).toFixed(2)] : 'REFUSED'; return notes[kind] === 'REFUSED' ? null : st.id; };
      const rotDown = 0;
      const cabinId = place('timber_cabin', spots.cabin, rotDown);
      G.getState().setFinishPick({});
      place('root_cellar', spots.cellar, 0);
      place('garden', spots.garden, 0);
      // 2. a spring box, bought from the shop and delivered
      G.getState().order([{ material: 'spring_box', qty: 1 }, { material: 'lumber', qty: 6 }]);
      G.setState(s => { const g = structuredClone(s.game); for (const o of g.orders) o.dueAt = 0; eco.deliverOrders(g); return { game: g }; });
      // 3. finish the work, furnish
      G.setState(s => { const g = structuredClone(s.game); for (const st of g.structures) { st.stage = 99; st.done = 0; st.supplied = true; st.finishedAt = 0; st.permit = 'ok'; } g.utilities.lit = ['x']; g.disaster.kind = null; g.disaster.phase = 'peace'; return { game: g }; });
      G.setState(s => { const g = structuredClone(s.game); g.stock.lumber = Math.max(g.stock.lumber ?? 0, 10); return { game: g }; });
      notes.furnished = cabinId ? G.getState().furnishAll(cabinId) : 0;
      // 4. a split-rail yard fence round the cabin with one gate, laid through planRun (south side gate)
      const [cx, cz] = spots.cabin, R = 13;
      const pts = [[cx - R, cz - R], [cx + R, cz - R], [cx + R, cz + R], [cx - R, cz + R], [cx - R, cz - R]];
      G.getState().planRun('split_rail', pts, [{ at: 4 * R + R, w: 1.6 }]);
      G.setState(s => { const g = structuredClone(s.game); for (const r of g.perimeter) { r.done = r.hours; r.supplied = true; r.finishedAt = 0; } return { game: g }; });
      const g = G.getState().game;
      notes.structures = g.structures.map(s => [s.kind, s.id, s.stage, s.finish ?? null, s.furnish ?? null]);
      notes.runs = g.perimeter.length; notes.spring = g.stock.spring_box;
      notes.cabin = spots.cabin; notes.camp = [c.x, c.z];
      return notes;
    });
    console.error('built', JSON.stringify(built));
    log.push({ tag, built });
    const settle = async () => { for (let i = 0; i < 3; i++) await page.evaluate(() => window.__cb.qa.renderFull('medium')); await page.waitForTimeout(200); };
    const [cx, cz] = built.cabin;
    const setView = o => page.evaluate(([o, cx, cz, yb]) => {
      const { world, cam, store } = window.__cb, s = store.getState(); window.__cb.qa.pose = null;
      world.atmos.qa.lamp = o.lamp; s.setTimeOfDay(o.hour); s.setBuildingView(o.view ?? 'full'); s.setWeatherMode('clear'); s.setSeasonMode('summer');
      s.setBlueprint(!!o.bp); s.setTerrainMode(o.terrain ?? 'off'); s.setHudHidden?.(!o.hud);
      const x = cx + (o.x ?? 0), z = cz + (o.z ?? 0);
      const ty = world.groundAt(x, z), cp = Math.cos(o.pitch);
      // keep the camera out of tree crowns: the game's own solid test (world.crownAt) along the whole line from eye to target;
      // nudge the yaw by small steps until it is clear (the camera would otherwise step in toward the target, through a trunk)
      const near = (ex, ey, ez) => world.treeSpecs.some(t => Math.hypot(t.x - ex, t.z - ez) < 0.9 * t.scale * t.sx + 1.5 && ey < world.groundAt(t.x, t.z) + 3 * t.scale * t.sy + 0.5);
      const blocked = yaw => { const ex = x + Math.sin(yaw) * cp * o.r, ez = z + Math.cos(yaw) * cp * o.r, ey = Math.max(ty + Math.sin(o.pitch) * o.r, world.groundAt(ex, ez) + 0.25); for (let k = 0; k <= 12; k++) { const f = k / 12; if (near(ex + (x - ex) * f, ey + (ty - ey) * f, ez + (z - ez) * f) && f < 0.85 || world.crownAt(ex + (x - ex) * f, ey + (ty - ey) * f, ez + (z - ez) * f)) return true; } return false; };
      let yaw = yb + o.yaw; for (let k = 1; blocked(yaw) && k < 60; k++) yaw = yb + o.yaw + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.1;
      window.__yawUsed = yaw - yb;
      cam.target.set(x, ty + (o.ty ?? 0.3), z); cam.radius = o.r; cam.pitch = o.pitch; cam.yaw = yaw;
    }, [o, cx, cz, built.downhillYaw]);
    const only = opt('--only', '').split(',').filter(Boolean);
    const shot = async (name, o) => { if (only.length && !only.some(k => name.startsWith(k))) return; await setView(o); for (let i = 0; i < 8; i++) { await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(120); } await settle(); await settle(); await page.screenshot({ path: `${outDir}/${name}-${tag}.png` }); console.error('shot', name, 'yaw offset', await page.evaluate(() => (window.__yawUsed ?? 0).toFixed(2))); };
    // a person for scale beside the cabin door
    const person = await page.evaluate(([cx, cz, dy]) => { const w = window.__cb.world; const [x, z] = w.openSpotNear(cx + 2.2 * Math.sin(dy), cz + 2.2 * Math.cos(dy), 0.5); w.qaFigure(x, z); return [x, z]; }, [cx, cz, built.downhillYaw]);
    // the stairs set through the cabin pad's retaining wall (world.walls), for close frames; the spring box (game/props/springBox) for another
    const extra = await page.evaluate(() => { const w = window.__cb.world; const st = w.walls.stairs().map(s => ({ x: s.x, z: s.z, dx: s.dx, dz: s.dz, steps: s.steps, topY: s.topY, footY: s.footY })); return { stairs: st, spring: w._springAt ?? null, walls: [...w._built.values()].map(b => ({ id: b.placed.id, kind: b.placed.kind, x: b.placed.x, z: b.placed.z, y: +b.group.position.y.toFixed(2), rect: b.wall ? b.wall.rect : null, stairs: b.wall ? b.wall.stairs.length : 0, maxH: b.wall ? +b.wall.maxH.toFixed(2) : 0 })) }; });
    console.error('stairs', JSON.stringify(extra.walls));
    log.push({ tag, extra });
    // how far each cut wall's planned top stands over the drawn ground just behind it (u), and the ground at its foot against the pad's level: a wall that stands proud of its hill reads as a loose stack of blocks
    console.error('proud', JSON.stringify(await page.evaluate(() => { const w = window.__cb.world, N = [[0, -1], [1, 0], [0, 1], [-1, 0]], out = {}; for (const [id, e] of w.walls._walls) out[id] = e.plan.runs.map(r => ({ side: r.side, at: r.h.map((h, i) => { const [x, z] = r.pts[i], [nx, nz] = N[r.side], g = d => +(w.groundAt(x + nx * d, z + nz * d) - e.plan.y).toFixed(2); return Math.abs(h) < 0.075 ? 0 : [+h.toFixed(2), g(-0.1), g(0), g(0.14), g(0.25), g(0.4), g(0.7)]; }) })).filter(r => r.at.some(Boolean)); return out; })));
    const stair = [...extra.stairs].sort((a, b) => Math.hypot(a.x - cx, a.z - cz) - Math.hypot(b.x - cx, b.z - cz))[0];   // the stair nearest the cabin
    await shot('01-day-aerial', { hour: 11, r: 34, pitch: 0.7, yaw: 0.4, hud: false });
    await shot('02-day-three-quarter', { hour: 11, r: 22, pitch: 0.3, yaw: 0.8 });
    await shot('03-day-eye-front', { hour: 11, r: 12, pitch: 0.08, yaw: 0.25, ty: 0.3 });
    await shot('04-day-person-scale', { hour: 11, x: person[0] - cx, z: person[1] - cz, r: 3.4, pitch: 0.1, yaw: 0.3, ty: 0.15 });
    await shot('05-day-uphill-view', { hour: 11, r: 26, pitch: 0.22, yaw: 3.14 });
    await shot('06-day-garden-cellar', { hour: 11, r: 28, pitch: 0.35, yaw: 1.6 });
    await shot('07-cutaway-high', { hour: 11, view: 'cutaway', r: 6.5, pitch: 0.95, yaw: 0.4 });
    await shot('08-cutaway-low', { hour: 11, view: 'cutaway', r: 4.5, pitch: 0.45, yaw: 0.5 });
    await shot('09-xray', { hour: 11, view: 'xray', r: 5.5, pitch: 0.7, yaw: 0.6 });
    await shot('10-hazards-overlay', { hour: 11, terrain: 'hazard', hud: true, r: 55, pitch: 0.9, yaw: 0.6 });
    await shot('11-blueprint-overlay', { hour: 11, bp: true, hud: true, r: 30, pitch: 0.75, yaw: 0.5 });
    await shot('12-dusk-eye', { hour: 18.6, r: 12, pitch: 0.12, yaw: 0.35, ty: 0.25 });
    await shot('13-night-eye', { hour: 22, r: 12, pitch: 0.12, yaw: 0.35, ty: 0.25 });
    await shot('14-night-cutaway', { hour: 22, view: 'cutaway', r: 4.8, pitch: 0.7, yaw: 0.4 });
    await shot('15-night-aerial', { hour: 21.5, r: 30, pitch: 0.6, yaw: 0.5 });
    await shot('16-night-aerial-2am', { hour: 2, r: 34, pitch: 0.7, yaw: 0.4 });
    await shot('17-night-aerial-high-2am', { hour: 2, r: 60, pitch: 0.85, yaw: 0.4 });
    await shot('19-night-aerial-lit', { hour: 21.5, lamp: 'electric', r: 30, pitch: 0.6, yaw: 0.5 });
    await shot('20-night-aerial-lit-low', { hour: 21.5, lamp: 'electric', r: 14, pitch: 0.55, yaw: 0.4 });
    await shot('21-night-eye-lit', { hour: 22, lamp: 'electric', r: 12, pitch: 0.12, yaw: 0.35, ty: 0.25 });
    if (stair) {
      // the stair and its retaining wall close up: from the side, from the downhill foot and from above (a person stands at its foot)
      const dxs = stair.x - cx, dzs = stair.z - cz;
      await page.evaluate(([x, z]) => window.__cb.world.qaFigure(x, z), [stair.x + stair.dx * 2.4 - stair.dz * 0.9, stair.z + stair.dz * 2.4 + stair.dx * 0.9]);
      const yb = built.downhillYaw;   // (the shot yaw is added to it: these are world bearings, 0 = the camera on the +z side of the target)
      await shot('22-day-stair-side', { hour: 11, x: dxs, z: dzs - 0.3, r: 3.2, pitch: 0.12, yaw: -Math.PI / 2 - yb, ty: 0.15 });
      await shot('23-day-stair-front', { hour: 11, x: dxs, z: dzs - 0.3, r: 3.4, pitch: 0.15, yaw: 0.0 - yb, ty: 0.15 });
      await shot('24-day-stair-above', { hour: 11, x: dxs, z: dzs - 0.3, r: 4.2, pitch: 1.15, yaw: -Math.PI / 2 - yb, ty: 0.1 });
      await shot('29-night-stair-front', { hour: 0.5, x: dxs, z: dzs - 0.3, r: 3.4, pitch: 0.15, yaw: 0.0 - yb, ty: 0.15 });   // (night42: the cut under the pad at midnight; it printed pure black)
      await shot('30-night-stair-side', { hour: 0.5, x: dxs, z: dzs - 0.3, r: 3.2, pitch: 0.12, yaw: -Math.PI / 2 - yb, ty: 0.15 });
      await shot('28-day-stair-east', { hour: 11, x: dxs, z: dzs - 0.3, r: 3.2, pitch: 0.12, yaw: Math.PI / 2 - yb, ty: 0.15 });
    }
    // the woodpile at the cabin's west wall, close
    await shot('27-day-woodpile', { hour: 11, x: -2.1, z: -0.25, r: 2.4, pitch: 0.3, yaw: 1.3, ty: 0.12 });
    if (extra.spring) {
      const sx = extra.spring[0] - cx, sz = extra.spring[1] - cz;
      await shot('25-day-spring-box', { hour: 11, x: sx, z: sz, r: 1.6, pitch: 0.35, yaw: 0.6, ty: 0.05 });
      await shot('26-day-spring-box-wide', { hour: 11, x: sx, z: sz, r: 9, pitch: 0.25, yaw: 0.6, ty: 0.1 });
    }
    await shot('18-night-person-scale', { hour: 22, x: person[0] - cx, z: person[1] - cz, r: 3.4, pitch: 0.1, yaw: 0.3, ty: 0.15 });
    await page.close();
  }
} finally { writeFileSync(`${outDir}/build-log.json`, JSON.stringify(log, null, 1)); await browser.close(); vite.kill(); }
