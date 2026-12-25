/**
 * Does any drawn frame come out burned out? Plays the game as a player does (no ?lowrender) and measures the mean luma of every frame it draws: on load, when a
 * panel opens, on a camera jump, on a window resize and when the quality tier steps down. A frame more than 12 percent brighter than the picture it settles on fails.
 * (gfx155: the first frame's negative time step grew the lightning flash past 5 and the world opened white with the frame cap off; and going up a tier drew one frame under a
 * noon-blue mist.)
 *   flock /tmp/cb.lock node scripts/flashCheck.mjs [--port 5855] [--cap 0|60] [--url http://localhost:5855] [--out dir-for-the-brightest-frame-of-each-event]
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = opt('--port', '5855'), cap = opt('--cap', '0'), out = opt('--out', '');
let url = opt('--url', ''), vite = null;
if (out) mkdirSync(out, { recursive: true });
if (!url) {
  vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', port, '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
  url = `http://localhost:${port}`;
}
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let bad = 0;
try {
  const ctx = await browser.newContext({ viewport: { width: 640, height: 400 } });
  await ctx.addInitScript(cap => {
    localStorage.setItem('cb.fpscap', cap); localStorage.setItem('cb.quality', 'medium');
    // every frame the game draws is measured right after it: mean luma of the canvas, scaled down
    const F = window.__frames = { ev: 'load', list: [], best: {} }, c2 = document.createElement('canvas'); c2.width = 64; c2.height = 40;
    const g2 = c2.getContext('2d', { willReadFrequently: true }), raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = f => raf(t => {
      const n0 = window.__cb?.ws.renderer.info.render.frame, r = f(t), cb = window.__cb;
      if (cb && !cb.store.getState().boot?.hold && cb.ws.renderer.info.render.frame !== n0) {
        const cv = cb.ws.renderer.domElement; g2.drawImage(cv, 0, 0, 64, 40);
        const d = g2.getImageData(0, 0, 64, 40).data; let l = 0; for (let i = 0; i < d.length; i += 4) l += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; l /= d.length / 4;
        F.list.push([F.ev, +l.toFixed(1), +cb.weather.flash.toFixed(2)]);
        if (l > (F.best[F.ev]?.l ?? -1)) F.best[F.ev] = { l, png: cv.toDataURL('image/jpeg', 0.8) };
      }
      return r;
    });
  }, cap);
  const page = await ctx.newPage(); page.setDefaultTimeout(240000);
  await page.goto(`${url}/?region=ozarks&nocreek&seed=7&clean`);
  const frames = n => page.waitForFunction(n => window.__frames.list.length >= n, n, { polling: 200 });
  const upTo = async more => frames(await page.evaluate(() => window.__frames.list.length) + more);
  await page.waitForFunction(() => window.__cb); await page.evaluate(() => { window.__cb.game.getState().setSpeed(0); });
  await frames(12);
  // (the event's name and the act itself go in together, between two frames)
  const event = async (name, act = () => {}) => { await page.evaluate(([n, src]) => { window.__frames.ev = n; new Function('cb', `(${src})(cb)`)(window.__cb); }, [name, String(act)]); await upTo(4); };
  await event('settled');
  await event('panel', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', bubbles: true })));
  await event('jump', cb => { const c = cb.cam; c.target.x += 12; c.target.z -= 9; c.radius *= 0.8; });
  await event('jump back', cb => { const c = cb.cam; c.target.x -= 12; c.target.z += 9; c.radius /= 0.8; });
  await page.evaluate(() => { window.__frames.ev = 'resize'; }); await page.setViewportSize({ width: 720, height: 440 }); await upTo(4);
  await event('step down', cb => cb.store.getState().setQuality('low'));
  await event('step up', cb => cb.store.getState().setQuality('medium'));
  const { list, best } = await page.evaluate(() => window.__frames);
  if (!list.some(l => l[0] === 'settled')) throw new Error('no settled frame; saw ' + JSON.stringify(list.slice(-12)));
  const ref = list.filter(l => l[0] === 'settled').at(-1)[1];
  for (const ev of [...new Set(list.map(l => l[0]))]) {
    const ls = list.filter(l => l[0] === ev), top = Math.max(...ls.map(l => l[1])), end = ls.at(-1)[1], over = top > Math.max(end, ev === 'step down' ? 0 : ref) * 1.12; if (over) bad++;   // (against the frame it settles on; Low has its own flat look)
    console.log(`${over ? 'BAD ' : 'ok  '} ${ev.padEnd(10)} brightest ${top} (settled ${ref})  frames ${ls.map(l => l[1]).join(' ')}  flash ${Math.max(...ls.map(l => l[2]))}`);
    if (out) writeFileSync(`${out}/flash-${ev.replace(' ', '-')}.jpg`, Buffer.from(best[ev].png.split(',')[1], 'base64'));
  }
} catch (e) { console.error('ERR', e.message); bad = 1; }
await browser.close(); vite?.kill();
process.exit(bad ? 1 : 0);
