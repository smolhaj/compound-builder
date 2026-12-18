/**
 * UI polish frame set (HUD only, ?lowrender): title, wizard, HUD, every drawer, shop, Field Guide, save slots,
 * gate card, felt cards, report card, at one desktop size.
 *   flock /tmp/cb.lock node scripts/uiPolishShots.mjs <outDir> [width] [height] [port]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const [out = '/tmp/uip', W = '1280', H = '800', portArg = '5991'] = process.argv.slice(2);
const port = Number(portArg); mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: +W, height: +H } });
page.setDefaultTimeout(30000);
page.on('pageerror', e => console.log('PAGEERROR ' + e.message.slice(0, 200)));
let n = 0;
const shot = async name => { await page.waitForTimeout(500); await page.evaluate(() => window.__cb?.qa?.renderNow?.()).catch(() => {}); const f = `${out}/${String(++n).padStart(2, '0')}-${name}.png`; await page.screenshot({ path: f, timeout: 120000 }).catch(() => console.log('fail ' + name)); console.log(f); };
const safe = async (name, f) => { try { await f(); } catch (e) { console.log(`STAGE ${name} failed: ${String(e.message).slice(0, 150)}`); } };
const click = async (re, wait = 3000) => { const b = page.getByRole('button', { name: re }).first(); try { await b.waitFor({ timeout: wait }); if (!(await b.isEnabled())) return false; await b.click({ timeout: 4000 }); return true; } catch { return false; } };
const key = async k => { await page.keyboard.press(k); await page.waitForTimeout(500); };
const ev = (f, a) => page.evaluate(f, a);
const frameCamp = (r = 26, pitch = 1.0, yaw = 0.3) => ev(([r, p, y]) => { const c = window.__cb.world.camp, cam = window.__cb.cam; cam.target.set(c.x, 0, c.z); cam.radius = r; cam.pitch = p; cam.yaw = y; }, [r, pitch, yaw]);
const close = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(300); };

await safe('title', async () => {
  await page.goto(`http://localhost:${port}/?lowrender&looktier=high`);
  await page.waitForTimeout(6000);
  await shot('title');
});
await page.goto(`http://localhost:${port}/?new&lowrender&looktier=high`);
await page.getByText('1. Region').waitFor({ timeout: 90000 });
await page.waitForFunction(() => window.__cb?.qa?.lowrender);
await ev(() => { try { localStorage.clear(); } catch {} });
await shot('wizard-1-region');
await page.getByRole('button', { name: /Mountain West/ }).first().click();
await page.getByRole('button', { name: 'Next', exact: true }).click(); await page.waitForTimeout(800);
await shot('wizard-2-land');
const cards = page.locator('button', { hasText: /acres/ }).filter({ hasText: /Leaves \$/ });
if (await cards.count()) await cards.first().click();
await page.getByRole('button', { name: 'Next', exact: true }).click(); await page.waitForTimeout(800);
await shot('wizard-3-family');
await safe('mode', async () => { await page.getByRole('button', { name: /^Scenario/ }).click(); await page.getByRole('button', { name: '18 months', exact: true }).click().catch(() => {}); await page.getByRole('button', { name: 'Standard', exact: true }).click(); await page.waitForTimeout(500); await shot('wizard-4-mode'); });
await page.getByRole('button', { name: 'Buy it and start' }).click();
await page.waitForFunction(() => !window.__cb.game.getState().setupOpen);
await ev(() => window.__cb.game.getState().setSpeed(0));
await page.waitForTimeout(1500); await frameCamp();
await shot('hud-start');
await safe('starter', async () => { if (await click(/Lay out a starter compound/)) { await page.waitForTimeout(800); await shot('starter-preview'); await click(/^Place all$/); await page.waitForTimeout(800); } });
await shot('hud-after-place');
for (const [k, nm] of [['KeyB', 'build'], ['KeyF', 'people'], ['KeyS', 'supplies'], ['KeyT', 'utilities'], ['KeyL', 'land'], ['KeyD', 'defense'], ['KeyO', 'outside'], ['KeyP', 'projects'], ['KeyY', 'years'], ['KeyN', 'board'], ['KeyI', 'fieldguide'], ['KeyM', 'shop']]) {
  await safe(nm, async () => { await key(k); await page.waitForTimeout(500); await shot('drawer-' + nm); await close(); });
}
await safe('order', async () => { await key('KeyS'); await click(/Order what the plans need/); await close(); });
await safe('crews', async () => { const ids = await ev(() => window.__cb.game.getState().game.structures.filter(s => s.finishedAt === null && !s.pre).map(s => s.id)); for (const id of ids.slice(0, 3)) { await ev(i => window.__cb.game.getState().select(i), id); await page.waitForTimeout(400); if (id === ids[0]) await shot('select-structure'); await click(/Hire a crew/, 1500); } await ev(() => window.__cb.game.getState().select(null)); });
await safe('adv', async () => { await ev(() => window.__cb.game.getState().advance(10)); await page.waitForTimeout(800); await shot('hud-day10'); });
await safe('settings', async () => { await click(/Settings|View settings/); await page.waitForTimeout(500); await shot('settings-view'); await close(); });
await safe('menu', async () => { await page.getByRole('button', { name: 'Menu' }).first().click(); await page.waitForTimeout(500); await shot('top-menu'); await page.getByRole('button', { name: /Save \/ Load slots/ }).first().click(); await page.waitForTimeout(900); await shot('save-slots'); await close(); await close(); });
await safe('blueprint', async () => { await ev(() => window.__cb.store.getState().setBlueprint(true)); await page.waitForTimeout(600); await shot('overlay-blueprint'); await ev(() => window.__cb.store.getState().setBlueprint(false)); });
const stage = (kind, stances, size, armed, title, dossier) => ev(([kind, stances, size, armed, title, dossier]) => window.__cb.game.setState(s => { const g = structuredClone(s.game); g.clock.speed = 0; g.gate.pending = { id: 'qa' + kind, kind, day: Math.floor(g.clock.t), title, dossier, size, armed, strength: size * 3, wants: { canned: 2 }, stances }; return { game: g, cutscene: null }; }), [kind, stances, size, armed, title, dossier]);
await safe('gate', async () => {
  await stage('gang', ['hide', 'parley', 'warn', 'defend', 'pay'], 9, true, 'A gang on the road', ['Nine men, most of them armed.', 'They have trucks.']);
  await page.waitForTimeout(900); await shot('gate-card-gang');
  await stage('refugees', ['hide', 'parley', 'trade', 'warn'], 6, false, 'Refugees at the gate', ['Six people on foot.', 'They look thin.']);
  await page.waitForTimeout(900); await shot('gate-card-refugees');
  await ev(() => window.__cb.game.setState(s => { const g = structuredClone(s.game); g.gate.pending = null; return { game: g }; }));
});
await safe('report', async () => {
  await ev(() => { const G = window.__cb.game, g = structuredClone(G.getState().game); g.ending = { kind: 'wipe', day: Math.floor(g.clock.t), continued: false }; G.setState({ game: g }); });
  await page.waitForTimeout(2500); await shot('report-card');
});
await browser.close(); vite.kill();
