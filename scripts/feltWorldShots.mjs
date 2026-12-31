/**
 * FL2: the felt layer's persistent world state in the real app. For each kind, at each day after the hit, eye level and from above (and the
 * county road and a neighbor farm), against a peacetime baseline at the same pose and hour, with a mean-absolute-pixel-difference audit.
 *   flock /tmp/cb.lock node scripts/feltWorldShots.mjs --kinds wildfire,mega_quake,dam_flood [--days 1,7,30] [--views eye,aerial,road,farm]
 *       [--hours 12,23] [--views props] [--region pnw] [--out shots/fl2] [--audit] [--min 1.5] [--port 5977]
 * --audit: exit 1 when a kind's eye, aerial, road or farm shot at day 7 differs from peacetime by less than --min percent in ALL of its views
 * (the doc's rule is "at least one visible change"; the best view counts), or a page error / console error shows, or a modal covers the view.
 * --views props: a close eye-level frame of every kind of prop the marks of that disaster lay down (one of each mark kind: a camp, a checkpoint, a
 * sign ...), a person beside it for scale (`cb.world.feltFolk`), and at the end one labeled contact sheet per 12 frames. `--kinds all`: all of them;
 * `--marks camp,sign`: only these; `--traffic`: a car going past the works and one waiting; `--damaged`: the cabin badly cracked (a red tag, a tarp).
 */
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5977)), quality = opt('--quality', 'medium');
const ALL = 'wildfire,mega_quake,dam_flood,supervolcano,ash_winter,zombies,invasion,civil_war,grid_down,solar_flare,emp,cyberattack,pandemic,bioweapon,livestock_plague,drought,crop_blight,global_famine,runaway_heat,ice_age,nuclear,asteroid,reactor_meltdown,financial,oil_shock,satellite_loss,mass_exodus,lawless,cult_takeover,water_war,unknown';
const kindArg = opt('--kinds', 'wildfire,mega_quake,dam_flood,zombies,supervolcano');
const kinds = (kindArg === 'all' ? ALL : kindArg).split(',');
const days = opt('--days', '1,7,30').split(',').map(Number);
const allViews = opt('--views', 'eye,aerial,road,farm').split(','), views = allViews.filter(v => v !== 'props');
const hours = opt('--hours', '12').split(',').map(Number);
const audit = args.includes('--audit'), minPct = Number(opt('--min', '1.5'));
const outDir = resolve(opt('--out', 'shots/fl2'));
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error(`vite exited ${c}`))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const results = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(900000);
  page.on('pageerror', e => { console.error('pageerror:', e.message); problems.push('pageerror: ' + e.message); });
  page.on('console', c => { if (c.type() === 'error') { console.error('console error:', c.text().slice(0, 200)); problems.push('console: ' + c.text().slice(0, 120)); } });
  await page.goto(`http://localhost:${port}/?seed=${opt('--seed', '7')}&lowrender${args.includes('--region') ? `&region=${opt('--region')}` : ''}`);
  await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 300000 });
  await page.evaluate(() => { window.__cb.qa.weather = true; });
  const frames = async k => { const f0 = await page.evaluate(() => window.__cb.qa.frames); await page.waitForFunction(x => window.__cb.qa.frames >= x, f0 + k, { polling: 200 }); };
  let warmed = false;
  const shot = async name => {
    await frames(warmed ? 2 : 10); warmed = true;
    await page.evaluate(q => window.__cb.qa.renderFull(q), quality);
    const f = `${outDir}/${name}.png`; await page.screenshot({ path: f });
    return f;
  };
  await page.evaluate(() => {
    const cb = window.__cb, G = cb.game, c = cb.world.camp;
    const sp = cb.tool.findSpot('timber_cabin', c.x, c.z, 0);
    G.getState().plan('timber_cabin', sp[0], sp[1], 0);
    window.__spot = sp;
  });
  await frames(4);
  const view = async mode => page.evaluate(mode => {
    const cb = window.__cb, sp = window.__spot, gr = cb.world.groundAt, H = cb.world.feltHost();
    cb.store.setState({ hudHidden: true });
    if (mode === 'eye') { const x = sp[0] + 2, z = sp[1] + 7; cb.qa.pose = { x, y: gr(x, z) + 0.34, z, lx: sp[0] - 1, ly: gr(sp[0], sp[1]) + 0.9, lz: sp[1] - 8, fov: 66 }; }
    else if (mode === 'road') { const z = H.gateZ - 1, x = H.roadX(z) - 1.6; cb.qa.pose = { x, y: gr(x, z) + 0.4, z, lx: H.roadX(H.gateZ - 30), ly: gr(x, z) + 0.45, lz: H.gateZ - 30, fov: 70 }; }
    else if (mode === 'farm') { const f = H.farms[0]; const x = f.x - 13, z = f.z - 13; cb.qa.pose = { x, y: gr(x, z) + 0.5, z, lx: f.x, ly: gr(f.x, f.z) + 0.35, lz: f.z, fov: 64 }; }
    else if (mode === 'creek') { const x = H.size * 0.5, z = H.creekPt(x)[1] + 7; cb.qa.pose = { x, y: gr(x, z) + 0.6, z, lx: x, ly: gr(x, z) - 0.1, lz: H.creekPt(x)[1] - 6, fov: 70 }; }
    else { cb.qa.pose = null; cb.cam.target.set(sp[0], gr(sp[0], sp[1]), sp[1]); cb.cam.radius = 30; cb.cam.pitch = 0.62; cb.cam.yaw = 0.7; }
  }, mode);
  const setDay = (kind, d, hour) => page.evaluate(async ([kind, d, hour, kinds, damaged]) => {
    const { triggerDisaster, tracksAt } = await import('/src/sim/disaster.ts');
    const G = window.__cb.game;
    G.setState(s => {
      const g = structuredClone(s.game);
      for (const st of g.structures) { st.stage = 5; st.done = 0; st.finishedAt = 0; }
      g.gate.pending = null; g.gate.incoming = null; g.clock.speed = 0;
      if (kind === 'peace') { g.disaster.kind = null; g.disaster.phase = 'peace'; g.clock.t = 30 + 0.25 + (hour - 12) / 24; return { game: g, resumeTo: null, dayCard: null }; }
      if (g.disaster.kind !== kind) { g.disaster.mode = 'sandbox'; g.disaster.phase = 'peace'; triggerDisaster(g.disaster, 0, kind, g.seed, 14); g.disaster.hitAt = 20 + 40 * Math.max(0, kinds.indexOf(kind)); g.disaster.warnAt = g.disaster.hitAt - 14; g.disaster.fate = 'full'; }
      g.clock.t = g.disaster.hitAt + d + 0.25 + (hour - 12) / 24;
      g.disaster.phase = d < 3 ? 'impact' : 'survival';
      g.disaster.tracks = tracksAt(g.disaster, g.clock.t);
      if (damaged) { const fx = g.disaster.fx ??= {}, ph = fx.physical ??= {}; ph.damage = { ...ph.damage, ...Object.fromEntries(g.structures.map(st => [st.id, { level: 2, hazard: 'quake', t: g.disaster.hitAt }])) }; }
      return { game: g, resumeTo: null, dayCard: null };
    });
    window.__cb.feltSync(true);
  }, [kind, d, hour, kinds, args.includes('--damaged')]);
  const diff = async (a, b) => {
    const pa = readFileSync(a).toString('base64'), pb = readFileSync(b).toString('base64');
    return page.evaluate(async ([pa, pb]) => {
      const load = async s => { const im = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob()); const c = new OffscreenCanvas(im.width, im.height); const g = c.getContext('2d'); g.drawImage(im, 0, 0); return g.getImageData(0, 0, im.width, im.height).data; };
      const [x, y] = await Promise.all([load(pa), load(pb)]);
      let sum = 0; for (let i = 0; i < x.length; i += 4) sum += (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2])) / 3;
      return sum / (x.length / 4) / 255 * 100;
    }, [pa, pb]);
  };
  /** The camera a few steps from the props of one mark, at a person's eye height, on the side that is clear of trees and hills, and somebody standing beside them. */
  const propView = async markId => page.evaluate(async markId => {
    const cb = window.__cb, w = cb.world, gr = w.groundAt, all = cb.feltWorld.placed.props, ps = all.filter(p => p.markId === markId);
    const { roadFigure } = await import('/src/game/people/roadFolk.ts');
    cb.store.setState({ hudHidden: true });
    const xs = ps.map(p => p.x), zs = ps.map(p => p.z), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
    const cy = ps.reduce((a, p) => a + p.y, 0) / ps.length, tall = ps.some(p => p.type === 'flag') ? 0.45 : 0.16, R = Math.max(tall > 0.4 ? 0.8 : 0.35, ...ps.map(p => Math.hypot(p.x - cx, p.z - cz)));
    const D = Math.min(4.2, 1.1 + R * 1.5), near = t => Math.hypot(t.x - cx, t.z - cz) < D + 3, T = [...w.treeSpecs.filter(near), ...w.lowCover.filter(near).map(o => ({ x: o.x, z: o.z, scale: o.r * 2.4 }))];
    let best = null;
    for (let k = 0; k < 16; k++) {
      const a = 0.6 + k / 16 * Math.PI * 2, ux = Math.sin(a), uz = Math.cos(a), x = cx + ux * D, z = cz + uz * D, y = gr(x, z) + 0.27;
      let score = -0.02 * k;
      for (let f = 0.2; f < 1; f += 0.1) { const px = x + (cx - x) * f, pz = z + (cz - z) * f, over = y + (cy + 0.1 - y) * f - gr(px, pz); if (over < 0.05) score -= 2; for (const t of T) if (Math.hypot(t.x - px, t.z - pz) < 0.5 * t.scale) score -= 1.5; }
      for (const t of T) if (Math.hypot(t.x - x, t.z - z) < 0.9 * t.scale) score -= 3;
      if (w.onBuilding(x, z, 0.3)) score -= 5;
      if (!best || score > best.score) best = { score, x, y, z, ux, uz };
    }
    cb.qa.pose = { x: best.x, y: best.y, z: best.z, lx: cx, ly: cy + tall, lz: cz, fov: 48 };
    // the yardstick: a person of 5.6 ft to the right of the props, facing the camera
    const own = cb.feltWorld.props.folk, side = Math.min(R + 0.22, D * 0.42), fx = cx + best.uz * side + best.ux * 0.25, fz = cz - best.ux * side + best.uz * 0.25;
    w.feltFolk = () => [...cb.feltWorld.props.folk, roadFigure('scale:7', 'neighbor', 'stand', false, fx, gr(fx, fz), fz, Math.atan2(best.ux, best.uz))];
    return { n: ps.length, types: [...new Set(ps.map(p => p.type))].join(' '), folk: own.length };
  }, markId);
  /** `--traffic`: a car from the closed side going past the works nearest the props, and a pickup waiting its turn behind the line on the other. */
  const traffic = async markId => page.evaluate(async markId => {
    const cb = window.__cb, ps = cb.feltWorld.placed.props.filter(p => p.markId === markId), z = ps.reduce((a, p) => a + p.z, 0) / ps.length;
    const W = [...cb.feltWorld.works].sort((p, q) => Math.abs(p.z - z) - Math.abs(q.z - z))[0]; if (!W) return;
    const car = (kind, dir, at, tint) => ({ spec: { id: `qa:${kind}`, cls: 'traffic', dir, speed: 2, lights: true, heads: 1, members: [{ kind, gap: 0, lat: -dir * 0.25, tint, riders: 0, loaded: false }] }, z: at });
    cb.world.roadLife.qaSet([car('sedan', -1, W.z + 0.3, 0.3), car('pickup', 1, W.z - W.half - 3.2, 0.7)]);
  }, markId);
  const tiles = [];
  const propShots = async (kind, d, hr) => {
    const ids = await page.evaluate(only => { const by = new Map(); for (const p of window.__cb.feltWorld.placed.props) { const k = p.markId.split('.')[0]; if (!by.has(k) && (!only || only.includes(k))) by.set(k, p.markId); } return [...by]; }, opt('--marks', null)?.split(',') ?? null);
    for (const [k, id] of ids) {
      const i = await propView(id);
      if (args.includes('--traffic')) await traffic(id);
      const f = await shot(`props-${kind}-${k}-day${d}-h${hr}`);
      tiles.push([f, `${kind}: ${k} (${i.types})`]);
      console.log(`props ${kind} day ${d}: ${id} ${i.n} props (${i.types}), ${i.folk} folk`);
    }
    await page.evaluate(() => { const cb = window.__cb; cb.world.feltFolk = () => cb.feltWorld.props.folk; });
  };
  /** 12 frames a sheet, three across, with what each one is written under it. */
  const sheets = async () => {
    for (let i = 0; i < tiles.length; i += 12) {
      const part = tiles.slice(i, i + 12).map(([f, t]) => [readFileSync(f).toString('base64'), t]);
      const url = await page.evaluate(async part => {
        const W = 520, H = 292, B = 22, c = new OffscreenCanvas(W * 3, (H + B) * Math.ceil(part.length / 3)), g = c.getContext('2d');
        g.fillStyle = '#14160f'; g.fillRect(0, 0, c.width, c.height); g.font = '14px sans-serif';
        for (let k = 0; k < part.length; k++) {
          const im = await createImageBitmap(await (await fetch('data:image/png;base64,' + part[k][0])).blob()), x = (k % 3) * W, y = Math.floor(k / 3) * (H + B);
          g.drawImage(im, x, y, W - 4, H); g.fillStyle = '#fff'; g.fillText(part[k][1], x + 6, y + H + 16);
        }
        const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.88 })).arrayBuffer()); let s = ''; for (const v of b) s += String.fromCharCode(v); return btoa(s);
      }, part);
      writeFileSync(`${outDir}/sheet${i / 12 + 1}.jpg`, Buffer.from(url, 'base64'));
    }
  };
  // peacetime baselines, one per view and hour
  const base = {};
  await setDay('peace', 0, 12);
  for (const hr of hours) for (const v of views) { await setDay('peace', 0, hr); await view(v); base[`${v}-${hr}`] = await shot(`peace-${v}-h${hr}`); }
  for (const kind of kinds) {
    let best7 = 0;
    for (const d of days) for (const hr of hours) {
      await setDay(kind, d, hr);
      const st = await page.evaluate(() => { const w = window.__cb.feltWorld; return { ...w.stats, hud: !!document.querySelector('[role="dialog"]') }; });
      for (const v of views) {
        await view(v);
        const f = await shot(`${kind}-day${d}-${v}-h${hr}`);
        const pct = await diff(f, base[`${v}-${hr}`]);
        if (d === 7 && hr === 12) best7 = Math.max(best7, pct);
        results.push({ kind, day: d, view: v, hour: hr, pct: Number(pct.toFixed(2)) });
        console.log(`${kind} day ${d} ${v} h${hr}: ${pct.toFixed(2)}% from peacetime  (marks ${st.marks}, decals ${st.decals}, props ${st.props}, fires ${st.fires}, flood ${st.flood} ft, draws ${st.draws}, tris ${Math.round(st.triangles)})`);
        if (st.hud) problems.push(`${kind} day ${d}: a dialog covers the view`);
      }
      if (allViews.includes('props')) await propShots(kind, d, hr);
    }
    if (audit && views.length && days.includes(7) && hours.includes(12) && best7 < minPct) problems.push(`${kind}: week-1 shots differ from peacetime by only ${best7.toFixed(2)}% (best view; need ${minPct}%)`);
  }
  if (tiles.length) await sheets();
} finally {
  await browser.close();
  vite.kill();
}
console.log(JSON.stringify(results));
if (audit && problems.length) { console.error('AUDIT FAILED:\n' + problems.join('\n')); process.exit(1); }
setTimeout(() => process.exit(0), 200);
