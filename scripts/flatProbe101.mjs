/** List big flat meshes near the camp (name, material colour, size, centre): finds what a dark plate in a frame is.  flock /tmp/cb.lock node scripts/flatProbe101.mjs --region mountain_west --seed 21 [--grown 1] */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2); const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5851)), region = opt('--region', 'mountain_west'), seed = opt('--seed', '21');
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 400 } }); page.setDefaultTimeout(600000);
await page.goto(`http://localhost:${port}/?lowrender&clean&seed=${seed}&region=${region}`);
await page.waitForFunction(() => window.__cb?.qa?.renderNow);
console.log(JSON.stringify(await page.evaluate(() => {
  const { world } = window.__cb, T = window.__cb.THREE, c = world.camp, out = [];
  world.scene?.updateMatrixWorld?.(true);
  const root = world.group ?? world.scene;
  const b = new T.Box3(), s = new T.Vector3(), ctr = new T.Vector3();
  (root ?? window.__cb.scene).traverse(o => {
    if (!o.isMesh || !o.geometry) return;
    b.setFromObject(o); b.getSize(s); b.getCenter(ctr);
    if (s.y < 0.12 && s.x > 3 && s.z > 3 && s.x < 60 && Math.hypot(ctr.x - c.x, ctr.z - c.z) < 90) { const m = Array.isArray(o.material) ? o.material[0] : o.material; out.push([o.name || o.parent?.name || o.type, m?.color?.getHexString?.(), +s.x.toFixed(1), +s.z.toFixed(1), +ctr.x.toFixed(1), +ctr.z.toFixed(1), +ctr.y.toFixed(2), m?.type, !!m?.map]); }
  });
  return { camp: [c.x, c.z], out };
}), null, 0));
await browser.close(); vite.kill(); process.exit(0);
