// Which shader programs first appear mid-play (mac-23): loads a plain game, then applies one change at a time (weather, night, building views, camera
// spots) and lists the programs each one compiled for the first time. Those are first-appearance hitches the boot warm-up should cover.
//   node scripts/lazyPrograms.mjs [--dist dir] [--tier medium] [--out file.json] [--port 4313]
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const tier = opt('--tier', 'medium'), port = Number(opt('--port', 4313)), out = opt('--out', 'lazy.json');
const Q = opt('--q', 'clean&seed=7&region=pnw&lot=hillside&lotcut&relief=9&acres=40&lotseed=8&elev=600&showcase=mountain');
const srv = spawn('node', ['node_modules/vite/bin/vite.js', 'preview', '--outDir', opt('--dist', 'dist'), '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, no) => { srv.stdout.on('data', d => { if (/localhost:\d+/.test(String(d))) ok(); }); srv.on('exit', c => no(new Error('preview ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const res = { steps: [] };
try {
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 640 } });
  await ctx.addInitScript(([tier]) => { try { localStorage.setItem('cb.quality', tier); } catch {} }, [tier]);
  const page = await ctx.newPage(); page.setDefaultTimeout(850000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  await page.goto(`http://localhost:${port}/?${Q}`, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__cb?.qa?.frames > 2, null, { polling: 100 });
  if (Q.includes('showcase=')) await page.waitForFunction(() => window.__showcase, null, { polling: 200 });
  const frames = async k => { const f0 = await page.evaluate(() => window.__cb.qa.frames); await page.waitForFunction(x => window.__cb.qa.frames >= x, f0 + k, { polling: 100 }); };
  await frames(6);
  const snap = () => page.evaluate(() => (window.__cb.ws.renderer.info.programs ?? []).map(p => p.cacheKey));
  res.lights = await page.evaluate(() => { const out = []; const vis = o => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; }; window.__cb.ws.scene.traverse(o => { if (o.isPointLight) { const path = []; for (let p = o; p; p = p.parent) path.push(p.name || p.type); out.push({ visible: vis(o), intensity: +o.intensity.toFixed(3), path: path.slice(0, 4).join('<') }); } }); return out; });
  console.log('point lights', res.lights.length, 'visible', res.lights.filter(l => l.visible).length, JSON.stringify(res.lights.filter(l => l.visible).slice(0, 30)));
  let seen = new Set(await snap()); res.start = seen.size;
  const steps = [
    ['rain', cb => cb.store.getState().setWeatherMode('rain')],
    ['storm', cb => cb.store.getState().setWeatherMode('storm')],
    ['snow', cb => cb.store.getState().setWeatherMode('snow')],
    ['clear-night', cb => { const s = cb.store.getState(); s.setWeatherMode('clear'); s.setTimeOfDay(23); }],
    ['dawn', cb => cb.store.getState().setTimeOfDay(6.3)],
    ['cutaway', cb => { const s = cb.store.getState(); s.setTimeOfDay(12); s.setBuildingView('cutaway'); }],
    ['xray', cb => cb.store.getState().setBuildingView('xray')],
    ['underground', cb => { const s = cb.store.getState(); s.setBuildingView('full'); s.setUnderground(true); }],
    ['back', cb => cb.store.getState().setUnderground(false)],
  ];
  for (const [name, fn] of steps) {
    const t0 = Date.now();
    await page.evaluate(`(${fn.toString()})(window.__cb)`);
    await frames(5);
    const now = await snap(); const fresh = now.filter(k => !seen.has(k)); fresh.forEach(k => seen.add(k));
    const detail = await page.evaluate(ks => (window.__cb.ws.renderer.info.programs ?? []).filter(p => ks.includes(p.cacheKey)).map(p => (() => { const k = p.cacheKey.split(','), i = k.indexOf('highp'), f = k.slice(i); return (p.name || '') + ' ' + k[k.length - 1].slice(0, 30) + ' [' + [f[1], 'tone' + f[44], 'env' + f[2], 'np' + f[33], 'fogExp2=' + f[28], 'shadowType' + f[43]].join(' ') + ']'; })()), fresh);
    res.steps.push({ name, newPrograms: fresh.length, detail, ms: Date.now() - t0 });
    console.log(name, 'new programs', fresh.length, JSON.stringify(detail).slice(0, 400));
  }
  res.end = seen.size;
  writeFileSync(out, JSON.stringify(res, null, 1));
} finally { await browser.close(); srv.kill(); setTimeout(() => process.exit(0), 200); }
