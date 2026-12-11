// Console hygiene audit: a clean game logs no errors or warnings on boot or in play.
//   flock /tmp/cb.lock node scripts/consoleAudit.mjs [--out /tmp/claude-0/console/run] [--port 5983] [--regions mountain_west,pnw,desert,...] [--only boot,day,drawers,raid,dome,disaster,night,winter]
// Per region it boots a new game (URL params, as the other QA scripts), then plays a day, opens every HUD drawer, stages a raid cutscene, a dome, a
// disaster, night and winter, drawing frames as it goes (?lowrender draws only on request). Every console message (error, warning, and the info/log lines
// that look like warnings) and every page error is printed grouped by text with a count, the phase it first appeared in and (for errors and warnings)
// the JS stack at the call, so the emitting builder is named. Exit code 1 when anything was logged.
// Needs playwright (npm install --no-save playwright@1.63.0) or /opt/node22's.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5983)), outDir = resolve(opt('--out', '/tmp/claude-0/console/run'));
const regions = opt('--regions', 'mountain_west,pnw,desert,new_england,midwest').split(',');
const only = opt('--only', 'boot,newgame,day,drawers,raid,dome,disaster,night,winter').split(',');
const tier = opt('--tier', 'medium');
const W = Number(opt('--w', 1280)), H = Number(opt('--h', 800));
mkdirSync(outDir, { recursive: true });

const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite exited ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const t0 = Date.now(); const lap = m => console.error(`[${Math.round((Date.now() - t0) / 1000)}s] ${m}`);
const groups = new Map();   // text -> { type, count, first: 'region/phase', stack }
let phase = '-';
const log = (type, text, stack) => {
  const key = `${type}: ${text.replace(/\s+/g, ' ').slice(0, 400)}`;
  const g = groups.get(key) ?? { count: 0, first: phase, stack: '' };
  g.count++; if (!g.stack && stack) g.stack = stack; groups.set(key, g);
};

