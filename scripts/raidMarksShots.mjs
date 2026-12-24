/**
 * What a raid leaves standing, checked in the live game (raids135): a raid with fire and a breach is laid down with the sim's own functions (`applyRaidDamage`,
 * `addBurnScar`), then the real clock runs (`step`) and the same marks are photographed on the day, that night, and while the family is mending them, at eye level with a
 * person for scale. The console lists the open marks and the drawn mesh after each step, so a frame can be read against the state.
 *   flock /tmp/cb.lock node scripts/raidMarksShots.mjs [--port 6236] [--out /tmp/claude-0/marks] [--wall log_palisade|stone_wall] [--stages day,night,work,later,mended] [--views scorch,pocks,rubble,wall,burn,air] [--weather auto|clear|rain] [--f90 1] (views ground, groundsun: low over the grass, away from and toward the sun) [--quality medium]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 6236)), outDir = resolve(opt('--out', '/tmp/claude-0/marks')), wall = opt('--wall', 'stone_wall'), quality = opt('--quality', 'medium'), weather = opt('--weather', 'clear');
const stages = opt('--stages', 'day,night,later,mended').split(','), views = opt('--views', 'scorch,pocks,rubble,wall,burn,air').split(',');
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite exited ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(600000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  // --f90 1: the ground's grazing specular as it was before raids119 (0.3 now), for a before and after pair without touching the source
  const f90 = opt('--f90', null);
  if (f90) await page.route('**/terrain/TerrainRenderer.ts*', async r => { const q = await r.fetch(), t = await q.text(); await r.fulfill({ response: q, body: t.replace('specularF90 = 0.3', `specularF90 = ${Number(f90).toFixed(2)}`) }); });
  await page.goto(`http://localhost:${port}/?seed=7&lowrender`);
  await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 300000 });
  const frames = async k => { const f0 = await page.evaluate(() => window.__cb.qa.frames); await page.waitForFunction(x => window.__cb.qa.frames >= x, f0 + k, { polling: 100 }); };
  const setup = await page.evaluate(async ([wall, weather]) => {
    const cb = window.__cb, G = cb.game, c = cb.world.camp;
    cb.qa.weather = true; cb.store.getState().setWeatherMode(weather); cb.store.setState({ hudHidden: true });
    const sp = cb.tool.findSpot('timber_cabin', c.x, c.z, 0);
    G.getState().plan('timber_cabin', sp[0], sp[1], 0);
    const co = cb.tool.findSpot('chicken_coop', sp[0] + 6, sp[1] - 4, 0); if (co) G.getState().plan('chicken_coop', co[0], co[1], 0);
    const h = 9;
    G.getState().planRun(wall, [[sp[0] - h, sp[1] - h], [sp[0] + h, sp[1] - h], [sp[0] + h, sp[1] + h], [sp[0] - h, sp[1] + h], [sp[0] - h, sp[1] - h]], [], 0);
    const { applyRaidDamage, addBurnScar } = await import('/src/sim/raidDamage.ts'), { boxOf } = await import('/src/sim/raidWear.ts'), { mulberry32 } = await import('/src/sim/rng.ts');
    const g = structuredClone(G.getState().game);
    for (const st of g.structures) { st.stage = 5; st.done = 0; st.finishedAt = 0; st.supplied = true; }
    for (const r of g.perimeter) { r.done = r.hours; r.supplied = true; r.finishedAt = 0; }
    g.disaster.kind = null; g.disaster.phase = 'peace'; g.clock.t = 30.25; g.clock.speed = 0; g.gate.pending = null; g.gate.incoming = null;
    for (const p of g.personState) p.needs.dragged = 0;
    Object.assign(g.stock, { canned: 60, hardware: 20, lumber: 20 });
    const home = g.structures.find(x => x.kind === 'timber_cabin'), b = boxOf(home), cz = (b.z0 + b.z1) / 2, 
      // (the blast on a side of the house with open ground in front of it, so the marks can be seen)
      cx = (b.x0 + b.x1) / 2, sides = [[b.x1 + 1.1, cz, 1, 0], [b.x0 - 1.1, cz, -1, 0], [cx, b.z1 + 1.1, 0, 1], [cx, b.z0 - 1.1, 0, -1]],
      open = (await import('/src/sim/raidWear.ts')).fullBoxOf(home), free = sides.map(([x, z, nx, nz]) => { let k = 0; for (let i = 0; i < 6; i++) for (let j = -2; j <= 2; j++) if (cb.world.walkBlocked(x + nx * i * 0.4 + nz * j * 0.4, z + nz * i * 0.4 + nx * j * 0.4, 0.05)) k++; const porch = nx > 0 ? open.x1 > b.x1 + 0.05 : nx < 0 ? open.x0 < b.x0 - 0.05 : nz > 0 ? open.z1 > b.z1 + 0.05 : open.z0 < b.z0 - 0.05; return k + (porch ? 50 : 0); }),
      [bx, bz] = sides[free.indexOf(Math.min(...free))],
      ev = [{ t: 1, kind: 'rocket', from: 'r_2', x: bx, z: bz }, { t: 2, kind: 'breach', x: sp[0] + 3, z: sp[1] + 9.2 }];
    for (let i = 0; i < 18; i++) ev.push({ t: 4 + i, kind: 'shot', from: 'r_1', to: 'h_1', hit: false });
    const lines = applyRaidDamage(g, { events: ev, units: [] }, true, mulberry32(5));
    const coop = g.structures.find(x => x.kind === 'chicken_coop');
    if (coop) { g.structures = g.structures.filter(x => x !== coop); addBurnScar(g, coop.x, coop.z, 'the ruins of the coop'); }
    G.setState({ game: g, resumeTo: null });
    for (const el of document.querySelectorAll('#root *')) if (el.tagName !== 'CANVAS' && getComputedStyle(el).position === 'fixed') el.style.visibility = 'hidden';
    window.__marks = structuredClone(g.raidDamage);
    return { lines, marks: g.raidDamage.map(d => `${d.kind}@${d.x.toFixed(1)},${d.z.toFixed(1)} face=${d.face?.toFixed(2)} ${d.hours} h`) };
  }, [wall, weather]);
  console.log(JSON.stringify(setup, null, 1));
  const state = label => page.evaluate(label => { const g = window.__cb.game.getState().game, m = window.__cb.ws.scene.getObjectByName('raid-damage'); return `${label} day ${g.clock.t.toFixed(2)}: ${(g.raidDamage ?? []).map(d => `${d.kind} ${d.done.toFixed(1)}/${d.hours}${d.supplied ? '' : ' (no materials)'}`).join(', ')} | mesh ${m ? m.geometry.attributes.position.count + ' vertices' : 'none'}`; }, label);
  // the clock runs for `days` with the game's own step; the game is loaded as it then stands, at `hour`
  const run = (days, hour) => page.evaluate(async ([days, hour]) => {
    const { step } = await import('/src/sim/engine.ts'); let g = structuredClone(window.__cb.game.getState().game);
    if (days) { g.clock.speed = 1; const r = step(g, days); g = r ?? g; g.gate.pending = null; g.gate.incoming = null; }
    g.clock.t = Math.floor(g.clock.t) - 0.25 + hour / 24 + (hour < 6 ? 1 : 0); g.clock.speed = 0; window.__cb.game.setState({ game: g, resumeTo: null });
    window.__cb.store.getState().setTimeOfDay?.(hour);
  }, [days, hour]);
  let first = true;
  const shoot = async (stage, view) => {
    const ok = await page.evaluate(view => {
      const cb = window.__cb, W = cb.world, gr = W.groundAt, T = cb.THREE, kinds = { scorch: ['scorch'], pocks: ['pocks'], rubble: ['rubble'], wall: ['collapse', 'breach', 'gate'], burn: ['burn'] };
      const f = W._root.children.find(o => o.userData.type === 'scale_figure');
      if (view === 'air') { const c = window.__marks[0]; cb.qa.pose = { x: c.x + 6, y: gr(c.x, c.z) + 7, z: c.z + 9, lx: c.x, ly: gr(c.x, c.z), lz: c.z - 2, fov: 50 }; return true; }
      // low over the yard toward the sun (the grazing look at the ground: dry sheen, wet sheen)
      if (view === 'ground' || view === 'groundsun') { const h = cb.game.getState().game.structures.find(x => x.kind === 'timber_cabin'), s = view === 'groundsun' ? 1 : -1, x = h.x - 5, z = h.z - 6.5 * s; if (f) { f.userData.__mine = true; f.visible = true; f.position.set(x + 1, gr(x + 1, z + 2 * s), z + 2 * s); } cb.qa.pose = { x, y: gr(x, z) + 0.3, z, lx: x + 1.5, ly: gr(x, z) + 0.12, lz: z + 6 * s, fov: 60 }; return true; }
      const d = window.__marks.find(m => kinds[view].includes(m.kind)); if (!d) return false;
      const home = cb.game.getState().game.structures.find(x => x.kind === 'timber_cabin');
      // looked at from its open side: a mark on a wall from out along its normal, the wall from the yard, the rest from beside the house
      let nx = Math.sin(d.face ?? 0), nz = Math.cos(d.face ?? 0);
      if (view === 'wall') { const dx = home.x - d.x, dz = home.z - d.z, l = Math.hypot(dx, dz); nx = dx / l; nz = dz / l; } else if (d.face === undefined) { const dx = home.x - d.x, dz = home.z - d.z, l = Math.hypot(dx, dz) || 1, s = view === 'burn' ? 1 : -1; nx = dx / l * s; nz = dz / l * s; }
      let r = view === 'burn' ? 3.4 : view === 'wall' ? 3.2 : 1.9; const seen = q => { for (let k = 0.5; k <= q; k += 0.1) if (W.walkBlocked(d.x + nx * k + nz * k * 0.45, d.z + nz * k - nx * k * 0.45, 0.05)) return false; return true; }; while (d.face !== undefined && r > 0.8 && !seen(r)) r -= 0.1; const up = view === 'burn' ? 1.1 : 0.3, sx = nz, sz = -nx, x = d.x + nx * r + sx * r * 0.45, z = d.z + nz * r + sz * r * 0.45;
      if (f) { f.userData.__mine = true; f.visible = true; const q = view === 'burn' ? 1.9 : view === 'wall' ? 1 : 0.55, px = d.x + nx * 0.55 - sx * q, pz = d.z + nz * 0.55 - sz * q; f.position.set(px, W.walkHeight ? W.walkHeight(px, pz) : gr(px, pz), pz); }
      cb.qa.pose = { x, y: gr(x, z) + up, z, lx: d.x, ly: gr(d.x, d.z) + 0.15, lz: d.z, fov: 56 }; void T;
      return !!f || 'no figure';
    }, view);
    if (!ok) { console.log(stage, view, 'no such mark'); return; }
    if (ok !== true) console.log(view, ok);
    if (weather === 'rain') await page.evaluate(() => { window.__cb.ws._wetnessTarget = window.__cb.ws._wetnessCurrent = 1; });   // (ground already soaked: the picture is taken a moment after the rain is switched on)
    await frames(first ? 14 : 5); first = false;
    if (weather === 'rain') { await page.evaluate(() => { window.__cb.ws._wetnessTarget = window.__cb.ws._wetnessCurrent = 1; }); await frames(2); }
    for (const n of ['OK', 'Close', 'Got it']) { const btn = page.getByRole('button', { name: n, exact: true }); if (await btn.count()) await btn.first().evaluate(e => e.click()).catch(() => {}); }
    await page.addStyleTag({ content: '[role=dialog],[role=status]{visibility:hidden!important}' });
    await page.evaluate(q => window.__cb.qa.renderFull(q), quality);
    await page.screenshot({ path: `${outDir}/${stage}-${view}.jpg`, type: 'jpeg', quality: 85 });
  };
  for (const [stage, days, hour] of [['day', 0, 13], ['night', 0, 22], ['work', 0.12, 13], ['later', 1, 13], ['mended', 6, 13]]) {
    if (days || stages.includes(stage)) await run(days, hour);
    console.log(await state(stage));
    if (stages.includes(stage)) for (const v of views) await shoot(stage, v);
  }
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
