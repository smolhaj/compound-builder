/**
 * The first thing a new player sees: the opening frame of a new game on its paused start (April 12, 06:00), per region and per tier, with the HUD,
 * plus the same place at eye level (a person's 5.6 ft, looking at the house) and from high above. Prints the live light and season numbers.
 *   flock /tmp/cb.lock timeout 900 node scripts/firstLookShots.mjs <outDir> [port]
 * env: REGIONS=mountain_west.0,ozarks.1 (region.listing)  TIERS=low,medium,high  VIEWS=open,eye,above,yard,closeup  VP=1280x800  SEED=2
 *      HOURS=6,7.5 (default: the clock's own hour, untouched)  REAL=1 (also the page a player gets, drawing by itself, no ?lowrender)
 *      INSIDE=log_house,farmhouse (only this: those homes stood on the camp, seen from inside at noon)
 *      ROOT=<another checkout> (before / after)  COVER=0 (no ground cover)
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const [out = '/tmp/firstlook', port = '5991'] = process.argv.slice(2), E = process.env, list = (k, d) => (E[k] ?? d).split(',').filter(Boolean);
mkdirSync(out, { recursive: true });
const [width, height] = (E.VP ?? '1280x800').split('x').map(Number), seed = E.SEED ?? '2', t0 = Date.now();
const log = (...a) => console.log(`${Math.round((Date.now() - t0) / 1000)}s`, ...a);
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', port, '--strictPort'], { cwd: E.ROOT, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const numbers = p => p.evaluate(async () => {
  const s = await import('/src/engine/world/season/seasonShader.ts'), b = await import('/src/game/buildkit/buildingDetail.ts'), w = window.__cb, st = w.store.getState();
  const r = v => (typeof v === 'number' ? +v.toFixed(2) : v), u = s.getSeasonUniformValues(), v = b.BLDG?.uBd?.value ?? b.BLDG?.value;
  return JSON.stringify({ tier: st.quality, hour: st.timeOfDay, season: w.qa.season?.(), frostMud: [r(u.d.y), r(u.d.z)], dormant: r(u.b.y), building: v && [v.x, v.y, v.z, v.w].map(r) });
});
const open = async (tier, extra) => {
  const ctx = await browser.newContext({ viewport: { width, height } }), page = await ctx.newPage();
  page.setDefaultTimeout(240000);
  page.on('pageerror', e => log('PAGEERROR', e.message.slice(0, 200)));
  await ctx.addInitScript(q => localStorage.setItem('cb.quality', q), tier);
  await page.goto(`http://localhost:${port}/?seed=${seed}&${extra}`);
  await page.waitForFunction(() => window.__cb?.world && window.__cb.qa?.frames > 3);
  return { ctx, page };
};
try {
  for (const place of list('REGIONS', 'mountain_west.1')) {
    if (E.REAL) for (const tier of list('TIERS', 'low,medium,high')) {
      const { ctx, page } = await open(tier, `listing=${place}`);
      await page.evaluate(() => window.__cb.game.getState().setSpeed(0));
      await page.waitForFunction(() => window.__cb.qa.frames > 12);
      log('REAL', place, await numbers(page));
      const f = `${out}/${place}-real-${tier}.png`; await page.screenshot({ path: f }); log(f);
      await ctx.close();
    }
    if (E.REAL === 'only') continue;
    for (const tier of list('TIERS', 'low,medium,high')) {   // (a page per tier: a world built for another tier has no ground cover in the one frame lifted to this one)
    const { ctx, page } = await open(tier, `listing=${place}&lowrender=1&looktier=${tier}`);
    await page.evaluate(() => { window.__cb.game.getState().setSpeed(0); window.__cb.qa.weather = true; });
    if (E.COVER === '0') await page.evaluate(() => { window.__cb.world.groundCover && (window.__cb.world.groundCover.visible = false); });
    for (let i = 0; i < 12; i++) await page.evaluate(() => window.__cb.qa.renderNow());
    log(place, await numbers(page));
    if (E.INSIDE) {
      for (const kind of E.INSIDE.split(',')) {
        await page.evaluate(kind => {
          const cb = window.__cb, c = cb.world.camp, g = structuredClone(cb.game.getState().game);
          g.structures = [{ id: 'in' + kind, kind, x: c.x - 3, z: c.z - 4, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 }];
          cb.game.setState({ game: g }); cb.store.getState().setTimeOfDay(12); cb.store.getState().setBuildingView('full');
          const x = c.x - 3, z = c.z - 4, y = cb.world.groundAt(x, z) + 0.42;
          cb.qa.pose = { x: x + 0.1, y, z: z + 0.1, lx: x - 1, ly: y - 0.05, lz: z - 0.7, fov: 70 };
        }, kind);
        for (let i = 0; i < 12; i++) await page.evaluate(() => window.__cb.qa.renderNow());
        await page.evaluate(q => window.__cb.qa.renderFull(q), tier);
        const f = `${out}/inside-${kind}-${tier}.png`; await page.screenshot({ path: f }); log(f);
      }
      await ctx.close(); continue;
    }
    for (const hour of list('HOURS', 'clock')) {
      if (hour !== 'clock') await page.evaluate(h => window.__cb.store.getState().setTimeOfDay(h), +hour);
      for (const view of list('VIEWS', 'open,eye,above')) {
        await page.evaluate(v => {
          const { qa, world, game } = window.__cb, g = game.getState().game, c = world.camp, gy = (x, z) => world.groundAt(x, z);
          const h = g.structures.find(s => !s.unplaced && /house|cabin|home|trailer|yurt/.test(s.kind)) ?? g.structures.find(s => !s.unplaced) ?? c;
          const d = Math.hypot(c.x - h.x, c.z - h.z) || 1, ux = d > 2 ? (c.x - h.x) / d : 0.8, uz = d > 2 ? (c.z - h.z) / d : 0.6;
          const at = (r, up, ly = 0.35) => { const x = h.x + ux * r, z = h.z + uz * r; return { x, z, y: gy(x, z) + up, lx: h.x, ly: gy(h.x, h.z) + ly, lz: h.z }; };
          if (v === 'open') qa.pose = null;
          else if (v === 'eye') qa.pose = at(6.5, 0.32);
          else if (v === 'closeup') qa.pose = at(2.8, 0.5);
          else if (v === 'yard') { const p = at(3, 0.32), x = h.x + ux * 3, z = h.z + uz * 3; qa.pose = { ...p, x, z, lx: x + ux * 20, lz: z + uz * 20, ly: p.y - 0.4 }; }
          else if (v === 'above') qa.pose = at(24, 55, 0);
        }, view);
        for (let i = 0; i < 3; i++) await page.evaluate(() => window.__cb.qa.renderNow());   // (the cover and the shadows follow the lens)
        await page.evaluate(q => window.__cb.qa.renderFull(q), tier);
        const f = `${out}/${place}-${view}-${tier}${hour === 'clock' ? '' : `-h${hour}`}.png`;
        await page.screenshot({ path: f }); log(f);
      }
    }
    await ctx.close();
    }
  }
} finally { await browser.close(); vite.kill(); }
