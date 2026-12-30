// The quiet-year family cards on the real HUD, at 1280x800 and 1512x860: a courtship (card, each answer, the result later), an apprentice
// year (card, the answers, the year's end, home from a season), the person's page, the family's plan card and tree, and the couple and the
// apprentice in the yard by day.   flock /tmp/cb.lock timeout 900 node scripts/familyChoiceShots.mjs [outDir] [port] [only]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { setSeasonDay } from './seasonQa.mjs';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const out = process.argv[2] ?? '/tmp/claude-0/courtship167', port = Number(process.argv[3] ?? 6167), only = process.argv[4];
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const t0 = Date.now(), texts = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(240000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  await page.goto(`http://localhost:${port}/?seed=7&lowrender=0.8&looktier=medium`);
  await page.waitForFunction(() => window.__cb?.qa?.lowrender && window.__cb.world?.camp);
  const draw = async (n = 2) => { for (let i = 0; i < n; i++) await page.evaluate(() => window.__cb.qa.renderNow()); };
  const shot = async (name, sizes = [[1280, 800], [1512, 860]]) => {
        for (const [w, h] of sizes) { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(500); await draw(); await page.screenshot({ path: `${out}/${name}-${w}.png` }); }
    console.log(`[${Math.round((Date.now() - t0) / 1000)}s] ${name}`);
  };
  // a farmhouse and a barn, a grown child of 22 and one of 14, in a quiet peace
  const base = () => page.evaluate(async () => {
    const S = await import('/src/sim/state.ts'), cb = window.__cb, G = cb.game; G.getState().setSpeed(0);
    window.__fc ??= structuredClone(G.getState().game);
    const g = structuredClone(window.__fc), c = cb.world.camp;
    g.disaster = S.newGame(7, 102, 2027, { mode: 'surprise', difficulty: 'standard' }).disaster; g.disaster.hitAt = 4000; g.disaster.warnAt = 3980; g.disaster.day = 60;
    g.clock.t = 60.2; g.clock.ticks = 60 * 96 + 19; g.weekend = undefined;
    for (const [kind, dx, dz] of [['farmhouse', -3, -4], ['barn', -10, -7.5]]) g.structures.push({ id: 'fc' + kind, kind, x: c.x + dx, z: c.z + dz, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 });
    const kid = g.people.find(p => p.kid), [a, b] = g.people; kid.age = 14; delete kid.calling;
    g.people.push({ ...structuredClone(kid), id: 'p90', first: 'Rowan', age: 22, kid: false, body: 'm', shirt: 0x5a6e3a }); g.personState.push({ ...structuredClone(g.personState[0]), id: 'p90', employed: false });
    a.skills.builder = 7; b.skills.medic = 6; for (const p of g.people) p.bday = 1; g.stock.canned = 90; g.stock.staples = 40; g.money = 60000;
    g.neighbors[0].disposition = 45; g.neighbors[0].status = 'home'; g.neighbors[0].skill = 'mechanic';
    g.gate.pending = g.gate.card = null; g.gate.history = []; g.gate.next = 1e9; g.gate.seasonal = { next: 1e9, chains: [], seen: {} }; g.log = [];
    G.setState({ game: g }); cb.store.getState().setTimeOfDay(10.5);
    (await import('/src/store/drawerStore.ts')).useDrawerStore.getState().close();
  });
  const part = async (id, f) => { if (only && !only.includes(id)) return; try { await f(); } catch (e) { console.error(`part ${id} stopped:`, e.message.slice(0, 300)); } };
  await base(); await setSeasonDay(page, 165, { tod: 11 }).catch(e => console.error('season:', e.message));
  const act = (f, a) => page.evaluate(async ([src, a]) => {
    const G = window.__cb.game, g = structuredClone(G.getState().game), m = { F: await import('/src/sim/familyChoices.ts'), E: await import('/src/sim/encounters.ts'), L: await import('/src/sim/lineage.ts'), T: await import('/src/sim/engine.ts') };
    const r = await (new Function('g', 'm', 'a', `return (${src})(g, m, a)`))(g, m, a); G.setState({ game: r && r.clock ? r : g }); return r && r.clock ? null : r ?? null;
  }, [f.toString(), a]);
  const text = async name => { const t = await page.evaluate(() => [...document.querySelectorAll('[data-testid^=stance-]')][0]?.parentElement?.parentElement?.innerText ?? ''); texts.push(`== ${name}\n${t}`); };
  const panel = async (d, p) => { await page.evaluate(async ([d, p]) => { (await import('/src/store/drawerStore.ts')).useDrawerStore.getState().showPage(d, p); }, [d, p]); await page.waitForTimeout(400); };
  const openRow = async id => { const r = page.locator(`[data-testid=person-${id}]`); await r.scrollIntoViewIfNeeded().catch(() => {}); if (await r.getAttribute('data-open') === '0') await r.locator('button').first().click(); await page.waitForTimeout(200); };
  const courting = () => act((g, m) => { const d = 60; g.lineage.courting = [{ a: 'p90', since: d - 14, until: d + 42 }]; const k = g.people.find(p => p.kid); k.calling = { how: 'none', day: 1 }; g.gate.pending = m.F.familyCard(g, d); });

  // ── courtship ──
  await part('c', async () => {
    await base(); await courting(); await shot('c1-card'); await text('courtship');
    for (const [st, n] of [['opt_a', 'supper'], ['opt_b', 'time'], ['opt_c', 'warn']]) {
      await base(); await courting(); await page.locator(`[data-testid=stance-${st}]`).click(); await page.waitForTimeout(500); await shot(`c2-${n}-answer`, [[1280, 800]]);
      await act(g => { g.gate.card = null; }); await panel('family', 'people'); await openRow('p90'); await shot(`c3-${n}-page`, n === 'time' ? undefined : [[1280, 800]]);
      await page.evaluate(async () => (await import('/src/store/drawerStore.ts')).useDrawerStore.getState().close());
      const end = await act((g, m) => { for (let i = 0; i < 90 && g.lineage.courting.length; i++) { g.clock.t += 1; g.gate.card = null; m.L.lineageDay(g); } return g.gate.card?.title ?? 'no card'; }); console.log(n, end);
      await shot(`c4-${n}-result`, n === 'supper' ? undefined : [[1280, 800]]);
      if (n === 'supper') {
        await act(g => { g.gate.card = null; }); await panel('family', 'people'); await shot('c5-married-people', [[1280, 800]]); await panel('chronicle', 'family'); await shot('c6-tree', [[1280, 800]]);
      }
    }
  });
  // ── the apprentice ──
  await part('a', async () => {
    const ask = () => act((g, m) => { g.lineage.courting = []; g.gate.pending = m.F.familyCard(g, 60); return [g.gate.pending.stances, g.gate.pending.seasonal.picks.map(p => p.how), g.people.find(p => p.kid).id]; });
    await base(); const [stances, hows, kid] = await ask(); await shot('a1-card'); await text('apprentice');
    for (const how of ['home', 'neighbor', 'away']) {
      const i = hows.indexOf(how); if (i < 0) { console.log('no', how); continue; }
      await base(); await ask(); await page.locator(`[data-testid=stance-${stances[i]}]`).click(); await page.waitForTimeout(500); await shot(`a2-${how}-answer`, [[1280, 800]]);
      await act((g, m) => { g.gate.card = null; for (let i = 0; i < 40; i++) { g.clock.t += 1; m.F.familyDay(g); } }); await panel('family', 'people'); if (how !== 'away') await openRow(kid); await shot(`a3-${how}-page`, how === 'neighbor' ? [[1280, 800]] : undefined);
      await page.evaluate(async () => (await import('/src/store/drawerStore.ts')).useDrawerStore.getState().close());
      await act((g, m) => { for (let i = 0; i < 340 && !g.gate.card; i++) { g.clock.t += 1; m.F.familyDay(g); } }); await shot(`a4-${how}-result`, how === 'away' ? undefined : [[1280, 800]]);
      await act(g => { g.gate.card = null; }); await panel('family', 'people'); await openRow(kid); await shot(`a5-${how}-after`, [[1280, 800]]);
    }
  });
  // ── the yard by day ──
  await part('w', async () => {
    await base();
    // the apprentice beside the teacher, and the newly married pair, on a Saturday with a workshop going up: the whole family builds, and the lesson is at three
    const who = await act((g, m) => {
      const c = window.__cb.world.camp;
      g.structures.push({ id: 'fcshop', kind: 'workshop', x: c.x + 7, z: c.z + 5, rot: 0, stage: 1, done: 4, supplied: true, finishedAt: null });
      g.lineage.courting = [{ a: 'p90', since: 40, until: 61, said: 'supper', well: true, with: m.L.makeSuitor(g, g.people.find(p => p.id === 'p90'), 40) }];
      const k = g.people.find(p => p.kid); m.F.answerApprentice(g, k.id, m.F.picksFor(g, k)[0]); g.gate.pending = null;
      const s = m.T.step(g, 2); s.gate.card = s.gate.pending = null; return { clock: s.clock, ...s };
    });
    void who;
    await page.evaluate(() => { const cb = window.__cb; cb.store.getState().setHudHidden(true); cb.qa.hideHud?.(true); });
    // hour by hour through the day: keep the first hour the apprentice is outdoors, and the first the married pair both are
    const scan = async () => page.evaluate(async h => {
      const { world, game, store } = window.__cb, T = await import('/src/sim/engine.ts');
      let g = game.getState().game; const now = ((g.clock.t - Math.floor(g.clock.t)) * 24 + 6) % 24;
      g = structuredClone(T.step(g, ((h - now + 24) % 24) / 24)); g.gate.card = g.gate.pending = null; game.setState({ game: g }); store.getState().setTimeOfDay(h);
      for (let i = 0; i < 1500; i++) world.updatePeople(0.1, g, h, 1);
      const P = world.family.positions(), out = world.family.shown;
      return g.people.map((p, i) => ({ id: p.id, first: p.first, partner: p.partner, calling: p.calling?.who, ...(P.find(q => q.id === p.id) ?? {}), out: out.has(p.id), task: g.personState[i].task }));
    }, scan.h);
    // right beside them: straight at the spot from eight sides (a wall in the way is a wasted frame, not a blind one: the good sides are picked by eye)
    const at = async (c, d, h, name) => { for (let q = 0; q < 8; q++) { const a = q * Math.PI / 4 + 0.3; await page.evaluate(([x, z, d, a, h]) => window.__cb.cam.placeEye(x + Math.cos(a) * d, z + Math.sin(a) * d, x, z, h), [c.x, c.z, d, a, h]); await draw(4); await shot(`${name}-${q}`, [[1280, 800]]); } };
    const got = new Set();
    for (scan.h = 9; scan.h <= 17 && got.size < 3; scan.h++) {
      const pos = await scan(), k = pos.find(p => p.calling), m = k && pos.find(p => p.id === k.calling), r = pos.find(p => p.id === 'p90'), mate = pos.find(p => p.id === r?.partner);
      console.log(scan.h, pos.map(p => `${p.first}:${p.task}${p.out ? '*' : ''}@${p.x?.toFixed(1)},${p.z?.toFixed(1)}`).join(' '));
      const pair = async (id, a, b, tasks) => { if (got.has(id) || !a?.out || !b?.out || !tasks.includes(a.task) || !tasks.includes(b.task)) return; const d = Math.hypot(a.x - b.x, a.z - b.z); if (d > 4) return; got.add(id); await at({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, 1.1 + d * 0.7, 0.32, `${id}-${scan.h}h`); };
      await pair('w1-apprentice-lesson', k, m, ['teach', 'school']);
      await pair('w2-couple-build', r, mate, ['build', 'kitchen', 'meal', 'garden', 'leisure']);
      await pair('w3-apprentice-build', k, m, ['build']);
    }
  });
  writeFileSync(`${out}/cards.txt`, texts.join('\n\n'));
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
