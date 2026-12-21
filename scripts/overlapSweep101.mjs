/**
 * Overlap sweep 101: per region and seed, a grown compound (the late kinds staked through the real placement tool, then finished) and aerial / eye frames
 * hunting roads, water, buildings, fences, fields and props that overlap. Also dumps pure-number probes (drive vs creek, camp vs water) as JSON lines.
 *   flock /tmp/cb.lock node scripts/overlapSweep101.mjs --regions pnw,plains --seeds 7,21 --out /tmp/claude-0/overlap101/f --port 5841 [--views over,camp,gate,creek,eye] [--grown 1] [--quality medium]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5841)), outDir = resolve(opt('--out', '/tmp/claude-0/overlap101/f'));
const regions = opt('--regions', 'pnw').split(','), seeds = opt('--seeds', '7').split(',');
const views = opt('--views', 'over,camp,gate,creek,eye').split(',');
const grown = opt('--grown', '1') === '1', quality = opt('--quality', 'medium');
const [W, H] = opt('--size', '1280x800').split('x').map(Number);
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.setDefaultTimeout(600000);
page.on('pageerror', e => console.error('PAGEERROR', e.message));
const KINDS = [['stone_house', -14, 6], ['guest_house', -12, -10], ['workshop', 10, 12], ['metal_garage', 18, 4], ['greenhouse', -4, 14], ['sheep_barn', -18, -2], ['root_cellar', 6, -12], ['water_tower', -22, 12], ['barn', 14, -8], ['chicken_coop', -7, 4], ['cottage', -26, -12], ['equipment_yard', 22, 14], ['apiary', 12, -16], ['field', 24, -4], ['garden', -2, -20]];
const POSE = {
  over: () => { const { world, cam } = window.__cb, c = world.camp; cam.target.set(c.x, world.groundAt(c.x, c.z), c.z); cam.radius = 120; cam.pitch = 1.15; cam.yaw = 0.4; return 'ok'; },
  camp: () => { const { world, cam } = window.__cb, c = world.camp; cam.target.set(c.x, world.groundAt(c.x, c.z), c.z); cam.radius = 46; cam.pitch = 0.95; cam.yaw = 0.9; return 'ok'; },
  camp2: () => { const { world, cam } = window.__cb, c = world.camp; cam.target.set(c.x, world.groundAt(c.x, c.z), c.z); cam.radius = 46; cam.pitch = 0.95; cam.yaw = 3.9; return 'ok'; },
  gate: () => { const { world, cam } = window.__cb; const a = world.access, g = a.gate; cam.target.set(g.x, world.groundAt(g.x, g.z), g.z); cam.radius = 40; cam.pitch = 0.8; cam.yaw = 0.2; return 'ok'; },
  creek: () => { const { world, cam } = window.__cb, c = world.camp, cr = world.parcel.creek; if (!world.parcel.hasStream) return 'none'; const x = c.x + 6, z = cr.zAt(x); cam.target.set(x, world.groundAt(x, z), z); cam.radius = 50; cam.pitch = 0.9; cam.yaw = 0.6; return 'ok'; },
  bridge: () => { const { world, cam } = window.__cb, g = world.countyGaps?.[0]; if (!g) return 'none'; const z = (g.z0 + g.z1) / 2, x = world.county.x(z); cam.target.set(x, world.groundAt(x, z), z); cam.radius = 26; cam.pitch = 0.7; cam.yaw = 1.2; return 'ok'; },
  eye: () => { const { world, cam } = window.__cb, c = world.camp; const p = world.family.positions()[0] ?? { x: c.x, z: c.z }; const [ex, ez] = world.openSpotNear(p.x - 4, p.z + 3, 0.8); cam.placeEye(ex, ez, p.x + 4, p.z - 2, 0.45); return 'ok'; },
};
try {
  for (const region of regions) for (const seed of seeds) {
    await page.goto(`http://localhost:${port}/?lowrender&looktier=high&clean&seed=${seed}&region=${region}`);
    await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 600000 });
    await page.evaluate(q => { const { game, store } = window.__cb; game.getState().setSpeed(0); store.getState().setQuality(q); window.__cb.qa.hideHud?.(true); const s = store.getState(); s.setWeatherMode('clear'); }, quality);
    const tag = `${region}-s${seed}`;
    if (grown) {
      const res = await page.evaluate(async list => {
        const cb = window.__cb, c = cb.world.camp, G = cb.game, out = [];
        G.setState({ game: { ...G.getState().game, money: 1e8 } });
        for (const [k, dx, dz] of list) {
          const sp = cb.tool.findSpot(k, c.x + dx, c.z + dz, 0, 40);
          if (!sp) { out.push(k + ' NOSPOT'); continue; }
          const before = G.getState().game.structures.length;
          cb.tool.setKind(k); cb.tool.hoverAt(sp[0], sp[1], 0); cb.tool.placeHere(); cb.tool.setKind(null);
          out.push(k + (G.getState().game.structures.length > before ? '' : ' REFUSED'));
        }
        const { blueprintOf } = await import('/src/sim/construction.ts');
        const g = structuredClone(G.getState().game);
        for (const st of g.structures) { st.stage = blueprintOf(st).stages.length; st.supplied = true; st.finishedAt = 0; st.done = 0; }
        G.setState({ game: g });
        return out;
      }, KINDS);
      console.log(tag, 'staked', res.join(','));
      await page.waitForTimeout(1500);
    }
    // numbers: drive and county road vs water
    console.log(tag, 'probe', JSON.stringify(await page.evaluate(() => {
      const { world } = window.__cb, a = world.access, P = world.parcel, wet = [];
      const lines = { drive: a.drive };
      for (const [n, pts] of Object.entries(lines)) { let k = 0; for (const [x, z] of pts ?? []) if (P.isCreek(x, z)) k++; wet.push(n + ':' + k + '/' + (pts?.length ?? 0)); }
      return { wet, camp: [world.camp.x, world.camp.z], campWet: P.isCreek(world.camp.x, world.camp.z) };
    })));
    for (const v of views) {
      const r = await page.evaluate(`(${POSE[v].toString()})()`);
      if (r === 'none') { console.log(`${tag}-${v} SKIP`); continue; }
      await page.evaluate(q => window.__cb.qa.renderFull(q), quality);
      await page.waitForTimeout(200);
      const f = `${outDir}/${tag}-${v}.png`;
      await page.screenshot({ path: f }); console.log(f);
    }
  }
} catch (e) { console.error('ERR', e.message); }
await browser.close(); vite.kill();
process.exit(0);
