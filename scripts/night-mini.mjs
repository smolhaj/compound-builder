// Fast night QA: a farmhouse, cottage, cabin village, fire pit; night frames + glow material dump.  flock /tmp/cb.lock node scripts/night-mini.mjs --out DIR [--hour 22]
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2); const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5891)), out = resolve(opt('--out', '/tmp/claude-0/night/mini')), hour = Number(opt('--hour', 22)), [W, H] = opt('--size', '1280x800').split('x').map(Number);
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } }); page.setDefaultTimeout(900000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  await page.goto(`http://localhost:${port}/?clean&lowrender=0.75&seed=7&region=upper_midwest&drive`);
  await page.waitForFunction(() => window.__cb?.qa?.renderFull, null, { timeout: 900000 });
  const settle = async () => { for (let i = 0; i < 3; i++) await page.evaluate(() => window.__cb.qa.renderFull('medium')); await page.waitForTimeout(150); };
  const rep = await page.evaluate(() => {
    const cb = window.__cb, G = cb.game, w = cb.world, c = w.camp, o = [];
    G.getState().setSpeed(0); cb.store.getState().setQuality('medium');
    G.setState(s => { const g = structuredClone(s.game); g.money += 2e6; for (const k of Object.keys(g.stock)) g.stock[k] = Math.max(g.stock[k], 200); return { game: g }; });
    for (const [kind, dx, dz] of [['farmhouse', -2, -4], ['cottage', 7, -5], ['fire_pit', 2, 3], ['cabin_village', 22, 10], ['stilted_house', -12, 8], ['timber_cabin', 12, 12]]) {
      const sp = cb.tool.findSpot(kind, c.x + dx, c.z + dz, 0, 8); if (!sp) { o.push(kind + ' nospot'); continue; }
      cb.tool.setKind(kind); cb.tool.hoverAt(sp[0], sp[1], 0); cb.tool.placeHere(); cb.tool.setKind(null); o.push(kind + ' @' + (sp[0] - c.x).toFixed(1) + ',' + (sp[1] - c.z).toFixed(1));
    }
    G.setState(s => { const g = structuredClone(s.game); for (const st of g.structures) { st.stage = 99; st.done = 0; st.supplied = true; st.finishedAt = 0; st.permit = 'ok'; } g.utilities.lit = ['x']; return { game: g }; });
    G.getState().advance(0.01); window.__c = { x: c.x, z: c.z }; return o;
  });
  console.error(rep.join(' | '));
  const night = async (h) => page.evaluate(h => { const st = window.__cb.store.getState(); st.setSeasonMode('summer'); st.setDayOfYear(190); st.setTimeOfDay(h); st.setWeatherMode('clear'); st.setHudHidden?.(true); window.__cb.qa.pose = null; const qa = window.__cb.world.atmos.qa; qa.lamp = 'electric'; qa.fire = 0.9;
    const w = window.__cb.world, g = window.__cb.game.getState().game; for (let i = 0; i < 100; i++) { w.updatePeople(0.1, g, h, 1); } }, h);
  await night(hour); await settle();
  console.error(JSON.stringify(await page.evaluate(() => { const ws = window.__cb.ws; return { nightFactor: ws.nightFactor, cam: ws.camera.position.y }; })));
  const orbit = (x, z, r, pitch, yaw, ty = 0.3) => page.evaluate(([x, z, r, pitch, yaw, ty]) => { const { world, cam } = window.__cb, c = window.__c; window.__cb.qa.pose = null; cam.target.set(c.x + x, world.groundAt(c.x + x, c.z + z) + ty, c.z + z); cam.radius = r; cam.pitch = pitch; cam.yaw = yaw; }, [x, z, r, pitch, yaw, ty]);
  const eye = (x, z, dist, b, h) => page.evaluate(([x, z, dist, b, h]) => { const { world, cam } = window.__cb, c = window.__c, tx = c.x + x, tz = c.z + z; const [ex, ez] = world.openSpotNear(tx + Math.cos(b) * dist, tz + Math.sin(b) * dist, 0.3); window.__cb.qa.pose = null; cam.placeEye(ex, ez, tx, tz, h); }, [x, z, dist, b, h]);
  const shot = async n => { await settle(); await page.screenshot({ path: `${out}/${n}-${W}x${H}.png` }); console.error('shot', n); };
  console.error(JSON.stringify(await page.evaluate(() => { const sc = window.__cb.ws.scene, out = {}; sc.traverse(o => { if (o.isMesh && o.material && !Array.isArray(o.material) && /glow|spill/.test(o.material.name || '')) { const k = o.material.name + (o.visible ? '' : '(hidden)'); out[k] = (out[k] || 0) + 1; } }); return out; })));
  await orbit(-2, -4, 13, 0.3, 0.9); await shot('a-farmhouse-aerial');
  await orbit(22, 10, 14, 0.5, 0.6); await shot('c-cabins-aerial');
  await eye(22, 10, 7, Math.PI / 2 + 0.3, 0.3); await shot('d-cabins-eye');
  await eye(2, 3, 4.5, Math.PI / 2 + 0.2, 0.3); await shot('e-firepit-eye');
  await eye(-2, -4, 8, Math.PI / 2 + 0.5, 0.3); await shot('f-farmhouse-eye');
  if (args.includes('--magenta')) {
    console.error(JSON.stringify(await page.evaluate(() => { const T = window.__cb.THREE, sc = window.__cb.ws.scene, info = []; const mag = new T.MeshBasicMaterial({ color: 0xff00ff, side: T.DoubleSide, depthWrite: false, transparent: true, opacity: 0.8 });
      sc.traverse(o => { if (o.isMesh && o.material && !Array.isArray(o.material) && /^kit_glow/.test(o.material.name || '')) { o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox; let a = o, vis = true, chain = []; while (a) { if (!a.visible) vis = false; chain.push((a.name || a.type) + (a.visible ? '' : '(H)')); a = a.parent; } const wp = new T.Vector3(); o.getWorldPosition(wp); info.push([vis, chain.slice(0, 4).join('<'), +(wp.x - window.__c.x).toFixed(1), +(wp.z - window.__c.z).toFixed(1), o.material.name, o.visible, o.renderOrder, +b.min.x.toFixed(2), +b.max.x.toFixed(2), +b.min.z.toFixed(2), +b.max.z.toFixed(2), o.geometry.attributes.position.count]); o.material = mag; o.visible = true; } }); return info; })));
    await shot('g-magenta-farmhouse');
  }
  console.error(JSON.stringify(await page.evaluate(async () => { const m = await import('/src/game/buildkit/materials.ts'); const g = id => { const x = m.kitMaterial(id); return [x.emissiveIntensity, x.opacity, x.visible]; }; return { warmth: window.__cb.world.atmos.warmth, hearth: window.__cb.world.atmos.hearthFire, nf: window.__cb.ws.nightFactor, glow_electric: g('glow_electric'), glow_oil: g('glow_oil'), spill: g('spill_electric') }; })));
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
