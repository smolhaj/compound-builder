// Frame-time probe: a scripted camera path over the showcase worlds at each quality tier, with frame times, long frames and heap.
//
//   node scripts/frameProbe.mjs [--out report.json] [--scenes mountain,dome_glass] [--tiers low,medium,high] [--frames 180] [--warm 20]
//                               [--w 960] [--h 600] [--dist dist] [--port 4196] [--long 50]
//   node scripts/frameProbe.mjs --compare before.json after.json [--tol 15]   (prints the per-row change; exit 1 when a median or p95 got worse by more than tol percent)
//
// Needs a built app (`npm run build`, or --dist to serve another build dir) and playwright with chromium. Scenes come from scripts/perfBudget.json.
// Unlike perfBudget.mjs this draws every frame (no `lowrender`). The camera does a slow orbit and dolly over the compound (deterministic, one pose per frame),
// so two reports of the same build are comparable. Software GL (swiftshader) numbers are only RELATIVE: compare two runs on the same box, never to a real GPU.
// For real numbers on a MacBook run it there with --gl hw --headed (the machine's GPU); steps in docs/perf/FRAME_PROBE.md.
// Run GL work under `flock /tmp/cb.lock` when other agents share the box.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createRequire } from 'node:module';
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };

const pct = (a, p) => a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))] : 0;
const rowKey = r => `${r.scene}/${r.tier}`;

if (args.includes('--compare')) {
  const i = args.indexOf('--compare'); const [fa, fb] = [args[i + 1], args[i + 2]]; const tol = Number(opt('--tol', 15));
  const A = JSON.parse(readFileSync(fa, 'utf8')), B = JSON.parse(readFileSync(fb, 'utf8'));
  const am = new Map(A.rows.map(r => [rowKey(r), r])); let worse = 0;
  console.log(`compare ${fa} -> ${fb} (tolerance ${tol}%)`);
  console.log('row'.padEnd(26) + 'median ms'.padEnd(20) + 'p95 ms'.padEnd(20) + 'long'.padEnd(10) + 'heap MB');
  for (const b of B.rows) {
    const a = am.get(rowKey(b)); if (!a) { console.log(rowKey(b).padEnd(26) + '(new row)'); continue; }
    const d = (x, y) => (x ? ((y - x) / x) * 100 : 0);
    const dm = d(a.medianMs, b.medianMs), dp = d(a.p95Ms, b.p95Ms), bad = dm > tol || dp > tol;
    if (bad) worse++;
    console.log(rowKey(b).padEnd(26) + `${a.medianMs.toFixed(1)} -> ${b.medianMs.toFixed(1)} (${dm >= 0 ? '+' : ''}${dm.toFixed(0)}%)`.padEnd(20) + `${a.p95Ms.toFixed(1)} -> ${b.p95Ms.toFixed(1)}`.padEnd(20) + `${a.longFrames} -> ${b.longFrames}`.padEnd(10) + `${a.heapMB.toFixed(0)} -> ${b.heapMB.toFixed(0)}` + (bad ? '  WORSE' : ''));
  }
  process.exit(worse ? 1 : 0);
}

