// Counts WebGL program links over the boot (mac-23): wraps linkProgram, and reports how many links fall before each boot mark
// (window.__bootMarks, game/bootStages.ts) and how many after the loading screen goes (the first-frame hitches). Software GL: only the counts mean anything.
//   node scripts/linkTrace.mjs [--dist dir] [--tier medium] [--port 4316] [--q query] [--after 8] [--out f.json]
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const tier = opt('--tier', 'medium'), port = Number(opt('--port', 4316)), out = opt('--out', 'links.json'), after = Number(opt('--after', 8));
const Q = opt('--q', 'clean&seed=7&region=pnw&lot=hillside&lotcut&relief=9&acres=40&lotseed=8&elev=600');
const srv = spawn('node', ['node_modules/vite/bin/vite.js', 'preview', '--outDir', opt('--dist', 'dist'), '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, no) => { srv.stdout.on('data', d => { if (/localhost:\d+/.test(String(d))) ok(); }); srv.on('exit', c => no(new Error('preview ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(([tier]) => {
    try { localStorage.setItem('cb.quality', tier); } catch {}
    window.__links = []; window.__calls = [];
    // log every renderer.compile / render once __cb exists (what state each is drawn in: point lights, environment, target)
    let cbv; Object.defineProperty(window, '__cb', { configurable: true, get: () => cbv, set(v) { cbv = v; try { const ws = v.ws, r = ws.renderer; const np = () => { let n = 0; ws.scene.traverseVisible(o => { if (o.isPointLight) n++; }); return n; };
      for (const fn of ['compile', 'render']) { const o = r[fn].bind(r); let k = 0; r[fn] = (...a) => { const before = r.info.programs.length; const t = Math.round(performance.now()); const res = o(...a); if (k++ < 6 || r.info.programs.length !== before) window.__calls.push([fn, t, np(), !!ws.scene.environment, !!r.getRenderTarget(), before, r.info.programs.length]); return res; }; } } catch (e) { window.__calls.push(['err', String(e)]); } } });
    for (const C of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) { if (!C) continue; const o = C.prototype.linkProgram; C.prototype.linkProgram = function (p) { window.__links.push(Math.round(performance.now())); return o.call(this, p); }; }
  }, [tier]);
  const page = await ctx.newPage(); page.setDefaultTimeout(850000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  await page.goto(`http://localhost:${port}/?${Q}`, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__cb?.qa?.frames > 2, null, { polling: 100 });
  if (Q.includes('showcase=')) await page.waitForFunction(() => window.__showcase, null, { polling: 200 });
  await page.waitForFunction(n => window.__cb.qa.frames > n, after, { polling: 100 });
  const r = await page.evaluate(() => ({ links: window.__links, marks: window.__bootMarks ?? [], frames: window.__cb.qa.frames, programs: window.__cb.ws.renderer.info.programs.length, calls: window.__calls, progKeys: window.__cb.ws.renderer.info.programs.map(p => p.cacheKey), diag: { quality: window.__cb.store.getState().quality, wsQuality: window.__cb.ws._quality, env: !!window.__cb.ws.scene.environment, post: window.__cb.ws._postProcessingEnabled, sceneLow: window.__cb.ws.scene.fog === null }, boot: window.__boot ?? null }));
  const L = r.links, m = r.marks;
  const rows = []; let prev = 0, prevName = 'start';
  for (const [name, t] of m) { const n = L.filter(x => x <= t).length; rows.push([name, t, n - prev]); prev = n; prevName = name; }
  rows.push(['after-last-mark', 0, L.length - prev]);
  console.log('total links', L.length, 'programs alive', r.programs, 'frames', r.frames);
  console.log(rows.filter(x => x[2] > 0).map(x => `${x[0]}:${x[2]}`).join('  '));
  console.log('diag', JSON.stringify(r.diag));
  console.log('calls [fn, t, pointLights, env, rt, programsBefore, programsAfter]:'); for (const c of r.calls.slice(0, 40)) console.log('  ' + JSON.stringify(c));
  writeFileSync(out, JSON.stringify({ progKeys: r.progKeys, calls: r.calls, total: L.length, programs: r.programs, rows, marks: m }, null, 1));
} finally { await browser.close(); srv.kill(); setTimeout(() => process.exit(0), 200); }
