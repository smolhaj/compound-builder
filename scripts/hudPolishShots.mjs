/**
 * HUD polish frames and probes (backlog "HUD and UI" small defects): Shop under a decision card, a card beside an open drawer, top bar width as chips
 * change, the Projects drawer scroll, Esc after a search, the Family tab strip.
 *   flock /tmp/cb.lock node scripts/hudPolishShots.mjs --out /tmp/claude-0/hudpolish/after --port 5851 [--w 1280 --h 800]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5851)), outDir = resolve(opt('--out', '/tmp/claude-0/hudpolish/after'));
const W = Number(opt('--w', 1280)), H = Number(opt('--h', 800));
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.setDefaultTimeout(120000);
page.on('pageerror', e => console.log('PAGEERROR', e.message.slice(0, 300)));
let n = 0;
const shot = async name => { await page.evaluate(() => window.__cb?.qa?.renderNow?.()).catch(() => {}); await page.waitForTimeout(300); const f = `${outDir}/${W}-${String(++n).padStart(2, '0')}-${name}.png`; await page.screenshot({ path: f }); console.log('frame', f); };
const G = fn => page.evaluate(fn);
const card = () => G(() => { const g = structuredClone(window.__cb.game.getState().game); g.gate.pending = { id: 'e1', kind: 'break_in', day: 1, title: 'Someone is in the house', dossier: ['Footsteps in the kitchen.'], size: 2, armed: false, strength: 10, wants: {}, stances: ['call_911', 'shout', 'confront'] }; window.__cb.game.setState({ game: g }); });
const clear = () => G(() => { const g = structuredClone(window.__cb.game.getState().game); g.gate.pending = null; g.gate.card = null; window.__cb.game.setState({ game: g }); });
const closeAll = async () => { await clear(); await G(() => window.__cb.game.getState().openShop(false)); await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.waitForTimeout(300); };
try {
  await page.goto(`http://localhost:${port}/?lowrender=0.75&seed=7&region=ozarks&showcase=mountain&rings=2&wall=stone&layout=shelf`);
  await page.waitForFunction(() => window.__cb?.qa?.renderNow && window.__showcase, null, { timeout: 900000 }).catch(() => {});
  await page.waitForTimeout(800);
  await G(() => { window.__cb.game.getState().setSpeed(0); const g = structuredClone(window.__cb.game.getState().game); g.gate.pending = null; g.gate.card = null; window.__cb.game.setState({ game: g }); });
  await page.waitForTimeout(500);

  // (1) the Shop open, then a decision arrives; then a click on Shop & money in the menu while it is up
  await G(() => window.__cb.game.getState().openShop(true)); await page.waitForTimeout(500); await shot('1-shop-open');
  await card(); await page.waitForTimeout(600); await shot('1-shop-then-card');
  console.log('probe shopOpen after card', await G(() => window.__cb.game.getState().shopOpen));
  await G(() => window.__cb.game.getState().openShop(true));
  console.log('probe shopOpen after openShop(true) with card up', await G(() => window.__cb.game.getState().shopOpen));
  await page.getByTestId('top-menu').click().catch(() => {}); await page.waitForTimeout(400); await shot('1-menu-shop-greyed');
  console.log('probe menu Shop disabled', await G(() => [...document.querySelectorAll('[role=menuitem]')].filter(b => /Shop/.test(b.textContent)).map(b => `${b.disabled} ${b.title}`)));
  await closeAll();

  // (2) a card beside an open drawer
  for (const [id, key] of [['build', 'KeyB'], ['supplies', 'KeyS']]) {
    await page.getByTestId('bar-' + id).click().catch(() => {}); await page.waitForTimeout(600);
    await card(); await page.waitForTimeout(700); await shot(`2-card-with-${id}-drawer`);
    console.log('probe card/drawer rects', id, JSON.stringify(await G(() => { const r = e => e && (({ left, right, top, bottom }) => ({ left: Math.round(left), right: Math.round(right), top: Math.round(top), bottom: Math.round(bottom) }))(e.getBoundingClientRect()); return { card: r([...document.querySelectorAll('div')].find(d => /Someone is in the house/.test(d.textContent) && getComputedStyle(d).position === 'fixed' && d.children.length > 2)), drawer: r(document.querySelector('[data-drawer]')) }; })));
    await closeAll();
  }

  // (3) the top bar: the clock and speed buttons must not move as chips change
  const bar = () => G(() => { const b = document.querySelector('[data-testid="top-bar-a"]').getBoundingClientRect(); const s = document.querySelector('[aria-label="Game speed"] button').getBoundingClientRect(); return { barW: Math.round(b.width), speedX: Math.round(s.left), chips: [...document.querySelectorAll('[data-testid="top-bar-a"] [data-chip]')].filter(c => c.getBoundingClientRect().left > 0).map(c => c.dataset.chip + ':' + Math.round(c.getBoundingClientRect().width) + ':' + c.innerText.trim().replace(/\n/g, ' ')) }; });
  const states = [];
  states.push(['calm', await bar()]); await shot('3-topbar-calm');
  await G(() => { const g = structuredClone(window.__cb.game.getState().game); g.stock.water = 0; g.stock.fuel = 0; g.money = 12; window.__cb.game.setState({ game: g }); window.__cb.game.getState().advance(1); });
  await page.waitForTimeout(500); states.push(['dry-and-broke', await bar()]); await shot('3-topbar-dry');
  await G(() => { const g = structuredClone(window.__cb.game.getState().game); g.money = 5_000_000; g.stock.water = 9999; window.__cb.game.setState({ game: g }); window.__cb.game.getState().advance(1); });
  await page.waitForTimeout(500); states.push(['rich', await bar()]); await shot('3-topbar-rich');
  console.log('probe topbar', JSON.stringify(states));

  // (4) the Projects drawer with a structure selected before it opens
  await G(() => { const s = window.__cb.game.getState(); const st = s.game.structures.find(x => x.finishedAt !== null && x.finishedAt !== undefined) ?? s.game.structures[s.game.structures.length - 1]; if (st) s.select(st.id); });
  await closeAll(); await page.getByTestId('bar-projects').click().catch(() => {}); await page.waitForTimeout(700);
  console.log('probe projects scrollTop', await G(() => [...document.querySelectorAll('[data-drawer] *')].filter(e => e.scrollHeight > e.clientHeight + 20 && /auto|scroll/.test(getComputedStyle(e).overflowY)).map(e => e.scrollTop)));
  await shot('4-projects-with-selection'); await closeAll();

  // (5) Esc after typing a search: presses until the drawer closes
  await page.keyboard.press('KeyI'); await page.waitForTimeout(600);
  const opened = () => G(() => !!document.querySelector('[data-testid="field-guide"]'));
  await page.getByTestId('guide-search').click(); await page.keyboard.type('wall'); await page.waitForTimeout(300); await shot('5-guide-search');
  let presses = 0; while (await opened() && presses < 5) { await page.keyboard.press('Escape'); presses++; await page.waitForTimeout(300); }
  console.log('probe Esc presses to close the Field Guide after a search', presses);
  await page.getByTestId('bar-build').click().catch(() => {}); await page.waitForTimeout(700);
  const bopen = () => G(() => { const e = document.querySelector('[data-testid="build-search"]'); return !!e && e.getClientRects().length > 0; });
  const sb = page.getByTestId('build-search');
  if (await sb.count()) { await sb.click(); await page.keyboard.type('gate'); await page.waitForTimeout(300); presses = 0; while (await bopen() && presses < 5) { await page.keyboard.press('Escape'); presses++; await page.waitForTimeout(300); } console.log('probe Esc presses to close the Build drawer after a search', presses); }
  await closeAll();

  // (6) the Family drawer tab strip
  await page.getByTestId('bar-family').click().catch(() => {}); await page.waitForTimeout(700); await shot('6-family-tabs');
  console.log('probe family chip rows', JSON.stringify(await G(() => { const c = document.querySelector('[data-testid="page-chips"]'); if (!c) return null; const r = c.getBoundingClientRect(); return { h: Math.round(r.height), w: Math.round(r.width), kids: [...c.querySelectorAll('button')].map(b => b.innerText.trim() + '@' + Math.round(b.getBoundingClientRect().top)) }; })));
  await closeAll();
} catch (e) { console.log('ERR', e.stack?.slice(0, 800)); }
await browser.close(); vite.kill();
process.exit(0);
