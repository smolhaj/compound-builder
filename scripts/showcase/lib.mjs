/**
 * Shared harness for the show4 showcase compounds (cabin village, suburban lot, coastal compound, tunnel and bunker compound).
 * Starts its own Vite server and a headless Chromium, boots a fresh seeded game on the given region/lot, runs the script's `build` inside the page
 * through the same placement tool and store actions a player has, runs the scene clip audits, then shoots the gallery.
 *   see scripts/showcase/cabinVillage.mjs for the shape of a script.
 * Frames are never committed. GL only under `flock /tmp/cb.lock`.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

/** In-page helpers (evaluated once as `window.__h`): stake through the placement tool, finish construction, search for spots. */
export const PAGE_HELPERS = `(() => {
  const cb = window.__cb, G = cb.game, tool = cb.tool, fence = cb.fence, gs = () => G.getState().game;
  const h = { log: [], campClear: 6 };   // (a staged building keeps this clear of the starter camp's tents, stacks and cookfire)
  h.ok = (step, good, note) => { h.log.push({ step, ok: !!good, note: note === undefined ? undefined : String(note) }); return !!good; };
  h.stake = (kind, x, z, rot) => { const n = gs().structures.length; tool.setKind(kind); tool.hoverAt(x, z, rot); tool.placeHere(); tool.setKind(null); cb.store.getState().setUnderground(false); return gs().structures.length > n; };
  h.near = (kind, x, z, rots = [0, 1, 2, 3], r = 8, step = 1.5) => { for (let d = 0; d <= r; d += step) for (const rot of rots) for (let a = 0; a < (d ? 12 : 1); a++) { const px = x + Math.cos(a * Math.PI / 6) * d, pz = z + Math.sin(a * Math.PI / 6) * d; const sp = tool.findSpot(kind, px, pz, rot, 0.6); if (sp && !cb.world.onCamp(sp[0], sp[1], h.campClear) && h.stake(kind, sp[0], sp[1], rot)) { const s = gs().structures.at(-1); return { id: s.id, x: s.x, z: s.z, rot: s.rot }; } } return null; };
  h.exact = (kind, x, z, rot) => { const sp = tool.findSpot(kind, x, z, rot, 0.3); const p = sp ?? [x, z]; if (h.stake(kind, p[0], p[1], rot)) { const s = gs().structures.at(-1); return { id: s.id, x: s.x, z: s.z, rot: s.rot }; } return null; };
  h.place = (label, kind, x, z, rots, r, step) => { const p = h.near(kind, x, z, rots, r, step); h.ok(label, !!p, p ? JSON.stringify([p.x.toFixed(1), p.z.toFixed(1), p.rot]) : (G.getState().toolProblem ?? 'no spot')); return p; };
  h.run = (kind, pts, gates) => { const n = gs().perimeter.length; G.getState().planRun(kind, pts, gates ?? []); return gs().perimeter.length > n ? gs().perimeter.at(-1).id : null; };
  h.draw = (kind, pts) => { const n = gs().perimeter.length; fence.setKind(kind); for (const p of pts) fence.addPoint(p[0], p[1]); fence.finish(); fence.setKind(null); return gs().perimeter.length > n ? gs().perimeter.at(-1).id : null; };
  h.finish = () => G.setState(s => { const g = structuredClone(s.game); for (const r of g.perimeter) { r.done = r.hours; r.supplied = true; r.finishedAt = 0; } for (const st of g.structures) { st.stage = 99; st.done = 0; st.supplied = true; st.finishedAt = 0; st.permit = 'ok'; } g.utilities.lit = ['x']; g.disaster.kind = null; g.disaster.phase = 'peace'; return { game: g }; });
  h.fund = () => (G.setState(s => { const g = structuredClone(s.game); g.money += 2000000; for (const k of Object.keys(g.stock)) g.stock[k] = Math.max(g.stock[k] ?? 0, 400); g.clock.speed = 0; g.clock.t = 2 * 365 + 170.4; g.clock.ticks = Math.round(g.clock.t / (0.25 / 24)); return { game: g }; }), cb.world.lakes?.setIce?.(-1));   // (mid June: the lake is open water; the drawn ice eases from the winter start, so reset it to snap to the sim's state)
  h.sync = () => cb.world.syncPerimeter(gs().perimeter, gs().clock.t);
  h.dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  h.clamp = (x0, z0, x1, z1, inset = 1) => { const r = gs().site.home; return [Math.max(x0, r.x0 + inset), Math.max(z0, r.z0 + inset), Math.min(x1, r.x1 - inset), Math.min(z1, r.z1 - inset)]; };
  /** Arc length along a polyline where the drive crosses it (null when it does not), so a gate can go exactly there. */
  h.driveCross = loop => { const drive = cb.world.access.drive; let arc = 0; for (let i = 1; i < loop.length; i++) { const a = loop[i - 1], b = loop[i], sl = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let j = 1; j < drive.length; j++) { const c0 = drive[j - 1], d0 = drive[j], r1x = b[0] - a[0], r1z = b[1] - a[1], r2x = d0[0] - c0[0], r2z = d0[1] - c0[1], den = r1x * r2z - r1z * r2x; if (Math.abs(den) < 1e-9) continue; const t = ((c0[0] - a[0]) * r2z - (c0[1] - a[1]) * r2x) / den, u = ((c0[0] - a[0]) * r1z - (c0[1] - a[1]) * r1x) / den; if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return arc + t * sl; } arc += sl; } return null; };
  window.__h = h;
})()`;

