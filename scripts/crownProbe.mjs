/**
 * QA probe (conifer-24): which renderer draws a crown: forest-a with a userData.type group hidden: eye level under the canopy with a person, forest interior, creek, aerial, dusk.
 * node scripts/crownShots.mjs --region ozarks --seed 3 --out /tmp/x --tag after [--port 5883]
 */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf('--' + k); return i >= 0 ? a[i + 1] : d; };
const region = opt('region', 'ozarks'), seed = opt('seed', '3'), out = opt('out', '/tmp/claude-0/collide2'), tag = opt('tag', 'x'), port = Number(opt('port', 5881));
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--disable-dev-shm-usage', '--in-process-gpu', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(900000);
  await page.goto(`http://localhost:${port}/?lowrender=0.9&looktier=medium&clean&seed=${seed}&region=${region}&showcase=mountain&rings=1`);
  await page.waitForFunction(() => window.__cb?.qa?.renderFull, null, { timeout: 1200000 });
  await page.evaluate(() => { const cb = window.__cb; cb.game.getState().setSpeed(0); cb.store.getState().setHudHidden?.(true); });
  await page.waitForFunction(() => !document.body.innerText.includes('Building the compound'), null, { timeout: 900000 }).catch(() => {});
  await page.waitForTimeout(3000);
  const shot = async nm => { await page.evaluate(() => window.__cb.qa.renderFull('medium')); const f = `${out}/crown-${tag}-${nm}.jpg`; await page.screenshot({ path: f, type: 'jpeg', quality: 80 }); console.log(f); };
  const set = t => page.evaluate(t => { const s = window.__cb.store.getState(); s.setTimeOfDay(t); s.setWeatherMode('clear'); s.setSeasonMode?.('summer'); }, t);
  const pose = async (p, wait = 1500) => { await page.evaluate(p => { window.__cb.qa.pose = p; }, p); await page.waitForTimeout(wait); };
  await page.evaluate(() => { const s = window.__cb.store.getState(); s.setTimeOfDay(13); s.setWeatherMode('clear'); s.setSeasonMode?.('summer'); });
  const f = await page.evaluate(() => { const cb = window.__cb, w = [...cb.world.stream.willowSpots(), ...cb.world.lakes.willowSpots()][0]; return { x: w.x, z: w.z }; });
  await page.evaluate(f => { const cb = window.__cb, gr = cb.world.groundAt; const x = f.x + 6, z = f.z + 6; cb.qa.pose = { x, y: gr(x, z) + 0.26, z, lx: x + 2.2, ly: gr(x, z) + 0.8, lz: z + 1.6, fov: 70 }; cb.world.qaFigure?.(x + 0.6, z + 0.5); }, f);
  await page.waitForTimeout(1500);
  const types = await page.evaluate(() => { const t = {}; window.__cb.ws.scene.traverse(o => { const ty = o.userData?.type; if (ty && o.isMesh) t[ty] = (t[ty] ?? 0) + 1; }); return t; });
  console.log(JSON.stringify(types));
  await shot('all');
  const sps = await page.evaluate(() => { const t = new Set(); window.__cb.ws.scene.traverse(o => { if (o.userData?.type === 'regional_trees') t.add(o.userData.species); }); return [...t]; });
  console.log('species', JSON.stringify(sps));
  for (const sp of (opt('quick', '') ? [] : sps)) {
    await page.evaluate(sp => window.__cb.ws.scene.traverse(o => { if (o.userData?.type === 'regional_trees' && o.userData.species === sp) o.visible = false; }), sp);
    await shot('no-' + sp);
    await page.evaluate(sp => window.__cb.ws.scene.traverse(o => { if (o.userData?.type === 'regional_trees' && o.userData.species === sp) o.visible = true; }), sp);
  }
} catch (e) { console.error('ERR', e.message); }
await browser.close(); vite.kill(); process.exit(0);
