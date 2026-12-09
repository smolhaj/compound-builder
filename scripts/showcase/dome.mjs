// Showcase: a glass-and-steel dome over a garden compound, built from a fresh seeded game through the real systems
// (sim/dome: the dome, its plant yard, control block, sally port and airlocks; orderLink for a walkway and a tunnel; the live air state),
// then a gallery of frames plus a second page with an arcology frame. Frames go OUTSIDE the repo (never commit images).
//   flock /tmp/cb.lock node scripts/showcase/dome.mjs [outDir=/tmp/claude-0/show-dome] [port=5995]
// ENV: W H (default 1280x800)  PFX (file prefix)  ONLY=name,prefix  NOARC=1 skips the arcology page  PR=0.9 (low-render scale)  CELLS=18
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const out = process.argv[2] || '/tmp/claude-0/show-dome', port = Number(process.argv[3] || 5995);
const W = Number(process.env.W || 1280), H = Number(process.env.H || 800), PR = process.env.PR || '0.9', CELLS = Number(process.env.CELLS || 18), PFX = process.env.PFX ?? `${W}-`;
const only = process.env.ONLY ? process.env.ONLY.split(',') : null, want = n => !only || only.some(o => n.startsWith(o));
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const t0 = Date.now(); const lap = m => console.error(`[${Math.round((Date.now() - t0) / 1000)}s] ${m}`);
const URL = `http://localhost:${port}/?seed=7&layout=a&lowrender=${PR}&region=mountain_west&acres=40&relief=0&lotseed=8`;

async function openPage() {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.setDefaultTimeout(900000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  page.on('console', m => { if (m.type() === 'error') console.error('console:', m.text().slice(0, 300)); });
  await page.goto(URL);
  await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 900000 });
  await page.evaluate(() => window.__cb.store.getState().setQuality?.('high', true));
  const k = {
    page,
    frames: async (n = 1) => { for (let i = 0; i < n; i++) await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(200); },
    set: js => page.evaluate(js => new Function('cb', js)(window.__cb), js),
    gd: (x, z) => page.evaluate(([x, z]) => window.__cb.world.groundAt(x, z), [x, z]),
  };
  k.shot = async name => { await k.frames(2); await page.evaluate(() => window.__cb.qa.renderFull('high')); await page.screenshot({ path: `${out}/${PFX}${name}.png` }); lap(name); };
  k.poseRaw = (e, l, fov = 60) => page.evaluate(([e, l, fov]) => { window.__cb.qa.pose = { x: e[0], y: e[1], z: e[2], lx: l[0], ly: l[1], lz: l[2], fov }; }, [e, l, fov]);
  k.pose = async (e, l, fov = 60) => k.poseRaw([e[0], (await k.gd(e[0], e[2])) + e[1], e[2]], [l[0], (await k.gd(l[0], l[2])) + l[1], l[2]], fov);
  k.person = (x, z, dy = 0) => page.evaluate(async ([x, z, dy]) => { const m = await import('/src/game/HomesteadWorld.ts'), cb = window.__cb; const f = m.scaleFigure(x, z, cb.world.groundAt(x, z) + dy); cb.ws.scene.add(f); (cb.__showFigs ??= []).push(f); }, [x, z, dy]);
  k.clearPeople = () => page.evaluate(() => { const cb = window.__cb; for (const f of cb.__showFigs ?? []) cb.ws.scene.remove(f); cb.__showFigs = []; });
  k.census = async name => { const r = await page.evaluate(async () => { const cb = window.__cb, m = await import('/src/game/perfCensus.ts'); const c = m.sceneCensus(cb.ws.scene); cb.ws.renderer.info.autoReset = false; cb.ws.renderer.info.reset(); cb.qa.renderNow(); const i = cb.ws.renderer.info.render; return { glCalls: i.calls, glTris: i.triangles, census: { dc: c.drawCalls, tris: c.triangles, casters: c.shadowCasters, shTris: c.shadowTriangles, top: c.top.slice(0, 5) } }; }); lap(`CENSUS ${name} ${JSON.stringify(r)}`); return r; };
  return k;
}