/** The scene clip audits (the checks of scripts/clipAudit.mjs run against the staged world, plus src/game/audit/worldAudit.ts). Returns the violation lines. */
export const CLIP_AUDIT = `(async () => {
  const cb = window.__cb, w = cb.world, g = cb.game.getState().game, out = [];
  const A = await import('/src/game/audit/worldAudit.ts');
  const on = (x, z, pad = 0, porch = false) => w.onBuilding(x, z, pad, porch, true);
  for (const t of w.treeSpecs ?? []) { if (on(t.x, t.z, 0, true)) out.push(['tree', 'in a building at ' + t.x.toFixed(1) + ',' + t.z.toFixed(1)]); else if (w.onPerimeterLine?.(t.x, t.z, 0.1)) out.push(['tree', 'on a wall line at ' + t.x.toFixed(1) + ',' + t.z.toFixed(1)]); }
  for (const r of g.perimeter ?? []) { if (r.hostId || !r.pts) continue; for (let i = 0; i + 1 < r.pts.length; i++) { const a = r.pts[i], b = r.pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.25)); let hit = false; for (let k = 0; k <= n && !hit; k++) { const x = a[0] + (b[0] - a[0]) * k / n, z = a[1] + (b[1] - a[1]) * k / n; if (on(x, z, 0, false)) { out.push(['wall', r.kind + ' ' + r.id + ' runs through a building at ' + x.toFixed(1) + ',' + z.toFixed(1)]); hit = true; } } } }
  const V = new cb.THREE.Vector3();
  for (const root of [w._campGroup, w._yard?.group]) { if (!root) continue; root.updateMatrixWorld(true); for (const child of root.children) { if (!child.visible) continue; let n = 0, at = ''; child.traverse(o => { if (!o.isMesh || !o.visible) return; const p = o.geometry?.getAttribute?.('position'); if (!p || o.isInstancedMesh) return; for (let i = 0; i < p.count; i += 3) { V.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); if (V.y > 0.02 && w.onBuilding(V.x, V.z, -0.03, false, true)) { n++; at ||= V.x.toFixed(1) + ',' + V.z.toFixed(1); } } }); if (n) out.push(['prop', (child.name || child.type) + ' has ' + n + ' vertices inside a building, first at ' + at]); } }
  for (const a of w.wildlife?.animals?.() ?? []) if (w.onBuilding(a.x, a.z, 0, false)) out.push(['animal', 'wildlife ' + a.sp + ' inside a building at ' + a.x.toFixed(1) + ',' + a.z.toFixed(1)]);
  for (const x of A.crownsOverBuildings(w)) out.push(['info.crownOverBuilding (not counted)', JSON.stringify(x)]);
  for (const x of A.treesOnBuildings(w)) out.push(['audit.treesOnBuildings', JSON.stringify(x)]);
  for (const x of A.wallsThroughBuildings(w, g)) out.push(['audit.wallsThroughBuildings', JSON.stringify(x)]);
  for (const x of A.propsInBuildings(w)) out.push(['audit.propsInBuildings', JSON.stringify(x)]);
  for (const x of A.waterClips(w, g)) out.push(['audit.waterClips', JSON.stringify(x)]);
  for (const x of A.wallsOnRoads(w, g)) out.push(['audit.wallsOnRoads', JSON.stringify(x)]);
  return out;
})()`;