const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const outFile = opt('--out', 'frameProbe.json'), tiers = opt('--tiers', 'low,medium,high').split(','), FRAMES = Number(opt('--frames', 180)), WARM = Number(opt('--warm', 20));
const W = Number(opt('--w', 960)), H = Number(opt('--h', 600)), LONG = Number(opt('--long', 50)), gl = opt('--gl', 'sw');
const budget = JSON.parse(readFileSync(new URL('./perfBudget.json', import.meta.url), 'utf8'));
const only = opt('--scenes', 'mountain,dome_glass').split(',');
const scenes = Object.entries(budget.scenes).filter(([k]) => only.includes(k));
mkdirSync(dirname(outFile) || '.', { recursive: true });
const port = await (async () => { const net = await import('node:net'); for (let p = Number(opt('--port', 4196)); p < 4260; p++) { const free = await new Promise(ok => { const s = net.createServer(); s.once('error', () => ok(false)); s.once('listening', () => s.close(() => ok(true))); s.listen(p, '127.0.0.1'); }); if (free) return p; } throw new Error('no free port'); })();
const srv = spawn('node', ['node_modules/vite/bin/vite.js', 'preview', '--port', String(port), '--strictPort', ...(opt('--dist', '') ? ['--outDir', opt('--dist', '')] : [])], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, no) => { srv.stdout.on('data', d => /localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, '')) && ok()); srv.on('exit', c => no(new Error('preview exited ' + c))); });
const launch = gl === 'hw' ? ['--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc'];
const browser = await chromium.launch({ args: launch, headless: !args.includes('--headed') });
const rows = [];
try {
  for (const [sceneName, sc] of scenes) for (const tier of tiers) {
    const ctx = await browser.newContext({ viewport: { width: W, height: H } });
    const page = await ctx.newPage(); page.setDefaultTimeout(240000);
    page.on('pageerror', e => console.error('pageerror:', e.message));
    console.error(`${sceneName}/${tier}: loading`);
    await page.goto(`http://localhost:${port}/?${sc.query}&looktier=${tier}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__cb?.qa?.frames > 2, null, { polling: 100 });
    if (sc.query.includes('showcase=')) await page.waitForFunction(() => window.__showcase, null, { polling: 200 });
    const r = await page.evaluate(async ([frames, warm]) => {
      const cb = window.__cb, c = cb.world.camp; cb.qa.pose = null;
      const pose = i => { const t = i / frames; cb.cam.target.set(c.x, 0, c.z + 4); cb.cam.yaw = 0.4 + t * Math.PI * 1.2; cb.cam.pitch = 0.55 + 0.25 * Math.sin(t * Math.PI * 2); cb.cam.radius = 30 + 12 * Math.sin(t * Math.PI * 3); };
      const dts = []; let last = 0, n = -warm;
      await new Promise(ok => { const f = ts => { if (n >= 0) { pose(n); if (last) dts.push(ts - last); } n++; last = ts; if (n >= frames) ok(); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
      if (window.gc) { try { window.gc({ type: 'major', execution: 'sync', flavor: 'last-resort' }); } catch { window.gc(); } }
      await new Promise(r => setTimeout(r, 200));
      return { dts, heapMB: performance.memory ? performance.memory.usedJSHeapSize / 1048576 : 0, census: cb.census() };
    }, [FRAMES, WARM]);
    await ctx.close();
    const s = [...r.dts].sort((a, b) => a - b), mean = s.reduce((a, b) => a + b, 0) / (s.length || 1);
    const row = { scene: sceneName, tier, frames: s.length, medianMs: pct(s, 0.5), meanMs: mean, p95Ms: pct(s, 0.95), p99Ms: pct(s, 0.99), maxMs: s[s.length - 1] ?? 0, longFrames: s.filter(x => x > LONG).length, fps: 1000 / (mean || 1), heapMB: r.heapMB, drawCalls: r.census.drawCalls, triangles: r.census.triangles };
    rows.push(row);
    console.log(`${rowKey(row)}: median ${row.medianMs.toFixed(1)}ms p95 ${row.p95Ms.toFixed(1)}ms p99 ${row.p99Ms.toFixed(1)}ms max ${row.maxMs.toFixed(0)}ms long(>${LONG}ms) ${row.longFrames}/${row.frames} fps ${row.fps.toFixed(1)} heap ${row.heapMB.toFixed(0)}MB calls ${row.drawCalls}`);
  }
} finally { await browser.close(); srv.kill(); }
writeFileSync(outFile, JSON.stringify({ when: new Date().toISOString(), viewport: [W, H], gl, frames: FRAMES, longMs: LONG, rows }, null, 1));
console.error('wrote ' + outFile);
