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
    await page.goto(`http://localhost:${port}/?clean&lowrender=0.75&seed=7&region=${region}`);
    await page.waitForFunction(() => window.__cb?.qa?.renderFull);
    // stage on dry ground: try row offsets until the world's waterClips audit is clean; pick the four showcase houses by their own look
    const staged = await page.evaluate(async ([q, closeOnly]) => {
      const cb = window.__cb, G = cb.game; G.getState().setSpeed(0); cb.store.getState().setQuality(q);
      const V = await import('/src/game/buildkit/variants.ts'), C = await import('/src/game/buildkit/clutter.ts'), K = await import('/src/game/buildkit/kit.ts'), A = await import('/src/game/audit/worldAudit.ts');
      const c = cb.world.camp, region = cb.world.climate, pseed = cb.world.parcel.seed;
      const look = (id, kind) => V.kitLook(kind, C.hashStr(id + ':' + pseed), region);
      const find = (kind, ok, tag) => { for (let i = 0; i < 600; i++) { const id = tag + i; const l = look(id, kind); if (l && ok(l)) return id; } return tag + '0'; };
      const showcase = [
        ['farmhouse', find('farmhouse', l => l.dormer !== 'none' && l.shutters, 'fd'), 'dormer'],
        ['barn', find('barn', l => l.cupola, 'bc'), 'cupola'],
        ['cottage', find('cottage', l => l.shutters && l.windowBox && l.head === 'pediment', 'cs'), 'shutters'],
        ['farmhouse', find('farmhouse', l => l.porchPost === 'turned' && l.rail !== 'picket', 'ft'), 'turned'],
      ];
      const cands = []; for (const dx of [0, 14, -14, 28, -28, 42]) for (const dz0 of (closeOnly ? [12, 6, 18, 24, 30, 36, 0, -6] : [12, 18, 24, 30, 36, 42, -16, 6, 0])) cands.push([dx, dz0]);
      const why = [];
      for (const [dx0, dz] of cands) {
        const g = structuredClone(G.getState().game);
        const s = (id, kind, dx, dzz) => ({ id, kind, x: c.x + dx, z: c.z + dzz, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 });
        // (close-only: just the four showcase houses, near the family so the person is not snapped back to their own goal; people farther than 25 units from it are)
        const sd = closeOnly ? dz : dz + 20;
        g.structures = [
          ...(closeOnly ? [] : [
            s('a1', 'timber_cabin', -12 + dx0, dz), s('a2', 'farmhouse', -6 + dx0, dz), s('a3', 'cottage', 0 + dx0, dz), s('a4', 'log_house', 5 + dx0, dz), s('a5', 'farmhouse', 11 + dx0, dz), s('a6', 'timber_cabin', 17 + dx0, dz), s('a7', 'guest_house', 22 + dx0, dz),
            s('b1', 'barn', -4 + dx0, dz + 9), s('b2', 'sheep_barn', 6 + dx0, dz + 9), s('b3', 'chicken_coop', 12 + dx0, dz + 9), s('b4', 'outhouse', 15 + dx0, dz + 9),
          ]),
          ...showcase.map(([kind, id], i) => s(id, kind, -10 + i * 8 + dx0, sd)),
        ];
        g.disaster.kind = null; g.disaster.phase = 'peace'; g.clock.speed = 0;
        G.setState({ game: g });
        cb.world.syncStructures(g.structures);
        for (let k = 0; k < 2; k++) cb.qa.renderFull(q);
        await new Promise(r => setTimeout(r, 300));
        const clips = A.waterClips(cb.world, g);
        const crowded = g.structures.some(st => cb.world.treeClearance(st.x, st.z) < (closeOnly ? 2.4 : 0.9) || (cb.world.onAccess && cb.world.onAccess(st.x, st.z, closeOnly ? 2.5 : 1.2)));
        why.push(`${dx0},${dz}:${clips.length ? 'water ' + JSON.stringify(clips[0]).slice(0, 60) : ''}${crowded ? ' crowded' : ''}`);
        const unbuilt = g.structures.filter(st => !cb.world.onBuilding(st.x, st.z, 0, false)).length;
        if (unbuilt) why.push(`${unbuilt} unbuilt`);
        if (!clips.length && !crowded && !unbuilt) {
          window.__c = { x: c.x + dx0, z: c.z, dz, region };
          window.__show = showcase.map(([kind, id, tag], i) => ({ kind, id, tag, x: c.x - 10 + i * 8 + dx0, z: c.z + sd, fz: K.KIT[kind].cellsZ * 0.25 + K.KIT[kind].frontCells * 0.5 }));
          return { dz, dx0, clips: 0, region, looks: showcase.map(([kind, id, tag]) => `${tag}:${id}:${V.lookKey(look(id, kind)).slice(0, 90)}`) };
        }
      }
      return { dz: null, clips: 1, why: why.slice(0, 12) };
    }, [q, closeOnly]);
    console.error('staged', region, JSON.stringify(staged));
    if (staged.dz === null) { console.error('no dry staging for', region); await page.close(); continue; }
    await settle(page);
    const shot = async (name, o) => {
      await page.evaluate(([o]) => {
        const { world, cam, store } = window.__cb, s = store.getState(), c = window.__c;
        s.setTimeOfDay(o.hour); s.setBuildingView('full'); s.setWeatherMode('clear');
        cam.target.set(c.x + o.x, world.groundAt(c.x + o.x, c.z + o.z) + (o.ty ?? 0.35), c.z + o.z); cam.radius = o.r; cam.pitch = o.pitch; cam.yaw = o.yaw;
      }, [o]);
      await settle(page); await settle(page);
      await page.screenshot({ path: `${outDir}/${region}-${name}.png` }); console.error('shot', region, name);
    };
    const dz = staged.dz;
    if (!closeOnly) {
    await shot('row-eye', { hour: 12, x: 5, z: dz, r: 15, pitch: 0.1, yaw: 0, ty: 0.3 });
    await shot('row-above', { hour: 12, x: 5, z: dz + 4, r: 28, pitch: 0.75, yaw: 0.12 });
    await shot('barns-eye', { hour: 12, x: 8, z: dz + 9, r: 9, pitch: 0.12, yaw: 0.35 });
    await shot('row-night', { hour: 21, x: 5, z: dz, r: 15, pitch: 0.15, yaw: 0 });
    }
    if (rowsOnly) { await page.close(); continue; }
    // close eye-level frames of single houses, a person standing in front for scale
    for (const [i, tag] of ['dormer', 'cupola', 'shutters', 'turned'].entries()) {
      // the person is put back in front of the house just before each frame (they walk toward their own goal between frames)
      const place = () => page.evaluate(([i, q]) => {
        const { world, cam, store } = window.__cb, s = store.getState(), b = window.__show[i];
        const ag = [...world.family._agents.values()][0]; if (!ag) return false;
        ag.x = b.x - 0.9; ag.z = b.z + b.fz + 0.6; ag.px = ag.x; ag.pz = ag.z; ag.via = []; ag.viaFor = null; if (ag.rot !== undefined) ag.rot = Math.PI;
        s.setTimeOfDay(12); s.setBuildingView('full'); s.setWeatherMode('clear');
        cam.target.set(b.x - 0.3, world.groundAt(b.x, b.z) + 0.35, b.z + 0.2); cam.radius = b.kind === 'barn' ? 6.5 : 4.2; cam.pitch = 0.12; cam.yaw = 0.5;
        window.__cb.qa.renderFull(q);
        return { n: world.family._agents.size, x: +ag.x.toFixed(2), z: +ag.z.toFixed(2), shown: world.family.shown?.size ?? null, ids: world.family.shown ? [...world.family.shown].slice(0, 3) : null };
      }, [i, q]);
      const info = await place(); console.error('person', tag, JSON.stringify(info));
      if (!info) continue;
      await settle(page); await place();
      await page.screenshot({ path: `${outDir}/${region}-close-${tag}.png` }); console.error('shot', region, 'close', tag);
      // the same house from the other side and above, to see the dormer, cupola and roof
      await page.evaluate(([i]) => { const { cam } = window.__cb, b = window.__show[i]; cam.target.set(b.x, 0.5 + window.__cb.world.groundAt(b.x, b.z), b.z); cam.radius = b.kind === 'barn' ? 7 : 4.6; cam.pitch = 0.55; cam.yaw = -0.7; }, [i]);
      await settle(page); await settle(page);
      await page.screenshot({ path: `${outDir}/${region}-close-${tag}-above.png` }); console.error('shot', region, 'close above', tag);
    }
    await page.close();
  }
} finally { await browser.close(); vite.kill(); }
