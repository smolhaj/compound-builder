/**
 * Kit variety frames (docs/buildkit/kit-variants.md): a row of cabins, farmhouses, cottages and barns in each of several regions, eye level and above, day and
 * night, and a person for scale.
 *   flock /tmp/cb.lock timeout 3000 node scripts/kitvarShots.mjs --out /tmp/claude-0/kitvar [--regions mountain_west,new_england,desert,pnw] [--port 5994]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5994)), q = opt('--q', 'medium'), outDir = resolve(opt('--out', '/tmp/claude-0/kitvar'));
const regions = opt('--regions', 'mountain_west,new_england,desert,pnw').split(',');
// 'coastal' is the lake-cove lot of the coastal showcase (PNW)
const queryOf = r => r === 'coastal' ? 'region=pnw&lot=lake_cove&relief=5&acres=40&lotseed=4' : `region=${r}`;
const W = 1280, H = 800, closeOnly = args.includes('--close-only'), rowsOnly = args.includes('--rows-only');
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const settle = async page => { for (let i = 0; i < 3; i++) await page.evaluate(q => window.__cb.qa.renderFull(q), q); await page.waitForTimeout(200); };
try {
  for (const region of regions) {
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    page.setDefaultTimeout(900000);
    page.on('pageerror', e => console.error('pageerror:', e.message));
    await page.goto(`http://localhost:${port}/?clean&lowrender=0.75&seed=7&${queryOf(region)}`);
    await page.waitForFunction(() => window.__cb?.qa?.renderFull);
    // Staging: each frame group (the house row, the barn row, the four close-up houses) is put on a flat, dry, tree-clear spot of its own. Candidate
    // origins over the home land are scored (trees, slope, drive, creek, over the footprint including where the camera stands), the trees left in the
    // footprint are felled (a stand-in for a cleared yard: world._plantForest keeps the rectangle clear through every replant, no stumps), and the first
    // origin whose water audit is clean wins. A person (the scale figure) stands in front of the named houses.
    await page.evaluate(async ([q]) => {
      const cb = window.__cb, G = cb.game, w = cb.world; G.getState().setSpeed(0); cb.store.getState().setQuality(q);
      for (let k = 0; k < 3; k++) cb.qa.renderFull(q);   // (a quality change replants the parcel at that tier)
      const V = await import('/src/game/buildkit/variants.ts'), C = await import('/src/game/buildkit/clutter.ts'), K = await import('/src/game/buildkit/kit.ts'), A = await import('/src/game/audit/worldAudit.ts');
      const region = w.regionId, pseed = w.parcel.seed, home = w.home;
      const look = (id, kind) => V.kitLook(kind, C.hashStr(id + ':' + pseed), region);
      const find = (kind, ok, tag) => { for (let i = 0; i < 600; i++) { const id = tag + i; const l = look(id, kind); if (l && ok(l)) return id; } return tag + '0'; };
      const showcase = [
        ['farmhouse', find('farmhouse', l => l.dormer !== 'none' && l.shutters, 'fd'), 'dormer'],
        ['barn', find('barn', l => l.cupola, 'bc'), 'cupola'],
        ['cottage', find('cottage', l => l.shutters && l.windowBox && l.head === 'pediment', 'cs'), 'shutters'],
        ['farmhouse', find('farmhouse', l => l.porchPost === 'turned' && l.rail !== 'picket', 'ft'), 'turned'],
      ];
      const GROUPS = {
        houses: { rect: [-16, 28, -6, 22], list: [['a1', 'timber_cabin', -12], ['a2', 'farmhouse', -6], ['a3', 'cottage', 0], ['a4', 'log_house', 5], ['a5', 'farmhouse', 11], ['a6', 'timber_cabin', 17], ['a7', 'guest_house', 22]], fig: ['a3', 'a5'] },
        houses_small: { rect: [-10, 16, -6, 15], list: [['a2', 'farmhouse', -6], ['a3', 'cottage', 0], ['a4', 'log_house', 5], ['a5', 'farmhouse', 11]], fig: ['a3', 'a5'] },
        barns: { rect: [-10, 22, -6, 17], list: [['b1', 'barn', -4], ['b2', 'sheep_barn', 6], ['b3', 'chicken_coop', 12], ['b4', 'outhouse', 15]], fig: ['b1', 'b3'] },
        close: { rect: [-16, 22, -5, 12], list: showcase.map(([kind, id], i) => [id, kind, -10 + i * 8]), fig: showcase.map(s => s[1]) },
      };
      let rect = null, figs = [];
      w._plantForest = function () { const [x0, x1, z0, z1] = rect ?? [1, 0, 1, 0]; this.treeSpecs = this._planted.filter(t => !(t.x > x0 && t.x < x1 && t.z > z0 && t.z < z1) && !this._down.has(t.id)); this.forest.build(this.treeSpecs, this._quality, this.regionWorld.trees.palettes); };
      const frontZ = kind => K.KIT[kind].cellsZ * 0.25 + K.KIT[kind].frontCells * 0.5;
      window.__stage = async name => {
        const cfg = GROUPS[name], [fx0, fx1, fz0, fz1] = cfg.rect;
        for (const f of figs) w._root.remove(f); figs = [];
        const score = (ox, oz) => {
          let s = 0, lo = 1e9, hi = -1e9;
          for (let x = fx0; x <= fx1; x += 2) for (let z = fz0; z <= fz1; z += 2) {
            const px = ox + x, pz = oz + z, y = w.groundAt(px, pz); lo = Math.min(lo, y); hi = Math.max(hi, y);
            if (w.parcel.isCreek(px, pz) || Math.abs(pz - w.parcel.creek.zAt(px)) < 2.5) s += 6;
            if (w.onAccess(px, pz, 2)) s += 6;
          }
          for (const t of w.treeSpecs) if (t.x > ox + fx0 && t.x < ox + fx1 && t.z > oz + fz0 && t.z < oz + fz1) s += 0.25;
          return s + (hi - lo) * 40;
        };
        const cands = [];
        for (let ox = home.x0 - fx0 + 4; ox <= home.x1 - fx1 - 4; ox += 3) for (let oz = home.z0 - fz0 + 4; oz <= home.z1 - fz1 - 4; oz += 3) cands.push([ox, oz, score(ox, oz)]);
        cands.sort((a, b) => a[2] - b[2]);
        const why = [];
        for (const [ox, oz, sc] of cands.slice(0, 30)) {
          rect = [ox + fx0, ox + fx1, oz + fz0, oz + fz1]; w._plantForest(); w._ws.invalidateShadows?.();
          const g = structuredClone(G.getState().game);
          g.structures = cfg.list.map(([id, kind, x]) => ({ id, kind, x: ox + x, z: oz, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 }));
          g.disaster.kind = null; g.disaster.phase = 'peace'; g.clock.speed = 0;
          G.setState({ game: g }); w.syncStructures(g.structures);
          for (let k = 0; k < 2; k++) cb.qa.renderFull(q);
          w._plantForest();
          const clips = A.waterClips(w, g), onDrive = g.structures.some(st => w.onAccess(st.x, st.z, 2.5));
          why.push(`${ox.toFixed(0)},${oz.toFixed(0)} sc${sc.toFixed(0)}${clips.length ? ' water ' + JSON.stringify(clips[0]).slice(0, 90) : ''}${onDrive ? ' drive' : ''}`);
          if (!clips.length && !onDrive) {
            const n0 = w._root.children.length;
            for (const [id, kind, x] of cfg.list) if (cfg.fig.includes(id)) w.qaFigure(ox + x - 0.9, oz + frontZ(kind) + 0.6);
            figs = w._root.children.slice(n0);
            cb.qa.renderFull(q);
            window.__c = { x: ox, z: oz };
            window.__show = cfg.list.map(([id, kind, x]) => ({ id, kind, x: ox + x, z: oz, fz: frontZ(kind) }));
            return { ox, oz, region, why: why.length, felled: w._planted.filter(t => t.x > rect[0] && t.x < rect[1] && t.z > rect[2] && t.z < rect[3]).length, looks: name === 'close' ? showcase.map(([kind, id, tag]) => `${tag}:${id}:${V.lookKey(look(id, kind)).slice(0, 110)}`) : undefined };
          }
        }
        return { ox: null, why };
      };
    }, [q]);
    const stage = async name => { const r = await page.evaluate(n => window.__stage(n), name); console.error('staged', region, name, JSON.stringify(r)); if (r.ox === null) return null; await settle(page); return r; };
    // a camera that is not inside a crown or a building and is above the ground: search the yaw around the asked one
    const pose = o => page.evaluate(([o]) => {
      const { world, cam, store } = window.__cb, s = store.getState();
      s.setTimeOfDay(o.hour); s.setBuildingView('full'); s.setWeatherMode('clear'); s.setSeasonMode?.('summer');
      const tx = o.x, tz = o.z, ty = world.groundAt(tx, tz) + (o.ty ?? 0.35);
      const eyeOf = (yw, pitch) => { const cp = Math.cos(pitch); const ex = tx + Math.sin(yw) * cp * o.r, ez = tz + Math.cos(yw) * cp * o.r; return [ex, Math.max(ty + Math.sin(pitch) * o.r, world.groundAt(ex, ez) + 0.2), ez]; };
      const bad = (yw, pitch) => { const [ex, ey, ez] = eyeOf(yw, pitch); if (world.treeClearance(ex, ez) < 1.0 || world.onBuilding(ex, ez, 0.3, true, true)) return true; for (let k = 1; k <= 12; k++) { const f = k / 12, x = ex + (tx - ex) * f, y = ey + (ty - ey) * f, z = ez + (tz - ez) * f; if (f < 0.97 && y < world.groundAt(x, z) + 0.12) return true; if (f < 0.8 && (world.crownAt(x, y, z) || world.onBuilding(x, z, -0.02, false, true) && y < ty + 0.9)) return true; } return false; };
      // search: a little more height first (a rise in front hides the row), then a turn to either side, then both
      let pitch = o.pitch, yw = o.yaw, found = false;
      for (const dp of [0, 0.06, 0.12, 0.2, 0.3, 0.45]) { for (let k = 0; k < 20 && !found; k++) { const y2 = o.yaw + (k ? (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.1 : 0); if (!bad(y2, o.pitch + dp)) { yw = y2; pitch = o.pitch + dp; found = true; } } if (found) break; }
      const e = eyeOf(yw, pitch); cam.target.set(tx, ty, tz); cam.radius = o.r; cam.pitch = pitch; cam.yaw = yw;
      return { yawShift: +(yw - o.yaw).toFixed(2), pitch: +pitch.toFixed(2), clear: found, eyeY: +e[1].toFixed(2) };
    }, [o]);
    const shot = async (name, o) => {
      const r = await pose(o); await settle(page); await settle(page);
      await page.screenshot({ path: `${outDir}/${region}-${name}.png` }); console.error('shot', region, name, JSON.stringify(r));
    };
    if (!closeOnly) {
      // (a lot with a wide creek has no dry spot for all seven houses: a shorter row of four)
      let small = false;
      const c = (await stage('houses')) ?? (small = true, await stage('houses_small'));
      const R = small ? 12 : 18;
      if (c) {
        await shot('row-eye', { hour: 12, x: c.ox + 3, z: c.oz, r: R, pitch: 0.03, yaw: 0, ty: 0.3 });
        await shot('row-above', { hour: 12, x: c.ox + 5, z: c.oz + 4, r: 26, pitch: 0.8, yaw: 0.12 });
        await shot('row-night', { hour: 21, x: c.ox + 3, z: c.oz, r: R, pitch: 0.08, yaw: 0 });
      }
      const b = await stage('barns');
      if (b) await shot('barns-eye', { hour: 12, x: b.ox + 5, z: b.oz, r: 10, pitch: 0.06, yaw: 0.35 });
    }
    if (!rowsOnly) {
      // close eye-level frames of single houses; the figure stands in front of each
      const k = await stage('close');
      const shows = k ? await page.evaluate(() => window.__show) : [];
      for (const [i, tag] of ['dormer', 'cupola', 'shutters', 'turned'].entries()) {
        const b = shows[i]; if (!b) continue; const barn = b.kind === 'barn';
        await shot(`close-${tag}`, { hour: 12, x: b.x - 0.3, z: b.z + 0.2, r: barn ? 6.5 : 4.2, pitch: 0.12, yaw: 0.5 });
        if (args.includes('--eave') && barn) { await shot('close-eave-a', { hour: 12, x: b.x + 1.0, z: b.z + 0.3, ty: 0.75, r: 2.2, pitch: 0.55, yaw: 1.0 }); await shot('close-eave-b', { hour: 12, x: b.x + 1.0, z: b.z + 0.3, ty: 0.75, r: 1.4, pitch: 0.2, yaw: 1.4 }); }
        if (args.includes('--close-above')) await shot(`close-${tag}-above`, { hour: 12, x: b.x, z: b.z, ty: 0.5, r: barn ? 7 : 4.6, pitch: 0.55, yaw: -0.7 });
      }
    }
    await page.close();
  }
} finally { await browser.close(); vite.kill(); }