try {
  // ───────────────────────── page 1: the glass dome compound ─────────────────────────
  const K = await openPage(), { page, frames, set, gd, shot, pose, poseRaw, person } = K;
  const base = await K.census('fresh-world');
  const info = await page.evaluate(async ([CELLS]) => {
    const cb = window.__cb, G = cb.game, c = cb.world.camp; G.getState().setSpeed(0);
    G.setState(s => ({ game: { ...s.game, money: 900_000_000 } }));
    const put = (kind, x, z, r = 4) => { const sp = cb.tool.findSpot(kind, x, z, 0, r); if (!sp) return null; G.getState().plan(kind, sp[0], sp[1], 0); return { id: G.getState().game.structures.at(-1).id, x: sp[0], z: sp[1], kind }; };
    const kind = `dome_glass_${CELLS}`, R = CELLS * 0.25;
    // the flattest ring for the shell near the camp
    const rng = (x, z) => { let lo = 1e9, hi = -1e9; for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12, h = cb.world.groundAt(x + R * Math.sin(a), z + R * Math.cos(a)); lo = Math.min(lo, h); hi = Math.max(hi, h); } return hi - lo; };
    let best = null;
    for (let dx = -14; dx <= 14; dx += 2) for (let dz = -14; dz <= 14; dz += 2) { const x = c.x + dx, z = c.z + dz, r = rng(x, z); if (!best || r < best.r) { const sp = cb.tool.findSpot(kind, x, z, 0, 1.5); if (sp) best = { r, x: sp[0], z: sp[1] }; } }
    if (!best) return { err: 'no dome spot' };
    G.getState().plan(kind, best.x, best.z, 0);
    const dome = { id: G.getState().game.structures.at(-1).id, x: best.x, z: best.z };
    const placed = [];
    const inside = (k, fx, fz, search = 1.6) => { const p = put(k, dome.x + fx * R, dome.z + fz * R, search); placed.push([k, !!p]); return p; };
    for (const [k, fx, fz] of [['log_house', -0.30, 0.08], ['timber_cabin', -0.05, 0.40], ['garden', 0.22, -0.18], ['garden', 0.10, -0.40], ['greenhouse', -0.38, -0.30], ['chicken_coop', 0.45, 0.05], ['orchard', -0.10, -0.50], ['well_drilled', 0.12, 0.20], ['cistern', 0.30, 0.38], ['battery_shed', -0.50, 0.30], ['apiary', 0.50, -0.30]]) inside(k, fx, fz);
    // two small domes, one by walkway and one by tunnel
    const east = put('dome_geodesic_8', dome.x + R + 7.5, dome.z + 1.5, 3), west = put('dome_geodesic_6', dome.x - R - 7, dome.z - 1.5, 3);
    G.setState(s => { const g = structuredClone(s.game); for (const st of g.structures) { st.stage = 99; st.done = 0; st.finishedAt = 0; st.supplied = true; } g.utilities.lit = ['x']; return { game: g }; });
    const live = await import('/src/sim/dome/live.ts');
    G.setState(s => { const g = structuredClone(s.game); for (const d of [dome, east, west]) { if (!d) continue; const ref = live.domeOf(g, d.id); if (!ref) continue; const o = live.ownState(g, ref); o.filtering = 'advanced'; o.loop = 'recycle'; o.dust = 0; o.co2ppm = 480; g.utilities.fittings.push({ building: d.id, kind: 'wire', done: 1, hours: 1, supplied: true, finishedAt: 0 }); } return { game: g }; });
    cb.store.getState().setHudHidden?.(true);
    return { dome, east, west, R, placed, camp: [c.x, c.z] };
  }, [CELLS]);
  lap(JSON.stringify(info));
  if (info.err) throw new Error(info.err);
  const D = info.dome, R = info.R;
  const order = (a, b, kind, depth) => page.evaluate(async ([a, b, kind, depth]) => { const m = await import('/src/sim/dome/links.ts'), G = window.__cb.game; let why = null; G.setState(s => { const g = structuredClone(s.game); why = m.orderLink(g, a, b, kind, depth); return { game: g }; }); return why; }, [a, b, kind, depth]);
  const finishAll = () => page.evaluate(() => { const G = window.__cb.game; G.setState(s => { const g = structuredClone(s.game); for (const r of g.perimeter) { r.done = r.hours; r.supplied = true; r.finishedAt = 0; } return { game: g }; }); });
  await set(`const s = cb.store.getState(); s.setTimeOfDay(15.5); s.setBuildingView('full'); s.setSeasonMode?.('summer'); s.setWeatherMode('clear');`);
  if (info.east) console.error('walkway east:', await order(D.id, info.east.id, 'walkway'));
  if (info.west) console.error('tunnel west:', await order(D.id, info.west.id, 'tunnel'));
  await finishAll(); await frames(4);
  const dm = await page.evaluate(async id => { const s = await import('/src/sim/dome/standing.ts'), d = s.domesOf(window.__cb.game.getState().game).find(x => x.id === id); return { r: d.r, x: d.x, z: d.z, airlocks: d.airlocks.map(a => ({ role: a.role ?? 'person', angle: a.angle, x: a.x, z: a.z, inX: a.inX, inZ: a.inZ, outX: a.outX, outZ: a.outZ })) }; }, D.id);
  lap('airlocks ' + JSON.stringify(dm.airlocks.map(a => [a.role, +a.angle.toFixed(2)])));
  const cbp = await page.evaluate(id => { const w = window.__cb.world; const b = [...w._built.values()].find(x => x.placed.id === id); const c = w._interiorCache?.get(id)?.plan?.control; return c ? { angle: c.angle, rho: c.rho, w: c.w, d: c.d, y0: b.group.position.y, yardSide: c.yardSide } : null; }, D.id);
  lap('control ' + JSON.stringify(cbp));
  const links = await page.evaluate(() => window.__cb.game.getState().game.domeLinks.map(l => ({ kind: l.kind, a: [l.ends[0].x, l.ends[0].z, l.ends[0].id], b: [l.ends[1].x, l.ends[1].z, l.ends[1].id] })));
  lap('links ' + JSON.stringify(links));
  const ground = await gd(D.x, D.z);
  const dir = a => [Math.sin(a), Math.cos(a)];
  const polar = (a, rho) => [D.x + Math.sin(a) * rho, D.z + Math.cos(a) * rho];
  const veh = dm.airlocks.find(a => a.role === 'vehicle'), per = dm.airlocks.find(a => a.role === 'person'), lnk = dm.airlocks.find(a => a.role === 'link');
  const day = () => set(`cb.store.getState().setTimeOfDay(15.5)`), night = () => set(`cb.store.getState().setTimeOfDay(21.5)`);
  // outside people for scale: by the person airlock and on the apron of the sally port
  const pa = per ?? veh;
  if (pa) { const u = dir(pa.angle); await person(pa.outX + u[0] * 0.5 + u[1] * 0.35, pa.outZ + u[1] * 0.5 - u[0] * 0.35); await person(pa.outX + u[0] * 1.6, pa.outZ + u[1] * 1.6); }
  // people inside, among the homes and the garden
  for (const [fx, fz] of [[0.0, 0.0], [0.15, -0.28], [-0.2, 0.25], [0.3, 0.25]]) await person(D.x + fx * R, D.z + fz * R);

  // 01-02 aerial
  const aerial = async tag => { await pose([D.x + R * 0.55, R * 2.7, D.z + R * 1.9], [D.x - 1, 0.3, D.z], 55); await shot(`01-aerial-${tag}`); };
  const wide = async tag => { await pose([D.x + R * 2.9, 2.6, D.z + R * 2.8], [D.x + 1.5, 1.0, D.z], 60); await shot(`02-wide-oblique-links-${tag}`); };
  const eyeOut = async tag => { const a = pa?.angle ?? 0, u = dir(a), n = [u[1], -u[0]], P = [pa.outX + u[0] * 4.2 + n[0] * 1.3, pa.outZ + u[1] * 4.2 + n[1] * 1.3]; await pose([P[0], 0.34, P[1]], [D.x + u[0] * R * 0.4, 0.6, D.z + u[1] * R * 0.4], 62); await shot(`03-exterior-eye-person-${tag}`); };
  const eyeIn = async tag => { await pose([D.x + R * 0.62, 0.3, D.z + R * 0.55], [D.x - R * 0.2, 0.35, D.z - R * 0.15], 72); await shot(`04-interior-eye-${tag}`); };
  const inUp = async tag => { await pose([D.x, 0.3, D.z + R * 0.1], [D.x - R * 0.1, R * 0.6, D.z - R * 0.35], 85); await shot(`05-inside-looking-up-${tag}`); };
  for (const [tag, setT] of [['day', day], ['night', night]]) {
    await setT();
    if (want('01')) await aerial(tag);
    if (want('02')) await wide(tag);
    if (want('03') && pa) await eyeOut(tag);
    if (want('04')) await eyeIn(tag);
    if (want('05')) await inUp(tag);
  }
  await day();
  // 06 person airlock from inside and out
  if (pa && want('06')) {
    const u = dir(pa.angle);
    await pose([pa.inX - u[0] * 1.6, 0.3, pa.inZ - u[1] * 1.6], [pa.x + u[0] * 0.8, 0.28, pa.z + u[1] * 0.8], 66); await shot('06-airlock-from-inside');
    await pose([pa.outX + u[0] * 1.3 - u[1] * 0.5, 0.3, pa.outZ + u[1] * 1.3 + u[0] * 0.5], [pa.x, 0.3, pa.z], 60); await shot('07-airlock-from-outside');
  }
  // 08 sally port + plant yard
  if (veh && want('08')) {
    const u = dir(veh.angle), n = [u[1], -u[0]];
    await pose([veh.outX + u[0] * 3.2 + n[0] * 1.6, 0.4, veh.outZ + u[1] * 3.2 + n[1] * 1.6], [veh.x, 0.45, veh.z], 62); await shot('08-sally-port');
  }
  if (want('09')) { // the plant yard: the shell's service side
    const phi = await page.evaluate(async ([id, r]) => { const m = await import('/src/sim/dome/plantYard.ts'), st = window.__cb.game.getState().game.structures.find(s => s.id === id), y = m.yardGeometry('glass', r, st.rot ?? 0); return y ? y.phi : null; }, [D.id, dm.r]);
    if (phi !== null) { const P = polar(phi + 0.45, dm.r + 5.2), T = polar(phi, dm.r + 0.8); await pose([P[0], 1.5, P[1]], [T[0], 0.5, T[1]], 58); await shot('09-plant-yard'); }
  }
  if (cbp && want('10')) { // the control block, through its glass
    const L = (lx, h, lz) => [D.x + (cbp.rho - lz) * Math.sin(cbp.angle - lx / cbp.rho), cbp.y0 + 0.02 + h, D.z + (cbp.rho - lz) * Math.cos(cbp.angle - lx / cbp.rho)];
    await poseRaw(L(0.25, 0.26, cbp.d / 2 + 1.5), L(0, 0.2, 0.4), 58); await shot('10-control-block');
  }
  // links
  const walk = links.find(l => l.kind === 'walkway'), tun = links.find(l => l.kind === 'tunnel');
  if (walk && want('11')) { const m = [(walk.a[0] + walk.b[0]) / 2, (walk.a[1] + walk.b[1]) / 2]; await pose([m[0] + 0.5, 6.5, m[1] + 9], [m[0], 0.4, m[1]], 52); await shot('11-walkway-aerial'); await person(m[0] - 1.2, m[1] + 1.6); await pose([m[0] - 3.2, 0.34, m[1] + 3.2], [m[0], 0.3, m[1]], 62); await shot('12-walkway-eye-person'); }
  if (tun && want('13')) { const m = [(tun.a[0] + tun.b[0]) / 2, (tun.a[1] + tun.b[1]) / 2]; await pose([m[0] + 0.5, 6.5, m[1] + 9], [m[0], 0, m[1]], 52); await shot('13-tunnel-run-aerial'); }
  if (lnk && want('14')) { const u = dir(lnk.angle); await pose([lnk.inX - u[0] * 1.8, 0.35, lnk.inZ - u[1] * 1.8], [lnk.x + u[0] * 0.8, 0.28, lnk.z + u[1] * 0.8], 64); await shot('14-link-airlock-inside'); }
  // HUD: utilities / air readout
  if (want('15')) {
    await page.evaluate(([x, z]) => { const cam = window.__cb.cam; cam.target.set(x, 0, z); cam.radius = 20; cam.pitch = 0.75; window.__cb.qa.pose = null; }, [D.x, D.z]);
    await set(`cb.store.getState().setHudHidden?.(false)`);
    await page.getByRole('button', { name: 'OK', exact: true }).first().click({ timeout: 2500 }).catch(() => {});
    await page.evaluate(() => window.__cb.game.getState().focusHud({ right: 'utilities' })); await page.waitForTimeout(500);
    const b = page.getByTestId('page-chip-dome'); if (await b.count()) await b.click();
    await page.mouse.move(600, 400); await page.waitForTimeout(400);
    await page.getByTestId(`dome-card-${D.id}`).click().catch(() => {}); await page.waitForTimeout(300);
    await shot('15-hud-dome-air-readout');
    // lockdown: sealed, the air clock runs
    await page.evaluate(async () => { const L = await import('/src/sim/dome/live.ts'), E = await import('/src/sim/engine.ts'), G = window.__cb.game; let g = structuredClone(G.getState().game); L.setLockdown(g, true); for (let i = 0; i < 12; i++) g = E.step(g, 0.05); G.setState({ game: g }); });
    await shot('16-hud-sealed-lockdown');
    await set(`cb.store.getState().setHudHidden?.(true)`);
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  }
  // climate event: the runaway-heat years (the dome's frost and bleach follow the reading)
  if (want('17')) {
    await page.evaluate(async () => {
      const { triggerDisaster, tracksAt } = await import('/src/sim/disaster.ts'), { domesOf, ownState } = await import('/src/sim/dome/live.ts'), G = window.__cb.game;
      G.setState(s => { const g = structuredClone(s.game); g.disaster.mode = 'sandbox'; g.disaster.phase = 'peace'; triggerDisaster(g.disaster, 0, 'runaway_heat', g.seed, 14, 'dry_furnace'); g.disaster.hitAt = 20; g.disaster.warnAt = 6; g.disaster.fate = 'full';
        const t = g.disaster.hitAt + Math.floor(3.6 * 365) + 0.25; g.clock.t = t; g.clock.startDoy = ((196 - Math.floor(t) % 365) % 365 + 365) % 365 || 365; g.clock.speed = 0; g.gate.pending = null; g.gate.incoming = null;
        g.disaster.phase = 'survival'; g.disaster.tracks = tracksAt(g.disaster, g.clock.t);
        for (const dr of domesOf(g)) ownState(g, dr); for (const d of [g.dome, ...Object.values(g.domes ?? {})]) if (d) { d.outF = 118; d.indoorF = 98; }
        return { game: g, resumeTo: null }; });
    });
    await set(`cb.store.getState().setTimeOfDay(15.2)`); await frames(25);
    await pose([D.x + R * 0.55, R * 2.7, D.z + R * 1.9], [D.x - 1, 0.3, D.z], 55); await shot('17-climate-runaway-heat-aerial');
    await pose([D.x + R * 0.62, 0.3, D.z + R * 0.55], [D.x - R * 0.2, 0.35, D.z - R * 0.15], 72); await shot('18-climate-runaway-heat-inside');
  }
  const end = await K.census('dome-compound'); lap(`DELTA tris ${end.glTris - base.glTris}, calls ${end.glCalls - base.glCalls}`);
  await page.close();

  // ───────────────────────── page 2: an arcology tier frame ─────────────────────────
  if (!process.env.NOARC && want('20')) {
    const K2 = await openPage();
    const I2 = await K2.page.evaluate(async () => {
      const cb = window.__cb, G = cb.game, c = cb.world.camp; G.getState().setSpeed(0);
      G.setState(s => ({ game: { ...s.game, money: 2_000_000_000 } }));
      const kind = 'dome_arcology_30', sp = cb.tool.findSpot(kind, c.x, c.z, 0, 24); if (!sp) return { err: 'no arc spot' };
      G.getState().plan(kind, sp[0], sp[1], 0); const id = G.getState().game.structures.at(-1).id, R = 7.5;
      for (const [k, fx, fz] of [['log_house', -0.2, 0.1], ['guest_house', -0.4, 0.35], ['workshop', 0.25, 0.3], ['barn', 0.4, -0.3], ['garden', -0.1, -0.3], ['garden', 0.1, -0.15], ['greenhouse', -0.5, -0.1], ['orchard', 0.0, -0.6], ['cistern', 0.1, 0.45]]) { const p = cb.tool.findSpot(k, sp[0] + fx * R, sp[1] + fz * R, 0, 3); if (p) G.getState().plan(k, p[0], p[1], 0); }
      G.setState(s => { const g = structuredClone(s.game); for (const st of g.structures) { st.stage = 99; st.done = 0; st.finishedAt = 0; st.supplied = true; } g.utilities.lit = ['x']; return { game: g }; });
      cb.store.getState().setHudHidden?.(true);
      return { id, x: sp[0], z: sp[1], R };
    });
    lap('arc ' + JSON.stringify(I2));
    if (!I2.err) {
      const { x, z, R: R2 } = I2;
      await K2.set(`const s = cb.store.getState(); s.setTimeOfDay(15.5); s.setBuildingView('full'); s.setSeasonMode?.('summer'); s.setWeatherMode('clear');`); await K2.frames(4);
      await K2.person(x + R2 * 1.15, z + 0.4); await K2.person(x + 0.4, z + R2 * 0.3);
      await K2.pose([x + R2 * 0.7, R2 * 2.4, z + R2 * 2.2], [x, 0.5, z], 55); await K2.shot('20-arcology-aerial');
      await K2.pose([x + R2 * 1.9, 0.5, z + R2 * 1.6], [x, R2 * 0.3, z], 62); await K2.shot('21-arcology-exterior-eye');
      await K2.pose([x + R2 * 0.3, 0.32, z + R2 * 0.55], [x - R2 * 0.1, R2 * 0.3, z - R2 * 0.3], 74); await K2.shot('22-arcology-interior-eye');
      await K2.census('arcology');
    }
    await K2.page.close();
  }
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