export async function showcase({ name, query, build, frames, defaultPort }) {
  const args = process.argv.slice(2);
  const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
  const port = Number(opt('--port', defaultPort)), outDir = resolve(opt('--out', `/tmp/claude-0/show4/${name}`)), q = opt('--q', 'medium');
  const W = Number(opt('--w', 1280)), H = Number(opt('--h', 800));
  const SHOTS = opt('--shots', '') ? opt('--shots', '').split(',') : null;
  mkdirSync(outDir, { recursive: true });
  let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
  const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let code = 0;
  try {
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    page.setDefaultTimeout(900000);
    page.on('pageerror', e => console.error('pageerror:', e.message));
    await page.goto(`http://localhost:${port}/?lowrender=0.75&clean&seed=7&${opt('--query', query)}`);   // (--query swaps the lot, e.g. another lotseed)
    await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 900000 });
    await page.evaluate(() => { const { game, store } = window.__cb; game.getState().setSpeed(0); store.getState().setQuality('low'); store.getState().setTimeOfDay(10); store.getState().setWeatherMode('clear'); store.getState().setSeasonMode('summer'); });
    for (let i = 0; i < 6; i++) { await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(120); }
    await page.evaluate(PAGE_HELPERS);
    const notes = await page.evaluate(build);
    const log = await page.evaluate(() => window.__h.log);
    console.error(JSON.stringify(log));
    for (let i = 0; i < 14; i++) { await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(100); }
    const clips = await page.evaluate(CLIP_AUDIT);
    const hard = clips.filter(c => !c[0].startsWith('info.'));
    console.error(`clip audit: ${hard.length} violation(s), ${clips.length - hard.length} crown note(s)`); for (const c of clips.slice(0, 40)) console.error('  ', c.join(': '));
    writeFileSync(`${outDir}/build.json`, JSON.stringify({ notes, log, clips }, null, 1));

    // ── frame helpers ──
    const settle = async () => { for (let i = 0; i < 2; i++) { await page.evaluate(q => window.__cb.qa.renderFull(q), q); await page.evaluate(async () => { const m = await import('/src/engine/world/water/waterShading.ts'); m.updateWaterGlobals(window.__cb.ws.scene, performance.now() / 1000); }); await page.waitForTimeout(250); } };
    const shotLog = [];
    const shot = async (n, o = {}) => { if (SHOTS && !SHOTS.some(p => n.startsWith(p))) return; if (o.set) await set(o.set); await settle(); await page.screenshot({ path: `${outDir}/${n}-${W}x${H}.png` }); shotLog.push(n); console.error('shot', n); };
    const set = async o => { await set0(o); if (o.hour !== undefined) for (let i = 0; i < 8; i++) { await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(120); } };   // (the light rig and the sky eased by the clock: let them arrive before a frame is lifted)
    const set0 = o => page.evaluate(o => { const st = window.__cb.store.getState(); if (o.hour !== undefined) st.setTimeOfDay(o.hour); if (o.bp !== undefined) st.setBlueprint(o.bp); if (o.ug !== undefined) st.setUnderground(o.ug); if (o.view) st.setBuildingView(o.view); if (o.terrain) st.setTerrainMode(o.terrain); if (o.hud !== undefined) st.setHudHidden?.(!o.hud); }, o);
    // orbit with a yaw search that keeps the camera out of tree crowns
    const orbit = (r, pitch, yaw, x, z, lift = 0.6) => page.evaluate(([r, pitch, yaw, x, z, lift]) => {
      const { world, cam } = window.__cb; window.__cb.qa.pose = null;
      const ty = world.groundAt(x, z) + lift, cp = Math.cos(pitch);
      const near = (ex, ey, ez) => world.treeSpecs.some(t => Math.hypot(t.x - ex, t.z - ez) < 0.9 * t.scale * t.sx + 1.5 && ey < world.groundAt(t.x, t.z) + 3 * t.scale * t.sy + 0.5);
      const blocked = yw => { const ex = x + Math.sin(yw) * cp * r, ez = z + Math.cos(yw) * cp * r, ey = Math.max(ty + Math.sin(pitch) * r, world.groundAt(ex, ez) + 0.25); for (let k = 0; k <= 12; k++) { const f = k / 12; if (near(ex + (x - ex) * f, ey + (ty - ey) * f, ez + (z - ez) * f) && f < 0.85 || world.crownAt(ex + (x - ex) * f, ey + (ty - ey) * f, ez + (z - ez) * f)) return true; } return false; };
      let yw = yaw; for (let k = 1; blocked(yw) && k < 60; k++) yw = yaw + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.1;
      cam.target.set(x, ty, z); cam.radius = r; cam.pitch = pitch; cam.yaw = yw; return yw - yaw;
    }, [r, pitch, yaw, x, z, lift]);
    // an eye-level camera that is not inside anything (ray test round the target); returns the spot or null
    const eyeAt = (look, bearing, radii, eyeH, lookH = 0.25) => page.evaluate(([look, bearing, radii, eyeH, lookH]) => {
      const cb = window.__cb, T = cb.THREE, w = cb.world, scene = cb.ws.scene, rc = new T.Raycaster();
      const cands = []; for (const r of radii) for (let k = 0; k < 16; k++) { const a = bearing + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 9); cands.push([look[0] + Math.cos(a) * r, look[1] + Math.sin(a) * r]); }
      const meshes = []; scene.traverse(o => { if (o.isMesh && o.visible && o.geometry && o.material && !Array.isArray(o.material) && o.material.opacity !== 0) { if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); if (o.geometry.boundingSphere.radius * Math.max(o.scale.x, o.scale.y, o.scale.z) < 80) meshes.push(o); } });
      const sides = meshes.map(m => m.material.side); meshes.forEach(m => { m.material.side = T.DoubleSide; });
      const solid = h => h.object.material.opacity > 0.5 || h.object.material.opacity === undefined;
      const backFace = (h, dir) => { if (!h.face) return false; const n = h.face.normal.clone().transformDirection(h.object.matrixWorld); return n.dot(dir) > 0.02; };
      let picked = null;
      for (const [x, z] of cands) {
        const eye = new T.Vector3(x, w.groundAt(x, z) + eyeH, z), tgt = new T.Vector3(look[0], w.groundAt(look[0], look[1]) + lookH, look[1]);
        const d = tgt.clone().sub(eye), dist = d.length(); d.normalize(); let ok = true;
        for (const dir of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0], [0.7, 0.7, 0], [-0.7, 0.7, 0], [0, 0.7, 0.7], [0, 0.7, -0.7]]) { const v = new T.Vector3(...dir).normalize(); rc.set(eye, v); rc.far = 3; const hit = rc.intersectObjects(meshes, false).find(solid); if (hit && (hit.distance < 0.3 || backFace(hit, v))) { ok = false; break; } }
        if (!ok) continue;
        // trees are not always raycastable: reject an eye whose line to the target passes a trunk or a crown
        const treeNear = (ex, ey, ez) => w.treeSpecs.some(t => Math.hypot(t.x - ex, t.z - ez) < 0.9 * t.scale * t.sx + 1.2 && ey < w.groundAt(t.x, t.z) + 3 * t.scale * t.sy + 0.5);
        let treeHit = false; for (let k = 0; k <= 16 && !treeHit; k++) { const f = k / 16, ex = eye.x + (tgt.x - eye.x) * f, ey = eye.y + (tgt.y - eye.y) * f, ez = eye.z + (tgt.z - eye.z) * f; if (f < 0.97 && (treeNear(ex, ey, ez) || w.crownAt(ex, ey, ez))) treeHit = true; }
        if (treeHit) continue;
        rc.set(eye, d); rc.far = dist; const hits = rc.intersectObjects(meshes, false).filter(solid); if (hits.length && hits[0].distance < dist * 0.85) continue;
        picked = [x, z]; break;
      }
      meshes.forEach((m, i) => { m.material.side = sides[i]; });
      if (picked) cb.cam.placeEye(picked[0], picked[1], look[0], look[1], eyeH);
      return picked;
    }, [look, bearing, radii, eyeH, lookH]);
    const person = (x, z) => page.evaluate(([x, z]) => { const w = window.__cb.world; const [px, pz] = w.openSpotNear(x, z, 0.5); w.qaFigure(px, pz); return [px, pz]; }, [x, z]);
    await frames({ page, shot, set, orbit, eyeAt, person, notes, W, H });
    writeFileSync(`${outDir}/frames.json`, JSON.stringify(shotLog, null, 1));
    if (hard.length) code = 1;
  } finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(code), 200); }
}
