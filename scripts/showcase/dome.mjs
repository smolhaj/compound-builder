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

// a clear standing spot and view direction inside a shell (no building closer than its footprint half-size, homes ahead to look at); runs in the page
const CLEAR = (cx, cz, R, id) => {
    const g = window.__cb.game.getState().game, S = g.structures.filter(s => s.id !== id && Math.hypot(s.x - cx, s.z - cz) < R && !/dome|wall/.test(s.kind));
    const half = s => /house|cabin|barn|workshop|greenhouse|garage/.test(s.kind) ? 1.7 : 1.0;
    const free = (x, z, pad = 0) => S.every(s => Math.hypot(x - s.x, z - s.z) > half(s) + pad);
    let best = null;
    for (let rho = 0.3 * R; rho <= 0.78 * R; rho += 0.4) for (let a = 0; a < 6.28; a += 0.26) {
      const x = cx + Math.sin(a) * rho, z = cz + Math.cos(a) * rho; if (!free(x, z, 0.5)) continue;
      for (let d = 0; d < 6.28; d += 0.4) {
        let run = 0; for (let t = 0.4; t < 3.4; t += 0.3) { if (free(x + Math.sin(d) * t, z + Math.cos(d) * t, 0.3) && Math.hypot(x + Math.sin(d) * t - cx, z + Math.cos(d) * t - cz) < R * 0.92) run = t; else break; }
        if (run < 2.6) continue;
        let subj = 0; for (const s of S) { const dx = s.x - x, dz = s.z - z, L = Math.hypot(dx, dz), c = (dx * Math.sin(d) + dz * Math.cos(d)) / L; if (L > 3 && L < 8 && c > 0.9) subj += /house|cabin|garden|greenhouse|barn/.test(s.kind) ? 2 : 1; }
        if (!best || subj > best.subj) best = { x, z, d, subj };
      }
    }
    return best;
};

