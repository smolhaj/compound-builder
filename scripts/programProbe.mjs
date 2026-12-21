// Shader program probe: opens the mountain showcase against a production build (software GL), waits for frame N, and groups the live
// shader programs by family (program name + material type + custom cache key).
//   node scripts/programProbe.mjs --dist dist --tier medium --out programs.json [--frames 3] [--port 4181] [--night]
// Prints: programs after frame 3, ms to frame 3 (page start to qa.frames >= 3), per-family counts. GPU time cannot be measured under software GL; the
// program count and the time to frame 3 (dominated by program links here) are the comparable figures.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const tier = opt('--tier', 'medium'), port = Number(opt('--port', 4181)), out = opt('--out', 'programs.json'), FRAMES = Number(opt('--frames', 3));
const Q = opt('--q', 'clean&seed=7&region=pnw&lot=hillside&lotcut&relief=9&acres=40&lotseed=8&elev=600&showcase=mountain') + (args.includes('--night') ? '&hour=22' : '');
const srv = spawn('node', ['node_modules/vite/bin/vite.js', 'preview', '--outDir', opt('--dist', 'dist'), '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, no) => { srv.stdout.on('data', d => { if (/localhost:\d+/.test(String(d))) ok(); }); srv.on('exit', c => no(new Error('preview ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(([tier]) => { try { localStorage.setItem('cb.quality', tier); } catch {} }, [tier]);
  const page = await ctx.newPage(); page.setDefaultTimeout(900000);
  const t0 = Date.now();
  await page.goto(`http://localhost:${port}/?${Q}`, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__cb?.qa, null, { polling: 50 });
  await page.waitForFunction(f => window.__cb.qa.frames >= f, FRAMES, { polling: 100 });
  const frameMs = Date.now() - t0;
  const programsAtFrame = await page.evaluate(() => window.__cb.qa.programs().length);
  if (!args.includes('--quick') && Q.includes('showcase=')) { await page.waitForFunction(() => window.__showcase, null, { polling: 200 }); }
  if (!args.includes('--quick')) { const f0 = await page.evaluate(() => window.__cb.qa.frames); await page.waitForFunction(f => window.__cb.qa.frames >= f + 4, f0, { polling: 100 }); }
  const settledMs = Date.now() - t0;
  const progs = await page.evaluate(() => window.__cb.qa.programs());
  const fam = {};
  for (const p of progs) {
    const u = p.users[0];
    const k = `${p.name} | ${u ? u.type + ' ' + (u.key || '-') : 'no-scene-user'}`;
    (fam[k] ??= { n: 0, materials: 0 }).n++; fam[k].materials += p.users.length;
  }
  const rows = Object.entries(fam).sort((a, b) => b[1].n - a[1].n);
  writeFileSync(out, JSON.stringify({ tier, frameMs, settledMs, programsAtFrame, programs: progs.length, families: rows, progs }, null, 1));
  console.log(JSON.stringify({ tier, frames: FRAMES, frameMs, settledMs, programsAtFrame, programs: progs.length }));
  for (const [k, v] of rows) console.log(String(v.n).padStart(4), String(v.materials).padStart(4), k);
} finally { await browser.close(); srv.kill(); setTimeout(() => process.exit(0), 200); }
