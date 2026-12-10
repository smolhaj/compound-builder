/**
 * HUD defect sweep: a mid-game state (the mountain showcase, long names, a full pantry), every top bar chip, bottom bar drawer and sub-page,
 * the Shop, Field Guide, Board, People, Trade, Blueprint, decision cards, new-game wizard, title, raid card, Watch prompt, cutscene overlay,
 * recap and legacy cards. Each frame also runs a DOM audit (clipped text, text under 12 px, boxes off screen, low contrast) printed as one JSON line.
 *   flock /tmp/cb.lock node scripts/hudSweep.mjs --out /tmp/claude-0/hudsweep --port 5841 [--w 1280 --h 800]
 */
import { spawn } from 'node:child_process';
import { mkdirSync, appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5841)), outDir = resolve(opt('--out', '/tmp/claude-0/hudsweep'));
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
const gotoWorld = async q => { await page.goto(base + q); await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 600000 }); await page.waitForTimeout(800); };

try {
  // 1. title screen (no seed) and the wizard
  await page.goto(base + '?lowrender'); await page.waitForTimeout(2500);
  await shot('title');
  await clickBtn('New game'); await page.waitForTimeout(700);
  await shot('wizard-1-region');
  for (const y of [500, 1100]) { await page.evaluate(y => { const s = document.querySelector('[data-testid="setup-scroll"]'); if (s) s.scrollTop = y; }, y); await page.waitForTimeout(250); await shot('wizard-1-region-scroll' + y); }
  await clickBtn('Next'); await shot('wizard-2-land');
  for (const y of [500, 1100]) { await page.evaluate(y => { const s = document.querySelector('[data-testid="setup-scroll"]'); if (s) s.scrollTop = y; }, y); await page.waitForTimeout(250); await shot('wizard-2-land-scroll' + y); }
  // pick the first listing, then step 3
  const listing = page.locator('[data-testid^="listing"], [data-testid^="lot-"]').first();
  if (await listing.count()) await listing.click().catch(() => {});
  else { const b = page.getByRole('button', { name: /acres|Pick|Choose|Select/i }).first(); if (await b.count()) await b.click().catch(() => {}); }
  await page.waitForTimeout(400);
  if (await clickBtn('Next')) { await shot('wizard-3-family'); for (const y of [500, 1100]) { await page.evaluate(y => { const s = document.querySelector('[data-testid="setup-scroll"]'); if (s) s.scrollTop = y; }, y); await page.waitForTimeout(250); await shot('wizard-3-family-scroll' + y); } }

  // 2. mid-game: the mountain showcase with long names, a full pantry and a busy log
  await gotoWorld('?lowrender=0.75&seed=7&region=ozarks&showcase=mountain&rings=2&wall=stone&layout=shelf');
  await page.waitForFunction(() => window.__showcase, null, { timeout: 900000 }).catch(() => {});
  await page.evaluate(() => {
    const G = window.__cb.game; G.getState().setSpeed(0);
    const g = structuredClone(G.getState().game);
    const longN = ['Bartholomew-Alexander Featherstonehaugh', 'Maria Guadalupe Hernandez-Villanueva', 'Wilhelmina Oyelaran-Kowalczyk', 'Theodore "Teddy" Montgomery III', 'Anastasia Rostropovich-Lindqvist', 'Jo', 'Ezekiel Nakamura-Abernathy', 'Penelope Ann Throckmorton'];
    g.people.forEach((p, i) => { const [f, ...l] = longN[i % longN.length].split(' '); p.first = f; p.last = l.join(' '); });
    g.money = 184_250;
    for (const k of Object.keys(g.stock)) g.stock[k] = Math.max(g.stock[k], 40 + (k.length * 7) % 90);
    for (let i = 0; i < 40; i++) g.log.push({ t: g.clock.t - i * 0.2, text: `Day ${i}: ${longN[i % longN.length]} finished a very long job at the far end of the northeast terraced orchard and carried the heavy crates all the way back.` });
    G.setState({ game: g });
    G.getState().advance(20);
  });
  await page.waitForTimeout(800);
  // a decision that came up while advancing: shoot it once (decision over the scene), then answer it so the drawers are seen undimmed
  if (await page.evaluate(() => { const g = window.__cb.game.getState().game; return !!(g.gate.pending || g.gate.card); })) {
    await shot('mid-pending-card');
    await page.evaluate(() => { const s = window.__cb.game.getState(), e = s.game.gate.pending; if (e) s.answer(e.stances[e.stances.length - 1]); else if (s.game.gate.card) s.dismissCard(); });
    await page.waitForTimeout(600);
    await page.evaluate(() => { const G = window.__cb.game; const g = structuredClone(G.getState().game); g.gate.pending = null; g.gate.card = null; G.setState({ game: g }); });
    await page.waitForTimeout(400);
  }
  await shot('mid-no-drawer');
  // top bar chips: hover each and open each popover
  const chipInfo = await page.evaluate(() => [...document.querySelectorAll('[data-testid="top-bar-a"] button, [data-testid="top-bar-a"] [role="button"]')].map((b, i) => ({ i, t: b.innerText.trim().slice(0, 30), title: b.title })).filter(c => !/^[1-4]×$/.test(c.t) && !/pause|resume|speed|play/i.test(c.title) && c.t !== ''));
  console.log('top chips', JSON.stringify(chipInfo));
  for (const c of chipInfo.slice(0, 12)) {
    await esc();
    const b = page.locator('[data-testid="top-bar-a"] button, [data-testid="top-bar-a"] [role="button"]').nth(c.i);   // (c.i is the index among all buttons, speed buttons skipped by the filter above)
    await b.hover().catch(() => {}); await page.waitForTimeout(500);
    await shot(`chip-${c.i}-hover-${(c.t || 'x').replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(0, 14)}`);
    await b.click().catch(() => {}); await page.waitForTimeout(500);
    await shot(`chip-${c.i}-click`);
  }
  await esc();
  // bottom bar: popovers and every drawer + its pages
  await shot('bar-groups');
  const ORDER = [['build', ['Houses', 'Farm', 'Defense']], ['projects', []], ['supplies', ['Stores', 'Keeping & wild', 'Fields', 'Food plan']], ['utilities', ['Heat', 'Power', 'Water']], ['land', ['The place', 'What it gives', 'Paperwork', 'Next door']],
    ['family', ['People', 'Medical', 'Work and money', 'Home']], ['outside', ['The world', 'Neighbors', 'Security']], ['defense', ['Score', 'Walls & towers', 'Ground', 'Houses', 'Road', 'Checks']],
    ['chronicle', ['Family', 'Eras & milestones']], ['board', ['Status', 'Radio', 'Log']]];
  for (const [id, pages] of ORDER) {
    await open(id); await shot(id);
    for (const p of pages) if (await clickBtn(p)) await shot(`${id}-${p.replace(/[^a-z]+/gi, '-').toLowerCase()}`);
    // scrolled to the bottom of the drawer
    await page.evaluate(() => { for (const e of document.querySelectorAll('[data-testid^="drawer"], aside, [role="dialog"]')) if (e.scrollHeight > e.clientHeight + 20) e.scrollTop = e.scrollHeight; for (const e of document.querySelectorAll('div')) { const s = getComputedStyle(e); if (/auto|scroll/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 20 && e.getBoundingClientRect().height > 200) e.scrollTop = e.scrollHeight; } });
    await page.waitForTimeout(300); await shot(`${id}-bottom`);
  }
  // the people panel: a person row open; the trade panel under Outside > Neighbors
  await open('family'); await clickBtn('People');
  const row = page.locator('[data-testid^="person-line"], [data-testid^="person-"]').first();
  if (await row.count()) { await row.click().catch(() => {}); await page.waitForTimeout(400); await shot('people-row-open'); }
  await open('outside'); await clickBtn('Neighbors'); await shot('trade-neighbors');
  await page.evaluate(() => { for (const e of document.querySelectorAll('div')) { const s = getComputedStyle(e); if (/auto|scroll/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 20) e.scrollTop = 600; } }); await page.waitForTimeout(300); await shot('trade-neighbors-scrolled');
  await esc();
  // the Shop, every tab
  await page.evaluate(() => window.__cb.game.getState().openShop(true)); await page.waitForTimeout(700); await shot('shop');
  const tabs = await page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.closest('[data-testid="shop-close"]') === null).map(b => b.innerText.trim().replace(/\n.*/s, '')).filter(t => /^(Build|Food|Water|Power|Tools|Guns|Kit|Gold|Money|Farm|Medical|Clothes|Fuel|Seeds|Livestock|Hardware|Lumber)/.test(t)));
  for (const t of [...new Set(tabs)].slice(0, 14)) { if (await clickBtn(new RegExp('^' + t.replace(/[^a-z& ]/gi, '.')), false)) await shot('shop-' + t.replace(/[^a-z]+/gi, '-').toLowerCase().slice(0, 14)); }
  await page.evaluate(() => window.__cb.game.getState().openShop(false)); await esc();
  // Field Guide, key sheet
  await page.keyboard.press('KeyI'); await page.waitForTimeout(700); await shot('field-guide');
  await page.keyboard.type('wall'); await page.waitForTimeout(500); await shot('field-guide-search');
  await esc(); await page.keyboard.press('Shift+Slash'); await page.waitForTimeout(500); await shot('key-sheet'); await esc();
  // the old Board (Classic) toggle, overlays
  await page.evaluate(() => window.__cb.store.getState().setBlueprint(true)); await page.waitForTimeout(600); await shot('overlay-blueprint');
  await open('defense'); await shot('overlay-blueprint-defense-drawer'); await esc();
  await page.evaluate(() => { const s = window.__cb.store.getState(); s.setBlueprint(false); s.setTerrainMode('hazard'); }); await page.waitForTimeout(500); await shot('overlay-terrain');
  await page.evaluate(() => { const s = window.__cb.store.getState(); s.setTerrainMode('off'); s.setSightMode('road'); }); await page.waitForTimeout(500); await shot('overlay-sightlines');
  await page.evaluate(() => { const s = window.__cb.store.getState(); s.setSightMode('off'); s.setTimeOfDay(23); }); await page.waitForTimeout(600); await shot('hud-night'); await open('family'); await shot('hud-night-family'); await esc();
  await page.evaluate(() => { const s = window.__cb.store.getState(); s.setTimeOfDay(12); });
  // recap card and legacy card
  await page.evaluate(async () => { const { resumeRecap } = await import('/src/sim/resumeRecap.ts'); const { useFeelStore } = await import('/src/store/feelStore.ts'); useFeelStore.getState().setRecap(resumeRecap(window.__cb.game.getState().game), 1); });
  await page.waitForTimeout(600); await shot('recap-card');
  await page.evaluate(async () => { const { useFeelStore } = await import('/src/store/feelStore.ts'); useFeelStore.getState().setRecap(null); });
  await page.evaluate(() => { const G = window.__cb.game; const g = structuredClone(G.getState().game); g.ending = { kind: 'founded', day: Math.floor(g.clock.t), continued: false }; G.setState({ game: g }); });
  await page.waitForTimeout(800); await shot('legacy-card');
  await page.evaluate(() => { const G = window.__cb.game; const g = structuredClone(G.getState().game); g.ending = { kind: 'dead', day: Math.floor(g.clock.t), continued: false }; G.setState({ game: g }); });
  await page.waitForTimeout(800); await shot('ending-other');
  await page.evaluate(() => { const G = window.__cb.game; const g = structuredClone(G.getState().game); g.ending = null; G.setState({ game: g }); });
  // decision cards: advance to gates and cards
  for (let k = 1; k <= 5; k++) {
    const hit = await page.evaluate(() => { const G = window.__cb.game; for (let i = 0; i < 700; i++) { G.getState().advance(1); const g = G.getState().game; if (g.gate.pending || g.gate.card || G.getState().cutscene) return { pend: g.gate.pending?.kind ?? null, card: !!g.gate.card }; } return null; });
    console.log('gate', k, JSON.stringify(hit)); await page.waitForTimeout(800); await shot('decision-' + k + '-' + (hit?.pend ?? (hit?.card ? 'card' : 'none')));
    await page.evaluate(() => { const s = window.__cb.game.getState(), e = s.game.gate.pending; if (e) s.answer(e.stances[0]); else if (s.game.gate.card) s.dismissCard(); });
    for (const re of [/^Skip/, /^Watch$/, /^(Continue|Carry on|Pick up the pieces)/]) await clickBtn(re, false);
    await page.waitForTimeout(400);
  }
  // 3. the raid card, the Watch prompt and the cutscene overlay
  await page.evaluate(async () => {
    const G = window.__cb.game; const g = structuredClone(G.getState().game);
    g.gate.pending = { id: 'e9', kind: 'gang', day: Math.floor(g.clock.t), title: 'An armed crew from the county line with a very long name', dossier: ["10 of them, organized, rifles. They've been working the farms east of town and taking everything that is not nailed down.", 'They know what they want, and they think you have it.'], size: 10, armed: true, strength: 120, wants: { canned: 8, fuel: 4 }, stances: ['hide', 'parley', 'defend', 'trade'], temper: 'hard' };
    g.stock.canned = 20; g.stock.meds = 3; G.setState({ game: g });
  });
  await page.waitForTimeout(900); await shot('raid-card');
  if (await clickBtn(/^Defend/, false)) { await page.waitForTimeout(800); await shot('raid-watch-prompt'); if (await clickBtn('Watch')) { for (const [i, ms] of [[1, 3000], [2, 5000], [3, 6000], [4, 8000]]) { await page.waitForTimeout(ms); await shot('cutscene-' + i); } } }
} catch (e) { console.log('ERR', e.stack?.slice(0, 800)); }
await browser.close(); vite.kill();
process.exit(0);