async function openPage() {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.setDefaultTimeout(900000);
  let npe = 0; page.on('pageerror', e => { if (npe++ < 20) console.error('pageerror:', e.message); });
  let nerr = 0; page.on('console', m => { if (m.type() === 'error' && nerr++ < 20) console.error('console:', m.text().slice(0, 300)); });
  await page.goto(URL);
  await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 900000 });
  await page.evaluate(q => window.__cb.store.getState().setQuality?.(q, true), process.env.Q || 'high');
  const k = {
    page,
    frames: async (n = 1) => { for (let i = 0; i < n; i++) await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(200); },
    set: js => page.evaluate(js => new Function('cb', js)(window.__cb), js),
    gd: (x, z) => page.evaluate(([x, z]) => window.__cb.world.groundAt(x, z), [x, z]),
  };
  k.shot = async name => { await k.frames(2); await page.evaluate(q => window.__cb.qa.renderFull(q), process.env.Q || 'high'); await page.screenshot({ path: `${out}/${PFX}${name}.png` }); lap(name); };
  k.poseRaw = (e, l, fov = 60) => page.evaluate(([e, l, fov]) => { window.__cb.qa.pose = { x: e[0], y: e[1], z: e[2], lx: l[0], ly: l[1], lz: l[2], fov }; }, [e, l, fov]);
  k.pose = async (e, l, fov = 60) => k.poseRaw([e[0], (await k.gd(e[0], e[2])) + e[1], e[2]], [l[0], (await k.gd(l[0], l[2])) + l[1], l[2]], fov);
  k.person = (x, z, dy = 0) => page.evaluate(async ([x, z, dy]) => { const m = await import('/src/game/HomesteadWorld.ts'), cb = window.__cb; const f = m.scaleFigure(x, z, cb.world.groundAt(x, z) + dy); cb.ws.scene.add(f); (cb.__showFigs ??= []).push(f); }, [x, z, dy]);
  // layout A draws its HUD over the canvas even with setHudHidden: hide every fixed DOM element for scene frames, show them again for HUD frames
  k.hud = on => page.evaluate(on => { for (const e of document.querySelectorAll('body *')) { if (e.tagName === 'CANVAS' || e.closest('canvas') || e.querySelector('canvas')) continue; const cs = getComputedStyle(e); if (on) { if (e.dataset.hudHid) { e.style.display = e.dataset.hudHid === '-' ? '' : e.dataset.hudHid; delete e.dataset.hudHid; } } else if (cs.position === 'fixed' && cs.display !== 'none') { e.dataset.hudHid = e.style.display || '-'; e.style.display = 'none'; } } }, on);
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
    // two small domes, one by walkway and one by tunnel: the walkway dome goes where the ground between is gentlest (a walkway rides at most 12 percent)
    const slope = (x0, z0, x1, z1) => { let m = 0; const n = 12; for (let k = 0; k < n; k++) { const a = cb.world.groundAt(x0 + (x1 - x0) * k / n, z0 + (z1 - z0) * k / n), b = cb.world.groundAt(x0 + (x1 - x0) * (k + 1) / n, z0 + (z1 - z0) * (k + 1) / n); m = Math.max(m, Math.abs(b - a) / (Math.hypot(x1 - x0, z1 - z0) / n)); } return m; };
    const cand = []; for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12, d = R + 2 + 6.5; cand.push({ a, x: dome.x + Math.sin(a) * d, z: dome.z + Math.cos(a) * d, s: slope(dome.x, dome.z, dome.x + Math.sin(a) * d, dome.z + Math.cos(a) * d) }); }
    cand.sort((p, q) => p.s - q.s);
    const cw = cand[0], ct = cand.find(c => Math.abs(Math.atan2(Math.sin(c.a - cw.a), Math.cos(c.a - cw.a))) > 1.4);
    const east = put('dome_geodesic_8', cw.x, cw.z, 2), west = ct ? put('dome_geodesic_6', dome.x + Math.sin(ct.a) * (R + 1.5 + 6.5), dome.z + Math.cos(ct.a) * (R + 1.5 + 6.5), 2) : null;
    G.setState(s => { const g = structuredClone(s.game); for (const st of g.structures) { st.stage = 99; st.done = 0; st.finishedAt = 0; st.supplied = true; st.permit = 'ok'; } g.utilities.lit = ['x']; return { game: g }; });
    const live = await import('/src/sim/dome/live.ts');
    G.setState(s => { const g = structuredClone(s.game); for (const d of [dome, east, west]) { if (!d) continue; const ref = live.domeOf(g, d.id); if (!ref) continue; const o = live.ownState(g, ref); o.filtering = 'advanced'; o.loop = 'recycle'; o.dust = 0; o.co2ppm = 480; g.utilities.fittings.push({ building: d.id, kind: 'wire', done: 1, hours: 1, supplied: true, finishedAt: 0 }); } return { game: g }; });
    cb.store.getState().setHudHidden?.(true);
    return { dome, east, west, R, placed, slopes: [cw.s, ct?.s], camp: [c.x, c.z] };
  }, [CELLS]);
  lap(JSON.stringify(info));
  if (info.err) throw new Error(info.err);
  const D = info.dome, R = info.R;
  const order = (a, b, kind, depth) => page.evaluate(async ([a, b, kind, depth]) => { const m = await import('/src/sim/dome/links.ts'), G = window.__cb.game; let why = null; G.setState(s => { const g = structuredClone(s.game); why = m.orderLink(g, a, b, kind, depth); return { game: g }; }); return why; }, [a, b, kind, depth]);
  const finishAll = () => page.evaluate(() => { const G = window.__cb.game; G.setState(s => { const g = structuredClone(s.game); for (const r of g.perimeter) { r.done = r.hours; r.supplied = true; r.finishedAt = 0; } for (const st of g.structures) { st.permit = 'ok'; st.rushed = 'ok'; delete st.permitAt; } return { game: g }; }); });   // (the staged structures are finished: no permit card in What to do now)
  await set(`const s = cb.store.getState(); s.setTimeOfDay(15.5); s.setBuildingView('full'); s.setSeasonMode?.('summer'); s.setWeatherMode('clear');`);
  if (info.east) console.error('walkway east:', await order(D.id, info.east.id, 'walkway'));
  if (info.west) console.error('tunnel west:', await order(D.id, info.west.id, 'tunnel'));
  await finishAll(); await frames(4);
  const dm = await page.evaluate(async id => { const s = await import('/src/sim/dome/standing.ts'), d = s.domesOf(window.__cb.game.getState().game).find(x => x.id === id); return { r: d.r, x: d.x, z: d.z, airlocks: d.airlocks.map(a => ({ role: a.role ?? 'person', angle: a.angle, x: a.x, z: a.z, inX: a.inX, inZ: a.inZ, outX: a.outX, outZ: a.outZ })) }; }, D.id);
  lap('airlocks ' + JSON.stringify(dm.airlocks.map(a => [a.role, +a.angle.toFixed(2)])));
  let cbp = null; const getCbp = async () => { cbp = await page.evaluate(id => { const w = window.__cb.world; const b = [...w._built.values()].find(x => x.placed.id === id); const c = w._interiorCache?.get(id)?.plan?.control; return c ? { angle: c.angle, rho: c.rho, w: c.w, d: c.d, y0: b.group.position.y, yardSide: c.yardSide } : null; }, D.id); lap('control ' + JSON.stringify(cbp)); };
  const links = await page.evaluate(() => window.__cb.game.getState().game.domeLinks.map(l => ({ kind: l.kind, a: [l.ends[0].x, l.ends[0].z, l.ends[0].id], b: [l.ends[1].x, l.ends[1].z, l.ends[1].id] })));
  lap('links ' + JSON.stringify(links));
  const ground = await gd(D.x, D.z);
  // a clear standing spot and view direction inside the shell (no building closer than its footprint half-size, and homes ahead to look at)
  const clear = await page.evaluate(([src, cx, cz, R, id]) => new Function('return ' + src)()(cx, cz, R, id), [CLEAR.toString(), D.x, D.z, R, D.id]);
  lap('clear interior view ' + JSON.stringify(clear));
  const dir = a => [Math.sin(a), Math.cos(a)];
  const polar = (a, rho) => [D.x + Math.sin(a) * rho, D.z + Math.cos(a) * rho];
  const veh = dm.airlocks.find(a => a.role === 'vehicle'), per = dm.airlocks.find(a => a.role === 'person'), lnk = dm.airlocks.find(a => a.role === 'link');
  const day = () => set(`cb.store.getState().setTimeOfDay(15.5)`), night = () => set(`cb.store.getState().setTimeOfDay(21.5)`);
  // outside people for scale: by the person airlock and on the apron of the sally port
  const pa = per ?? veh;
  if (pa) { const u = dir(pa.angle); await person(pa.outX + u[0] * 0.5 + u[1] * 0.35, pa.outZ + u[1] * 0.5 - u[0] * 0.35); await person(pa.outX + u[0] * 1.6, pa.outZ + u[1] * 1.6); }
  // people inside, among the homes and the garden
  for (const [fx, fz] of [[0.0, 0.0], [0.15, -0.28], [-0.2, 0.25], [0.3, 0.25]]) await person(D.x + fx * R, D.z + fz * R);

  if (clear) await person(clear.x + Math.sin(clear.d) * 2.4 + Math.cos(clear.d) * 0.3, clear.z + Math.cos(clear.d) * 2.4 - Math.sin(clear.d) * 0.3);
  await K.hud(false);
  // 01-02 aerial
  const aerial = async tag => { await pose([D.x + R * 0.55, R * 2.7, D.z + R * 1.9], [D.x - 1, 0.3, D.z], 55); await shot(`01-aerial-${tag}`); };
  const wide = async tag => { await pose([D.x + R * 2.4, 5.0, D.z + R * 3.2], [D.x + 1.0, 0.8, D.z], 58); await shot(`02-wide-oblique-links-${tag}`); };
  const eyeOut = async tag => { const a = pa?.angle ?? 0, u = dir(a), n = [u[1], -u[0]], P = [pa.outX + u[0] * 7.5 + n[0] * 2.2, pa.outZ + u[1] * 7.5 + n[1] * 2.2]; await pose([P[0], 0.4, P[1]], [D.x + u[0] * R * 0.4, 0.6, D.z + u[1] * R * 0.4], 62); await shot(`03-exterior-eye-person-${tag}`); };
  const eyeIn = async (tag, name) => { const c = clear ?? { x: D.x + R * 0.6, z: D.z + R * 0.5, d: 3.9 }; await pose([c.x, 0.3, c.z], [c.x + Math.sin(c.d) * 5, 0.45, c.z + Math.cos(c.d) * 5], 72); await shot(name ?? `04-interior-eye-${tag}`); };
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
    { const n = [u[1], -u[0]]; await pose([pa.inX - u[0] * 2.3 + n[0] * 0.9, 0.3, pa.inZ - u[1] * 2.3 + n[1] * 0.9], [pa.x + u[0] * 0.8 + n[0] * 0.2, 0.28, pa.z + u[1] * 0.8 + n[1] * 0.2], 66); await shot('06-airlock-from-inside'); }
    await pose([pa.outX + u[0] * 1.3 - u[1] * 0.5, 0.3, pa.outZ + u[1] * 1.3 + u[0] * 0.5], [pa.x, 0.3, pa.z], 60); await shot('07-airlock-from-outside');
  }
  // 08 sally port + plant yard
  if (veh && want('08')) {
    const u = dir(veh.angle), n = [u[1], -u[0]];
    await pose([veh.outX + u[0] * 3.2 + n[0] * 1.6, 0.4, veh.outZ + u[1] * 3.2 + n[1] * 1.6], [veh.x, 0.45, veh.z], 62); await shot('08-sally-port');
  }
  if (want('09')) { // the plant yard: the shell's service side
    const phi = await page.evaluate(async ([id, r]) => { const m = await import('/src/sim/dome/plantYard.ts'), st = window.__cb.game.getState().game.structures.find(s => s.id === id), y = m.yardGeometry('glass', r, st.rot ?? 0); return y ? y.phi : null; }, [D.id, dm.r]);
    if (phi !== null) { const P = polar(phi + 0.35, dm.r + 7.5), T = polar(phi, dm.r + 0.8); await pose([P[0], 3.2, P[1]], [T[0], 0.4, T[1]], 58);
      if (process.env.HIDE) console.error('HIDE', await page.evaluate(([rx, tx, tz, r]) => { const re = new RegExp(rx), seen = new Map(), v = new window.__cb.THREE.Vector3(); window.__cb.ws.scene.traverse(o => { if (!o.isMesh || !o.visible) return; o.getWorldPosition(v); let n = o.name, q = o.parent; for (let i = 0; i < 4 && q; i++, q = q.parent) n = (q.name || '?') + '/' + n; o.geometry.computeBoundingBox(); const c = o.geometry.boundingBox.getCenter(v.clone()).applyMatrix4(o.matrixWorld); if (Math.hypot(c.x - tx, c.z - tz) < r) { seen.set(n, (seen.get(n) || 0) + 1); if (rx && re.test(n)) o.visible = false; } }); return [...seen]; }, [process.env.HIDE === '1' ? '' : process.env.HIDE, T[0], T[1], 6]));
      if (process.env.PROBE) console.error('PROBE', await page.evaluate(() => { const cb = window.__cb, T = cb.THREE, W = cb.world, rc = new T.Raycaster(), terr = []; cb.ws.scene.traverse(o => { if (o.isMesh && !o.isInstancedMesh && o.name === 'terrain') terr.push(o); }); const mesh = (x, z) => { rc.set(new T.Vector3(x, 200, z), new T.Vector3(0, -1, 0)); const h = rc.intersectObjects(terr, false)[0]; return h ? +h.point.y.toFixed(2) : null; }; const out = []; for (const [x, z] of [[35.4, 49.9], [46.4, 49.9], [46.4, 59.1], [35.4, 59.1], [46.4, 55.2]]) for (const d of [0, 0.5, 1, 2, 3]) { const dx = x > 41 ? d : -d, dz = z > 54.5 ? d : -d; out.push({ at: [x + dx, z + dz], mesh: mesh(x + dx, z + dz), ground: +W.groundAt(x + dx, z + dz).toFixed(2), parcel: W.parcel ? +W.parcel.height(x + dx, z + dz).toFixed(2) : null }); } return JSON.stringify(out); }));
      if (process.env.HIDE) console.error('BOX', await page.evaluate(() => { const out = [], W = window.__cb.world; window.__cb.ws.scene.traverse(o => { if (o.isMesh && o.name === 'plant_machinery') { const b = new window.__cb.THREE.Box3().setFromObject(o); out.push([b.min.toArray(), b.max.toArray(), o.parent.position.toArray(), W.parcel ? [W.parcel.height(b.min.x, b.min.z), W.parcel.height(b.max.x, b.max.z), W.parcel.height(b.min.x, b.max.z), W.parcel.height(b.max.x, b.min.z)] : null, W.groundAt ? [W.groundAt(b.min.x, b.min.z), W.groundAt(b.max.x, b.max.z)] : null]); } }); return JSON.stringify(out); }));
      // PIX=x,y: raycast the real camera through that pixel of the 09 frame against every visible mesh (instanced included) and print the hits
      if (process.env.PIX) { await frames(2); console.error('PIXHIT', await page.evaluate(([px, py, w, h]) => { const cb = window.__cb, T = cb.THREE, cam = cb.ws.camera; cam.updateMatrixWorld(); const rc = new T.Raycaster(); rc.setFromCamera(new T.Vector2(px / w * 2 - 1, -(py / h) * 2 + 1), cam); const ms = []; cb.ws.scene.traverse(o => { if ((o.isMesh || o.isPoints) && o.visible) ms.push(o); }); return JSON.stringify(rc.intersectObjects(ms, false).slice(0, 8).map(x => { let n = x.object.name || '?', q = x.object.parent; for (let i = 0; i < 4 && q; i++, q = q.parent) n = (q.name || '?') + '/' + n; return [n, x.point.toArray().map(v => +v.toFixed(2)), +x.distance.toFixed(2), x.object.isInstancedMesh ? 'inst' + x.instanceId : '']; })); }, [...process.env.PIX.split(',').map(Number), W, H])); }
      await shot('09-plant-yard');
      // 09b eye level on the bank beside the yard's outer corner (a person stands at the corner), 09d from the yard's crest looking down the bank with a person on it, 09c aerial
      { const C = polar(phi + 0.5, dm.r + 2.7), Q = polar(phi + 1.0, dm.r + 6.0), Z = polar(phi + 0.45, dm.r + 5.2);
        await person(C[0], C[1]); await person(Z[0], Z[1]);
        await pose([Q[0], 0.3, Q[1]], [C[0], 0.35, C[1]], 60); await shot('09b-yard-eye-person');
        await pose([C[0] - (Z[0] - C[0]) * 0.5, 0.3, C[1] - (Z[1] - C[1]) * 0.5], [Z[0], 0.2, Z[1]], 62); await shot('09d-yard-crest-looking-out');
        await pose([C[0] + 7, 9, C[1] + 7], [C[0], 0, C[1]], 55); await shot('09c-yard-aerial'); }
      // PROBE=1: the pads, the dome's wall plan and the ground along the yard's axis, the yard's corners and four lines out of it (the embankment check)
      if (process.env.PROBE) console.error('PROBE09', await page.evaluate(async ([id, r]) => {
        const w = window.__cb.world, m = await import('/src/sim/dome/plantYard.ts'), st = window.__cb.game.getState().game.structures.find(s => s.id === id), y = m.yardGeometry('glass', r, st.rot ?? 0);
        const b = [...w._built.values()].find(q => q.placed.id === id), g = (x, z) => +w.groundAt(x, z).toFixed(2), ax = (u, v) => [st.x + Math.sin(y.phi) * (r + m.YARD_GAP + v) + y.et[0] * u, st.z + Math.cos(y.phi) * (r + m.YARD_GAP + v) + y.et[1] * u];
        const rows = []; for (const u of [-y.W / 2, 0, y.W / 2]) { const row = []; for (let v = -0.4; v <= y.D + 3.2; v += 0.4) { const [x, z] = ax(u, v); row.push(g(x, z)); } rows.push([+u.toFixed(1), row.join(' ')]); }
        const T = window.__cb.THREE, rc = new T.Raycaster(), hits = [], meshes = []; window.__cb.ws.scene.traverse(o => { if (o.isMesh && o.visible && !o.isInstancedMesh && !o.isSkinnedMesh) meshes.push(o); });
        for (const [u, v] of [[-y.W / 2, 0], [y.W / 2, 0], [y.W / 2, y.D], [-y.W / 2, y.D], [0, y.D], [y.W / 2, y.D / 2], [y.W / 2 + 0.5, y.D + 0.5], [y.W / 2 + 1.5, y.D + 1.5]]) {
          const [x, z] = ax(u, v); rc.set(new T.Vector3(x, 12, z), new T.Vector3(0, -1, 0));
          hits.push([+u.toFixed(1), +v.toFixed(1), rc.intersectObjects(meshes, false).slice(0, 5).map(h => (h.object.name || h.object.parent?.name || '?') + '@' + h.point.y.toFixed(2))]);
        }
        return JSON.stringify({ rays: hits, W: y.W, D: y.D, wall: b && b.wall ? { rect: b.wall.rect, y: b.wall.y, skirt: b.wall.skirt, maxH: b.wall.maxH } : null, pads: w.parcel.pads.map(q => [q.x0, q.z0, q.x1, q.z1, q.y, q.skirt].map(n => +n.toFixed(2))), corners: y.corners.map(c => [+(st.x + c[0]).toFixed(1), +(st.z + c[1]).toFixed(1)]), rowsFromInnerWall: rows });
      }, [D.id, dm.r])); }
  }
  await getCbp();
  if (cbp && want('10')) { // the control block, through its glass
    const L = (lx, h, lz) => [D.x + (cbp.rho - lz) * Math.sin(cbp.angle - lx / cbp.rho), cbp.y0 + 0.02 + h, D.z + (cbp.rho - lz) * Math.cos(cbp.angle - lx / cbp.rho)];
    await poseRaw(L(0.25, 0.26, cbp.d / 2 + 1.5), L(0, 0.2, 0.4), 58); await shot('10-control-block');
  }
  // links
  const walk = links.find(l => l.kind === 'walkway'), tun = links.find(l => l.kind === 'tunnel');
  if (walk && want('11')) { const m = [(walk.a[0] + walk.b[0]) / 2, (walk.a[1] + walk.b[1]) / 2]; await pose([m[0] + 0.5, 6.5, m[1] + 9], [m[0], 0.4, m[1]], 52); await shot('11-walkway-aerial'); await person(m[0] - 1.2, m[1] + 1.6); await pose([m[0] - 3.2, 0.34, m[1] + 3.2], [m[0], 0.3, m[1]], 62); await shot('12-walkway-eye-person'); }
  // 11e: each end of each link up close (the corridor must meet the shell's airlock): aerial and eye level, day and night, with a person for scale
  if (want('11e')) {
    const L = await page.evaluate(async () => { const m = await import('/src/sim/dome/links.ts'), g = window.__cb.game.getState().game; return m.linksOf(g).map(l => ({ kind: l.kind, ends: l.ends.map(e => ({ x: e.x, z: e.z, angle: e.angle ?? null, type: e.type })), pts: l.pts ?? null })); });
    lap('link ends ' + JSON.stringify(L));
    let n = 0;
    for (const l of L) for (const [i, e] of l.ends.entries()) {
      if (e.type !== 'dome') continue; const a = e.angle, u = dir(a), nn = [u[1], -u[0]], tag = `${l.kind}-${i}`;
      await person(e.x + u[0] * 1.4 + nn[0] * 0.3, e.z + u[1] * 1.4 + nn[1] * 0.3);
      for (const [t, setT] of [['day', day], ['night', night]]) {
        await setT();
        await pose([e.x + u[0] * 2.2 + nn[0] * 2.6, 3.2, e.z + u[1] * 2.2 + nn[1] * 2.6], [e.x, 0.1, e.z], 55); await shot(`11e-${tag}-aerial-${t}`);
        await pose([e.x + u[0] * 3.2 + nn[0] * 1.4, 0.32, e.z + u[1] * 3.2 + nn[1] * 1.4], [e.x, 0.25, e.z], 62); await shot(`11e-${tag}-eye-${t}`);
      }
      await day(); n++;
    }
  }
  if (tun && want('13')) { const m = [(tun.a[0] + tun.b[0]) / 2, (tun.a[1] + tun.b[1]) / 2]; await pose([m[0] + 0.5, 6.5, m[1] + 9], [m[0], 0, m[1]], 52); await shot('13-tunnel-run-aerial'); }
  if (want('14')) { // inside a link airlock: the end of a link with the most clear floor in front of it (a camera inside a house wall is a defect, not a shot)
    const cands = dm.airlocks.filter(a => a.role === 'link');
    let pick = null;
    for (const a of cands) { const u = dir(a.angle); for (const back of [2.6, 2.2, 1.8, 1.4]) { const q = [a.inX - u[0] * back, a.inZ - u[1] * back]; const ok = await page.evaluate(([x, z, cx, cz, id]) => window.__cb.game.getState().game.structures.every(s => s.id === id || /dome/.test(s.kind) || Math.hypot(s.x - x, s.z - z) > (/house|cabin|barn|workshop|greenhouse/.test(s.kind) ? 2.2 : 1.3)), [q[0], q[1], D.x, D.z, D.id]); if (ok && (!pick || back > pick.back)) pick = { a, u, back, q }; } }
    if (pick) { const { a, u, q } = pick; await pose([q[0], 0.35, q[1]], [a.x + u[0] * 0.8, 0.28, a.z + u[1] * 0.8], 64); await shot('14-link-airlock-inside'); }
    else lap('14 skipped: no clear camera spot in front of a link airlock');
  }
  // HUD: utilities / air readout
  if (want('15')) {
    await K.hud(true);
    await page.evaluate(([x, z]) => { const cam = window.__cb.cam; cam.target.set(x, 0, z); cam.radius = 20; cam.pitch = 0.75; window.__cb.qa.pose = null; }, [D.x, D.z]);
    await set(`cb.store.getState().setHudHidden?.(false)`);
    await page.getByRole('button', { name: 'OK', exact: true }).first().click({ timeout: 2500 }).catch(() => {});
    await page.evaluate(() => window.__cb.game.getState().focusHud({ right: 'utilities' })); await page.waitForTimeout(500);
    const b = page.getByTestId('page-chip-dome'); if (await b.count()) await b.click();
    await page.mouse.move(600, 400); await page.waitForTimeout(400);
    await page.getByTestId(`dome-card-${D.id}`).click().catch(() => {}); await page.mouse.move(700, 640); await page.waitForTimeout(500);
    await shot('15-hud-dome-air-readout');
    // lockdown: sealed, the air clock runs
    await page.evaluate(async () => { const L = await import('/src/sim/dome/live.ts'), E = await import('/src/sim/engine.ts'), G = window.__cb.game; let g = structuredClone(G.getState().game); L.setLockdown(g, true); for (let i = 0; i < 12; i++) g = E.step(g, 0.05); G.setState({ game: g }); });
    await shot('16-hud-sealed-lockdown');
    await page.keyboard.press('Escape'); await page.waitForTimeout(300); await K.hud(false);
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
    await eyeIn('heat', '18-climate-runaway-heat-inside');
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
      G.setState(s => { const g = structuredClone(s.game); for (const st of g.structures) { st.stage = 99; st.done = 0; st.finishedAt = 0; st.supplied = true; st.permit = 'ok'; } g.utilities.lit = ['x']; return { game: g }; });
      cb.store.getState().setHudHidden?.(true);
      return { id, x: sp[0], z: sp[1], R };
    });
    lap('arc ' + JSON.stringify(I2));
    if (!I2.err) {
      const { x, z, R: R2 } = I2;
      await K2.set(`const s = cb.store.getState(); s.setTimeOfDay(15.5); s.setBuildingView('full'); s.setSeasonMode?.('summer'); s.setWeatherMode('clear');`); await K2.frames(4);
      const cl = await K2.page.evaluate(([src, cx, cz, R, id]) => new Function('return ' + src)()(cx, cz, R, id), [CLEAR.toString(), x, z, R2, I2.id]);
      lap('arc clear ' + JSON.stringify(cl));
      await K2.person(x + R2 * 1.15, z + 0.4); if (cl) await K2.person(cl.x + Math.sin(cl.d) * 2.4, cl.z + Math.cos(cl.d) * 2.4);
      await K2.hud(false);
      await K2.pose([x + R2 * 0.7, R2 * 2.4, z + R2 * 2.2], [x, 0.5, z], 55); await K2.shot('20-arcology-aerial');
      await K2.pose([x + R2 * 1.9, 0.5, z + R2 * 1.6], [x, R2 * 0.3, z], 62); await K2.shot('21-arcology-exterior-eye');
      if (process.env.PROBE) console.error('PROBE', await K2.page.evaluate(([x, z, R, id]) => { const w = window.__cb.world, b = [...w._built.values()].find(q => q.placed.id === id), rows = []; for (let rho = 0; rho <= R * 1.3; rho += R / 8) { const r = []; for (let a = 0; a < 6.28; a += 0.785) r.push(+w.parcel.height(x + Math.sin(a) * rho, z + Math.cos(a) * rho).toFixed(2)); rows.push([+rho.toFixed(1), r.join(' ')]); } return JSON.stringify({ lv: [...w._domeLevels.entries()], rect: b && b.rect, pads: w.parcel.pads.map(q => [q.x0, q.z0, q.x1, q.z1, q.y, q.skirt]), rows }); }, [x, z, R2, I2.id]));
      await K2.pose([cl ? cl.x : x + R2 * 0.3, 0.3, cl ? cl.z : z + R2 * 0.55], cl ? [cl.x + Math.sin(cl.d) * 5, 0.45, cl.z + Math.cos(cl.d) * 5] : [x, 1, z], 74); await K2.shot('22-arcology-interior-eye');
      // the arcology's control block (the world's own plan, drawn in the dome's frame once the interior has been built by the frames above)
      const cb2 = await K2.page.evaluate(id => { const w = window.__cb.world; const b = [...w._built.values()].find(q => q.placed.id === id); const c = w._interiorCache?.get(id)?.plan?.control; return c ? { angle: c.angle, rho: c.rho, w: c.w, d: c.d, y0: b.group.position.y } : null; }, I2.id);
      lap('arc control ' + JSON.stringify(cb2));
      if (cb2) { const L = (lx, h, lz) => [x + (cb2.rho - lz) * Math.sin(cb2.angle - lx / cb2.rho), cb2.y0 + 0.02 + h, z + (cb2.rho - lz) * Math.cos(cb2.angle - lx / cb2.rho)]; await K2.poseRaw(L(0.25, 0.26, cb2.d / 2 + 1.5), L(0, 0.2, 0.4), 58); await K2.shot('23-arcology-control-block'); }
      // night: the same eye and aerial poses (the lamp pools and heads under the armored shell)
      await K2.set(`cb.store.getState().setTimeOfDay(21.5)`);
      await K2.pose([cl ? cl.x : x + R2 * 0.3, 0.3, cl ? cl.z : z + R2 * 0.55], cl ? [cl.x + Math.sin(cl.d) * 5, 0.45, cl.z + Math.cos(cl.d) * 5] : [x, 1, z], 74); await K2.shot('24-arcology-interior-eye-night');
      await K2.pose([x + R2 * 0.7, R2 * 2.4, z + R2 * 2.2], [x, 0.5, z], 55); await K2.shot('25-arcology-aerial-night');
      await K2.census('arcology');
    }
    await K2.page.close();
  }
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