async function runRegion(region) {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.setDefaultTimeout(900000);
  page.on('pageerror', e => log('pageerror', e.message, (e.stack ?? '').split('\n').slice(1, 6).join(' <- ')));
  page.on('console', m => { const t = m.type(); if (t === 'error' || t === 'warning') log(t, m.text(), ''); });
  // the stack of every console.warn / error call (the browser message has none for a library warning)
  await page.addInitScript(() => {
    window.__stacks = [];
    for (const k of ['warn', 'error']) { const real = console[k].bind(console); console[k] = (...a) => { try { window.__stacks.push(String(a[0]).slice(0, 200) + ' @@ ' + (new Error().stack ?? '').split('\n').slice(2, 8).map(s => s.trim().replace(/\(?https?:\/\/[^/]+/, '(')).join(' <- ')); } catch { /* ignore */ } real(...a); }; }
  });
  const step = async (name, fn) => {
    if (!only.includes(name)) return;
    phase = `${region}/${name}`; const n = groups.size;
    try { await fn(); } catch (e) { log('script', `${name} failed: ${String(e.message).slice(0, 200)}`, ''); }
    await drain(); lap(`${phase}: ${groups.size - n} new message kinds`);
  };
  const drain = async () => { const st = await page.evaluate(() => window.__stacks.splice(0)).catch(() => []); for (const s of st) { const [t, stack] = s.split(' @@ '); for (const [k, g] of groups) if (!g.stack && k.includes(t.slice(0, 60))) g.stack = stack; } };
  const frames = (n = 2) => page.evaluate(async n => { for (let i = 0; i < n; i++) await window.__cb.qa.renderNow(); }, n);
  const adv = days => page.evaluate(d => window.__cb.game.getState().advance(d), days);
  const set = js => page.evaluate(js => new Function('cb', js)(window.__cb), js);

  await step('boot', async () => {
    await page.goto(`http://localhost:${port}/?seed=7&lowrender=1&looktier=${tier}${region === 'default' ? '' : '&region=' + region + '&clean'}`);
    await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 900000 });
    await set('cb.qa.weather = true');   // (the sky, fog and weather layer run as at Medium, as the frame scripts do)
    await frames(3);
    await page.evaluate(() => window.__cb.qa.renderFull('high'));
  });
  await step('newgame', async () => {
    // the real charter flow on a drawing page (no ?lowrender): the first frames of a new game
    const p2 = await browser.newPage({ viewport: { width: W, height: H } }); p2.setDefaultTimeout(900000);
    p2.on('pageerror', e => log('pageerror', e.message, ''));
    p2.on('console', m => { const t = m.type(); if (t === 'error' || t === 'warning') log(t, m.text(), ''); });
    await p2.addInitScript(() => { window.__stacks = []; for (const k of ['warn', 'error']) { const real = console[k].bind(console); console[k] = (...a) => { try { window.__stacks.push(String(a[0]).slice(0, 200) + ' @@ ' + (new Error().stack ?? '').split('\n').slice(2, 9).map(x => x.trim()).join(' <- ')); } catch { /* */ } real(...a); }; } });
    await p2.goto(`http://localhost:${port}/?new&looktier=${tier}`);
    await p2.getByText('1. Region').waitFor();
    await p2.getByRole('button', { name: 'Next', exact: true }).click();
    const cards = p2.locator('button', { hasText: /acres/ }).filter({ hasText: /Leaves \$/ });
    if (await cards.count()) await cards.first().click();
    await p2.getByRole('button', { name: 'Next', exact: true }).click();
    await p2.getByRole('button', { name: 'Buy it and start' }).click();
    await p2.waitForFunction(() => window.__cb && !window.__cb.game.getState().setupOpen, null, { timeout: 900000 });
    await p2.waitForTimeout(8000);
    const st = await p2.evaluate(() => window.__stacks.splice(0)); for (const s of st) { const [t, stack] = s.split(' @@ '); for (const [k, g] of groups) if (!g.stack && k.includes(t.slice(0, 60))) g.stack = stack; }
    await p2.close();
  });
  await step('day', async () => {
    await page.evaluate(async () => {
      const cb = window.__cb, G = cb.game, c = cb.world.camp;
      for (const [k, dx, dz] of [['timber_cabin', 0, 0], ['workshop', -5, -4], ['chicken_coop', 6, -4], ['barn', -6, 7], ['garden', 7, 6]]) { const q = cb.tool.findSpot(k, c.x + dx, c.z + dz, 0); if (q) G.getState().plan(k, q[0], q[1], 0); }
      G.getState().setSpeed(1);
      for (let i = 0; i < 100; i++) G.getState().tick(0.25);
      G.getState().setSpeed(0);
    });
    await frames(3);
  });
  await step('drawers', async () => {
    const ids = await page.evaluate(async () => (await import('/src/ui/hud/drawerRegistry.ts')).DRAWERS.map(d => d.id));
    for (const id of ids) {
      await page.evaluate(async id => { (await import('/src/store/drawerStore.ts')).useDrawerStore.getState().show(id); }, id);
      await page.waitForTimeout(150); await frames(1);
    }
    await page.evaluate(async () => (await import('/src/store/drawerStore.ts')).useDrawerStore.getState().close());
  });
  await step('raid', async () => {
    await page.evaluate(async () => {
      const cb = window.__cb, G = cb.game, g = structuredClone(G.getState().game);
      g.clock.speed = 0;
      g.gate.pending = { id: 'e9', kind: 'gang', day: Math.floor(g.clock.t), title: 'A crew at the gate', dossier: ['They know what they want.'], size: 10, armed: true, strength: 120, wants: { canned: 8, fuel: 4 }, stances: ['hide', 'cover', 'parley', 'defend', 'trade'], temper: 'hard' };
      G.getState().load(g);
      const c = cb.world.camp, sp = cb.tool.findSpot('timber_cabin', c.x, c.z, 0);
      if (sp) { G.getState().plan('timber_cabin', sp[0], sp[1], 0); const h = 12; G.getState().planRun('log_palisade', [[sp[0] - h, sp[1] - h], [sp[0] + h, sp[1] - h], [sp[0] + h, sp[1] + h], [sp[0] - h, sp[1] + h], [sp[0] - h, sp[1] - h]], [], 0); }
      G.setState(s => { const q = structuredClone(s.game); for (const st of q.structures) { st.stage = 5; st.done = 0; st.finishedAt = 0; } for (const r of q.perimeter) { r.done = r.hours; r.supplied = true; r.finishedAt = 0; } return { game: q }; });
      G.getState().chooseStance('defend'); G.getState().watchRaid();
    });
    const phases = new Set();
    for (let i = 0; i < 40; i++) { phases.add(await page.evaluate(() => { window.__cb.game.getState().tick(0.5); return window.__cb.game.getState().cutscene?.phase ?? 'none'; }).catch(() => 'err')); await frames(1); }
    lap('raid cutscene phases ' + [...phases].join(','));
    await page.evaluate(() => { const gs = window.__cb.game.getState(); gs.skipCutscene?.(); });
  });
  await step('dome', async () => {
    await page.evaluate(async () => {
      const cb = window.__cb, G = cb.game, c = cb.world.camp;
      G.setState(s => ({ game: { ...s.game, money: 500_000_000 } }));
      const sp = cb.tool.findSpot('dome_geodesic_5', c.x + 12, c.z + 12, 0, 8);
      if (sp) { G.getState().plan('dome_geodesic_5', sp[0], sp[1], 0); G.setState(s => { const g = structuredClone(s.game); for (const st of g.structures) { st.stage = 99; st.done = 0; st.finishedAt = 0; st.supplied = true; } return { game: g }; }); }
    });
    await frames(4);
  });
  await step('disaster', async () => {
    await page.evaluate(async () => {
      const { triggerDisaster, tracksAt } = await import('/src/sim/disaster.ts');
      const G = window.__cb.game, g = structuredClone(G.getState().game);
      g.disaster.mode = 'sandbox'; g.disaster.phase = 'peace'; triggerDisaster(g.disaster, 0, 'wildfire', g.seed, 14); g.disaster.hitAt = 20; g.disaster.warnAt = 6; g.disaster.fate = 'full';
      g.disaster.phase = 'impact'; g.disaster.tracks = tracksAt(g.disaster, g.clock.t);
      G.getState().load(g);
    });
    await frames(4);
  });
  await step('night', async () => { await set('cb.store.getState().setTimeOfDay(23)'); await frames(4); });
  await step('winter', async () => { await set(`const s = cb.store.getState(); s.setSeasonMode?.('winter'); s.setWeatherMode?.('snow'); s.setTimeOfDay(12)`); await frames(4); });
  await page.close();
}

try { for (const r of regions) await runRegion(r); }
finally { await browser.close(); vite.kill(); }
const rows = [...groups.entries()].sort((a, b) => b[1].count - a[1].count);
const lines = rows.map(([k, g]) => `${String(g.count).padStart(4)}x  ${k}\n        first: ${g.first}${g.stack ? '\n        stack: ' + g.stack : ''}`);
console.log(`console audit: ${rows.length} distinct messages, ${rows.reduce((a, [, g]) => a + g.count, 0)} total\n` + lines.join('\n'));
writeFileSync(`${outDir}/console.txt`, lines.join('\n'));
setTimeout(() => process.exit(rows.length ? 1 : 0), 200);
