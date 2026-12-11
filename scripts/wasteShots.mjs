/**
 * Toilets and trash HUD frames (waste plan): a mid-game state (the mountain showcase, long names, a full pantry), every top bar chip, bottom bar drawer and sub-page,
 * the Shop, Field Guide, Board, People, Trade, Blueprint, decision cards, new-game wizard, title, raid card, Watch prompt, cutscene overlay,
 * recap and legacy cards. Each frame also runs a DOM audit (clipped text, text under 12 px, boxes off screen, low contrast) printed as one JSON line.
 *   flock /tmp/cb.lock node scripts/hudSweep.mjs --out /tmp/claude-0/waste --port 5841 [--w 1280 --h 800]
 */
import { spawn } from 'node:child_process';
import { mkdirSync, appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5841)), outDir = resolve(opt('--out', '/tmp/claude-0/waste'));
const W = Number(opt('--w', 1280)), H = Number(opt('--h', 800));
mkdirSync(outDir, { recursive: true });
const auditLog = `${outDir}/audit-${W}.jsonl`;
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.setDefaultTimeout(120000);
page.on('pageerror', e => console.log('PAGEERROR', e.message.slice(0, 300)));
let n = 0;

/** The in-page audit: returns the defects it can see in the DOM. */
const AUDIT = () => {
  const out = { clip: [], tiny: [], off: [], contrast: [], bad: null };
  const vw = innerWidth, vh = innerHeight;
  const parse = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 }; };
  const lum = ({ r, g, b }) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const bgOf = el => { let acc = null; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) { if (c.a >= 0.95) return acc ? mix(c, acc) : c; acc = acc ?? c; } } return null; };
  const mix = (b, f) => ({ r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a), a: 1 });
  const desc = el => { const t = el.getAttribute('data-testid'); return (t ? `[${t}] ` : el.tagName.toLowerCase() + ' ') + (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60); };
  const seenText = new Set();
  const all = document.querySelectorAll('body *');
  for (const el of all) {
    if (el.closest('canvas') || el.tagName === 'CANVAS' || el.tagName === 'SCRIPT' || el.tagName === 'STYLE') continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const own = [...el.childNodes].filter(c => c.nodeType === 3 && c.textContent.trim()).map(c => c.textContent.trim()).join(' ');
    // clipped text: content wider/taller than the box and the box hides it
    const hidesX = /hidden|clip/.test(cs.overflowX), hidesY = /hidden|clip/.test(cs.overflowY);
    if (own && ((hidesX && !cs.textOverflow.includes('ellipsis') && el.scrollWidth > el.clientWidth + 2) || (hidesY && !/-webkit-box/.test(cs.display) && el.scrollHeight > el.clientHeight + 3)) && el.clientWidth > 0) out.clip.push(`${desc(el)} (sw ${el.scrollWidth}/${el.clientWidth}, sh ${el.scrollHeight}/${el.clientHeight})`);
    else if (own && cs.textOverflow.includes('ellipsis') && el.scrollWidth > el.clientWidth + 2) out.clip.push(`ELLIPSIS ${desc(el)}`);
    else if (own && /-webkit-box/.test(cs.display) && el.scrollHeight > el.clientHeight + 3) out.clip.push(`CLAMP ${desc(el)}`);
    // text running past its card (visible overflow past the nearest bordered/backed ancestor)
    if (own) {
      const fs = parseFloat(cs.fontSize);
      if (fs < 12 && !seenText.has(own)) { seenText.add(own); out.tiny.push(`${fs}px ${desc(el)}`); }
      if (r.right > vw + 1 || r.bottom > vh + 1 || r.left < -1 || r.top < -1) out.off.push(`${desc(el)} @${Math.round(r.left)},${Math.round(r.top)}-${Math.round(r.right)},${Math.round(r.bottom)}`);
      const fg = parse(cs.color), bg = bgOf(el);
      if (fg && bg && fg.a > 0.5) { const a = lum(mix(bg, fg)), b = lum(bg), cr = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); const big = fs >= 18 || (fs >= 14 && +cs.fontWeight >= 700); if (cr < (big ? 3 : 4.5) && !seenText.has('c' + own)) { seenText.add('c' + own); out.contrast.push(`${cr.toFixed(1)}:1 ${desc(el)}`); } }
    }
  }
  const m = document.body.innerText.match(/.{0,40}(\bNaN\b|\bundefined\b|\[object|Infinity|\bnull\b).{0,40}/);
  out.bad = m ? m[0].replace(/\n/g, ' ') : null;
  for (const k of ['clip', 'tiny', 'off', 'contrast']) out[k] = out[k].slice(0, 14);
  return out;
};
const shot = async name => {
  await page.evaluate(() => window.__cb?.qa?.renderNow?.()).catch(() => {});
  await page.waitForTimeout(250);
  const f = `${outDir}/${W}-${String(++n).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: f }).catch(e => console.log('shot failed', name, e.message.slice(0, 80)));
  const a = await page.evaluate(AUDIT).catch(e => ({ err: String(e) }));
  appendFileSync(auditLog, JSON.stringify({ frame: f.split('/').pop(), ...a }) + '\n');
  console.log(f.split('/').pop(), `clip ${a.clip?.length} tiny ${a.tiny?.length} off ${a.off?.length} contrast ${a.contrast?.length}`, a.bad ? 'BADTEXT ' + a.bad : '');
};
const esc = async () => { await page.evaluate(() => { try { window.__cb.game.getState().setSpeed(0); } catch {} }); await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.waitForTimeout(250); };
const open = async id => { await esc(); const b = page.getByTestId('bar-' + id); if (await b.count()) await b.click().catch(() => {}); await page.waitForTimeout(500); };
const clickBtn = async (name, exact = true) => { const b = page.getByRole('button', { name, exact }).first(); if (await b.count()) { await b.click().catch(() => {}); await page.waitForTimeout(400); return true; } return false; };

const base = `http://localhost:${port}/`;
try {
const gotoWorld = async q => { await page.goto(base + q); await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 600000 }); await page.waitForTimeout(800); };
  await gotoWorld('?lowrender=0.75&seed=7&region=ozarks&showcase=mountain&rings=2&wall=stone&layout=shelf');
  await page.waitForFunction(() => window.__showcase, null, { timeout: 900000 }).catch(() => {});
  const setup = bad => page.evaluate(bad => {
    const G = window.__cb.game; G.getState().setSpeed(0);
    const g = structuredClone(G.getState().game);
    g.disaster.difficulty = 'standard';
    if (!g.disaster.kind) g.disaster.kind = 'grid_down';
    g.disaster.hitAt = 0; g.clock.t = Math.max(g.clock.t, 5);
    if (bad) {
      g.utilities.hauling = true; g.disaster.tracks.deliveries = 0.1;
      g.structures = g.structures.filter(x => x.kind !== 'outhouse');
      g.waste = { toilet: 'pit', trash: 'burn', load: 14, trashLoad: 12, day: -1 };
    } else g.waste = undefined;
    for (const k of ['gate']) { g[k].pending = null; g[k].card = null; }
    G.setState({ game: g });
  }, bad);
  await setup(false); await page.waitForTimeout(600);
  await open('utilities'); await clickBtn('Water'); await shot('water-ok-folded');
  await setup(true); await page.waitForTimeout(600);
  await open('utilities'); await clickBtn('Water'); await shot('water-bad-open');
  await page.evaluate(() => { for (const e of document.querySelectorAll('div')) { const s = getComputedStyle(e); if (/auto|scroll/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 20 && e.getBoundingClientRect().height > 200) e.scrollTop = 0; } });
  await clickBtn('Toilets and trash', false); await page.waitForTimeout(300); await shot('water-bad-open-after-click');
  await clickBtn('Compost toilet', false); await shot('water-bad-compost-picked');
  await esc();
  await page.evaluate(() => window.__cb.game.getState().advance(1));
  await page.waitForTimeout(600);
  const line = await page.evaluate(() => { const g = window.__cb.game.getState().game; return { w: g.waste, log: g.log.slice(-6).map(l => l.text) }; });
  console.log(JSON.stringify(line));
  await open('chronicle'); await shot('chronicle'); await open('board'); await shot('board-status'); await clickBtn('Status'); await shot('board-status-page');
  const mp = page.getByText(/Most pressing|Toilets and trash are not keeping up/i).first();
  console.log('mostpressing text found', await mp.count());
  await esc(); await shot('scene-after');
} finally { await browser.close(); vite.kill(); }
