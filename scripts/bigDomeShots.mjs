// A dome over the whole 40-acre property (QA, docs/ux/big-dome). The arcology's limit is 134 cells (1,340 ft, the width of the 67-unit forty); the page asks for that many.
//   flock /tmp/cb.lock node scripts/bigDomeShots.mjs <outDir> [cells=134] [port=5990]
// ENV: TIER=arcology|geodesic|glass (default arcology; cells is then that dome's width, e.g. 7 for geodesic)  QUAL=high|medium|low  PR=0.9  W H  ONLY=names  NIGHT=21.5  DAY=13.5
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const out = process.argv[2], cells = Number(process.argv[3] || 134), port = Number(process.argv[4] || 5990), only = process.env.ONLY ? process.env.ONLY.split(',') : null;
const W = Number(process.env.W || 1400), H = Number(process.env.H || 800), PR = process.env.PR || '0.9', DAY = Number(process.env.DAY || 13.5), NIGHT = Number(process.env.NIGHT || 21.5), QUAL = process.env.QUAL || 'high';
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const t0 = Date.now(); const lap = m => console.error(`[${Math.round((Date.now() - t0) / 1000)}s] ${m}`);
const want = n => !only || only.some(o => n.startsWith(o));
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.setDefaultTimeout(900000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') console.error('console:', m.text().slice(0, 300)); });
  await page.goto(`http://localhost:${port}/?seed=7&clean&lowrender=${PR}&looktier=${QUAL}&${process.env.LOT ?? "region=mountain_west&lot=ridge&acres=40&relief=1&lotseed=3"}`);
  await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 300000 });
  const frames = async (n = 1) => { for (let i = 0; i < n; i++) await page.evaluate(() => window.__cb.qa.renderNow()); };
  const set = js => page.evaluate(js => new Function('cb', js)(window.__cb), js);
  const info = await page.evaluate(async ([cells, NODOME, TIER]) => {
    const T = await import('/src/sim/dome/tiers.ts'); if (cells > T.TIER[TIER].maxCells) throw new Error('over the tier cap ' + T.TIER[TIER].maxCells);
    const cb = window.__cb, G = cb.game, c = cb.world.camp; G.getState().setSpeed(0);
    const land = await import('/src/sim/land.ts');
    G.setState(s => ({ game: { ...s.game, money: 2_000_000_000 } }));
    const kind = TIER === 'arcology' ? `dome_arcology_${cells}` : `dome_${TIER}_${cells}`;
    const home = G.getState().game.site.home ?? null;
    const R = cells * 0.25;
    const rect = home ?? { x0: 0, z0: 0, x1: 67, z1: 67 };
    const cx = (rect.x0 + rect.x1) / 2, cz = (rect.z0 + rect.z1) / 2;
    const sp = cb.tool.findSpot(kind, cx, cz, 0, 6);
    const kitOk = !!(await import('/src/game/buildkit/kit.ts')).KIT[kind];
    if (!sp) return { err: 'no spot', rect, R, kitOk, camp: [c.x, c.z] };
    if (!NODOME) G.getState().plan(kind, sp[0], sp[1], 0);
    const dome = { id: 's1', x: sp[0], z: sp[1] };
    const put = (k, x, z, rot = 0, r = 3) => { const p = cb.tool.findSpot(k, x, z, rot, r); if (!p) return null; G.getState().plan(k, p[0], p[1], rot); return { id: G.getState().game.structures.at(-1).id, x: p[0], z: p[1] }; };
    const placed = [];
    const list = TIER === 'geodesic' ? [['timber_cabin', -0.2, 0.1], ['garden', 0.2, -0.3], ['chicken_coop', 0.3, 0.2], ['well_drilled', 0.0, 0.4]] : [['log_house', -0.12, 0.10], ['guest_house', -0.30, 0.18], ['barn', 0.34, -0.30], ['workshop', 0.18, 0.28], ['sheep_barn', 0.46, -0.05], ['chicken_coop', 0.28, -0.12], ['garden', -0.28, -0.20], ['garden', -0.10, -0.32], ['greenhouse', -0.46, 0.0], ['orchard', 0.05, -0.55], ['field', 0.38, 0.42], ['pond', -0.35, 0.50], ['well_drilled', -0.02, 0.26], ['cistern', 0.04, 0.38], ['solar_array', -0.55, 0.22], ['battery_shed', -0.22, 0.38], ['root_cellar', -0.40, -0.40], ['metal_garage', 0.34, 0.12]];
    for (const [k, fx, fz] of list) { const p = put(k, dome.x + fx * R, dome.z + fz * R, 0, 4); placed.push([k, !!p]); }
    G.setState(s => { const g = structuredClone(s.game); for (const st of g.structures) { st.stage = 99; st.done = 0; st.finishedAt = 0; st.supplied = true; } g.utilities.lit = ['x']; return { game: g }; });
    if (!NODOME) { const live = await import('/src/sim/dome/live.ts'); G.setState(s => { const g = structuredClone(s.game); const d = live.domeOf(g); if (d) g.domes = { ...(g.domes ?? {}), [d.st.id]: { ...live.stateOf(g, d), filtering: 'closed' } }; return { game: g }; }); }
    G.setState({ tool: null, bunkerSite: null, hover: null, selected: null });
    cb.store.getState().setHudHidden?.(true);
    const stand = await import('/src/sim/dome/standing.ts');
    const d = NODOME ? null : stand.domesOf(G.getState().game, true).find(x => x.id === dome.id);
    const acres = ((rect.x1 - rect.x0) * (rect.z1 - rect.z0)) * land.ACRES_PER_UNIT2;
    return { dome, R, rect, acres, camp: [c.x, c.z], placed, kitOk, airlocks: d?.airlocks?.map(l => [+l.x.toFixed(2), +l.z.toFixed(2), +l.angle.toFixed(2), l.role ?? '']), owns: land.ownsAt(G.getState().game, dome.x + R * 0.99, dome.z) };
  }, [cells, !!process.env.NODOME, process.env.TIER || 'arcology']);
  lap(JSON.stringify(info));
  if (info.err) throw new Error(info.err);
  await frames(3);
  const D = info.dome, R = info.R;
  const ground = await page.evaluate(([x, z]) => window.__cb.world.groundAt(x, z), [D.x, D.z]);
  const L = (fx, fz, h = 0) => [D.x + fx * R, ground + h, D.z + fz * R];
  const P = async (eye, look, fov = 62) => page.evaluate(([e, l, fov]) => { window.__cb.qa.pose = { x: e[0], y: e[1], z: e[2], lx: l[0], ly: l[1], lz: l[2], fov }; }, [eye, look, fov]);
  const figs = async pts => page.evaluate(async pts => { const cb = window.__cb, m = await import('/src/game/HomesteadWorld.ts'); cb.__figs ??= []; for (const f of cb.__figs) cb.ws.scene.remove(f); cb.__figs = pts.map(([x, z]) => { const f = m.scaleFigure(x, z, cb.world.groundAt(x, z)); cb.ws.scene.add(f); return f; }); }, pts);
  const census = async name => { const r = await page.evaluate(async () => { const cb = window.__cb, m = await import('/src/game/perfCensus.ts'); cb.ws.renderer.info.autoReset = false; cb.ws.renderer.info.reset(); const t = performance.now(); cb.qa.renderNow(); const dt = performance.now() - t; const i = cb.ws.renderer.info.render; const c = m.sceneCensus(cb.ws.scene); return { glCalls: i.calls, glTris: i.triangles, ms: Math.round(dt), census: { dc: c.drawCalls, tris: c.triangles, casters: c.shadowCasters, shTris: c.shadowTriangles, top: c.top.slice(0, 6) } }; }); lap(`CENSUS ${name} ` + JSON.stringify(r)); };
  const shotRaw = async name => { await frames(Number(process.env.FR || 3)); await page.evaluate(() => { const cb = window.__cb, p = cb.qa.pose; if (p) cb.ws.camera.position.set(p.x, p.y, p.z); cb.world._litNow = new Set(); cb.world._updateLights(0.3); }); await frames(2); await page.screenshot({ path: `${out}/${name}.png` }); lap(name); };
  const pair = async (name, eye, look, fov = 62, people = [], night = true) => {
    if (!want(name)) return;
    await figs(people.map(([fx, fz]) => [D.x + fx * R, D.z + fz * R]));
    await set(`cb.store.getState().setTimeOfDay(${DAY}); cb.store.getState().setBuildingView('full'); cb.store.getState().setWeatherMode('clear');`);
    await P(eye, look, fov); await shotRaw(`${name}-day`);
    if (night) { await set(`cb.store.getState().setTimeOfDay(${NIGHT})`); await shotRaw(`${name}-night`); }
  };
  await set(`const s = cb.store.getState(); s.setBuildingView('full'); s.setSeasonMode?.('summer');`);
  await set(`cb.store.getState().setTimeOfDay(${DAY})`);
  await census('start');
  await pair('01-aerial-far', [D.x, ground + R * 3.2, D.z + R * 0.6], [D.x, ground, D.z], 55);
  await pair('02-oblique-outside', [D.x + R * 1.5, ground + R * 0.6, D.z + R * 1.9], [D.x, ground + R * 0.2, D.z], 55);
  const small = process.env.TIER === 'geodesic' || cells <= 40;   // (a small dome: the eye stays at person height, the shell is only a few person-heights high)
  if (process.env.TIER === 'geodesic') {
    await pair('03-eye-inside-person', L(0.0, -0.62, 0.26), L(-0.3, 0.35, 0.25), 75, [[-0.1, -0.15]]);
    await pair('04-interior-mid', L(-0.72, 0.1, 0.26), L(0.5, 0.0, 0.45), 75, [[-0.35, 0.05]]);
  } else {
    await pair('03-eye-inside-person', L(0.1, 0.55, 0.3), L(-0.12, 0.10, 0.25), 70, [[0.07, 0.35], [-0.05, 0.28]]);
    await pair('04-interior-mid', L(0.0, -0.75, small ? 0.3 : 1.6), L(0.0, 0.1, 0.2), 65, [[0.0, -0.2]]);
  }
  await pair('05-inside-up', L(0.05, 0.1, 0.3), L(0.05, -0.3, 6), 80, []);
  await pair('06-wall-eye', L(0.0, 0.8, 0.3), L(0.0, 1.0, 1.5), 70, [[0.02, 0.65]]);
  await census('end');
  await page.close();
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
